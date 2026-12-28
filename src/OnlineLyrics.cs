using System;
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
    internal static class SourceIdentity {
        public static readonly string Agent,ShareKey;
        class Settings { public string projectUrl {get;set;} public string lrcShareKey {get;set;} }
        static SourceIdentity() {
            try {
                string file=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"sources.json");
                var cfg=new JavaScriptSerializer().Deserialize<Settings>(File.ReadAllText(file,Encoding.UTF8));
                Uri uri;
                if(!String.IsNullOrWhiteSpace(cfg.projectUrl) && cfg.projectUrl.Length<=200 &&
                   Uri.TryCreate(cfg.projectUrl,UriKind.Absolute,out uri) && uri.Scheme=="https" &&
                   uri.IsDefaultPort && !uri.IsLoopback && uri.HostNameType==UriHostNameType.Dns &&
                   !Regex.IsMatch(uri.Host,@"(^|\.)(example|test|example\.com|example\.org|example\.net|invalid|localhost|local)$") &&
                   uri.Host.Contains(".") && uri.Query=="" && uri.Fragment=="" && uri.UserInfo=="" &&
                   Regex.IsMatch(uri.AbsoluteUri,@"^https://[a-zA-Z0-9./_~%:-]+$"))
                    Agent="SonaMusic/1.0-beta.2.2 ("+uri.AbsoluteUri+")";
                if(Regex.IsMatch(cfg.lrcShareKey??"",@"^ls_[a-zA-Z0-9_-]{32}$"))ShareKey=cfg.lrcShareKey;
            }catch(Exception){/* optional file. Never substitute a personal identity */}
        }
    }
    internal class SourceWords {
        public string text,translation,credit,source,url;
    }
    internal static class OnlineLyrics {
        static readonly HttpClient client=new HttpClient(new HttpClientHandler {
            AllowAutoRedirect=false,UseCookies=false,AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate
        }){Timeout=TimeSpan.FromSeconds(16),MaxResponseContentBufferSize=1800000};
        static readonly SemaphoreSlim gate=new SemaphoreSlim(1,1);
        static DateTime next=DateTime.MinValue;
        internal class Record {
            public long id {get;set;}
            public string trackName {get;set;} public string artistName {get;set;} public string albumName {get;set;}
            public double duration {get;set;} public bool instrumental {get;set;}
            public bool hasPlainLyrics {get;set;} public bool hasSyncedLyrics {get;set;} public bool hasWordSync {get;set;}
            public string syncedLyrics {get;set;} public string plainLyrics {get;set;}
        }
        static string Key(string s) {
            return Regex.Replace((s??"").Normalize(NormalizationForm.FormKC).Trim().ToLowerInvariant(),@"\s+"," ");
        }
        static bool Matches(Record r,string title,string artist,string album,double length) {
            return r!=null && r.id>0 && !r.instrumental && Key(r.trackName)==Key(title) &&
                Key(r.artistName)==Key(artist) && (Key(album)=="" || Key(r.albumName)==Key(album)) &&
                length>=1 && r.duration>=1 && Math.Abs(r.duration-length)<=2;
        }
        internal static Record Select(Record[] rows,string title,string artist,string album,double length) {
            if(rows==null)return null;
            var valid=rows.Where(r=>Matches(r,title,artist,album,length)&&(r.hasSyncedLyrics||r.hasPlainLyrics))
                .OrderByDescending(r=>r.hasSyncedLyrics).ThenByDescending(r=>r.hasWordSync)
                .ThenBy(r=>Math.Abs(r.duration-length)).ToList();
            if(valid.Count==0||valid.Select(x=>Key(x.albumName)).Distinct().Count()>1)return null;
            return valid[0];
        }
        static async Task<T> Request<T>(string endpoint,CancellationToken token) {
            if(SourceIdentity.Agent==null)return default(T);
            await gate.WaitAsync(token);
            try{
                var delay=next-DateTime.UtcNow;
                if(delay.TotalSeconds>3)throw new InvalidOperationException("LRCLIB 正在限流，请稍后再试。");
                if(delay.TotalMilliseconds>=1)await Task.Delay(delay,token);
                next=DateTime.UtcNow.AddSeconds(1.6);
                using(var msg=new HttpRequestMessage(HttpMethod.Get,"https://lrclib.net/api/"+endpoint)) {
                    msg.Headers.UserAgent.ParseAdd(SourceIdentity.Agent);
                    msg.Headers.Accept.ParseAdd("application/json");
                    using(var response=await client.SendAsync(msg,token)){
                        if(response.StatusCode==HttpStatusCode.NotFound)return default(T);
                        if((int)response.StatusCode==429 || (int)response.StatusCode==503){
                            var retry=response.Headers.RetryAfter;
                            next=DateTime.UtcNow.AddMinutes(1);
                            if(retry!=null && retry.Delta.HasValue && retry.Delta.Value.TotalSeconds>60)
                                next=DateTime.UtcNow+retry.Delta.Value;
                            if(retry!=null && retry.Date.HasValue && retry.Date.Value.UtcDateTime>next)
                                next=retry.Date.Value.UtcDateTime;
                            throw new InvalidOperationException("LRCLIB 暂时不可用，请稍后再试。");
                        }
                        if(!response.IsSuccessStatusCode || response.Content.Headers.ContentType==null ||
                           response.Content.Headers.ContentType.MediaType!="application/json")throw new IOException();
                        var content=await response.Content.ReadAsStringAsync();
                        token.ThrowIfCancellationRequested();
                        return new JavaScriptSerializer().Deserialize<T>(content);
                    }
                }
            }finally{gate.Release();}
        }
        // Only called after a separate, single-track display-rights confirmation.
        // No automatic background downloads, local persistence or translation.
        public static async Task<SourceWords> Get(Track track,CancellationToken token) {
            string title=track.title.Trim(),artist=track.artist.Trim(),album=(track.album??"").Trim();
            if(!ValidTerms(title,artist,album))return null;
            if(SourceIdentity.ShareKey!=null){
                try{
                    var w=await LrcShare.FindAsync(title,artist,album,token);
                    if(w!=null && !String.IsNullOrWhiteSpace(w.text))return w;
                }catch(Exception){if(SourceIdentity.Agent==null)throw;token.ThrowIfCancellationRequested();}
            }
            if(SourceIdentity.Agent==null)return null;
            string query="v2/search?track_name="+Uri.EscapeDataString(title)+"&artist_name="+Uri.EscapeDataString(artist);
            var rows=await Request<Record[]>(query,token);
            var result=Select(rows,title,artist,album,track.seconds);
            if(result==null)return null;
            var rec=await Request<Record>("get/"+result.id,token);
            if(!Matches(rec,title,artist,album,track.seconds)||rec.id!=result.id || Key(result.albumName)!=Key(rec.albumName))return null;
            string lyric=String.IsNullOrWhiteSpace(rec.syncedLyrics)?rec.plainLyrics:rec.syncedLyrics;
            if(String.IsNullOrWhiteSpace(lyric)||lyric.Length>450000)return null;
            return new SourceWords{text=lyric,source="LRCLIB",credit="LRCLIB · #"+result.id,url="https://lrclib.net/"};
        }
        public static bool ValidTerms(string title,string artist,string album){
            if(String.IsNullOrWhiteSpace(artist)||artist=="未知歌手"||String.IsNullOrWhiteSpace(title))return false;
            return new[]{title,artist,album??""}.All(s=>s.Length<=160 && !Regex.IsMatch(s,@"[\x00-\x1f\\@]|https?://|[A-Za-z]:/"));
        }
    }
}

