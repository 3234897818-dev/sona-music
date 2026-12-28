using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Xml;

namespace Sona {
    internal sealed class CoverHit {
        public byte[] bytes;
        public string source, title, author, url, license, licenseUrl, creatorUrl, attribution;
    }

    // No audio, account identifier, raw filename or local file path is accepted as a URL.
    // Only media with explicit redistributable licenses and a separate rights check can pass.
    internal static class CoverSources {
        const string StaticAgent="SonaMusic/1.0-beta.2.2 (Windows; Creative Commons album cover display)";
        const string SearchAgent="SonaMusic/1.0-beta.2.2 (Windows; album art search)";
        const string LimitText="封面服务已达限额，请稍后再试。";
        const string Maker="https://www.jamendo.com/en/artist/zero-project";
        const string Distribution="显示时可能缩放、裁切及虚化。图片衍生部分沿用原图许可。";
        const int MaxSize=7500000;
        static readonly HttpClient Client=new HttpClient(new HttpClientHandler {
            AllowAutoRedirect=false, UseCookies=false, AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate
        }) { Timeout=TimeSpan.FromSeconds(16) };
        static readonly SemaphoreSlim Serial=new SemaphoreSlim(1,1);
        static readonly Dictionary<string,DateTime> Hold=new Dictionary<string,DateTime>();
        // Reuse one previous result for an album played in sequence. Its weak
        // reference never extends the image lifetime beyond the player's cache.
        static string previousAlbum="";
        static WeakReference previousCover;
        static readonly Dictionary<string,DateTime> Empty=new Dictionary<string,DateTime>();
        static CoverHit Unmatched(string key){
            if(Empty.Count>=128)Empty.Clear();
            Empty[key]=DateTime.UtcNow.AddMinutes(20);
            return null;
        }
        static DateTime nextRequest=DateTime.MinValue;
        static readonly Regex Tag=new Regex("<[^>]{0,1000}>",RegexOptions.CultureInvariant,TimeSpan.FromMilliseconds(60));
        static readonly Regex Spacing=new Regex(@"\s+",RegexOptions.CultureInvariant);
        static readonly Regex Markers=new Regex(@"\b(unofficial|bootleg|fake|mockup|fanart|parody|wallpaper|redesign|poster|fair use|nonfree|not free|deletion request|copyright violation|disputed|suspected)\b|非官方|侵权|争议",RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
        static readonly Regex Artwork=new Regex(@"\b(album cover|cover art|cover of|single cover|front cover|album artwork|cover image|cd cover|album art|pochette de|carátula|portada del|albumcover|plattenhülle)\b|专辑封面|單曲封面|專輯封面|单曲封面|アルバムカバー|обложка альбома",RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
        static readonly Regex CreditURL=new Regex(@"^https://creativecommons\.org/(licenses/(by|by-sa)/(2\.0|2\.5|3\.0|4\.0)|publicdomain/zero/1\.0)/?$",RegexOptions.CultureInvariant);

        // Compact registry of individually reviewed files. Recheck both the full work title
        // and the canonical Commons filename. These are references, never bundled images.
        // See COVER-SOURCES.md for the corresponding upload and license reviews.
        static readonly Dictionary<string,string[]> Reviewed=new Dictionary<string,string[]>(StringComparer.OrdinalIgnoreCase) {
            {"zero-project\nAmbient symphony", new[]{"d/d8/Zero-project_-_Ambient_symphony.jpg","zero-project","by-sa/3.0"}},
            {"zero-project\nAutumn prelude", new[]{"2/2d/Zero-project_-_Autumn_prelude.jpg","zero-project","by-sa/3.0"}},
            {"zero-project\nCeltic dream (Jamendo edition)", new[]{"6/63/Zero-project_-_Celtic_dream_%28Jamendo_edition%29.jpg","zero-project","by-sa/3.0"}},
            {"zero-project\nDisabled emotions suite", new[]{"c/c1/Zero-project_-_Disabled_emotions_suite.jpg","zero-project","by-sa/3.0"}},
            {"zero-project\ne-world", new[]{"7/77/Zero-project_-_e-world.jpg","zero-project","by-sa/3.0"}},
            {"zero-project\nEarth", new[]{"6/6f/Zero-project_-_Earth.jpg","zero-project","by-sa/3.0"}},
            {"zero-project\nFairytale 2: The orchestral expansion", new[]{"6/67/Zero-project_-_Fairytale_2_The_orchestral_expansion.jpg","zero-project","by-sa/3.0"}},
            {"zero-project\nFairytale 2", new[]{"5/5e/Zero-project_-_Fairytale_2.jpg","zero-project","by-sa/3.0"}},
            {"zero-project\nFairytale", new[]{"4/49/Zero-project_-_Fairytale.jpg","zero-project","by-sa/3.0"}},
            {"Josh Woodward\nBreadcrumbs", new[]{"9/9e/Breadcrumbs_%28album%29.jpg","Josh Woodward","by/3.0"}},
            {"Josh Woodward\nAshes", new[]{"d/d4/Josh_Woodward_-_Ashes_-_cover.jpg","Josh Woodward","by/3.0"}},
            {"Josh Woodward\nThe Simple Life", new[]{"b/ba/Josh_Wooward_-_The_Simple_Life.jpg","Josh Woodward","by/3.0"}},
            {"Josh Woodward\nHere Today", new[]{"2/21/JoshWoodward_HereToday.jpg","Josh Woodward","by/3.0"}},
            {"Josh Woodward\nCrawford Street", new[]{"f/f8/JoshWoodward_CrawfordStreet.jpg","Josh Woodward","by/3.0"}},
            {"Unsane\nWreck", new[]{"6/68/Unsane_-_Wreck_Cover.jpg","Sound Pollution","by/3.0"}},
            {"DJ Fresh\nKryptonite", new[]{"f/fa/Kryptonite_-_DJ_Fresh.jpg","DJ Fresh","by-sa/3.0"}},
            {"Todd Graham\nBustin' Loose!", new[]{"e/e9/Todd_Graham_-_Bustin%27_Loose_cover.jpg","Barry Taylor","by-sa/4.0"}}
        };

        class Candidate {
            public string file, creator, author, name, rights, url, provider, credit;
            public bool verifyImage;
        }
        static string Key(string text) {
            if(String.IsNullOrWhiteSpace(text))return "";
            var result=new StringBuilder();
            foreach(char c in text.Normalize(NormalizationForm.FormKC).ToLowerInvariant())
                if(Char.IsLetterOrDigit(c))result.Append(c);
            return result.ToString();
        }
        static bool Good(string s) {
            if(String.IsNullOrWhiteSpace(s)||s.Length>160 || s.IndexOf('\\')>=0||s.IndexOf("://",StringComparison.Ordinal)>=0 || s.IndexOf('@')>=0 || s.StartsWith("/",StringComparison.Ordinal) || s.Contains(":/"))return false;
            foreach(char c in s)if(Char.IsControl(c))return false;
            string k=Key(s);
            return k.Length>0 && k!="unknown" && k!="unknownalbum" && k!="unknownartist" && k!="未知歌手" && k!="未知专辑" && k!="variousartists";
        }
        static string Plain(string input) {
            return Spacing.Replace(WebUtility.HtmlDecode(Tag.Replace(input??""," "))," ").Trim();
        }
        static string Field(object obj,string key) {
            var d=obj as Dictionary<string,object>;
            object value;
            return d!=null && d.TryGetValue(key,out value) && value!=null ? Convert.ToString(value,CultureInfo.InvariantCulture) : "";
        }
        static object Get(object obj,string key) {
            var d=obj as Dictionary<string,object>;object v;
            return d!=null&&d.TryGetValue(key,out v)?v:null;
        }
        static object[] Entries(object obj,string key){return Get(obj,key) as object[]??new object[0];}
        static string Meta(object info,string key){return Plain(Field(Get(info,key),"value"));}
        static bool Allowed(string s,string host,string prefix) {
            Uri u;
            return s!=null && s.Length<=1100 && Uri.TryCreate(s,UriKind.Absolute,out u) && u.Scheme=="https" &&
              u.IsDefaultPort && u.UserInfo=="" && u.Host==host && u.Fragment=="" &&
              u.AbsolutePath.StartsWith(prefix,StringComparison.Ordinal);
        }
        static bool TrustedFile(string file) {
            if(!Allowed(file,"upload.wikimedia.org","/wikipedia/commons/"))return false;
            var u=new Uri(file);
            return u.Query=="" && Regex.IsMatch(u.AbsolutePath,@"^/wikipedia/commons/[a-f0-9]/[a-f0-9]{2}/[^/]+\.(jpg|jpeg|png)$",RegexOptions.IgnoreCase);
        }
        static bool Square(int w,int h) {
            return w>=160&&h>=160&&w<=4096&&h<=4096&&(double)w/h>=.94&&(double)w/h<=1.08;
        }
        static bool ImageOK(byte[] data) {
            if(data==null || data.Length<32 || data.Length>MaxSize)return false;
            bool png=data[0]==137 && BitConverter.ToString(data,1,7)=="50-4E-47-0D-0A-1A-0A";
            bool jpg=data[0]==255&&data[1]==216&&data[2]==255;
            if(!png&&!jpg)return false;
            try {
                using(var ms=new MemoryStream(data,false))
                using(var img=System.Drawing.Image.FromStream(ms,false,false)) {
                    return Square(img.Width,img.Height);
                }
            }catch(ArgumentException){return false;}catch(OutOfMemoryException){return false;}
        }
        static string LegalUrl(string s) {
            string u=(s??"").Trim().Replace("http://creativecommons.org/","https://creativecommons.org/");
            return CreditURL.IsMatch(u)?u.TrimEnd('/')+"/":"";
        }
        static string LicenseName(string url){
            var m=CreditURL.Match(url);
            return m.Groups[2].Success?"CC "+m.Groups[2].Value.ToUpperInvariant()+" "+m.Groups[3].Value:"CC0 1.0";
        }

        // Reject photos of the band, covers by other artists, partial title matches and
        // editions not named in the tags. Without an album tag require explicit single art.
        static bool Same(string work,string artist,string label,string caption,string creator,bool single) {
            if(Markers.IsMatch(label+" "+caption+" "+creator))return false;
            if(single&&!Regex.IsMatch(label+" "+caption,@"\bsingle\b|单曲|單曲",RegexOptions.IgnoreCase))return false;
            string a=Key(artist),t=Key(work),n=Key(label),d=Key(caption);
            if(a==""||t==""||n==""||creator.Length<1||creator.Length>220)return false;
            if(Regex.IsMatch(creator,@"^(author|artist|creator|unknown|unknown author|anonymous|未知)$",RegexOptions.IgnoreCase))return false;
            bool listed=Artwork.IsMatch(label+" "+caption);
            string cleaned=Key(Artwork.Replace(label," "));
            bool both=n==a+t||n==t+a||cleaned==a+t||cleaned==t+a;
            bool separate=(n==t||cleaned==t)&&(Key(creator)==a||d.Contains(a));
            return (both||separate) && (listed || (both && Key(creator)==a));
        }
        static Candidate Known(string album,string artist) {
            string[] record;
            if(!Reviewed.TryGetValue(artist+"\n"+album,out record))return null;
            string path=record[0],tail=path.Substring(path.LastIndexOf('/')+1);
            string creator=record[1];
            return new Candidate {
                name=Uri.UnescapeDataString(Path.GetFileNameWithoutExtension(tail)).Replace('_',' '),
                author=creator,creator=creator=="zero-project"?Maker:creator=="Josh Woodward"?"https://www.joshwoodward.com/":"",
                url="https://commons.wikimedia.org/wiki/File:"+tail,
                rights="https://creativecommons.org/licenses/"+record[2]+"/",
                file="https://upload.wikimedia.org/wikipedia/commons/"+path,
                provider="Wikimedia Commons"
            };
        }
        static object Parse(byte[] bytes) {
            return new JavaScriptSerializer{MaxJsonLength=1200000,RecursionLimit=40}.DeserializeObject(Encoding.UTF8.GetString(bytes));
        }
        static Candidate FromCommons(object root,string work,string artist,bool single) {
            var error=Get(root,"error");
            if(error!=null) {
                if(Field(error,"code")=="ratelimited" || Field(error,"code")=="maxlag") {
                    Hold["commons.wikimedia.org"]=DateTime.UtcNow.AddMinutes(10);throw new InvalidOperationException(LimitText);
                }
                return null;
            }
            Candidate found=null;
            foreach(var page in Entries(Get(root,"query"),"pages")){
                var rows=Entries(page,"imageinfo");if(rows.Length!=1)continue;
                var info=rows[0];var meta=Get(info,"extmetadata");
                int width,height;
                if(!int.TryParse(Field(info,"width"),out width)||!int.TryParse(Field(info,"height"),out height)||!Square(width,height))continue;
                string file=Field(info,"url"),url=Field(info,"descriptionurl"),name=Field(page,"title");
                if(!TrustedFile(file)||!Allowed(url,"commons.wikimedia.org","/wiki/File:")||!name.StartsWith("File:",StringComparison.Ordinal))continue;
                name=Path.GetFileNameWithoutExtension(name.Substring(5)).Replace('_',' ');
                string author=Meta(meta,"Artist"),caption=Meta(meta,"ImageDescription"),credit=Meta(meta,"Attribution");
                if(!Same(work,artist,name,caption,author,single))continue;
                string rights=LegalUrl(Meta(meta,"LicenseUrl"));
                if(rights==""||!String.Equals(Meta(meta,"LicenseShortName"),LicenseName(rights),StringComparison.OrdinalIgnoreCase) &&
                   !(LicenseName(rights)=="CC0 1.0"&&Meta(meta,"LicenseShortName")=="CC0"))continue;
                if(Meta(meta,"Restrictions")!=""||Meta(meta,"NonFree")=="true"||Meta(meta,"Permission")!="" ||
                    credit.Length>260 || Markers.IsMatch(Meta(meta,"Categories")) || Meta(meta,"Copyrighted")=="False" && !rights.Contains("/zero/"))continue;
                if(found!=null && file!=found.file)return null;
                found=new Candidate {file=file,url=url,name=name,author=author,credit=credit,rights=rights,provider="Wikimedia Commons"};
            }
            return found;
        }
        static Candidate FromOpenverse(object response,string work,string artist,bool single) {
            Candidate found=null;
            foreach(var row in Entries(response,"results")){
                if(Field(row,"source")!="wikimedia"||Field(row,"provider")!="wikimedia"||Field(row,"mature")!="False"||
                    Entries(row,"unstable__sensitivity").Length>0)continue;
                int width,height;
                if(!int.TryParse(Field(row,"width"),out width)||!int.TryParse(Field(row,"height"),out height)||!Square(width,height))continue;
                string file=Field(row,"url"),landing=Field(row,"foreign_landing_url");
                if(!TrustedFile(file)||!Allowed(landing,"commons.wikimedia.org","/"))continue;
                if(!Regex.IsMatch(landing,@"^https://commons\.wikimedia\.org/(w/index\.php\?curid=[0-9]+|wiki/File:[^\?#]+)$"))continue;
                string artistCredit=Plain(Field(row,"creator")),label=Plain(Field(row,"title")),rights=LegalUrl(Field(row,"license_url"));
                if(rights==""||!Same(work,artist,label,"",artistCredit,single))continue;
                string version=Field(row,"license_version"),slug=Field(row,"license");
                string expected=slug=="cc0"?"publicdomain/zero/":"licenses/"+slug+"/";
                if(rights!="https://creativecommons.org/"+expected+version+"/")continue;
                var c=Known(work,artist);
                if(c==null||c.file!=file||c.rights!=rights||Key(c.author)!=Key(artistCredit)||single){
                    c=new Candidate {file=file,url=landing,name=label,author=artistCredit,rights=rights,verifyImage=true};
                }
                c.provider="Openverse · Wikimedia Commons";
                if(found!=null && file!=found.file)return null;
                found=c;
            }
            return found;
        }
        // Openverse indexes third-party licenses but does not verify them. Anonymous
        // matches outside the reviewed catalog must carry matching XMP rights and a
        // matching creator in the original image. Fail closed on missing evidence.
        static bool XmpAgrees(byte[] data,Candidate c) {
            if(data.Length<32 || data[0]!=255 || data[1]!=216)return false;
            int p=2;
            const string sig="http://ns.adobe.com/xap/1.0/\0";
            while(p+4<data.Length && data[p]==255){
                int marker=data[p+1],n=data[p+2]*256+data[p+3];p+=2;
                if(marker==218 || n<2 || n>data.Length-p)return false;
                if(marker==225&&n>2+sig.Length&&Encoding.ASCII.GetString(data,p+2,sig.Length)==sig){
                    try{
                        var xml=new XmlDocument();xml.XmlResolver=null;
                        var options=new XmlReaderSettings { XmlResolver=null, DtdProcessing=DtdProcessing.Prohibit,MaxCharactersInDocument=65536 };
                        using(var ms=new MemoryStream(data,p+2+sig.Length,n-2-sig.Length,false))
                        using(var reader=XmlReader.Create(ms,options))xml.Load(reader);
                        var ns=new XmlNamespaceManager(xml.NameTable);
                        ns.AddNamespace("cc","http://creativecommons.org/ns#");
                        ns.AddNamespace("rdf","http://www.w3.org/1999/02/22-rdf-syntax-ns#");
                        ns.AddNamespace("dc","http://purl.org/dc/elements/1.1/");
                        ns.AddNamespace("xr","http://ns.adobe.com/xap/1.0/rights/");
                        var names=xml.SelectNodes("//dc:creator//rdf:li",ns);
                        if(names.Count!=1||Key(names[0].InnerText)!=Key(c.author))return false;
                        var terms=xml.SelectNodes("//@cc:license | //cc:license/@rdf:resource | //@xr:WebStatement | //xr:WebStatement/text()",ns);
                        if(terms.Count<1)return false;
                        foreach(XmlNode item in terms)if(LegalUrl(item.Value)!=c.rights)return false;
                        var credit=xml.SelectSingleNode("//dc:rights//rdf:li",ns);
                        c.credit=credit==null?"":Plain(credit.InnerText);
                        if(c.credit.Length>260||Regex.IsMatch(c.credit,@"all rights reserved|non.?commercial|not for|no derivatives",RegexOptions.IgnoreCase))return false;
                        return true;
                    }catch(XmlException){return false;}
                }
                p+=n;
            }
            return false;
        }
        static async Task<byte[]> Read(string address,string agent,bool image,CancellationToken token){
            var uri=new Uri(address);
            DateTime until;
            if(Hold.TryGetValue(uri.Host,out until) && DateTime.UtcNow<until)throw new InvalidOperationException(LimitText);
            var pause=nextRequest-DateTime.UtcNow;
            if(pause.TotalMilliseconds>1)await Task.Delay(pause,token).ConfigureAwait(false);
            token.ThrowIfCancellationRequested();
            nextRequest=DateTime.UtcNow.AddMilliseconds(1300);
            using(var timeout=CancellationTokenSource.CreateLinkedTokenSource(token))
            using(var request=new HttpRequestMessage(HttpMethod.Get,uri)){
                timeout.CancelAfter(TimeSpan.FromSeconds(17));
                var cancel=timeout.Token;
                request.Headers.UserAgent.ParseAdd(agent);
                request.Headers.Accept.ParseAdd(image?"image/jpeg,image/png":"application/json");
                using(var r=await Client.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,cancel).ConfigureAwait(false)){
                    if((int)r.StatusCode==429 || (int)r.StatusCode==503){
                        var retry=r.Headers.RetryAfter;
                        DateTime backoff=DateTime.UtcNow.AddMinutes(30);
                        if(retry!=null){
                            if(retry.Date.HasValue&&retry.Date.Value.UtcDateTime>backoff)backoff=retry.Date.Value.UtcDateTime;
                            if(retry.Delta.HasValue&&DateTime.UtcNow+retry.Delta.Value>backoff)backoff=DateTime.UtcNow+retry.Delta.Value;
                        }
                        Hold[uri.Host]=backoff;
                        throw new InvalidOperationException(LimitText);
                    }
                    if(r.StatusCode==HttpStatusCode.NotFound || r.StatusCode==HttpStatusCode.NoContent)return null;
                    if(r.StatusCode!=HttpStatusCode.OK)throw new HttpRequestException("封面服务暂不可用。");
                    IEnumerable<string> remain;
                    if(uri.Host=="api.openverse.org" && r.Headers.TryGetValues("x-ratelimit-available-anon_search",out remain)){
                        foreach(string number in remain)if(number=="0")Hold[uri.Host]=DateTime.UtcNow.AddDays(1);
                    }
                    string type=r.Content.Headers.ContentType==null?"":r.Content.Headers.ContentType.MediaType;
                    if(image?(type!="image/jpeg"&&type!="image/png"):type!="application/json")return null;
                    int cap=image?MaxSize:1100000;
                    if(r.Content.Headers.ContentLength>cap)return null;
                    using(var input=await r.Content.ReadAsStreamAsync().ConfigureAwait(false))
                    using(var output=new MemoryStream())
                    using(cancel.Register(()=>input.Dispose())){
                        byte[] block=new byte[32768];int read;
                        while((read=await input.ReadAsync(block,0,block.Length,cancel).ConfigureAwait(false))>0){
                            if(output.Length+read>cap)return null;
                            output.Write(block,0,read);
                        }
                        return output.ToArray();
                    }
                }
            }
        }
        public static async Task<CoverHit> FindAsync(string title,string artist,string album,CancellationToken token) {
            token.ThrowIfCancellationRequested();
            bool single=!Good(album);
            string work=single?title:album;
            if(!Good(artist)||!Good(work) || (!String.IsNullOrEmpty(album) && album.Contains(":/")))return null;
            artist=artist.Trim();work=work.Trim();
            string albumKey=((single?"S":"A") + artist + "\n" + work).ToUpperInvariant();
            await Serial.WaitAsync(token).ConfigureAwait(false);
            try{
                CoverHit prior=(previousCover==null || previousAlbum!=albumKey)?null:previousCover.Target as CoverHit;
                if(prior!=null)return prior;
                DateTime expires;
                if(Empty.TryGetValue(albumKey,out expires)&&DateTime.UtcNow<expires)return null;
                Candidate c=single?null:Known(work,artist);
                string agent=SourceIdentity.Agent;
                if(c==null){
                    // Quote-insensitive text only. Do not turn a metadata field into a
                    // server-side search operator, a wildcard query, or a remote URL.
                    string text=Regex.Replace(artist+" "+work,@"[^\p{L}\p{N}\p{M} -]"," ");
                    string q=Uri.EscapeDataString(Spacing.Replace(text," ").Trim());
                    if(!String.IsNullOrEmpty(agent)){
                        string api="https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&maxlag=5"+
                            "&generator=search&gsrnamespace=6&gsrlimit=6&gsrsearch="+q+
                            "&prop=imageinfo&iiprop=url%7Csize%7Cextmetadata&iiextmetadatalanguage=en";
                        byte[] result=await Read(api,agent,false,token).ConfigureAwait(false);
                        if(result!=null)c=FromCommons(Parse(result),work,artist,single);
                    }else{
                        string api="https://api.openverse.org/v1/images/?q="+q+
                            "&source=wikimedia&license=cc0%2Cby%2Cby-sa&mature=false&page_size=10";
                        byte[] result=await Read(api,SearchAgent,false,token).ConfigureAwait(false);
                        if(result!=null)c=FromOpenverse(Parse(result),work,artist,single);
                    }
                }
                if(c==null || !TrustedFile(c.file))return Unmatched(albumKey);
                byte[] bytes=await Read(c.file,String.IsNullOrEmpty(agent)?StaticAgent:agent,true,token).ConfigureAwait(false);
                token.ThrowIfCancellationRequested();
                // The already-reviewed Celtic Dream source also has a pinned digest.
                if(bytes!=null&&c.file.EndsWith("/Zero-project_-_Celtic_dream_%28Jamendo_edition%29.jpg",StringComparison.Ordinal)){
                    using(var hash=System.Security.Cryptography.SHA256.Create())
                        if(BitConverter.ToString(hash.ComputeHash(bytes)).Replace("-","")!="97FE52DF5758E249144B74394C92E5CD79DF5B77343093E5A23DE1C328354714")return null;
                }
                if(!ImageOK(bytes) || c.verifyImage&&!XmpAgrees(bytes,c))return Unmatched(albumKey);
                var info=new CoverHit {bytes=bytes,source=c.provider,title=c.name,author=c.author,creatorUrl=c.creator??"",
                    url=c.url,license=LicenseName(c.rights),licenseUrl=c.rights};
                info.attribution=info.title+" · "+info.author+" · "+info.license+
                    (String.IsNullOrWhiteSpace(c.credit)?"":" · "+c.credit)+"。"+Distribution;
                previousAlbum=albumKey;
                previousCover=new WeakReference(info);
                return info;
            } finally {Serial.Release();}
        }
    }
}
