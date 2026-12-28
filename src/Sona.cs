using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shell;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Dialogs = System.Windows.Forms;
using System.Reflection;
[assembly: AssemblyTitle("Sona Music")]
[assembly: AssemblyProduct("Sona Music")]
[assembly: AssemblyDescription("Sona Music · 本地音乐播放器")]
[assembly: AssemblyFileVersion("1.0.0.4")]
[assembly: AssemblyInformationalVersion("1.0.0-beta.2.2")]
[assembly: AssemblyVersion("1.0.0.0")]

namespace Sona {
    public sealed class Track {
        public string id, title, artist, album, path, format;
        public int rate, bits, hz;
        public string lyric;
        public double seconds;
        public long modified;
        public bool embedded,tagTitle,tagArtist;
        public string artFile,wordFile,translationFile,sharedArtTrack,albumArtist;
        public static Track Read(string file) {
            var info = new FileInfo(file);
            string name = Path.GetFileNameWithoutExtension(file);
            int split = -1, depth = 0;
            for (int i=0;i<name.Length;i++) {
                if (name[i]=='(' || name[i]=='（') depth++;
                if (name[i]==')' || name[i]=='）') depth=Math.Max(0,depth-1);
                if (name[i]=='-' && depth==0 && i>0) { split=i; break; }
            }
            var t = new Track {
                id = new Uri(file).AbsoluteUri, path=file,
                title = System.Text.RegularExpressions.Regex.Replace((split>0 ? name.Substring(0,split) : name).Trim(), @"(?<=\S)_(?=[^_\s])", " / ").TrimEnd('_'),
                artist = split>0 ? name.Substring(split+1).Trim(' ', '_').Replace("_"," / ") : "",
                album = "", modified=info.LastWriteTimeUtc.Ticks / 10000,
                format = info.Extension.TrimStart('.').ToUpperInvariant()
            };
            try {
                using (var tagFile=TagLib.File.Create(file)) {
                    var tag=tagFile.Tag;
                    t.tagTitle=!String.IsNullOrWhiteSpace(tag.Title);
                    t.tagArtist=!String.IsNullOrWhiteSpace(tag.JoinedPerformers);
                    t.albumArtist=tag.FirstAlbumArtist??"";
                    if(t.tagTitle)t.title=tag.Title.Trim();
                    if (!String.IsNullOrWhiteSpace(tag.JoinedPerformers)) t.artist=String.Join(" / ", tag.Performers);
                    t.album=tag.Album ?? "";
                    t.seconds=tagFile.Properties.Duration.TotalSeconds;
                    t.rate=tagFile.Properties.AudioBitrate;
                    t.bits=tagFile.Properties.BitsPerSample;
                    t.hz=tagFile.Properties.AudioSampleRate;
                    t.lyric=tag.Lyrics;
                    t.embedded=tag.Pictures.Length>0;
                }
            } catch (Exception e) { System.Diagnostics.Debug.WriteLine(e.Message); }
            if (String.IsNullOrWhiteSpace(t.artist)) t.artist="未知歌手";
            return t;
        }
    }
    sealed class AudioSlice : Stream {
        readonly FileStream source;
        readonly long start;
        readonly long size;
        public AudioSlice(FileStream file,long first,long length) {
            source=file;
            start=first;
            size=length;
            source.Position=first;
        }
        public override bool CanRead { get {return true;} }
        public override bool CanSeek { get {return true;} }
        public override bool CanWrite { get {return false;} }
        public override long Length { get {return size;} }
        public override long Position {
            get {return source.Position-start;}
            set {if(value<0)throw new IOException();source.Position=start+value;}
        }
        public override int Read(byte[] buffer,int offset,int count) {
            int remaining=(int)Math.Min(count,Math.Max(0,size-Position));
            return source.Read(buffer,offset,remaining);
        }
        public override long Seek(long offset,SeekOrigin origin) {
            long basis=origin==SeekOrigin.Begin?0:origin==SeekOrigin.Current?Position:size;
            Position=basis+offset;
            return Position;
        }
        protected override void Dispose(bool disposing) {
            if(disposing)source.Dispose();
            base.Dispose(disposing);
        }
        public override void Flush() {}
        public override void SetLength(long length){throw new NotSupportedException();}
        public override void Write(byte[] b,int offset,int count){throw new NotSupportedException();}
    }

