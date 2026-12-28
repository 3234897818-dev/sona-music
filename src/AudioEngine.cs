using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Text.RegularExpressions;
using NAudio.CoreAudioApi;
using NAudio.Dsp;
using NAudio.Wave;

namespace Sona {
    // All file names are resolved by the host against the current library.
    // The renderer sends track IDs, never process arguments or file paths.
    public sealed partial class PlayerWindow {
        NativePlayer nativePlayer;
        void InitializeAudio(){
            nativePlayer=new NativePlayer(Root,packet=>{
                if(!Dispatcher.HasShutdownStarted)Dispatcher.BeginInvoke(new Action(()=>{
                    if(!quitting && core!=null)Send(packet);
                }));
            });
        }
        void AudioCommand(string payload){
            if(nativePlayer==null || payload.Length>1024)return;
            var cmd=json.Deserialize<PlayerCommand>(payload);
            if(cmd==null)return;
            Track song;
            if(cmd.op=="load"){
                if(String.IsNullOrEmpty(cmd.id) || !tracks.TryGetValue(cmd.id,out song))return;
                cmd.track=song;
            }
            cmd.silent=core.IsMuted;
            nativePlayer.Post(cmd);
        }
    }

    internal sealed class PlayerCommand {
        public string op{get;set;}
        public string id{get;set;}
        public int token{get;set;}
        public double value{get;set;}
        public double[] eq{get;set;}
        [System.Web.Script.Serialization.ScriptIgnore] public Track track;
        [System.Web.Script.Serialization.ScriptIgnore] public bool silent;
    }

