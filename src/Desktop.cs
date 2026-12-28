using System;
using System.IO;
using System.Windows;
using System.Windows.Media;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Runtime.InteropServices;
using System.Threading;
using System.Collections.Generic;
using System.Linq;
using Forms=System.Windows.Forms;

namespace Sona {
    // The web player samples the cover once. Share its bright accent with
    // the native lyric highlight and the controls on both desktop overlays.
    static class CoverAccent {
        public static readonly SolidColorBrush Ink=new SolidColorBrush(Color.FromRgb(198,208,219));
        public static readonly SolidColorBrush Halo=new SolidColorBrush(Ink.Color){Opacity=.165};
        public static readonly SolidColorBrush Hover=new SolidColorBrush(Ink.Color){Opacity=.19};
        public static void Change(string value,bool animate){
            var parts=value.Split(',');
            byte r,g,b;
            if(parts.Length!=3 || !Byte.TryParse(parts[0],out r) || !Byte.TryParse(parts[1],out g)
                || !Byte.TryParse(parts[2],out b))return;
            var target=Color.FromRgb(r,g,b);
            foreach(var brush in new[]{Ink,Halo,Hover}){
                var previous=brush.Color;
                brush.BeginAnimation(SolidColorBrush.ColorProperty,null);
                brush.Color=target;
                if(animate && previous!=target && SystemParameters.ClientAreaAnimation){
                    var fade=new System.Windows.Media.Animation.ColorAnimation(previous,target,TimeSpan.FromMilliseconds(315));
                    fade.FillBehavior=System.Windows.Media.Animation.FillBehavior.Stop;
                    brush.BeginAnimation(SolidColorBrush.ColorProperty,fade);
                }
            }
        }
    }
    // Use Slider's range and automation support, but draw the small track
    // directly. The whole strip receives presses, not only the thumb.
    sealed class OverlaySlider : Slider {
        const double End=11;
        static readonly Brush TrackBrush=new SolidColorBrush(Color.FromArgb(72,226,244,248));
        public OverlaySlider(){
            OverridesDefaultStyle=true;Template=null;
            Width=152;Height=28;Focusable=false;Cursor=Cursors.Hand;
            Minimum=50;Maximum=180;SmallChange=1;LargeChange=5;
            ValueChanged+=delegate {InvalidateVisual();};
            MouseEnter+=delegate {InvalidateVisual();};
            MouseLeave+=delegate {InvalidateVisual();};
            IsMouseCapturedChanged+=delegate {InvalidateVisual();};
        }
        public double ThumbX {
            get {return End+Math.Max(0,ActualWidth-2*End)*(Value-Minimum)/(Maximum-Minimum);}
        }
        public void SeekTo(double x){
            double ratio=(x-End)/Math.Max(1,ActualWidth-2*End);
            Value=Math.Round(Minimum+(Maximum-Minimum)*Math.Min(1,Math.Max(0,ratio)));
        }
        protected override void OnRender(DrawingContext dc){
            double mid=ActualHeight/2,span=Math.Max(0,ActualWidth-2*End);
            double used=ThumbX-End;
            var point=new Point(End+used,mid);
            dc.DrawRectangle(Brushes.Transparent,null,new Rect(RenderSize));
            dc.DrawRoundedRectangle(TrackBrush,null,new Rect(End,mid-1.75,span,3.5),1.75,1.75);
            dc.DrawRoundedRectangle(CoverAccent.Ink,null,new Rect(End,mid-1.75,used,3.5),1.75,1.75);
            if(IsMouseOver || IsMouseCaptured)dc.DrawEllipse(CoverAccent.Halo,null,point,9,9);
            double radius=IsMouseCaptured?6:5;
            dc.DrawEllipse(Brushes.White,null,point,radius,radius);
        }
    }
    // The two palettes are native windows so they can outlive a minimized player.
    // Only glyphs, frequency bars and the transient toolbar have nonzero alpha.
    abstract class DesktopSurface : Window {
        const int ToolsHeight=34;
        const int ExStyle=-20, Transparent=0x20, NoActivate=0x08000000;
        [DllImport("user32.dll",EntryPoint="GetWindowLongW")] static extern int GetStyle(IntPtr h,int index);
        [DllImport("user32.dll",EntryPoint="SetWindowLongW")] static extern int SetStyle(IntPtr h,int index,int value);
        readonly string positionFile;
        readonly bool isLine;
        readonly Action<string,int> report;
        readonly Border tools=new Border();
        readonly OverlaySlider scaleTrack=new OverlaySlider();
        bool scaling;
        double anchorX,anchorY,grabOffset;
        readonly System.Windows.Threading.DispatcherTimer hoverTimer=new System.Windows.Threading.DispatcherTimer();
        readonly Grid surface=new Grid();
        bool initialized,dragging;
        public int Percent {get;private set;}
        public bool Locked {get;private set;}
        protected DesktopSurface(string storage,bool line,Action<string,int> callback){
            isLine=line;report=callback;
            positionFile=Path.Combine(storage,line?"line-position.txt":"bars-position.txt");
            Title=line?"Sona Music · 桌面歌词":"Sona Music · 桌面频谱";
            WindowStyle=WindowStyle.None;
            ResizeMode=ResizeMode.NoResize;
            AllowsTransparency=true;
            ShowActivated=false;Topmost=true;ShowInTaskbar=false;
            Background=Brushes.Transparent;
            var root=new Grid{Background=Brushes.Transparent};
            surface.Margin=new Thickness(0,ToolsHeight,0,0);
            root.Children.Add(surface);Content=root;
            var strip=new StackPanel{Orientation=Orientation.Horizontal};
            tools.Child=strip;tools.CornerRadius=new CornerRadius(16);
            tools.HorizontalAlignment=HorizontalAlignment.Center;
            tools.VerticalAlignment=VerticalAlignment.Top;
            tools.Height=32;tools.Padding=new Thickness(6,0,3,0);
            tools.Visibility=Visibility.Hidden;
            tools.Background=new SolidColorBrush(Color.FromArgb(228,31,46,53));
            tools.BorderBrush=new SolidColorBrush(Color.FromArgb(85,232,250,249));
            tools.BorderThickness=new Thickness(1);
            root.Children.Add(tools);
            strip.Children.Add(scaleTrack);
            System.Windows.Automation.AutomationProperties.SetName(scaleTrack,line?"桌面歌词大小":"桌面频谱大小");
            scaleTrack.PreviewMouseLeftButtonDown+=(s,e)=>{
                e.Handled=true;
                if(Locked || dragging)return;
                if(scaleTrack.CaptureMouse()){
                    StartScaling();
                    double x=e.GetPosition(scaleTrack).X,offset=x-scaleTrack.ThumbX;
                    grabOffset=Math.Abs(offset)<=6?offset:0;
                    scaleTrack.SeekTo(x-grabOffset);
                }
            };
            scaleTrack.MouseMove+=(s,e)=>{
                if(!scaling || !scaleTrack.IsMouseCaptured)return;
                if(e.LeftButton==MouseButtonState.Pressed)scaleTrack.SeekTo(e.GetPosition(scaleTrack).X-grabOffset);
                else scaleTrack.ReleaseMouseCapture();
            };
            scaleTrack.PreviewMouseLeftButtonUp+=(s,e)=>{
                if(!scaling)return;
                e.Handled=true;
                scaleTrack.SeekTo(e.GetPosition(scaleTrack).X-grabOffset);
                scaleTrack.ReleaseMouseCapture();
            };
            scaleTrack.LostMouseCapture+=delegate{FinishScaling();};
            scaleTrack.ValueChanged+=delegate{
                int requested=(int)Math.Round(scaleTrack.Value);
                if(!initialized || requested==Percent || Locked)return;
                Configure(requested,false,false);
                if(!scaling)report("size",Percent);
            };
            strip.Children.Add(ToolButton(false));
            strip.Children.Add(ToolButton(true));
            SourceInitialized+=delegate {ApplyLock();};
            hoverTimer.Interval=TimeSpan.FromMilliseconds(100);
            hoverTimer.Tick+=delegate {
                if(!IsVisible || Locked || dragging || scaling || tools.IsMouseCaptureWithin)return;
                var p=Forms.Cursor.Position;
                var at=PointFromScreen(new Point(p.X,p.Y));
                bool inside=at.X>=0 && at.X<ActualWidth && at.Y>=0 && at.Y<ActualHeight;
                tools.Visibility=inside?Visibility.Visible:Visibility.Hidden;
            };
            IsVisibleChanged+=delegate {WatchPointer();};
            Closed+=delegate {hoverTimer.Stop();};
            MouseLeftButtonDown+=(s,e)=>{
                if(e.Handled || Locked || dragging || scaling || tools.IsMouseCaptureWithin || e.LeftButton!=MouseButtonState.Pressed)return;
                dragging=true;e.Handled=true;
                try{DragMove();}catch(InvalidOperationException){}finally{dragging=false;}
                SavePosition();
            };
            MouseWheel+=(s,e)=>{
                if(Locked || dragging || scaling)return;
                e.Handled=true;Zoom(Math.Sign(e.Delta)*5);
            };
        }
        Border ToolButton(bool close){
            var mark=new System.Windows.Shapes.Path{
                Width=24,Height=24,Stroke=Brushes.White,StrokeThickness=1.8,
                StrokeStartLineCap=PenLineCap.Round,StrokeEndLineCap=PenLineCap.Round,StrokeLineJoin=PenLineJoin.Round,
                Data=Geometry.Parse(close?"M7,7 L17,17 M17,7 L7,17":"M6,3 H18 M8,3 V9.5 Q8,10 5.5,12.6 L5,14 H19 L18.5,12.6 Q16,10 16,9.5 V3 M12,14 V21"),
                RenderTransformOrigin=new Point(.5,.5),
                RenderTransform=close?Transform.Identity:new MatrixTransform(.60,.48,-.48,.60,0,0)
            };
            var cell=new Border{
                Width=26,Height=26,Margin=new Thickness(2,0,0,0),CornerRadius=new CornerRadius(13),
                VerticalAlignment=VerticalAlignment.Center,Background=Brushes.Transparent,Child=mark,Cursor=Cursors.Hand
            };
            System.Windows.Automation.AutomationProperties.SetName(cell,(close?"关闭":"固定")+(isLine?"桌面歌词":"桌面频谱"));
            var wash=close?new SolidColorBrush(Color.FromArgb(136,218,80,91)):CoverAccent.Hover;
            cell.MouseEnter+=delegate{cell.Background=wash;};
            cell.MouseLeave+=delegate{cell.Background=Brushes.Transparent;};
            cell.MouseLeftButtonDown+=(s,e)=>{e.Handled=true;if(!Locked)cell.CaptureMouse();};
            cell.MouseLeftButtonUp+=(s,e)=>{
                e.Handled=true;
                if(!cell.IsMouseCaptured)return;
                bool inside=new Rect(cell.RenderSize).Contains(e.GetPosition(cell));
                cell.ReleaseMouseCapture();
                if(!inside || Locked)return;
                if(close)Dismiss();else Pin();
            };
            return cell;
        }
        void Dismiss(){
            Hide();
            report("close",0);
        }
        void Pin(){
            Configure(Percent,true,false);
            report("lock",1);
        }
        // Anchor the rail in screen coordinates for the entire drag. The
        // window beneath it can resize and run into a monitor edge.
        void StartScaling(){
            scaling=true;
            anchorX=Left+Width/2;
            anchorY=Top;
            tools.RenderTransform=Transform.Identity;
        }
        void FinishScaling(){
            if(!scaling)return;
            scaling=false;
            var delta=tools.RenderTransform.Value;
            if(Math.Abs(delta.OffsetX)+Math.Abs(delta.OffsetY)>1 && SystemParameters.ClientAreaAnimation){
                var shift=new TranslateTransform();
                tools.RenderTransform=shift;
                var duration=TimeSpan.FromMilliseconds(150);
                var easing=new System.Windows.Media.Animation.QuadraticEase{EasingMode=System.Windows.Media.Animation.EasingMode.EaseOut};
                shift.BeginAnimation(TranslateTransform.XProperty,new System.Windows.Media.Animation.DoubleAnimation(delta.OffsetX,0,duration){EasingFunction=easing});
                shift.BeginAnimation(TranslateTransform.YProperty,new System.Windows.Media.Animation.DoubleAnimation(delta.OffsetY,0,duration){EasingFunction=easing});
            }else tools.RenderTransform=Transform.Identity;
            SavePosition();
            report("size",Percent);
        }
        protected void Attach(UIElement child){surface.Children.Add(child);}
        void WatchPointer(){
            if(IsVisible && !Locked)hoverTimer.Start();
            else {hoverTimer.Stop();tools.Visibility=Visibility.Hidden;}
        }
        void ApplyLock(){
            var h=new WindowInteropHelper(this).Handle;
            if(h!=IntPtr.Zero){
                int style=GetStyle(h,ExStyle)|NoActivate;
                SetStyle(h,ExStyle,Locked?style|Transparent:style&~Transparent);
            }
            IsHitTestVisible=!Locked;
            Cursor=Locked?Cursors.Arrow:Cursors.SizeAll;
            WatchPointer();
        }
        void SavePosition(){
            try{
                File.WriteAllText(positionFile,(int)Math.Round(Left)+","+(int)Math.Round(Top+ToolsHeight));
            }catch(IOException){}catch(UnauthorizedAccessException){}
        }
        void Zoom(int delta){
            if(Locked)return;
            Configure(Percent+delta,false,false);report("size",Percent);
        }
        protected virtual void ResizeContent(double scale){}
        public void Configure(int percent,bool locked,bool reset){
            percent=Math.Max(50,Math.Min(180,percent));
            var work=SystemParameters.WorkArea;
            bool first=!initialized;
            if(first || reset || percent!=Percent){
                double factor=percent/100.0;
                double width=Math.Min(work.Width*.98,Math.Min(isLine?920:912,work.Width*.82)*factor);
                double height=ToolsHeight+(isLine?76:136)*factor;
                double x=work.Left+(work.Width-width)/2,y=work.Bottom-height-(isLine?48:165);
                if(scaling){x=anchorX-width*.5;y=anchorY;}
                else if(!first && !reset){x=Left+(Width-width)/2;y=Top+(Height-height)/2;}
                if(first && !reset && File.Exists(positionFile)){
                    try{
                        var pos=File.ReadAllText(positionFile).Split(',');
                        int left,top;
                        if(pos.Length==2 && Int32.TryParse(pos[0],out left) && Int32.TryParse(pos[1],out top)){
                            x=left;y=top-ToolsHeight;
                        }
                    }catch(IOException){}catch(UnauthorizedAccessException){}
                }
                double l=SystemParameters.VirtualScreenLeft,t=SystemParameters.VirtualScreenTop;
                if(x+width*.5<l || x+width*.5>=l+SystemParameters.VirtualScreenWidth ||
                    y+height<=t || y>=t+SystemParameters.VirtualScreenHeight){
                    x=work.Left+(work.Width-width)/2;y=work.Bottom-height-(isLine?48:165);
                }
                Width=width;Height=height;
                Left=Math.Round(Math.Max(l,Math.Min(l+SystemParameters.VirtualScreenWidth-width,x)));
                Top=Math.Round(Math.Max(t,Math.Min(t+SystemParameters.VirtualScreenHeight-height,y)));
                if(scaling)tools.RenderTransform=new TranslateTransform(anchorX-Left-width*.5,anchorY-Top);
                Percent=percent;scaleTrack.Value=percent;
                ResizeContent(factor);
                if(!scaling && (!first || reset))SavePosition();
            }
            if(first || Locked!=locked){
                Locked=locked;ApplyLock();
            }
            initialized=true;
        }
    }

