using System;
using System.IO;
using System.Collections.Generic;
using System.Diagnostics;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Security.Cryptography;

namespace Sona {
    // Optional local-only worker. Takes indexed words over two anonymous pipes.
    // Never starts a program from the PATH, song folder or process working folder.
    internal static class LocalTranslation {
        const string WorkerHash="43AF53D60CA412F62BD76D88EF2CDB8C99E7F779AC9B41F62E246EFAD203C95C";
        const string WeightHash="E429C2C583A1BB46AF73B0193A1FBF1C2D5B687C2C1EAC00205D19FB0938AD5A";
        const string PiecesHash="D544ABD30BD60BF9472ED93A79986B11D684444B286F54BFB2ECF03090872C1D";
        const int Vocabulary=65001;
        static readonly SemaphoreSlim slots=new SemaphoreSlim(1,1);
        static string DirectoryOfPack(){
            string app=AppDomain.CurrentDomain.BaseDirectory;
            string user=PlayerWindow.UserStorageRoot;
            foreach(var root in new[]{app,user}){
                var path=Path.Combine(root,"Translation");
                if(File.Exists(Path.Combine(path,"SonaTranslate.exe")) &&
                   File.Exists(Path.Combine(path,"opus-en-zh.int8")) &&
                   File.Exists(Path.Combine(path,"pieces.bin")))return path;
            }
            return null;
        }
        public static bool Available {get{return DirectoryOfPack()!=null;}}
        static FileStream Check(string folder,string name,string hash){
            var stream=new FileStream(Path.Combine(folder,name),FileMode.Open,FileAccess.Read,FileShare.Read,65536,FileOptions.SequentialScan);
            try {
                using(var alg=SHA256.Create()){
                    if(!String.Equals(BitConverter.ToString(alg.ComputeHash(stream)).Replace("-",""),hash,StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("翻译包的文件不匹配，请使用同版本的官方发布包。");
                }
                stream.Position=0;
                return stream;
            } catch {stream.Dispose();throw;}
        }
        sealed class Pieces {
            readonly string[] output=new string[Vocabulary];
            readonly float[] score=new float[Vocabulary];
            readonly Dictionary<string,ushort> input=new Dictionary<string,ushort>(StringComparer.Ordinal);
            readonly int maxLength;
            public Pieces(Stream data){
                var reader=new BinaryReader(data,Encoding.UTF8,true);
                for(ushort i=0;i<Vocabulary;i++){
                    score[i]=reader.ReadSingle();
                    string text=Encoding.UTF8.GetString(reader.ReadBytes(reader.ReadUInt16()));
                    output[i]=text;
                    if(score[i] < -1000000)continue;
                    input[text]=i;maxLength=Math.Max(maxLength,text.Length);
                }
            }
            public List<ushort> Encode(string text){
                var s=new StringBuilder();
                bool space=true;
                foreach(char c in text.Normalize(NormalizationForm.FormKC).Replace('’','\'').Replace('‘','\'').Replace('“','"').Replace('”','"')){
                    if(Char.IsControl(c)||Char.IsWhiteSpace(c)){space=true;continue;}
                    if(space)s.Append('\u2581');
                    space=false;s.Append(c);
                }
                var line=s.ToString();
                int n=line.Length;
                if(n==0)return null;
                var best=new float[n+1];
                var prev=new int[n+1];
                var token=new ushort[n+1];
                for(int i=1;i<=n;i++)best[i]=float.NegativeInfinity;
                for(int i=0;i<n;i++){
                    if(best[i]-100>best[i+1]){best[i+1]=best[i]-100;prev[i+1]=i;token[i+1]=1;}
                    int end=Math.Min(n,i+maxLength);
                    for(int j=i+1;j<=end;j++){
                        ushort id;
                        if(!input.TryGetValue(line.Substring(i,j-i),out id))continue;
                        var cost=score[id]+best[i];
                        if(cost>best[j]){best[j]=cost;prev[j]=i;token[j]=id;}
                    }
                }
                var ids=new List<ushort>();
                ids.Add(0); // EOS
                for(int p=n;p>0;p=prev[p])ids.Add(token[p]);
                ids.Add(5); // >>cmn_Hans<< (simplified Mandarin)
                ids.Reverse();
                return ids.Count<=128?ids:null;
            }
            public string Decode(BinaryReader reader){
                int count=reader.ReadUInt16();
                if(count>128)throw new InvalidDataException();
                var sb=new StringBuilder();
                for(int i=0;i<count;i++){
                    ushort k=reader.ReadUInt16();
                    if(k>=Vocabulary)throw new InvalidDataException();
                    if(k>1 && !output[k].StartsWith(">>",StringComparison.Ordinal))sb.Append(output[k]);
                }
                string text=sb.ToString().Replace('\u2581',' ').Trim();
                return System.Text.RegularExpressions.Regex.Replace(text,@"\s+([，。！？,;:!?])","$1");
            }
        }
        static Pieces tokenizer;
        static string[] Run(string[] lines, CancellationToken ct){
            var result=new string[lines.Length];
            var pack=DirectoryOfPack();
            if(pack==null)throw new FileNotFoundException("未安装英译中离线包。");
            var known=new Dictionary<string,string>(StringComparer.Ordinal);
            using(var program=Check(pack,"SonaTranslate.exe",WorkerHash))
            using(var model=Check(pack,"opus-en-zh.int8",WeightHash))
            using(var pieces=Check(pack,"pieces.bin",PiecesHash))
            using(var lifetime=CancellationTokenSource.CreateLinkedTokenSource(ct)){
                if(tokenizer==null)tokenizer=new Pieces(pieces);
                var info=new ProcessStartInfo(program.Name){
                    CreateNoWindow=true,UseShellExecute=false,WorkingDirectory=pack,
                    RedirectStandardInput=true,RedirectStandardOutput=true
                };
                ct.ThrowIfCancellationRequested();
                using(var worker=Process.Start(info)){
                    Action stop=delegate{
                        try{if(!worker.HasExited)worker.Kill();}catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}
                    };
                    try{
                        lifetime.CancelAfter(TimeSpan.FromMinutes(4));
                        using(lifetime.Token.Register(stop)){
                            var send=new BinaryWriter(worker.StandardInput.BaseStream);
                            var recv=new BinaryReader(worker.StandardOutput.BaseStream);
                            for(int i=0;i<lines.Length;i++){
                                lifetime.Token.ThrowIfCancellationRequested();
                                string line=(lines[i]??"").Trim();
                                result[i]="";
                                if(line.Length==0 || line.Length>512)continue;
                                string previous; if(known.TryGetValue(line,out previous)){result[i]=previous;continue;}
                                var ids=tokenizer.Encode(line);
                                if(ids==null){result[i]="";continue;}
                                send.Write((ushort)ids.Count);
                                foreach(ushort id in ids)send.Write(id);
                                send.Flush();
                                result[i]=tokenizer.Decode(recv);
                                known[line]=result[i];
                            }
                            send.Write((ushort)0);send.Flush();
                            if(!worker.WaitForExit(1500)||worker.ExitCode!=0)throw new IOException("离线翻译进程未正常完成。");
                        }
                        return result;
                    } catch(IOException){ct.ThrowIfCancellationRequested();throw;}
                    finally{stop();}
                }
            }
        }
        public static async Task<string[]> TranslateAsync(string[] lines,CancellationToken token){
            if(lines==null)throw new ArgumentNullException("lines");
            if(lines.Length>1500)throw new ArgumentException("翻译行数过多。");
            if(lines.Length==0)return new string[0];
            await slots.WaitAsync(token).ConfigureAwait(false);
            try {return await Task.Run(()=>Run(lines,token),token).ConfigureAwait(false);}
            finally {slots.Release();}
        }
    }
}