    public sealed partial class PlayerWindow : Window {
        const string Origin="https://sona.example";
        static readonly string Root=AppDomain.CurrentDomain.BaseDirectory;
        static readonly HashSet<string> Formats=new HashSet<string>(StringComparer.OrdinalIgnoreCase){
            ".mp3",".flac",".wav",".aac",".ogg",".m4a",".opus",".oga",".weba",".webm",".ape",".wma",".aif",".aiff",".aifc",".alac",".wv",".tta",".mp2",".mpc",".ac3",".dts",".m4b",".dsf",".dff"
        };
        readonly WebView2 view=new WebView2();
        readonly JavaScriptSerializer json=new JavaScriptSerializer { MaxJsonLength=64*1024*1024 };
        readonly string storage;
        readonly string settings;
        readonly List<string> folders=new List<string>();
        readonly List<string> extraFiles=new List<string>();
        readonly Dictionary<string,Track> tracks=new Dictionary<string,Track>(StringComparer.Ordinal);
        CoreWebView2 core;
        bool compact;
        WindowBounds fullBounds,miniBounds,lastFrame;
        Rect restoreRect;
        bool wasMax,modeChanging,modeTarget,frameQueued;
        int modeToken,modeProgress,nextProgress;
        const double MiniMinWidth=268,MiniMinHeight=336;
        double miniAspect=366.0/738,miniScale=.92,sourceHeight;
        readonly System.Windows.Threading.DispatcherTimer modeGuard=new System.Windows.Threading.DispatcherTimer();
        bool loading;
        string requested;
        [DllImport("user32.dll")] static extern bool ReleaseCapture();
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h,int msg,IntPtr w,IntPtr l);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int command);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd,int attribute,ref int value,int size);

        internal static string UserStorageRoot {
            get {
                var parent=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                var current=Path.Combine(parent,"SonaMusic");
                var legacy=Path.Combine(parent,"SonaOpen");
                return !Directory.Exists(Path.Combine(current,"Data")) && Directory.Exists(Path.Combine(legacy,"Data")) ? legacy : current;
            }
        }
        [STAThread]
        public static void Main(string[] args) {
            bool first;
            using(var mutex=new Mutex(true,@"Local\SonaOpen.Player.7617DBFC",out first)) {
                // Reuse an existing profile in place, including its WebView and local file mappings.
                var data=Path.Combine(UserStorageRoot,"Data");
                if(!first) {
                    EventWaitHandle raise;
                    if(EventWaitHandle.TryOpenExisting(ActivateEvent,out raise)){
                        using(raise)raise.Set();
                        return;
                    }
                    var me=System.Diagnostics.Process.GetCurrentProcess();
                    var other=System.Diagnostics.Process.GetProcessesByName(me.ProcessName).FirstOrDefault(p=>p.Id!=me.Id && p.MainWindowHandle!=IntPtr.Zero);
                    if(other!=null) {
                        IntPtr h=other.MainWindowHandle;
                        if(IsIconic(h)) ShowWindow(h,9);
                        SetForegroundWindow(h);
                    }
                    return;
                }
                try {
                    Directory.CreateDirectory(data);
                    var app=new Application();
                    app.Run(new PlayerWindow(data,args));
                } catch(Exception e) { MessageBox.Show(e.Message,"Sona Music"); }
            }
        }
        public PlayerWindow(string data,string[] args) {
            storage=data;
            settings=Path.Combine(data,"library.json");
            Title="Sona Music";
            Background=new SolidColorBrush(Color.FromRgb(248,249,247));
            MinWidth=795; MinHeight=545;
            Width=Math.Min(1090,SystemParameters.WorkArea.Width*0.91);
            Height=Math.Min(738,SystemParameters.WorkArea.Height*0.90);
            WindowStartupLocation=WindowStartupLocation.CenterScreen;
            WindowChrome.SetWindowChrome(this,new WindowChrome {
                CaptionHeight=0, GlassFrameThickness=new Thickness(1),
                ResizeBorderThickness=new Thickness(6), CornerRadius=new CornerRadius(0),
                UseAeroCaptionButtons=false
            });
            UseLayoutRounding=true;
            SnapsToDevicePixels=true;
            Content=view;
            view.DefaultBackgroundColor=System.Drawing.Color.Transparent;
            view.AllowExternalDrop=false;
            SourceInitialized+=delegate {
                InitDesktop();
                windowSource.AddHook(SizeMiniWindow);
                int corners=2;
                DwmSetWindowAttribute(new WindowInteropHelper(this).Handle,33,ref corners,4);
            };
            InitDiscovery();LoadLibrary();
            foreach(string arg in args) {
                if(File.Exists(arg) && Formats.Contains(Path.GetExtension(arg))) {
                    string full=Path.GetFullPath(arg);
                    if(requested==null) requested=full;
                    if(!extraFiles.Contains(full,StringComparer.OrdinalIgnoreCase)) extraFiles.Add(full);
                }
            }
            modeGuard.Interval=TimeSpan.FromMilliseconds(1500);
            modeGuard.Tick+=delegate {FinishMode();};
            Loaded+=Start;
            StateChanged+=delegate { if(core!=null) Send(new {kind="state",max=WindowState==WindowState.Maximized}); };
            Closed+=delegate {modeGuard.Stop();modeChanging=false;core=null;view.Dispose();};
        }
        async void Start(object sender,RoutedEventArgs args) {
            try {
                var opts=new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required --disable-lcd-text");
                var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(storage,"WebView"),opts);
                await view.EnsureCoreWebView2Async(env);
                core=view.CoreWebView2;
                view.ZoomFactor=1.0;
                core.Settings.AreDefaultContextMenusEnabled=false;
                core.Settings.AreDevToolsEnabled=false;
                core.Settings.IsStatusBarEnabled=false;
                core.Settings.IsZoomControlEnabled=false;
                core.Settings.IsPinchZoomEnabled=false;
                core.Settings.AreBrowserAcceleratorKeysEnabled=false;
                // The page routes blank-space drags explicitly. No per-layout drag-region IPC.
                core.Settings.IsNonClientRegionSupportEnabled=false;
                core.Settings.AreHostObjectsAllowed=false;
                core.Settings.IsPasswordAutosaveEnabled=false;
                core.Settings.IsGeneralAutofillEnabled=false;
                core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
                core.WebResourceRequested+=ProvideFile;
                core.WebMessageReceived+=Command;
                core.NewWindowRequested+=(s,e)=>e.Handled=true;
                core.NavigationStarting+=(s,e)=>{e.Cancel=e.Uri!=Origin+"/index.html";if(!e.Cancel)lastGesture=0;};
                core.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
                if(File.Exists(Path.Combine(Root,"NAudio.Wasapi.dll")) && File.Exists(Path.Combine(Root,"NAudio.Core.dll"))){
                    InitializeAudio();
                    await core.AddScriptToExecuteOnDocumentCreatedAsync("window.sonaNative=true;");
                }
                await RestorePreferences();
                await core.AddScriptToExecuteOnDocumentCreatedAsync(CalendarScript());
                core.Navigate(Origin+"/index.html");
            } catch(Exception e) {
                if (!IsVisible) return;
                MessageBox.Show(this,"界面加载失败。\n"+e.Message,"Sona Music");
                Close();
            }
        }
        void Send(object message) {
            if(core!=null)core.PostWebMessageAsJson(json.Serialize(message));
        }
        void LoadLibrary() {
            if(File.Exists(settings)) {
                try {
                    var conf=json.Deserialize<Dictionary<string,string[]>>(File.ReadAllText(settings));
                    folders.AddRange(conf["folders"]);
                    extraFiles.AddRange(conf["files"]);
                    return;
                } catch(Exception) {folders.Clear();extraFiles.Clear();}
            }
            // Start empty. Only index folders explicitly chosen in this profile.
        }
        void SaveLibrary() {
            var temp=settings+".tmp";
            File.WriteAllText(temp,json.Serialize(new {folders=folders.ToArray(),files=extraFiles.ToArray()}));
            if (File.Exists(settings)) File.Replace(temp,settings,null);
            else File.Move(temp,settings);
        }
        static IEnumerable<string> Search(string directory) {
            var pending=new Stack<string>();
            pending.Push(directory);
            while(pending.Count>0) {
                string dir=pending.Pop();
                string[] files;
                try {
                    files=Directory.GetFiles(dir);
                    foreach(var sub in new DirectoryInfo(dir).EnumerateDirectories()) {
                        if((sub.Attributes & (FileAttributes.ReparsePoint|FileAttributes.System|FileAttributes.Hidden))==0)
                            pending.Push(sub.FullName);
                    }
                } catch(UnauthorizedAccessException) {continue;} catch(IOException){continue;}
                foreach(string path in files) if(Formats.Contains(Path.GetExtension(path))) yield return path;
            }
        }
        async Task Scan() {
            if(loading)return;
            loading=true;
            StopDiscovery();
            ShowCapabilities();
            Send(new {kind="busy"});
            try {
                string[] dirs=folders.ToArray(), singles=extraFiles.ToArray();
                var library=await Task.Run(()=> {
                    var result=new List<Track>();
                    var all=dirs.SelectMany(Search).Concat(singles).Distinct(StringComparer.OrdinalIgnoreCase);
                    foreach(string file in all) {
                        if(!File.Exists(file) || !Formats.Contains(Path.GetExtension(file))) continue;
                        try {
                            var item=Track.Read(file);
                            if(item.seconds<=0 || item.format=="MP3" || item.format=="AAC")NativePlayer.ReadDuration(Path.Combine(Root,"ffmpeg.exe"),item);
                            result.Add(item);
                        }
                        catch(IOException){}catch(UnauthorizedAccessException){}
                    }
                    Sidecars.Match(result,extrasPath);
                    return result;
                });
                if(core==null)return;
                tracks.Clear();
                for(int i=0;i<library.Count;i++) tracks[Token(library[i].id)]=library[i];
                Send(new {
                    kind="library", folders=dirs, extraCount=singles.Length,
                    songs=library.Select(t=>new {id=Token(t.id),t.title,t.artist,t.album,t.format,t.rate,t.bits,t.hz,t.seconds,t.modified,embedded=HasLocalCover(Token(t.id),t) || jackets.ContainsKey(Token(t.id)),
                        hasWords=t.wordFile!=null || !String.IsNullOrWhiteSpace(t.lyric) ||
                        File.Exists(Path.Combine(Assets,Token(t.id)+".lyrics.json")) || File.Exists(CacheName(Token(t.id),t,"lrc")),
                        tagged=t.tagTitle && t.tagArtist}),
                    open=requested==null?null:Token(new Uri(requested).AbsoluteUri)
                });
                requested=null;
            } finally {loading=false;}
        }
        static string Token(string uri) {
            using(var hash=System.Security.Cryptography.SHA256.Create()) {
                var bytes=hash.ComputeHash(Encoding.UTF8.GetBytes(uri.ToUpperInvariant()));
                return BitConverter.ToString(bytes,0,12).Replace("-","");
            }
        }
        void ProvideFile(object sender,CoreWebView2WebResourceRequestedEventArgs e) {
            var uri=new Uri(e.Request.Uri);
            if(uri.Scheme=="data" || uri.Scheme=="blob")return;
            if(!String.Equals(uri.GetLeftPart(UriPartial.Authority),Origin,StringComparison.OrdinalIgnoreCase)){
                e.Response=core.Environment.CreateWebResourceResponse(null,403,"Local only","");return;
            }
            string asset=uri.AbsolutePath.TrimStart('/');
            string type=null;
            if(asset=="index.html")type="text/html; charset=utf-8";
            else if(asset=="app.js" || asset=="discover.js" || asset=="studio.js" || asset=="layout.js" || asset=="meter.js" || asset=="collection.js" || asset=="playlists.js" || asset=="lyrics.js" || asset=="transport.js")type="text/javascript; charset=utf-8";
            else if(asset=="style.css" || asset=="discover.css" || asset=="studio.css" || asset=="layout.css" || asset=="collection.css" || asset=="playlists.css" || asset=="lyrics.css")type="text/css; charset=utf-8";
            if(type!=null) {
                var local=Path.Combine(Root,"web",asset);
                if(!File.Exists(local)) {
                    e.Response=core.Environment.CreateWebResourceResponse(null,404,"Not found","");
                } else {
                    var bytes=File.ReadAllBytes(local);
                    e.Response=core.Environment.CreateWebResourceResponse(new MemoryStream(bytes),200,"OK","Content-Type: "+type+"\r\nContent-Length: "+bytes.Length);
                }
                return;
            }
            Track t;
            if(uri.Segments.Length!=3 || (uri.Segments[1]!="audio/" && uri.Segments[1]!="cover/") || !tracks.TryGetValue(uri.Segments[2],out t) || !File.Exists(t.path)) {
                e.Response=core.Environment.CreateWebResourceResponse(null,404,"Not found","");return;
            }
            try {
                if(uri.Segments[1]=="cover/") {
                    string localArt=LocalArt(uri.Segments[2],t);
                    if(localArt!=null && new FileInfo(localArt).Length<=10000000){
                        var bytes=File.ReadAllBytes(localArt);
                        var mimeType=ImageType(bytes);
                        if(mimeType!=null){
                            e.Response=core.Environment.CreateWebResourceResponse(new MemoryStream(bytes),200,"OK","Content-Type: "+mimeType+"\r\nCache-Control: no-store");
                            return;
                        }
                    }
                    CoverHit jacket;
                    if(!HasLocalCover(uri.Segments[2],t) && jackets.TryGetValue(uri.Segments[2],out jacket)){
                        e.Response=core.Environment.CreateWebResourceResponse(new MemoryStream(jacket.bytes),200,"OK","Content-Type: "+ImageType(jacket.bytes)+"\r\nCache-Control: no-store");
                        return;
                    }
                    using(var media=TagLib.File.Create(t.sharedArtTrack??t.path)) {
                        var image=media.Tag.Pictures.FirstOrDefault();
                        if(image!=null && image.Data.Count<=10000000) {
                            var coverType=ImageType(image.Data.Data); if(coverType==null)throw new InvalidDataException();
                            e.Response=core.Environment.CreateWebResourceResponse(new MemoryStream(image.Data.Data),200,"OK","Content-Type: "+coverType+"\r\nCache-Control: no-store");
                            return;
                        }
                    }
                    e.Response=core.Environment.CreateWebResourceResponse(null,404,"Not found","");return;
                }
                var total=new FileInfo(t.path).Length;
                long first=0,last=total-1;
                bool partial=e.Request.Headers.Contains("Range");
                if(partial) {
                    string range=e.Request.Headers.GetHeader("Range");
                    var parts=range.Replace("bytes=","").Split('-');
                    if(parts.Length!=2 || !long.TryParse(parts[0],out first) ||
                       (parts[1]!="" && !long.TryParse(parts[1],out last)) || first<0 || first>=total || first>last) {
                        e.Response=core.Environment.CreateWebResourceResponse(null,416,"Invalid range","Content-Range: bytes */"+total);return;
                    }
                    last=Math.Min(last,total-1);
                }
                string mime="audio/"+t.format.ToLowerInvariant();
                if(t.format=="M4A")mime="audio/mp4";
                if(t.format=="MP3")mime="audio/mpeg";
                if(t.format=="OPUS" || t.format=="OGA")mime="audio/ogg";
                if(t.format=="WEBA")mime="audio/webm";
                string headers="Content-Type: "+mime+"\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nContent-Length: "+(last-first+1);
                if(partial)headers+="\r\nContent-Range: bytes "+first+"-"+last+"/"+total;
                // Give WebView a seekable stream whose offset zero is the requested byte.
                var file=new FileStream(t.path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete);
                var segment=new AudioSlice(file,first,last-first+1);
                e.Response=core.Environment.CreateWebResourceResponse(segment,partial?206:200,partial?"Partial Content":"OK",headers);
            } catch(Exception) { e.Response=core.Environment.CreateWebResourceResponse(null,500,"Read error",""); }
        }
        [StructLayout(LayoutKind.Sequential)]
        struct WindowBounds { public int left,top,right,bottom; }
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out WindowBounds rect);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int w,int h,uint flags);
        int lastGesture;
        void WindowGesture(string message) {
            string[] fields=message.Split(':');
            int token,hit,x,y;
            if(fields.Length!=5 || !Int32.TryParse(fields[1],out token) || token<=lastGesture ||
               !Int32.TryParse(fields[2],out hit) || (hit!=2 && (hit<10 || hit>17)) ||
               !Int32.TryParse(fields[3],out x) || !Int32.TryParse(fields[4],out y))return;

            // Exit the WebView2 callback before entering the Windows move/size loop.
            Dispatcher.BeginInvoke(new Action(delegate {
                if(quitting || !IsVisible || !IsActive || windowSource==null || windowSource.IsDisposed)return;
                if(modeChanging || token<=lastGesture || (hit!=2 && WindowState!=WindowState.Normal))return;
                if(fields[0]=="drop"){
                    // The bridge may receive the entire gesture after button-up.
                    // In this case apply the final displacement once, in logical pixels.
                    lastGesture=token;
                    var scale=windowSource.CompositionTarget.TransformToDevice;
                    ApplyDragDelta(hit,(int)Math.Round(x*scale.M11),(int)Math.Round(y*scale.M22));
                    return;
                }
                int button=Dialogs.SystemInformation.MouseButtonsSwapped?2:1;
                if(GetAsyncKeyState(button)>=0)return;
                lastGesture=token;
                // The cursor can travel before the bridge reaches the UI thread.
                // Align the grabbed point with it before handing control to Windows.
                var origin=view.PointToScreen(new Point(x,y));
                var p=Dialogs.Cursor.Position;
                ApplyDragDelta(hit,p.X-(int)Math.Round(origin.X),p.Y-(int)Math.Round(origin.Y));
                if(GetAsyncKeyState(button)>=0)return;
                int coords=(p.X & 0xffff) | (p.Y << 16);
                ReleaseCapture();
                SendMessage(windowSource.Handle,0x00A1,new IntPtr(hit),new IntPtr(coords));
            }));
        }
        void ApplyDragDelta(int hit,int dx,int dy) {
            if((dx==0 && dy==0) || WindowState!=WindowState.Normal)return;
            WindowBounds r;
            if(!GetWindowRect(windowSource.Handle,out r))return;
            if(hit==2) {
                SetWindowPos(windowSource.Handle,IntPtr.Zero,r.left+dx,r.top+dy,0,0,0x15);
                return;
            }
            var scale=windowSource.CompositionTarget.TransformToDevice;
            int minW=(int)Math.Ceiling(MinWidth*scale.M11),minH=(int)Math.Ceiling(MinHeight*scale.M22);
            if(hit==10 || hit==13 || hit==16)r.left=Math.Min(r.right-minW,r.left+dx);
            if(hit==11 || hit==14 || hit==17)r.right=Math.Max(r.left+minW,r.right+dx);
            if(hit>=12 && hit<=14)r.top=Math.Min(r.bottom-minH,r.top+dy);
            if(hit>=15 && hit<=17)r.bottom=Math.Max(r.top+minH,r.bottom+dy);
            if(compact && !modeChanging)FitMini(ref r,hit-9);
            // Move and resize atomically to keep the opposite corner fixed.
            SetWindowPos(windowSource.Handle,IntPtr.Zero,r.left,r.top,r.right-r.left,r.bottom-r.top,0x14);
        }
        async void Command(object sender,CoreWebView2WebMessageReceivedEventArgs e) {
            if(e.Source!=Origin+"/index.html")return;
            string cmd=e.TryGetWebMessageAsString();
            try {
                if(cmd.StartsWith("discover:")){await DiscoveryCommand(cmd.Substring(9));return;}
                if(cmd.StartsWith("prefs:")){MirrorPreferences(cmd.Substring(6));return;}
                if(cmd.StartsWith("pcm:")){AudioCommand(cmd.Substring(4));return;}
                if(DesktopCommand(cmd))return;
                if(cmd.StartsWith("art:") || cmd.StartsWith("words:")) {FindMedia(cmd);return;}
                if(cmd=="about" || cmd=="license:lgpl" || cmd=="license:source") {
                    // Only allow predefined local resources.
                    var docs=Path.Combine(Root,"licenses");
                    if(!Directory.Exists(docs))throw new DirectoryNotFoundException("找不到第三方许可目录，请检查安装文件。");
                    if(cmd=="about") {
                        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(docs){UseShellExecute=true});
                    } else {
                        var file=Path.Combine(docs,cmd=="license:lgpl"?"TagLibSharp-LGPL-2.1.txt":"TagLibSharp-2.3.0-source.zip");
                        if(!File.Exists(file))throw new FileNotFoundException("找不到相应的许可或源码文件，请检查安装文件。");
                        if(cmd=="license:lgpl"){
                            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(file){UseShellExecute=true});
                        }else{
                            var explorer=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe");
                            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(explorer,"/select,\""+file+"\""){UseShellExecute=false});
                        }
                    }
                    return;
                }
                if(cmd=="close") {Close();return;}
                if(cmd=="min") {FinishMode();WindowState=WindowState.Minimized;return;}
                if(cmd=="max") {if(!compact && !modeChanging) WindowState=WindowState==WindowState.Maximized?WindowState.Normal:WindowState.Maximized;return;}
                if(cmd=="compact" || cmd.StartsWith("compact:")) {
                    var fields=cmd.Split(':');
                    double aspect=0;
                    int paneWidth,paneHeight;
                    if(fields.Length==3 && Int32.TryParse(fields[1],out paneWidth) &&
                       Int32.TryParse(fields[2],out paneHeight) && paneWidth>0 && paneHeight>0)
                        aspect=(double)paneWidth/paneHeight;
                    await Dispatcher.InvokeAsync(()=>SwitchSize(aspect));return;
                }
                if(cmd.StartsWith("modeFrame:")) {QueueModeFrame(cmd);return;}
                if(cmd.StartsWith("drag:") || cmd.StartsWith("drop:")){WindowGesture(cmd);return;}
                if(cmd.StartsWith("title:")) {
                    Title=cmd=="title:Sona Music"?"Sona Music":cmd.Substring(6)+"  ·  Sona Music";
                    tray.Text=Title.Substring(0,Math.Min(Title.Length,62));
                    return;
                }
                if(loading)return;
                if(cmd=="scan"){await Scan();return;}
                if(cmd=="folder") {
                    using(var dialog=new Dialogs.FolderBrowserDialog { Description="添加音乐文件夹",ShowNewFolderButton=false,SelectedPath=folders.FirstOrDefault()??"" }) {
                        if(dialog.ShowDialog()!=Dialogs.DialogResult.OK)return;
                        if(!folders.Contains(dialog.SelectedPath,StringComparer.OrdinalIgnoreCase))folders.Add(dialog.SelectedPath);
                    }
                } else if(cmd=="files") {
                    var dialog=new Microsoft.Win32.OpenFileDialog {Title="添加本地音乐",InitialDirectory=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),Multiselect=true,Filter="音频文件|*.mp3;*.flac;*.wav;*.aac;*.ogg;*.m4a;*.opus;*.oga;*.weba;*.webm;*.ape;*.wma;*.aif;*.aiff;*.aifc;*.alac;*.wv;*.tta;*.mp2;*.mpc;*.ac3;*.dts;*.m4b;*.dsf;*.dff"};
                    if(dialog.ShowDialog(this)!=true)return;
                    foreach(string name in dialog.FileNames) if(!extraFiles.Contains(name,StringComparer.OrdinalIgnoreCase))extraFiles.Add(name);
                    requested=dialog.FileNames[0];
                } else if(cmd.StartsWith("remove:")) {
                    int i;
                    if(!Int32.TryParse(cmd.Substring(7),out i) || i<0 || i>=folders.Count)return;
                    folders.RemoveAt(i);
                } else if(cmd=="clearExtras") { extraFiles.Clear(); }
                else return;
                SaveLibrary();
                await Scan();
            } catch(Exception x) { Send(new {kind="error",message=x.Message}); }
        }
        // Geometry is stored in device pixels. One SetWindowPos per frame keeps
        // the moving origin and the opposite corner in the same desktop update.
        static int MixPixel(int a,int b,double p){return a+(int)Math.Round((b-a)*p);}
        void PlaceMode(WindowBounds bounds) {
            if(lastFrame.left==bounds.left && lastFrame.top==bounds.top &&
               lastFrame.right==bounds.right && lastFrame.bottom==bounds.bottom)return;
            if(SetWindowPos(windowSource.Handle,IntPtr.Zero,bounds.left,bounds.top,
                bounds.right-bounds.left,bounds.bottom-bounds.top,0x14))lastFrame=bounds;
        }
        // Mini mode follows the measured left pane, including native border
        // drags and the WebView fast-release fallback. WMSZ codes run from
        // left (1) to bottom-right (8) in the same order as HTLEFT..HTBOTTOMRIGHT.
        void FitMini(ref WindowBounds bounds,int edge) {
            var scale=windowSource.CompositionTarget.TransformToDevice;
            var work=Dialogs.Screen.FromHandle(windowSource.Handle).WorkingArea;
            int minW=(int)Math.Ceiling(MiniMinWidth*scale.M11);
            int minH=(int)Math.Ceiling(MiniMinHeight*scale.M22);
            int maxW=Math.Max(minW,work.Width),maxH=Math.Max(minH,work.Height);
            // A collapsed or panoramic source may have no exact fit at the
            // usable minimum. Choose the closest ratio inside the work area.
            double ratio=Math.Max((double)minW/maxH,
                         Math.Min((double)maxW/minH,miniAspect*scale.M11/scale.M22));
            double w=bounds.right-bounds.left,h=bounds.bottom-bounds.top;
            if(edge==1 || edge==2)h=w/ratio;
            else if(edge!=0 && edge!=3 && edge!=6)
                h=(w*ratio+h)/(1+ratio*ratio);
            h=Math.Max(Math.Max(minH,minW/ratio),Math.Min(h,Math.Min(maxH,maxW/ratio)));
            int height=(int)Math.Round(h),width=(int)Math.Round(h*ratio);
            if(edge==1 || edge==4 || edge==7)bounds.left=bounds.right-width;
            else bounds.right=bounds.left+width;
            if(edge>=3 && edge<=5)bounds.top=bounds.bottom-height;
            else bounds.bottom=bounds.top+height;
        }
        IntPtr SizeMiniWindow(IntPtr hwnd,int message,IntPtr wParam,IntPtr lParam,ref bool handled) {
            const int WM_SIZING=0x0214;
            if(message!=WM_SIZING || !compact || modeChanging || lParam==IntPtr.Zero)return IntPtr.Zero;
            var bounds=(WindowBounds)Marshal.PtrToStructure(lParam,typeof(WindowBounds));
            FitMini(ref bounds,wParam.ToInt32());
            Marshal.StructureToPtr(bounds,lParam,false);
            handled=true;
            return new IntPtr(1);
        }
        void SwitchSize(double aspect) {
            if(quitting || !IsVisible || core==null || WindowState==WindowState.Minimized)return;
            var scale=windowSource.CompositionTarget.TransformToDevice;
            if(!modeChanging){
                WindowBounds current;
                if(!GetWindowRect(windowSource.Handle,out current))return;
                lastFrame=current;
                if(!compact) {
                    wasMax=WindowState==WindowState.Maximized;
                    restoreRect=RestoreBounds;
                    fullBounds=current;
                    if(wasMax) {
                        WindowState=WindowState.Normal;
                        lastFrame=new WindowBounds();
                        PlaceMode(current);
                    }
                    var work=Dialogs.Screen.FromHandle(windowSource.Handle).WorkingArea;
                    if(aspect>0)miniAspect=aspect;
                    sourceHeight=(current.bottom-current.top)/scale.M22;
                    double targetHeight=sourceHeight*miniScale;
                    var target=new WindowBounds{bottom=(int)Math.Round(targetHeight*scale.M22)};
                    FitMini(ref target,0);
                    int w=target.right,h=target.bottom;
                    int x=(current.left+current.right-w)/2, y=(current.top+current.bottom-h)/2;
                    var center=Dialogs.Screen.FromHandle(windowSource.Handle);
                    if(center.Bounds.IntersectsWith(new System.Drawing.Rectangle(current.left,current.top,current.right-current.left,current.bottom-current.top))){
                        x=Math.Max(work.Left,Math.Min(x,work.Right-w));
                        y=Math.Max(work.Top,Math.Min(y,work.Bottom-h));
                    }
                    miniBounds=new WindowBounds{left=x,top=y,right=x+w,bottom=y+h};
                    modeProgress=0;
                } else {
                    int priorHeight=miniBounds.bottom-miniBounds.top;
                    miniBounds=current;
                    if(WindowState!=WindowState.Maximized) {
                        // Only a manual resize replaces the preferred relative size.
                        if(sourceHeight>0 && Math.Abs(current.bottom-current.top-priorHeight)>1)
                            miniScale=ActualHeight/sourceHeight;
                    } else {
                        WindowState=WindowState.Normal;
                        lastFrame=new WindowBounds();
                        PlaceMode(current);
                    }
                    modeProgress=100000;
                }
                MinWidth=MiniMinWidth; MinHeight=MiniMinHeight;
                modeTarget=!compact;
                modeChanging=true;
            }else modeTarget=!modeTarget; // Reverse from the currently visible frame.
            modeGuard.Stop();modeGuard.Start();
            nextProgress=modeProgress;
            Send(new {kind="modePlan",token=++modeToken,mini=modeTarget,start=modeProgress,
                fullW=(fullBounds.right-fullBounds.left)/scale.M11,fullH=(fullBounds.bottom-fullBounds.top)/scale.M22,
                miniW=(miniBounds.right-miniBounds.left)/scale.M11,miniH=(miniBounds.bottom-miniBounds.top)/scale.M22});
        }
        void QueueModeFrame(string message) {
            if(!modeChanging)return;
            int serial,value;
            var fields=message.Split(':');
            if(fields.Length!=3 || !Int32.TryParse(fields[1],out serial) || serial!=modeToken ||
               !Int32.TryParse(fields[2],out value) || value<0 || value>100000)return;
            nextProgress=value;
            if(frameQueued)return;
            frameQueued=true;
            Dispatcher.BeginInvoke(System.Windows.Threading.DispatcherPriority.Render,new Action(delegate {
                frameQueued=false;
                if(!modeChanging || quitting)return;
                modeProgress=nextProgress;
                if(modeProgress==(modeTarget?100000:0)){FinishMode();return;}
                double p=modeProgress/100000.0;
                // Interpolate size separately from the origin. Rounding opposite
                // edges independently would skip every other width on centered moves.
                int x=MixPixel(fullBounds.left,miniBounds.left,p);
                int y=MixPixel(fullBounds.top,miniBounds.top,p);
                int w=MixPixel(fullBounds.right-fullBounds.left,miniBounds.right-miniBounds.left,p);
                int h=MixPixel(fullBounds.bottom-fullBounds.top,miniBounds.bottom-miniBounds.top,p);
                PlaceMode(new WindowBounds{left=x,top=y,right=x+w,bottom=y+h});
            }));
        }
        void FinishMode() {
            modeGuard.Stop();
            if(!modeChanging || quitting)return;
            modeChanging=false;
            compact=modeTarget;
            PlaceMode(compact?miniBounds:fullBounds);
            if(!compact){
                MinWidth=795;MinHeight=545;
                if(wasMax){
                    WindowState=WindowState.Maximized;
                    if(!restoreRect.IsEmpty){
                        Left=restoreRect.Left;Top=restoreRect.Top;
                        Width=restoreRect.Width;Height=restoreRect.Height;
                    }
                }
            }
            Send(new {kind="compact",value=compact,token=modeToken});
        }
    }
}