    sealed class FloatingLine : DesktopSurface {
        readonly TextBlock baseLine=new TextBlock(),sung=new TextBlock();
        readonly RectangleGeometry mask=new RectangleGeometry();
        double fraction;
        public FloatingLine(string storage,Action<string,int> edit):base(storage,true,edit){
            var lines=new Grid();
            var font=new FontFamily("Segoe Script, STXingkai, STKaiti, Microsoft YaHei UI, Segoe UI");
            foreach(var text in new[]{baseLine,sung}){
                text.FontFamily=font;
                text.Padding=new Thickness(8,3,8,3);
                text.Effect=new System.Windows.Media.Effects.DropShadowEffect{
                    BlurRadius=4,ShadowDepth=1.3,Opacity=.9,Color=Color.FromRgb(8,17,26)};
                lines.Children.Add(text);
            }
            baseLine.Foreground=Brushes.White;
            sung.Foreground=CoverAccent.Ink;
            sung.Clip=mask;
            var fit=new Viewbox{Margin=new Thickness(8,0,8,0),StretchDirection=StretchDirection.DownOnly,Child=lines};
            Attach(fit);
            sung.SizeChanged+=delegate{ClipLine();};
        }
        protected override void ResizeContent(double scale){
            baseLine.FontSize=sung.FontSize=34*scale;
        }
        void ClipLine(){
            mask.Rect=new Rect(0,0,fraction*sung.ActualWidth,sung.ActualHeight);
        }
        public void Update(string text,double progress){
            if(sung.Text!=text)baseLine.Text=sung.Text=text;
            fraction=Math.Max(0,Math.Min(1,progress));ClipLine();
        }
    }

