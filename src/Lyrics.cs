using System;
using System.IO;
using System.Text;

namespace Sona {
    public sealed partial class PlayerWindow {
        // A local bilingual LRC can contain two lines with the same timestamp.
        // Alternatively, store a second file: name.lrc plus name.zh.lrc.
        static string ReadWords(string path) {
            if(!File.Exists(path) || new FileInfo(path).Length>1000000)return "";
            try {return File.ReadAllText(path,new UTF8Encoding(false,true));}
            catch(DecoderFallbackException) {return File.ReadAllText(path,Encoding.GetEncoding(936));}
        }

        static string Companion(string path) {
            string extra=Path.ChangeExtension(path,".zh.lrc");
            try {return ReadWords(extra);}
            catch(IOException) {return "";}
            catch(UnauthorizedAccessException) {return "";}
        }

        // Keep imported text and its possible translation together, never writing
        // alongside the user's music or retaining the import path.
        sealed class LocalText {
            public string original {get;set;}
            public string translation {get;set;}
        }

        void ImportLyrics(string id,string file) {
            var text=ReadWords(file);
            if(String.IsNullOrWhiteSpace(text) || text.IndexOf('\0')>=0)throw new InvalidDataException();
            var pair=new LocalText {original=text,translation=Companion(file)};
            SaveImport(Path.Combine(Assets,id+".lyrics.json"),Encoding.UTF8.GetBytes(json.Serialize(pair)));
        }

        LocalText LocalLyrics(string id,Track track) {
            string manual=Path.Combine(Assets,id+".lyrics.json");
            if(File.Exists(manual)) {
                var pair=json.Deserialize<LocalText>(File.ReadAllText(manual,Encoding.UTF8));
                if(pair!=null && !String.IsNullOrWhiteSpace(pair.original)) {
                    if(String.IsNullOrWhiteSpace(pair.translation))pair.translation=SafeRead(track.translationFile);
                    if(String.IsNullOrWhiteSpace(pair.translation))pair.translation=Companion(track.path);
                    return pair;
                }
            }
            string text=SafeRead(track.wordFile);
            if(String.IsNullOrWhiteSpace(text))foreach(string extension in new[]{".elrc",".yrc",".lrc"}) {
                text=ReadWords(Path.ChangeExtension(track.path,extension));
                if(!String.IsNullOrWhiteSpace(text))break;
            }
            if(String.IsNullOrWhiteSpace(text))text=track.lyric??"";
            string tr=SafeRead(track.translationFile);
            return new LocalText {original=text,translation=String.IsNullOrWhiteSpace(tr)?Companion(track.path):tr};
        }

        void PublishWords(string id,Track track) {
            usingWebText=false;
            var pair=LocalLyrics(id,track);
            bool heard=false;
            if(String.IsNullOrWhiteSpace(pair.original)){
                pair.original=Transcript(id,track);
                heard=!String.IsNullOrWhiteSpace(pair.original);
            }
            if(!quitting)Send(new {kind="words",id=id,text=pair.original,translation=pair.translation,
                                  machine=heard,source=heard?"本机听写 · 可能有误":"本地歌词",
                                  ok=!String.IsNullOrWhiteSpace(pair.original)});
        }
    }
}
