using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using NAudio.Wave;

namespace Sona {
    // Worker receives local PCM through an anonymous pipe. No temporary sound files.
    internal static class LocalVoice {
        static readonly string Folder=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Voice");
        static readonly string Worker=Path.Combine(Folder,"SonaVoice.exe");
        static readonly string Model=Path.Combine(Folder,"small.bin");
        [DllImport("kernel32.dll")] static extern bool IsProcessorFeaturePresent(uint feature);
        public static bool Supported { get {return IsProcessorFeaturePresent(40);} }
        public static bool Available {get{return Supported && File.Exists(Worker) && File.Exists(Model);}}
        static void Check(string path,string expected){
            using(var sha=System.Security.Cryptography.SHA256.Create())
            using(var stream=File.OpenRead(path)){
                var value=BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","");
                if(!String.Equals(value,expected,StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("组件校验失败");
            }
        }
        static void Feed(Stream target,string path,CancellationToken stop) {
            using(var file=LocalDecoder.Open(path)) {
                ISampleProvider src=file.ToSampleProvider();
                if(src.WaveFormat.Channels>2)src=new StereoFold(src);
                if(src.WaveFormat.Channels==2)src=new NAudio.Wave.SampleProviders.StereoToMonoSampleProvider(src);
                if(src.WaveFormat.SampleRate!=16000)src=new NAudio.Wave.SampleProviders.WdlResamplingSampleProvider(src,16000);
                var samples=new float[8192];
                var bytes=new byte[32768];
                int count=0;
                for(;;) {
                    stop.ThrowIfCancellationRequested();
                    int n=src.Read(samples,0,samples.Length);
                    if(n==0)break;
                    if((count+=n)>16000*900)throw new InvalidDataException("Max length");
                    Buffer.BlockCopy(samples,0,bytes,0,n*4);
                    target.Write(bytes,0,n*4);
                }
            }
        }
        public static Task<string> RecognizeAsync(string file,CancellationToken stop) {
            return Task.Run(delegate {
                stop.ThrowIfCancellationRequested();
                if(!Available)throw new NotSupportedException();
                Check(Worker,"2FF035B3CE5C41EE34D1D84549DE1B94317CF1514F9E948C38295EAEB3A6F4D1");
                Check(Model,"ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb");
                stop.ThrowIfCancellationRequested();
                var opts=new ProcessStartInfo(Worker){
                    WorkingDirectory=Folder,CreateNoWindow=true,UseShellExecute=false,
                    RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
                    StandardOutputEncoding=Encoding.UTF8
                };
                using(var child=Process.Start(opts)){
                    Action end=delegate{try{if(!child.HasExited)child.Kill();}catch{}};
                    using(stop.Register(end)){
                        try {
                            try {child.PriorityClass=ProcessPriorityClass.BelowNormal;}catch{}
                            child.BeginErrorReadLine();
                            var result=child.StandardOutput.ReadToEndAsync();
                            using(var pipe=child.StandardInput.BaseStream)Feed(pipe,file,stop);
                            if(!child.WaitForExit(1200000))throw new TimeoutException();
                            stop.ThrowIfCancellationRequested();
                            if(child.ExitCode==3)return "";
                            if(child.ExitCode!=0)throw new InvalidDataException();
                            var text=result.GetAwaiter().GetResult().Trim();
                            return text.Length>500000 ? "" : text;
                        }finally{end();}
                    }
                }
            },stop);
        }
    }
}

