using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Dialogs=System.Windows.Forms;

namespace Sona {
    public sealed partial class PlayerWindow {
        string extrasPath="";
        string selectedId="";
        bool usingWebText;
        readonly Dictionary<string,CancellationTokenSource> jobs=new Dictionary<string,CancellationTokenSource>();
        readonly HashSet<string> attempted=new HashSet<string>();
        // Session-only artwork, bounded. Only the currently playing record is fetched.
        readonly Dictionary<string,CoverHit> jackets=new Dictionary<string,CoverHit>();
        readonly Queue<string> fifo=new Queue<string>();
        long jacketBytes;
        string ExtraConfig {get {return Path.Combine(storage,"sidecars.txt");}}
        void InitDiscovery() {
            try{if(File.Exists(ExtraConfig))extrasPath=File.ReadAllText(ExtraConfig,Encoding.UTF8);}catch{}
        }
        void ShowCapabilities() {
            Send(new {kind="sources",folder=extrasPath,voice=LocalVoice.Available,cpu=LocalVoice.Supported,
                translate=LocalTranslation.Available,share=SourceIdentity.ShareKey!=null,project=SourceIdentity.Agent!=null});
        }
        string CacheName(string id,Track t,string suffix){
            return Path.Combine(storage,"Generated",id+"."+t.modified+"."+suffix);
        }
        void CacheText(string path,string body) {
            try {
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                SaveImport(path,Encoding.UTF8.GetBytes(body));
            }catch(IOException){}catch(UnauthorizedAccessException){}
        }
        static string SafeRead(string path) {
            try {return ReadWords(path);} catch(Exception){return "";}
        }
        string Transcript(string id,Track t){return SafeRead(CacheName(id,t,"lrc"));}
        bool HasLocalCover(string id,Track t){
            return t.embedded || t.sharedArtTrack!=null || LocalArt(id,t)!=null;
        }
        void CoverStatus(string id, Track t) {
            CoverHit hit;
            bool local=HasLocalCover(id,t);
            if(!local && jackets.TryGetValue(id,out hit))
                Send(new {kind="credits",id,hit.source,hit.title,hit.author,hit.url,hit.license,hit.licenseUrl,hit.creatorUrl,hit.attribution});
            else Send(new {kind="credits",id,source=local?"本地封面":"原创占位图"});
        }
        void CancelJob(string op) {
            CancellationTokenSource active;
            if(jobs.TryGetValue(op,out active)){jobs.Remove(op);active.Cancel();}
        }
        void StopDiscovery() {
            foreach(var op in jobs.Keys.ToList())CancelJob(op);
            usingWebText=false;selectedId="";
        }
        void Report(string id,string op,string message,bool busy=false) {
            Send(new {kind="progressMedia",id,op,message,busy});
        }
        void Remember(string id,CoverHit h) {
            if(jackets.ContainsKey(id))return;
            while(fifo.Count>0 && (fifo.Count>=40 || jacketBytes+h.bytes.Length>32*1024*1024)){
                string prev=fifo.Dequeue();
                var old=jackets[prev];jackets.Remove(prev);jacketBytes-=old.bytes.Length;
                Track t;
                if(tracks.TryGetValue(prev,out t)&&!HasLocalCover(prev,t)) Send(new{kind="artreset",id=prev});
            }
            jackets[id]=h;jacketBytes+=h.bytes.Length;fifo.Enqueue(id);
        }
        class Ask {
            public string op {get;set;}
            public string id {get;set;}
            public string[] lines {get;set;}
            public bool manual {get;set;}
            public int revision {get;set;}
            public string job {get;set;}
        }
        async Task DiscoveryCommand(string raw) {
            if(raw.Length>700000)return;
            var q=json.Deserialize<Ask>(raw);
            if(q==null)return;
            if(q.op=="setup"){ShowCapabilities();return;}
            if(q.op=="folder" || q.op=="detach"){
                if(loading)return;
                var chosen="";
                if(q.op=="folder"){
                    using(var dialog=new Dialogs.FolderBrowserDialog{Description="选择单独存放歌词和封面的文件夹",ShowNewFolderButton=false,SelectedPath=extrasPath}){
                        if(dialog.ShowDialog()!=Dialogs.DialogResult.OK)return;
                        chosen=dialog.SelectedPath;
                        if(String.Equals(Path.GetPathRoot(chosen),chosen,StringComparison.OrdinalIgnoreCase)){
                            Send(new{kind="error",message="请选择具体的资料文件夹，不要选择整个磁盘"});return;
                        }
                    }
                }
                SaveImport(ExtraConfig,Encoding.UTF8.GetBytes(chosen));extrasPath=chosen;
                ShowCapabilities();await Scan();return;
            }
            string id=q.id;
            Track t;
            if(String.IsNullOrEmpty(id) || !tracks.TryGetValue(id,out t))return;
            string op=q.op;
            if(op=="current"){
                StopDiscovery();selectedId=id;CoverStatus(id,t);return;
            }
            if(selectedId!=id)return;
            if(op=="cancel" && !String.IsNullOrEmpty(q.job)){
                CancelJob(q.job);Report(id,q.job,"已停止");return;
            }
            if(op=="forget"){
                CancelJob("listen");CancelJob("translate");
                string file=CacheName(id,t,"lrc");
                if(File.Exists(file))File.Delete(file);
                var d=Path.Combine(storage,"Generated");
                if(Directory.Exists(d))
                    foreach(string fileName in Directory.GetFiles(d,id+".*.zh.json"))File.Delete(fileName);
                Report(id,op,"已清除本曲的机器结果");PublishWords(id,t);return;
            }
            if(op!="cover" && op!="listen" && op!="translate" && op!="lookup")return;
            if(jobs.ContainsKey(op))return;
            if(op=="cover" || op=="lookup"){
                if(!OnlineLyrics.ValidTerms(t.title,t.artist,t.album)){
                    Report(id,op,"缺少可用的歌名或歌手，请检查文件标签");return;
                }
                if(op=="cover" && (HasLocalCover(id,t)||jackets.ContainsKey(id)))return;
                if(op=="lookup" && (!q.manual || (SourceIdentity.Agent==null && SourceIdentity.ShareKey==null))){
                    Report(id,op,"此版本尚未启用在线歌词来源");return;
                }
                if(!q.manual && !attempted.Add(op+id))return;
            }
            var cts=new CancellationTokenSource();
            var ct=cts.Token;
            jobs[op]=cts;
            try {
                if(op=="cover"){
                    Report(id,op,"正在核对封面来源与许可…",true);
                    string singer=!String.IsNullOrWhiteSpace(t.album) && !String.IsNullOrWhiteSpace(t.albumArtist) && !String.Equals(t.albumArtist,"Various Artists",StringComparison.OrdinalIgnoreCase) ? t.albumArtist : t.artist;
                    if(!OnlineLyrics.ValidTerms(t.title,singer,t.album))singer=t.artist;
                    var jacket=await CoverSources.FindAsync(t.title,singer,t.album,ct);
                    ct.ThrowIfCancellationRequested();
                    if(jacket==null || ImageType(jacket.bytes)==null){ Report(id,op,"没有找到许可和版本都匹配的封面");return; }
                    if(HasLocalCover(id,t)){Report(id,op,"已保留本地封面");return;}
                    Remember(id,jacket);CoverStatus(id,t);
                    Send(new {kind="art",id,ok=true});
                    Report(id,op,"已匹配 · "+jacket.source);
                } else if(op=="lookup"){
                    CancelJob("listen");CancelJob("translate");
                    Report(id,op,"正在匹配歌曲版本…",true);
                    var result=await OnlineLyrics.Get(t,ct);
                    ct.ThrowIfCancellationRequested();
                    if(result==null){Report(id,op,"没有匹配到唯一版本，可使用本机听写");return;}
                    usingWebText=true;
                    Send(new {kind="words",id,ok=true,text=result.text,translation=result.translation,
                        source=result.source,credit=result.credit,url=result.url,online=true});
                    Report(id,op,"已匹配 · "+result.source);
                } else if(op=="listen"){
                    if(!LocalVoice.Available){Report(id,op,"当前设备未安装或不支持听写组件");return;}
                    if(t.seconds>900){Report(id,op,"本机听写仅处理 15 分钟以内的音频");return;}
                    if(!String.IsNullOrWhiteSpace(LocalLyrics(id,t).original)){Report(id,op,"已保留现有歌词");PublishWords(id,t);return;}
                    Report(id,op,"正在本机听写，切歌将停止…",true);
                    var body=await LocalVoice.RecognizeAsync(t.path,ct);
                    ct.ThrowIfCancellationRequested();
                    if(String.IsNullOrWhiteSpace(body)){Report(id,op,"未听出清晰人声");return;}
                    if(String.IsNullOrWhiteSpace(LocalLyrics(id,t).original))
                        CacheText(CacheName(id,t,"lrc"),body);
                    Report(id,op,"机器听写完成 · 可能有误");
                    PublishWords(id,t);
                } else {
                    if(usingWebText || !LocalTranslation.Available || q.lines==null || q.lines.Length==0 || q.lines.Length>1500)return;
                    if(q.lines.Any(l=>l==null || l.Length>512))return;
                    var path=CacheName(id,t,Token(json.Serialize(q.lines))+".zh.json");
                    string[] translated=null;
                    try{var saved=SafeRead(path); if(saved.Length>0)translated=json.Deserialize<string[]>(saved);}catch{}
                    if(translated==null || translated.Length!=q.lines.Length){
                        Report(id,op,"正在本机英译中…",true);
                        translated=await LocalTranslation.TranslateAsync(q.lines,ct);
                        ct.ThrowIfCancellationRequested();
                        if(translated==null || !translated.Any(x=>!String.IsNullOrWhiteSpace(x))){
                            Report(id,op,"未生成有效译文");return;
                        }
                        CacheText(path,json.Serialize(translated));
                    }
                    Send(new{kind="localChinese",id,revision=q.revision,lines=translated});
                    Report(id,op,"本机英译中完成 · 仅供参考");
                }
            }catch(Exception e){
                if(!ct.IsCancellationRequested && !quitting){
                    var note=op=="cover" || op=="lookup" ?
                        (e is InvalidOperationException && e.Message.Length<60 && e.Message.Contains("限")?e.Message:"服务暂时不可用，请稍后再试") :
                        op=="listen"?"听写未成功，请检查格式或重新安装组件":"翻译未成功，请检查本地组件";
                    Report(id,op,note);
                }
            }finally{
                if(!ct.IsCancellationRequested)jobs.Remove(op);
                cts.Dispose();
            }
        }
    }
}