    // The public build ships no external decoder. Never search PATH, the music
    // directory, or the process working directory for an executable.
    internal static class LocalDecoder {
        public static bool UseExternal(string exe){
            return Environment.GetEnvironmentVariable("SONA_OPEN_FFMPEG")=="1" &&
                !String.IsNullOrEmpty(exe) && Path.IsPathRooted(exe) &&
                String.Equals(Path.GetFileName(exe),"ffmpeg.exe",StringComparison.OrdinalIgnoreCase) &&
                File.Exists(exe);
        }
        // A low-bitrate MP3 Info frame and variable ADTS packet sizes can
        // make bitrate-based estimates wrong by minutes. Count audio frames.
        public static double FrameDuration(string file,bool mp3){
            using(var stream=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.ReadWrite,65536,FileOptions.SequentialScan)){
                byte[] header=new byte[10];
                if(stream.Read(header,0,10)!=10)return 0;
                long start=0;
                if(header[0]=='I' && header[1]=='D' && header[2]=='3'){
                    for(int i=6;i<10;i++)start=start*128+(header[i]&127);
                    start+=10+(header[3]==4 && (header[5]&16)!=0?10:0);
                }
                if(start>=stream.Length)return 0;
                stream.Position=start;
                if(mp3){
                    // Bound sync search even for a large file with a bad suffix.
                    byte[] prefix=new byte[8192];
                    int n=stream.Read(prefix,0,prefix.Length);
                    var frame=Mp3Frame.LoadFromStream(new MemoryStream(prefix,0,n,false));
                    if(frame==null || frame.SampleRate<=0)return 0;
                    var info=XingHeader.LoadXingHeader(frame);
                    if(info==null || info.Frames<=0 || info.Frames>(stream.Length-start)/16)return 0;
                    long count=(long)info.Frames*frame.SampleCount;
                    // LAME-compatible gapless delay and end padding, 12 bits each.
                    byte[] b=frame.RawData;
                    for(int i=8;i+24<=b.Length && i<180;i++){
                        if(b[i]!='L' || !((b[i+1]=='A' && b[i+2]=='M' && b[i+3]=='E') ||
                            (b[i+1]=='a' && b[i+2]=='v' && b[i+3]=='c')))continue;
                        int padding=(b[i+21]<<4)+(b[i+22]>>4)+((b[i+22]&15)<<8)+b[i+23];
                        if(padding<count)count-=padding;
                        break;
                    }
                    return count/(double)frame.SampleRate;
                }
                // Stream ADTS headers without allocating a buffer per packet.
                // Very large recordings fall back to Media Foundation metadata.
                if(stream.Length-start>64L*1024*1024)return 0;
                int[] rates={96000,88200,64000,48000,44100,32000,24000,22050,16000,12000,11025,8000,7350};
                byte[] packet=new byte[8192];
                double seconds=0;
                while(stream.Read(header,0,7)==7){
                    if(header[0]!=255 || (header[1]&246)!=240){
                        if(header[0]=='T' && header[1]=='A' && header[2]=='G')break;
                        return 0;
                    }
                    int code=(header[2]>>2)&15;
                    int size=((header[3]&3)<<11)+(header[4]<<3)+(header[5]>>5);
                    if(code>=rates.Length || size<8 || stream.Read(packet,0,size-7)!=size-7)return 0;
                    seconds+=1024.0*(1+(header[6]&3))/rates[code];
                }
                return seconds;
            }
        }
        public static WaveStream Open(string file){
            string ext=Path.GetExtension(file).ToLowerInvariant();
            if(ext==".aif" || ext==".aiff" || ext==".aifc")return new AiffFileReader(file);
            if(ext==".wav"){
                // PCM and float WAV do not require optional Windows codecs.
                var wav=new WaveFileReader(file);
                var encoding=wav.WaveFormat.Encoding;
                if(encoding==WaveFormatEncoding.Pcm || encoding==WaveFormatEncoding.IeeeFloat)return wav;
                wav.Dispose();
            }
            var settings=new MediaFoundationReader.MediaFoundationReaderSettings {
                SingleReaderObject=true, RequestFloatOutput=true
            };
            try{return new MediaFoundationReader(file,settings);}
            catch(COMException){
                // Some codecs only negotiate integer PCM.
                settings.RequestFloatOutput=false;
                return new MediaFoundationReader(file,settings);
            }
        }
    }

    // Conventional Windows channel order, downmixed before resampling.
    // Fold the centre and surrounds at -3 dB and leave out the LFE channel.
    internal sealed class StereoFold : ISampleProvider {
        readonly ISampleProvider input;
        readonly int channels;
        readonly float[] left,right;
        float[] work=new float[0];
        public WaveFormat WaveFormat {get;private set;}
        public StereoFold(ISampleProvider source){
            input=source;channels=source.WaveFormat.Channels;
            if(channels<3 || channels>8)throw new NotSupportedException();
            WaveFormat=WaveFormat.CreateIeeeFloatWaveFormat(source.WaveFormat.SampleRate,2);
            left=new float[channels];right=new float[channels];
            left[0]=right[1]=1;
            const float side=.7071068f;
            if(channels!=4)left[2]=right[2]=side;
            if(channels==7)left[4]=right[4]=.5f;
            if(channels>=4){
                left[channels-2]=right[channels-1]=side;
                if(channels==8)left[4]=right[5]=side;
            }
            float scale=0;
            for(int i=0;i<channels;i++)scale+=left[i];
            for(int i=0;i<channels;i++){left[i]/=scale;right[i]/=scale;}
        }
        public int Read(float[] output,int offset,int count){
            int wanted=(count/2)*channels;
            if(work.Length<wanted)work=new float[wanted];
            int n=input.Read(work,0,wanted);
            if(n%channels!=0)throw new InvalidDataException();
            for(int i=0;i<n;i+=channels){
                float l=0,r=0;
                for(int c=0;c<channels;c++){l+=left[c]*work[i+c];r+=right[c]*work[i+c];}
                output[offset++]=l;output[offset++]=r;
            }
            return (n/channels)*2;
        }
    }

    // A single bounded decoder pipe. Back pressure blocks only the worker;
    // the WASAPI callback never waits for a disk read or for FFmpeg.
    internal sealed class PcmPipe : IDisposable {
        public readonly BufferedWaveProvider buffer;
        public readonly double origin;
        public readonly int rate;
        public volatile bool finished,failed;
        public long frames,decodedBytes;
        public volatile int starved;
        public long lastSample;
        public float peak;
        readonly Process decoder;
        readonly string file;
        readonly double length;
        volatile bool closed;
        public PcmPipe(string exe,Track track,int hz,double offset){
            rate=hz;origin=offset;
            buffer=new BufferedWaveProvider(WaveFormat.CreateIeeeFloatWaveFormat(hz,2)){
                BufferLength=hz*8*2, ReadFully=false
            };
            file=track.path;length=track.seconds;
            if(LocalDecoder.UseExternal(exe)){
                try{
                    string skip=offset>.0005?"-ss "+offset.ToString("F6",CultureInfo.InvariantCulture)+" ":"";
                    var info=new ProcessStartInfo(exe,"-hide_banner -nostdin -loglevel error -protocol_whitelist file,pipe -threads 2 "+
                      skip+"-i \""+file+"\" -vn -sn -dn -map 0:a:0 -ac 2 -ar "+hz+" -f f32le pipe:1"){
                        UseShellExecute=false, CreateNoWindow=true, RedirectStandardOutput=true, RedirectStandardError=true
                    };
                    decoder=Process.Start(info);
                    decoder.BeginErrorReadLine();
                }catch{
                    StopDecoder();decoder=null;
                }
            }
            try{new Thread(Fill){IsBackground=true,Name="Sona PCM decoder"}.Start();}
            catch{Dispose();throw;}
        }
        void Fill(){
            byte[] chunk=new byte[16384];
            try{
                if(decoder!=null)ReadFfmpeg(chunk);
                // Keep the shared output, EQ, seek clock and desktop overlays alive
                // even if the command-line decoder is missing or rejects the file.
                if(!closed && decodedBytes==0 && (decoder==null || failed || origin==0 || origin<length-.2)){
                    ReadWindows(chunk);
                    failed=decodedBytes==0 && (origin==0 || origin<length-.2);
                }
            }catch(Exception){if(!closed)failed=true;}
            finally{finished=true;}
        }
        void ReadFfmpeg(byte[] chunk){
            try{
                var pipe=decoder.StandardOutput.BaseStream;
                int tail=0;
                while(!closed){
                    if(buffer.BufferLength-buffer.BufferedBytes<chunk.Length){Thread.Sleep(12);continue;}
                    int n=pipe.Read(chunk,tail,chunk.Length-tail);
                    if(n==0)break;
                    int bytes=n+tail,complete=bytes&~7;
                    if(complete>0){buffer.AddSamples(chunk,0,complete);decodedBytes+=complete;}
                    tail=bytes-complete;
                    if(tail!=0)Buffer.BlockCopy(chunk,complete,chunk,0,tail);
                }
                if(!closed && decoder.WaitForExit(1000) && decoder.ExitCode!=0)failed=true;
            }catch(Exception){if(!closed)failed=true;}
        }
        void SeekWindows(WaveStream reader){
            if(origin<=0)return;
            var format=reader.WaveFormat;
            long bytes=checked((long)Math.Round(origin*format.SampleRate)*format.BlockAlign);
            string ext=Path.GetExtension(file).ToLowerInvariant();
            if(ext!=".flac" && ext!=".webm" && ext!=".weba" && ext!=".aac" &&
                !(ext==".mp3" && origin<30)){
                reader.Position=bytes;
                return;
            }
            // These Media Foundation sources can silently restart at the
            // beginning on a fresh seek. Discard *source frames*, not output
            // frames. Memory is bounded and a new seek cancels this worker.
            int block=131072/format.BlockAlign*format.BlockAlign;
            var discard=new byte[block];
            while(!closed && bytes>0){
                int n=reader.Read(discard,0,(int)Math.Min(bytes,block));
                if(n==0)break;
                bytes-=n;
            }
        }
        void ReadWindows(byte[] chunk){
            // Open, seek, read and dispose on one MTA worker.
            using(var reader=LocalDecoder.Open(file)){
                SeekWindows(reader);
                if(closed)return;
                ISampleProvider samples=reader.ToSampleProvider();
                if(samples.WaveFormat.Channels==1)samples=samples.ToStereo();
                else if(samples.WaveFormat.Channels!=2)samples=new StereoFold(samples);
                if(samples.WaveFormat.SampleRate!=rate)
                    samples=new NAudio.Wave.SampleProviders.WdlResamplingSampleProvider(samples,rate);
                var data=new float[chunk.Length/4];
                while(!closed){
                    if(buffer.BufferLength-buffer.BufferedBytes<chunk.Length){Thread.Sleep(12);continue;}
                    int n=samples.Read(data,0,data.Length);
                    if(n==0 || closed)break;
                    if((n&1)!=0)throw new InvalidDataException();
                    Buffer.BlockCopy(data,0,chunk,0,n*4);
                    buffer.AddSamples(chunk,0,n*4);
                    decodedBytes+=n*4;
                }
            }
        }
        void StopDecoder(){
            if(decoder==null)return;
            try{if(!decoder.HasExited)decoder.Kill();}catch{}
            decoder.Dispose();
        }
        public void Dispose(){
            if(closed)return;
            closed=true;
            StopDecoder();
        }
    }

    internal sealed class ToneStack {
        readonly BiQuadFilter[] filters=new BiQuadFilter[14];
        readonly float preGain;
        public ToneStack(int rate,double[] db){
            double reserve=Math.Max(0,db[0]+Math.Max(0,Math.Max(db[1],db[2])));
            for(int i=1;i<7;i++)reserve=Math.Max(reserve,db[i]);
            preGain=(float)Math.Pow(10,-reserve/20);
            float[] hz={115,60,230,910,3600,8000,14000};
            for(int k=0;k<7;k++){
                if(Math.Abs(db[k])<.01)continue;
                float f=Math.Min(rate*.46f,hz[k]),gain=(float)db[k];
                for(int c=0;c<2;c++)
                    filters[k*2+c]=k<2?BiQuadFilter.LowShelf(rate,f,1,gain):
                        k==6?BiQuadFilter.HighShelf(rate,f,1,gain):BiQuadFilter.PeakingEQ(rate,f,.85f,gain);
            }
        }
        public float Apply(float sample,int channel){
            sample*=preGain;
            for(int i=channel;i<filters.Length;i+=2)if(filters[i]!=null)sample=filters[i].Transform(sample);
            return sample;
        }
    }

    // Only the render thread mutates DSP state. The controller exchanges
    // immutable parameters and the visualizer reads a rolling PCM snapshot.
    internal sealed class FloatBus : IWaveProvider {
        public WaveFormat WaveFormat{get;private set;}
        public volatile PcmPipe source;
        public volatile bool running,silent;
        public volatile float volume;
        public volatile ToneStack tone;
        float gain;
        ToneStack prior,active;
        int transition;
        readonly float[] work;
        readonly Complex[] history;
        readonly int historyMask;
        int cursor;
        public FloatBus(int hz){
            WaveFormat=WaveFormat.CreateIeeeFloatWaveFormat(hz,2);
            work=new float[Math.Max(32768,hz*2)];
            // Keep a roughly 43 ms analysis window at common output rates.
            fftBits=hz>96000?13:hz>48000?12:11;
            fft=new Complex[1<<fftBits];
            window=Hann(fft.Length);
            history=new Complex[fft.Length*4];historyMask=history.Length-1;
            ConfigureBands(hz);
        }
        public int Read(byte[] output,int offset,int count){
            var pipe=source;
            if(!running || pipe==null){
                Array.Clear(output,offset,count);gain=0;return count;
            }
            int available=Math.Min(count,pipe.buffer.BufferedBytes)&~7;
            int n=available>0?pipe.buffer.Read(output,offset,available):0;
            if(n<count)Array.Clear(output,offset+n,count-n);
            if(n==0){pipe.starved=1;gain=0;return count;}
            Buffer.BlockCopy(output,offset,work,0,n);
            var pending=tone;
            if(active!=pending){prior=active;active=pending;transition=384;}
            int pos=cursor;
            float target=volume;
            float step=(target-gain)/Math.Min(n/8,256),peak=0;
            for(int i=0;i<n/4;i+=2){
                if(i<512)gain+=step;else gain=target;
                int bin=pos++&historyMask;
                for(int c=0;c<2;c++){
                    float raw=work[i+c],v=active==null?raw:active.Apply(raw,c);
                    if(transition>0){
                        float old=prior==null?raw:prior.Apply(raw,c);
                        v+=(old-v)*(transition/384f);
                    }
                    if(float.IsNaN(v)||float.IsInfinity(v))v=0;
                    if(c==0)history[bin].X=v;else history[bin].Y=v;
                    float y=Math.Max(-1f,Math.Min(1f,v*gain));
                    work[i+c]=y;peak=Math.Max(peak,Math.Abs(y));
                }
                if(transition>0 && --transition==0)prior=null;
            }
            Volatile.Write(ref cursor,pos&historyMask);
            gain=target;
            if(silent || !running || source!=pipe)Array.Clear(output,offset,n);
            else Buffer.BlockCopy(work,0,output,offset,n);
            pipe.peak=peak;
            pipe.starved=0;
            Interlocked.Add(ref pipe.frames,n/8);
            Interlocked.Exchange(ref pipe.lastSample,Stopwatch.GetTimestamp());
            return count;
        }
        // Pack L and R in a single complex FFT, then recover both spectra.
        // This averages magnitudes, so opposite-polarity channels do not cancel.
        const int BandCount=64;
        readonly Complex[] fft;
        readonly int fftBits;
        readonly float[] window;
        readonly int[] edges=new int[BandCount+1];
        readonly double[] lift=new double[BandCount];
        readonly byte[] bands=new byte[BandCount];
        static float[] Hann(int n){
            var win=new float[n];
            for(int i=0;i<n;i++)win[i]=.5f-.5f*(float)Math.Cos(2*Math.PI*i/(n-1));
            return win;
        }
        void ConfigureBands(int hz){
            double span=Math.Log(1+(Math.Min(15500,hz*.46)-32)/420);
            for(int i=0;i<=BandCount;i++){
                double f=32+420*(Math.Exp(span*i/BandCount)-1);
                edges[i]=Math.Min(fft.Length/2-1,Math.Max(1,(int)Math.Round(f*fft.Length/hz)));
                if(i>0)lift[i-1]=Math.Min(17,Math.Max(-3,Math.Log(f/190,2)*3.0));
            }
        }
        public string Spectrum(long available){
            int pos=Volatile.Read(ref cursor);
            int n=fft.Length,missing=n-(int)Math.Min(available,n);
            for(int i=0;i<n;i++){
                int k=(pos-n+i)&historyMask;
                float weight=i<missing?0:window[i];
                fft[i].X=history[k].X*weight;
                fft[i].Y=history[k].Y*weight;
            }
            FastFourierTransform.FFT(true,fftBits,fft);
            for(int i=0;i<BandCount;i++){
                int end=Math.Max(edges[i]+1,edges[i+1]);
                double left=0,right=0;
                for(int k=edges[i];k<end;k++){
                    var a=fft[k];var b=fft[n-k];
                    double lx=a.X+b.X,ly=a.Y-b.Y,rx=a.Y+b.Y,ry=b.X-a.X;
                    left=Math.Max(left,lx*lx+ly*ly);
                    right=Math.Max(right,rx*rx+ry*ry);
                }
                double amplitude=(Math.Sqrt(left)+Math.Sqrt(right))*.25;
                double db=20*Math.Log10(Math.Max(1e-8,amplitude))+lift[i];
                bands[i]=(byte)Math.Max(0,Math.Min(255,Math.Round(2*(db+120))));
            }
            return Convert.ToBase64String(bands);
        }
    }

    // COM device notifications never touch the render thread directly.
    internal sealed class OutputChange : NAudio.CoreAudioApi.Interfaces.IMMNotificationClient {
        readonly Action<PlayerCommand> enqueue;
        public OutputChange(Action<PlayerCommand> enqueue){this.enqueue=enqueue;}
        public void OnDefaultDeviceChanged(DataFlow flow,Role role,string key){
            if(flow==DataFlow.Render && role==Role.Multimedia)
                enqueue(new PlayerCommand{op="route",id=key});
        }
        public void OnDeviceStateChanged(string key,DeviceState state){}
        public void OnDeviceAdded(string key){}
        public void OnDeviceRemoved(string key){}
        public void OnPropertyValueChanged(string key,PropertyKey property){}
    }

    // Commands and output lifecycle run on a dedicated control thread. A
    // transport token distinguishes late messages after seek, skip or pause.
    internal sealed class NativePlayer : IDisposable {
        const int latency=50;
        readonly string executable;
        readonly Action<object> post;
        readonly BlockingCollection<PlayerCommand> commands=new BlockingCollection<PlayerCommand>();
        readonly Thread control;
        readonly Stopwatch time=Stopwatch.StartNew();
        volatile bool closing;
        Track track;
        string id="";
        int token,rate=48000;
        float volume=1;
        double position;
        double[] eq;
        bool playing,started,meter,silent;
        long meterFrame=-1;
        long since,lastUpdate,idleAt,stalledAt,lastRecovery=-10000;
        double renderedDuration;
        MMDeviceEnumerator deviceEvents;
        OutputChange callback;
        WasapiOut player;
        MMDevice endpoint;
        FloatBus bus;
        PcmPipe pipe;
        public NativePlayer(string root,Action<object> send){
            executable=Path.Combine(root,"ffmpeg.exe");post=send;
            control=new Thread(Loop){Name="Sona audio transport",IsBackground=true};
            control.SetApartmentState(ApartmentState.MTA);control.Start();
        }
        public void Post(PlayerCommand command){
            if(closing)return;
            try{commands.Add(command);}catch(InvalidOperationException){}
        }
        public static void ReadDuration(string exe,Track track){
            string ext=Path.GetExtension(track.path).ToLowerInvariant();
            if(ext==".mp3" || ext==".aac"){
                try{
                    double frames=LocalDecoder.FrameDuration(track.path,ext==".mp3");
                    if(frames>0){track.seconds=frames;return;}
                }catch(Exception){}
            }else if(track.seconds>0)return;
            try{
                using(var reader=LocalDecoder.Open(track.path)){
                    double duration=reader.TotalTime.TotalSeconds;
                    if(duration>0){track.seconds=duration;return;}
                }
            }catch(Exception){}
            if(track.seconds>0 || !LocalDecoder.UseExternal(exe))return;
            try{
                var info=new ProcessStartInfo(exe,"-nostdin -hide_banner -protocol_whitelist file,pipe -i \""+track.path+"\""){
                    UseShellExecute=false, CreateNoWindow=true, RedirectStandardError=true
                };
                using(var p=Process.Start(info)){
                    var read=p.StandardError.ReadToEndAsync();
                    if(!p.WaitForExit(4000)){p.Kill();return;}
                    var duration=Regex.Match(read.Result,@"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)");
                    if(duration.Success)track.seconds=double.Parse(duration.Groups[1].Value)*3600+
                        double.Parse(duration.Groups[2].Value)*60+double.Parse(duration.Groups[3].Value,CultureInfo.InvariantCulture);
                }
            }catch(Exception){}
        }
        void OpenDevice(){
            if(player!=null)return;
            using(var devices=new MMDeviceEnumerator())
                endpoint=devices.GetDefaultAudioEndpoint(DataFlow.Render,Role.Multimedia);
            rate=endpoint.AudioClient.MixFormat.SampleRate;
            if(rate<8000 || rate>768000)throw new InvalidOperationException("Unsupported endpoint");
            bus=new FloatBus(rate){volume=volume,silent=silent,tone=eq==null?null:new ToneStack(rate,eq)};
            var output=new WasapiOut(endpoint,AudioClientShareMode.Shared,true,latency);
            player=output;
            output.Init(bus);
            output.PlaybackStopped+=(s,e)=>{
                if(e.Exception!=null && player==output && !closing)Post(new PlayerCommand{op="deviceError",track=track});
            };
        }
        void DropPipe(){
            if(bus!=null){bus.running=false;bus.source=null;}
            var old=pipe;pipe=null;if(old!=null)old.Dispose();
            started=false;stalledAt=0;
        }
        void Release(){
            DropPipe();
            var previous=player;player=null;bus=null;
            if(previous!=null){
                try{previous.Stop();}catch{}
                try{previous.Dispose();}catch{}
            }
            if(endpoint!=null){try{endpoint.Dispose();}catch{}endpoint=null;}
        }
        void Start(){
            if(track==null)return;
            OpenDevice();
            if(pipe==null){
                renderedDuration=0;
                pipe=new PcmPipe(executable,track,rate,position);
                bus.source=pipe;meterFrame=-1;
                bus.tone=eq==null?null:new ToneStack(rate,eq);
            }
            bus.silent=silent;bus.volume=volume;
            playing=true;started=false;since=time.ElapsedMilliseconds;stalledAt=0;
        }
        void Event(string name){
            if(!closing)post(new {kind="transport",action=name,id=id,token=token,position=position,duration=renderedDuration,rate=rate});
        }
        void Command(PlayerCommand cmd){
            if(cmd.op=="route" || cmd.op=="deviceError"){
                if(endpoint==null || (cmd.op=="route" && endpoint.ID==cmd.id))return;
                if(cmd.op=="deviceError"){
                    if(cmd.track!=track)return;
                    if(time.ElapsedMilliseconds-lastRecovery<1500)throw new IOException();
                    lastRecovery=time.ElapsedMilliseconds;
                }
                if(playing)Event("waiting");
                Release();
                if(playing)Start();
                return;
            }
            silent=cmd.silent;
            if(bus!=null)bus.silent=silent;
            if(cmd.op=="volume"){
                volume=(float)Math.Max(0,Math.Min(1,cmd.value));if(bus!=null)bus.volume=volume;return;
            }
            if(cmd.op=="meter"){meter=cmd.value>0;return;}
            if(cmd.op=="eq"){
                eq=cmd.eq;
                if(eq!=null && (eq.Length!=7 || Array.Exists(eq,n=>Double.IsNaN(n)||Math.Abs(n)>24)))eq=null;
                if(bus!=null)bus.tone=eq==null?null:new ToneStack(rate,eq);
                return;
            }
            if(cmd.op=="clear"){
                Release();track=null;id="";playing=false;position=0;return;
            }
            if(cmd.op=="load"){
                DropPipe();if(player!=null)player.Pause();
                track=cmd.track;id=cmd.id;token=cmd.token;playing=false;
                idleAt=time.ElapsedMilliseconds;position=0;renderedDuration=0;return;
            }
            if(track==null || id!=cmd.id || token>cmd.token)return;
            token=cmd.token;
            if(cmd.op=="seek" || cmd.op=="seekPaused"){
                DropPipe();position=Math.Max(0,cmd.value);
                if(cmd.op=="seek"){Start();}
                else{playing=false;idleAt=time.ElapsedMilliseconds;Event("seeked");}
            }else if(cmd.op=="play"){
                if(playing)return;
                Start();
            }else if(cmd.op=="pause"){
                playing=false;started=false;idleAt=time.ElapsedMilliseconds;
                if(bus!=null)bus.running=false;
                if(player!=null)player.Pause();
                if(pipe!=null)position=pipe.origin+Math.Max(0,Interlocked.Read(ref pipe.frames)/(double)rate-latency*.001);
                Event("paused");
            }
        }
        void Pulse(){
            long now=time.ElapsedMilliseconds;
            if(!playing){
                if(player!=null && now-idleAt>12000)Release();
                return;
            }
            if(pipe==null)return;
            if(!started){
                if(pipe.buffer.BufferedBytes<rate*8/16 && !pipe.finished){
                    if(now-since>10000)throw new TimeoutException();
                    return;
                }
                if(pipe.finished && pipe.buffer.BufferedBytes==0){
                    if(pipe.failed && (track.seconds<=0 || position<track.seconds-.2))throw new IOException();
                    Finish();return;
                }
                bus.running=true;
                if(player.PlaybackState!=PlaybackState.Playing)player.Play();
                started=true;lastUpdate=now;Event("playing");
            }
            long frames=Interlocked.Read(ref pipe.frames);
            if(renderedDuration==0 && pipe.origin==0 && pipe.finished && !pipe.failed){
                // The producer has reached EOF. Its total includes samples still in the buffer.
                renderedDuration=pipe.decodedBytes/(8.0*rate);
            }
            if(frames==0 && now-since>5000)throw new IOException();
            double elapsed=(Stopwatch.GetTimestamp()-Interlocked.Read(ref pipe.lastSample))/(double)Stopwatch.Frequency;
            position=pipe.origin+Math.Max(0,frames/(double)rate-latency*.001);
            if(pipe.finished && pipe.buffer.BufferedBytes==0 && frames>0 && elapsed>latency*.001+.02){
                if(pipe.failed)throw new IOException();
                Finish();return;
            }
            if(pipe.starved!=0 && !pipe.finished){
                if(stalledAt==0)stalledAt=now;
                if(now-stalledAt>10000)throw new TimeoutException();
            }else stalledAt=0;
            if(now-lastUpdate>=88){
                lastUpdate=now;
                Event(stalledAt!=0 && now-stalledAt>115?"waiting":"tick");
            }
            if(meter && frames>0 && frames!=meterFrame && !closing){
                meterFrame=frames;
                post(new {kind="spectrum",id=id,token=token,values=bus.Spectrum(frames)});
            }
        }
        void Finish(){
            if(pipe!=null)position=pipe.origin+Interlocked.Read(ref pipe.frames)/(double)pipe.rate;
            playing=false;idleAt=time.ElapsedMilliseconds;DropPipe();
            if(player!=null)player.Pause();
            Event("ended");
        }
        void Loop(){
            try{
                try{
                    callback=new OutputChange(Post);
                    deviceEvents=new MMDeviceEnumerator();
                    deviceEvents.RegisterEndpointNotificationCallback(callback);
                }catch(Exception){}
                while(!closing){
                    try{
                        PlayerCommand cmd;
                        int timeout=playing?(meter?12:32):300;
                        if(commands.TryTake(out cmd,timeout)){
                            Command(cmd);
                            while(!closing && commands.TryTake(out cmd))Command(cmd);
                        }
                        if(!closing)Pulse();
                    }catch(Exception){
                        playing=false;Release();if(!closing)Event("error");
                    }
                }
            }finally{
                Release();
                if(deviceEvents!=null){
                    try{deviceEvents.UnregisterEndpointNotificationCallback(callback);deviceEvents.Dispose();}catch{}
                }
            }
        }
        public void Dispose(){
            if(closing)return;
            closing=true;commands.CompleteAdding();
            control.Join(1500);
        }
    }
}