    // All three visualizers share the same envelope. Coalesce submissions at
    // composition time instead of running a second attack/release filter.
    sealed class SpectrumBars : FrameworkElement {
        const int N=64;
        // meter.js encodes a zero band as character 33, and sends a final
        // all-zero frame on pause, end, waiting, seek or unloading a song.
        internal static readonly string Silence="bars:"+new string((char)33,N);
        readonly double[] shown=new double[N];
        readonly Brush shadow=new SolidColorBrush(Color.FromArgb(64,11,25,34));
        bool running;
        public SpectrumBars(){
            shadow.Freeze();
            IsVisibleChanged+=delegate {if(!IsVisible)Stop();};
        }
        public void Feed(string packet){
            if(packet.Length!=N+5 || !IsVisible)return;
            for(int i=0;i<N;i++)shown[i]=Math.Max(0,Math.Min(1,(packet[i+5]-33)/90.0));
            if(running)return;
            running=true;
            CompositionTarget.Rendering+=RenderBars;
        }
        void Stop(){
            if(!running)return;
            CompositionTarget.Rendering-=RenderBars;running=false;
        }
        void RenderBars(object sender,EventArgs args){
            Stop();
            InvalidateVisual();
        }
        protected override void OnRender(DrawingContext dc){
            double w=ActualWidth,h=ActualHeight,pitch=w/N;
            if(w<1 || h<1)return;
            double bar=Math.Max(1,Math.Round(pitch*.36)),r=Math.Min(1,bar*.22);
            for(int i=0;i<N;i++){
                double height=Math.Max(2,(.024+.953*shown[i])*h);
                double x=Math.Round((i+.5)*pitch-bar*.5),y=(h-height)/2;
                dc.DrawRoundedRectangle(shadow,null,new Rect(x-.55,y-.12,bar+1.1,height+1.45),r,r);
                dc.DrawRoundedRectangle(Brushes.White,null,new Rect(x,y,bar,height),r,r);
            }
        }
    }
    sealed class FloatingBars : DesktopSurface {
        readonly SpectrumBars bars=new SpectrumBars();
        bool enabled,active;
        public FloatingBars(string storage,Action<string,int> edit):base(storage,false,edit){
            Attach(bars);
            Opacity=0;
        }
        public void EnableBars(bool value){
            enabled=value;
            if(value)return;
            active=false;
            BeginAnimation(OpacityProperty,null);
            Opacity=0;
            if(IsVisible)Hide();
        }
        public void Feed(string packet){
            if(!enabled || packet.Length!=SpectrumBars.Silence.Length)return;
            bool signal=packet!=SpectrumBars.Silence;
            if(signal!=active)Fade(signal);
            // Fade the last live frame; never replace it with 64 minimum-height dots.
            if(signal)bars.Feed(packet);
        }
        void Fade(bool show){
            active=show;
            double from=Opacity, to=show?1:0;
            BeginAnimation(OpacityProperty,null);
            Opacity=from;
            if(show && !IsVisible)Show();
            Opacity=to;
            if(!SystemParameters.ClientAreaAnimation || Math.Abs(from-to)<.001){
                if(!show && IsVisible)Hide();
                return;
            }
            var fade=new System.Windows.Media.Animation.DoubleAnimation(from,to,
                TimeSpan.FromMilliseconds(show?120:160)){
                FillBehavior=System.Windows.Media.Animation.FillBehavior.Stop,
                EasingFunction=new System.Windows.Media.Animation.QuadraticEase{
                    EasingMode=System.Windows.Media.Animation.EasingMode.EaseOut}
            };
            // Hiding the native window also stops hover polling and releases the
            // desktop hit area. A quick resume supersedes a pending fade-out.
            if(!show)fade.Completed+=delegate{if(!active && IsVisible)Hide();};
            BeginAnimation(OpacityProperty,fade);
        }
    }
    public sealed partial class PlayerWindow {
        static readonly string ActivateEvent=@"Local\SonaOpen.Raise.7617DBFC";
        EventWaitHandle activate;
        RegisteredWaitHandle waiting;
        HwndSource windowSource;
        Forms.NotifyIcon tray;
        FloatingLine desktopLine;
        FloatingBars desktopBars;
        bool trayEnabled,quitting;
        WindowState previousState=WindowState.Normal;
        [DllImport("user32.dll",SetLastError=true)] static extern bool RegisterHotKey(IntPtr window,int id,uint modifiers,uint code);
        [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr window,int id);
        readonly Dictionary<int,string> shortcuts=new Dictionary<int,string>();
        static readonly string[] Keys={"play","prev","next","up","down","lyrics","show"};
        static readonly uint[] Codes={0x50,0xDB,0xDD,0xBB,0xBD,0x4c,0x4d};
        void InitDesktop(){
            windowSource=HwndSource.FromHwnd(new WindowInteropHelper(this).Handle);
            windowSource.AddHook(HandleShortcut);
            activate=new EventWaitHandle(false,EventResetMode.AutoReset,ActivateEvent);
            waiting=ThreadPool.RegisterWaitForSingleObject(activate,delegate(object state,bool timeout){Dispatcher.BeginInvoke(new Action(Restore));},null,Timeout.Infinite,false);
            var menu=new Forms.ContextMenuStrip();
            menu.Items.Add("打开 Sona Music",null,delegate{Restore();});
            menu.Items.Add("播放 / 暂停",null,delegate{Shortcut("play");});
            menu.Items.Add("上一首",null,delegate{Shortcut("prev");});
            menu.Items.Add("下一首",null,delegate{Shortcut("next");});
            menu.Items.Add("桌面歌词",null,delegate{Shortcut("lyrics");});
            menu.Items.Add("桌面频谱",null,delegate{Shortcut("bars");});
            menu.Items.Add(new Forms.ToolStripSeparator());
            menu.Items.Add("退出 Sona Music",null,delegate{Quit();});
            tray=new Forms.NotifyIcon {Icon=new System.Drawing.Icon(Path.Combine(Root,"Sona.ico"),32,32),Text="Sona Music",ContextMenuStrip=menu};
            tray.MouseClick+=(s,e)=>{if(e.Button==Forms.MouseButtons.Left)Restore();};
            StateChanged+=delegate{if(WindowState!=WindowState.Minimized)previousState=WindowState;};
            Closing+=(s,e)=>{
                if(!quitting && trayEnabled && core!=null){e.Cancel=true;Hide();}
                else CleanDesktop();
            };
            Application.Current.SessionEnding+=delegate{quitting=true;};
        }
        void Quit() {
            quitting=true;
            Close();
        }
        void Restore(){
            if(quitting)return;
            if(!IsVisible)Show();
            if(WindowState==WindowState.Minimized)WindowState=previousState;
            Activate();
        }
        void CleanDesktop(){
            StopDiscovery();
            quitting=true;
            if(waiting!=null)waiting.Unregister(null);
            if(activate!=null)activate.Dispose();
            SetKeys(false);
            if(desktopLine!=null)desktopLine.Close();
            if(desktopBars!=null)desktopBars.Close();
            if(tray!=null){
                tray.Visible=false;
                tray.ContextMenuStrip.Dispose();
                tray.Icon.Dispose();
                tray.Dispose();
            }
            if(nativePlayer!=null)nativePlayer.Dispose();
        }
        void SetKeys(bool enabled) {
            foreach(int id in shortcuts.Keys)UnregisterHotKey(windowSource.Handle,id);
            shortcuts.Clear();
            if(enabled){
                for(int i=0;i<Codes.Length;i++){
                    if(RegisterHotKey(windowSource.Handle,i+201,0x4003,Codes[i]))shortcuts[i+201]=Keys[i];
                }
            }
            if(!quitting)Send(new {kind="keys",registered=shortcuts.Values.ToArray()});
        }
        IntPtr HandleShortcut(IntPtr hwnd,int message,IntPtr key,IntPtr ignored,ref bool handled){
            string command;
            if(message==0x0312 && shortcuts.TryGetValue(key.ToInt32(),out command)){
                handled=true;Shortcut(command);
            }
            return IntPtr.Zero;
        }
        void Shortcut(string command) {
            if(command=="show"){Restore();return;}
            Send(new {kind="action",command=command});
        }
        void EditOverlay(string key,string action,int number){
            if(key=="bars" && action=="close" && desktopBars!=null)desktopBars.EnableBars(false);
            if(!quitting)Send(new {kind="overlayEdit",key=key,action=action,value=number});
        }
        void ConfigureOverlay(string command){
            var a=command.Split(':');
            int size;
            if(a.Length!=6 || !Int32.TryParse(a[3],out size) || quitting)return;
            bool enabled=a[2]=="1",locked=a[4]=="1",reset=a[5]=="1";
            DesktopSurface overlay;
            if(a[1]=="float"){
                if(desktopLine==null && enabled){
                    desktopLine=new FloatingLine(storage,(action,v)=>EditOverlay("float",action,v));
                    desktopLine.Closed+=delegate{desktopLine=null;EditOverlay("float","close",0);};
                }
                overlay=desktopLine;
            }else if(a[1]=="bars"){
                if(desktopBars==null && enabled){
                    desktopBars=new FloatingBars(storage,(action,v)=>EditOverlay("bars",action,v));
                    desktopBars.Closed+=delegate{desktopBars=null;EditOverlay("bars","close",0);};
                }
                if(desktopBars!=null){
                    if(enabled)desktopBars.Configure(size,locked,reset);
                    desktopBars.EnableBars(enabled);
                }
                return;
            }else return;
            if(overlay==null)return;
            if(!enabled){overlay.Hide();return;}
            overlay.Configure(size,locked,reset);
            if(!overlay.IsVisible){
                if(overlay==desktopLine)desktopLine.Update(Title,0);
                overlay.Show();
            }
        }
        class Caption { public string text {get;set;} public double progress {get;set;} }
        void Glass(string mode){
            bool enabled=mode!="off";
            int useDark=mode=="dark"?1:0;
            int backdrop=enabled?3:1;
            int result=DwmSetWindowAttribute(windowSource.Handle,38,ref backdrop,4);
            DwmSetWindowAttribute(windowSource.Handle,20,ref useDark,4);
            windowSource.CompositionTarget.BackgroundColor=Colors.Transparent;
            Background=Brushes.Transparent;
            Send(new {kind="glass",native=enabled && result==0});
        }
        bool DesktopCommand(string cmd){
            if(cmd.StartsWith("bars:",StringComparison.Ordinal)){
                if(desktopBars!=null && !quitting)desktopBars.Feed(cmd);
                return true;
            }
            if(cmd.StartsWith("accent:",StringComparison.Ordinal)){
                CoverAccent.Change(cmd.Substring(7),(desktopLine!=null && desktopLine.IsVisible)
                    || (desktopBars!=null && desktopBars.IsVisible));
                return true;
            }
            if(cmd=="quit"){Quit();return true;}
            if(cmd=="trayHide"){if(trayEnabled)Hide();else WindowState=WindowState.Minimized;return true;}
            if(cmd.StartsWith("tray:")){
                trayEnabled=cmd=="tray:on";
                tray.Visible=trayEnabled;
                if(!trayEnabled && !IsVisible)Restore();
            } else if(cmd.StartsWith("keys:"))SetKeys(cmd=="keys:on");
            else if(cmd.StartsWith("glass:"))Glass(cmd.Substring(6));
            else if(cmd.StartsWith("overlay:"))ConfigureOverlay(cmd);
            else if(cmd.StartsWith("line:")){
                if(desktopLine!=null && desktopLine.IsVisible){
                    var part=json.Deserialize<Caption>(cmd.Substring(5));
                    desktopLine.Update(part.text,part.progress);
                }
            } else return false;
            return true;
        }
    }
}