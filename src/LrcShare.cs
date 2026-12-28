using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace Sona {
    // Optional approved-application adapter. No traffic with an unconfigured
    // build. The caller separately verifies permission to display the text.
    // https://api.lrcshare.com/docs/guide/requirements.html
    internal static class LrcShare {
        static readonly Api Provider=new Api(new HttpClientHandler {
            AllowAutoRedirect=false,UseCookies=false,UseDefaultCredentials=false,
            AutomaticDecompression=DecompressionMethods.GZip | DecompressionMethods.Deflate
        });
        public static Task<SourceWords> FindAsync(string title,string artist,string album,CancellationToken ct) {
            return Provider.FindAsync(title,artist,album,ct);
        }

        // Single process-wide queue for the catalog, search and detail calls.
        // Only the 24-hour catalog snapshot and the session token live in this
        // client. No artwork, lyrics or query history is written to disk here.
        internal sealed class Api {
            const string Base="https://api.lrcshare.com/v1/";
            const int CatalogLimit=8*1024*1024, SearchLimit=384*1024, DetailLimit=2*1024*1024;
            readonly HttpClient http;
            readonly SemaphoreSlim gate=new SemaphoreSlim(1,1);
            readonly Stopwatch timer=Stopwatch.StartNew();
            string catalog,session,sessionKey;
            long expires,next;
            public Api(HttpMessageHandler transport) {
                http=new HttpClient(transport){Timeout=TimeSpan.FromSeconds(18)};
            }

            sealed class Expired : Exception {}
            static bool ValidQuery(string input) {
                return !String.IsNullOrWhiteSpace(input) && input.Length<=220 &&
                       !input.Any(Char.IsControl) && input.IndexOf('\\')<0 &&
                       input.IndexOf("://",StringComparison.Ordinal)<0;
            }
            public async Task<SourceWords> FindAsync(string title,string artist,string album,CancellationToken ct) {
                ct.ThrowIfCancellationRequested();
                string key=SourceIdentity.ShareKey;
                if(String.IsNullOrWhiteSpace(key) || !Regex.IsMatch(key,@"\Als_[A-Za-z0-9_-]{32}\z") ||
                   !ValidQuery(title) || !ValidQuery(artist) || artist.Trim()=="未知歌手")return null;
                string song=title.Trim(),singer=artist.Trim();
                string first=singer.Split(new[]{" / ","; ","；"},StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
                if(String.IsNullOrWhiteSpace(first))return null;
                first=first.Trim();
                await gate.WaitAsync(ct).ConfigureAwait(false);
                try {
                    for(int attempt=0;attempt<2;attempt++) {
                        try {
                            if(timer.ElapsedMilliseconds>=expires || sessionKey!=key || session==null){
                                var result=await Get("catalog",key,null,CatalogLimit,ct).ConfigureAwait(false);
                                string token=Text(result,"session_token"),snapshot=Text(result,"text");
                                if(token.Length==0 || token.Length>4096 || token.Any(c=>c<33 || c>126) ||
                                   snapshot.Length==0)throw new InvalidDataException("LrcShare 目录无效");
                                sessionKey=key;session=token;catalog=snapshot;
                                expires=timer.ElapsedMilliseconds+TimeSpan.TicksPerDay/TimeSpan.TicksPerMillisecond;
                            }
                            // Server catalog contains newline-separated lower-case
                            // search tokens. Misses are final, never retried.
                            if(catalog.IndexOf(song,StringComparison.OrdinalIgnoreCase)<0 ||
                               catalog.IndexOf(first,StringComparison.OrdinalIgnoreCase)<0)return null;
                            string query="search?type=song&title="+Uri.EscapeDataString(song)+
                                "&artist="+Uri.EscapeDataString(first)+"&limit=20";
                            var list=await Get(query,key,session,SearchLimit,ct).ConfigureAwait(false);
                            string id=UniqueId(list,song,singer,album);
                            if(id==null)return null;
                            var selected=await Get("song/"+id+"?lyric_lines=1&lyric_translation_lang=zh",
                                key,session,DetailLimit,ct).ConfigureAwait(false);
                            ct.ThrowIfCancellationRequested();
                            if(Text(selected,"id")!=id || !Match(selected,song,singer,album))return null;
                            return Render(selected);
                        } catch(Expired) {
                            expires=0;session=null;catalog=null;
                            if(attempt>0)throw new HttpRequestException("LrcShare 会话过期");
                        }
                    }
                    return null;
                } finally {gate.Release();}
            }
            async Task<Dictionary<string,object>> Get(string route,string key,string ticket,int limit,CancellationToken ct) {
                // Honor long rate limits across calls; avoid tying up the UI
                // waiting for repeated failures. A new request must wait too.
                long wait=next-timer.ElapsedMilliseconds;
                if(wait>15000)throw new HttpRequestException("LrcShare 请求受限，请稍后重试");
                if(wait>0)await Task.Delay((int)wait,ct).ConfigureAwait(false);
                using(var time=CancellationTokenSource.CreateLinkedTokenSource(ct))
                using(var req=new HttpRequestMessage(HttpMethod.Get,Base+route)){
                    time.CancelAfter(TimeSpan.FromSeconds(20));
                    req.Headers.Add("X-API-Key",key);
                    if(ticket!=null)req.Headers.Add("X-LrcShare-Session",ticket);
                    string agent=SourceIdentity.Agent;
                    req.Headers.UserAgent.ParseAdd(String.IsNullOrWhiteSpace(agent)?"SonaMusic/1.0":agent);
                    req.Headers.Accept.ParseAdd("application/json");
                    try {
                        using(var response=await http.SendAsync(req,HttpCompletionOption.ResponseHeadersRead,time.Token).ConfigureAwait(false)){
                            int status=(int)response.StatusCode;
                            if(status==419 && ticket!=null)throw new Expired();
                            if(status==429){
                                var header=response.Headers.RetryAfter;
                                double seconds=12;
                                if(header!=null && header.Delta.HasValue)seconds=Math.Max(seconds,header.Delta.Value.TotalSeconds);
                                if(header!=null && header.Date.HasValue)seconds=Math.Max(seconds,(header.Date.Value-DateTimeOffset.UtcNow).TotalSeconds);
                                next=timer.ElapsedMilliseconds+(long)Math.Ceiling(seconds*1000);
                                throw new HttpRequestException("LrcShare 请求受限，请稍后重试");
                            }
                            if(status==404)return null;
                            if(status==403 || status==401)throw new HttpRequestException("LrcShare 应用授权无效");
                            if(status!=200)throw new HttpRequestException("LrcShare 暂时无法连接");
                            var body=response.Content;
                            if(body==null || body.Headers.ContentLength>limit || body.Headers.ContentType==null ||
                               !String.Equals(body.Headers.ContentType.MediaType,"application/json",StringComparison.OrdinalIgnoreCase))
                                throw new InvalidDataException("LrcShare 响应无效");
                            using(time.Token.Register(response.Dispose))
                            using(var stream=await body.ReadAsStreamAsync().ConfigureAwait(false))
                            using(var buffer=new MemoryStream()){
                                var chunk=new byte[16384];
                                for(;;) {
                                    int read=await stream.ReadAsync(chunk,0,chunk.Length,time.Token).ConfigureAwait(false);
                                    if(read<=0)break;
                                    if(buffer.Length+read>limit)throw new InvalidDataException("LrcShare 响应过大");
                                    buffer.Write(chunk,0,read);
                                }
                                time.Token.ThrowIfCancellationRequested();
                                var json=new JavaScriptSerializer{MaxJsonLength=limit,RecursionLimit=20};
                                var root=json.DeserializeObject(new UTF8Encoding(false,true).GetString(buffer.ToArray())) as Dictionary<string,object>;
                                var data=Field(root,"data") as Dictionary<string,object>;
                                if(Number(root,"code")!=200 || data==null)throw new InvalidDataException("LrcShare 数据无效");
                                return data;
                            }
                        }
                    } finally {next=Math.Max(next,timer.ElapsedMilliseconds+350);}
                }
            }
        }

        static object Field(Dictionary<string,object> obj,string name) {
            object v;
            return obj!=null && obj.TryGetValue(name,out v)?v:null;
        }
        static int Number(Dictionary<string,object> obj,string name) {
            var v=Field(obj,name);return v is int?(int)v:-1;
        }
        static string Text(Dictionary<string,object> obj,string name) {
            return Field(obj,name) as string ?? "";
        }
        static IEnumerable<Dictionary<string,object>> Objects(Dictionary<string,object> obj,string name) {
            return (Field(obj,name) as object[] ?? new object[0]).OfType<Dictionary<string,object>>();
        }
        static string Comparable(string s) {
            if(String.IsNullOrWhiteSpace(s))return "";
            return Regex.Replace(s.Normalize(NormalizationForm.FormKC).Trim(),@"\s+"," ").ToLowerInvariant();
        }
        static bool Match(Dictionary<string,object> hit,string title,string artist,string album) {
            if(Comparable(Text(hit,"title"))!=Comparable(title))return false;
            var names=Objects(hit,"artists").Select(a=>Comparable(Text(a,"name"))).ToArray();
            if(names.Length==0 || names.Any(String.IsNullOrEmpty) ||
               !new[]{" / ","; ",", "," & ","、",";","；"}.Any(s=>String.Join(s,names)==Comparable(artist)))return false;
            var record=Field(hit,"album") as Dictionary<string,object>;
            return String.IsNullOrWhiteSpace(album) || Comparable(Text(record,"name"))==Comparable(album);
        }
        static string UniqueId(Dictionary<string,object> list,string title,string artist,string album) {
            var rows=Objects(list,"items").Take(21).ToArray();
            int total=Number(list,"total");
            if(rows.Length==0 || rows.Length>20 || total>rows.Length || (rows.Length>=20 && total<0))return null;
            var ids=rows.Where(row=>Match(row,title,artist,album)).Select(row=>Text(row,"id")).Distinct().ToArray();
            if(ids.Length!=1 || !Regex.IsMatch(ids[0],@"\A[A-Za-z0-9_-]{1,128}\z"))return null;
            return ids[0];
        }

        static readonly Regex Offsets=new Regex(@"<(\d{1,7})(?::\d{1,7})?>");
        static string Stamp(int ms) {
            return String.Format(CultureInfo.InvariantCulture,"{0:00}:{1:00}.{2:000}",ms/60000,(ms/1000)%60,ms%1000);
        }
        static string Timed(Dictionary<string,object> version,bool translated) {
            var result=new StringBuilder();
            foreach(var line in Objects(version,"rows")) {
                int ms=Number(line,"time_ms");
                string body=Text(line,"text");
                if(ms<0 || ms>=25159999 || String.IsNullOrWhiteSpace(body))continue;
                if(body.Length>12000)throw new InvalidDataException("LrcShare 单行过长");
                string lineText=Offsets.Replace(body.Replace("\r"," ").Replace("\n"," "), m=>{
                    int offset=Int32.Parse(m.Groups[1].Value,CultureInfo.InvariantCulture);
                    return translated?"":"<"+Stamp(ms+offset)+">";
                });
                result.Append('[').Append(Stamp(ms)).Append(']').AppendLine(lineText);
                if(result.Length>400000)throw new InvalidDataException("LrcShare 歌词过长");
            }
            string text=result.ToString().TrimEnd();
            if(text.Length==0)text=Text(version,"lrc");
            if(text.Length>400000)throw new InvalidDataException("LrcShare 歌词过长");
            return text;
        }
        static bool Chinese(Dictionary<string,object> item) {
            string lang=Comparable(Text(item,"lang"));
            return Text(item,"kind")=="translation" &&
                (lang=="zh" || lang.StartsWith("zh-",StringComparison.Ordinal)) &&
                !lang.Contains("latn");
        }
        static SourceWords Render(Dictionary<string,object> song) {
            var lines=Field(song,"lyric_lines") as Dictionary<string,object>;
            var versions=Objects(lines,"versions").ToList();
            if(versions.Count==0)versions.AddRange(Objects(song,"lyrics"));
            string primary=Comparable(Text(lines,"primary_lang"));
            var original=versions.Where(v=>Text(v,"kind")=="original")
                .OrderByDescending(v=>Comparable(Text(v,"lang"))==primary).FirstOrDefault();
            var chinese=versions.Where(Chinese)
                .OrderByDescending(v=>{var code=Comparable(Text(v,"lang"));return code=="zh" || code=="zh-hans" || code=="zh-cn";}).FirstOrDefault();
            string text=Timed(original,false);
            string translation=Timed(chinese,true);
            if(String.IsNullOrWhiteSpace(text)){
                var standard=Objects(song,"lyric_versions").Where(v=>Text(v,"lrc").Length>0)
                    .OrderByDescending(v=>Field(v,"is_primary") is bool && (bool)Field(v,"is_primary")).FirstOrDefault();
                original=standard ?? song;
                text=Timed(original,false);
            }
            if(String.IsNullOrWhiteSpace(text))return null;
            var credits=new List<string>();
            foreach(var version in new[]{original,translation.Length>0?chinese:null}) {
                if(version==null)continue;
                var note=Text(version,"comment");
                if(String.IsNullOrWhiteSpace(note))note=Text(song,"comment");
                if(String.IsNullOrWhiteSpace(note) || note.Length>1024 || note.IndexOf('\0')>=0)return null;
                if(!credits.Contains(note))credits.Add(note);
            }
            return new SourceWords { text=text,translation=translation,source="LrcShare",
                credit=String.Join("\n",credits),url="https://lrcshare.com/" };
        }
    }
}
