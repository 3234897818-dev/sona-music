using System;
using System.IO;
using System.Text;

namespace Sona {
    public sealed partial class PlayerWindow {
        // Only manually selected assets are copied into this user's application directory.
        // IDs have to be present in the current library before being used as file names.
        string Assets {get {return Path.Combine(storage,"Media");}}

        string LocalArt(string key,Track track) {
            string custom=Path.Combine(Assets,key+".custom");
            if(File.Exists(custom))return custom;
            if(track.embedded)return null;
            if(!String.IsNullOrEmpty(track.artFile) && File.Exists(track.artFile))return track.artFile;
            foreach(string ext in new[]{".jpg",".png",".jpeg",".webp"}) {
                string path=Path.ChangeExtension(track.path,ext);
                if(File.Exists(path))return path;
            }
            return null;
        }

        static string ImageType(byte[] data) {
            if(data==null || data.Length<20)return null;
            if(data[0]==255 && data[1]==216 && data[2]==255)return "image/jpeg";
            if(data[0]==137 && data[1]==80 && data[2]==78 && data[3]==71 &&
               data[4]==13 && data[5]==10 && data[6]==26 && data[7]==10)return "image/png";
            if(Encoding.ASCII.GetString(data,0,4)=="RIFF" && Encoding.ASCII.GetString(data,8,4)=="WEBP")return "image/webp";
            return null;
        }

        static void SaveImport(string path,byte[] data) {
            var temp=path+"."+Guid.NewGuid().ToString("N")+".part";
            try {
                File.WriteAllBytes(temp,data);
                if(File.Exists(path))File.Replace(temp,path,null);
                else File.Move(temp,path);
            } finally {
                if(File.Exists(temp))File.Delete(temp);
            }
        }

        void FindMedia(string command) {
            var fields=command.Split(':');
            Track track;
            if(fields.Length!=3 || !tracks.TryGetValue(fields[1],out track))return;
            string kind=fields[0],id=fields[1],mode=fields[2];
            bool art=kind=="art";
            if(!art && kind!="words")return;
            try {
                if(mode=="pick") {
                    var chooser=new Microsoft.Win32.OpenFileDialog {
                        Title=art?"为当前歌曲选取封面":"导入本地歌词",
                        Filter=art?"封面图片|*.jpg;*.jpeg;*.png;*.webp":"歌词|*.lrc;*.txt;*.elrc;*.yrc",
                        CheckFileExists=true
                    };
                    if(chooser.ShowDialog(this)!=true)return;
                    Directory.CreateDirectory(Assets);
                    if(art) {
                        if(new FileInfo(chooser.FileName).Length>8000000)throw new InvalidDataException();
                        var data=File.ReadAllBytes(chooser.FileName);
                        if(ImageType(data)==null)throw new InvalidDataException();
                        SaveImport(Path.Combine(Assets,id+".custom"),data);
                        CancelJob("cover");CoverStatus(id,track);Report(id,"cover","已切换为本地封面");
                        Send(new {kind=kind,id=id,ok=true});
                        return;
                    }
                    ImportLyrics(id,chooser.FileName);
                } else if(mode!="offline" || art)return;
                CancelJob("listen");CancelJob("lookup");CancelJob("translate");
                PublishWords(id,track);
            } catch(Exception) {
                if(!quitting)Send(new {kind=kind,id=id,ok=false,error=true,manual=mode=="pick"});
            }
        }
    }
}
