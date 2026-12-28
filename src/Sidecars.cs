using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace Sona {
    // Scan on the library worker. Never write to the media tree. Only the host
    // reads the resulting file names; no paths are exposed to the WebView.
    internal static class Sidecars {
        static readonly StringComparer Compare=StringComparer.OrdinalIgnoreCase;
        static readonly string[] Art={".jpg",".png",".jpeg",".webp"};
        static readonly string[] Words={".elrc",".yrc",".lrc"};
        static readonly HashSet<string> Audio=new HashSet<string>((
            ".mp3 .flac .wav .aac .ogg .m4a .opus .oga .weba .webm .ape .wma .aif .aiff .aifc .alac .wv .tta .mp2 .mpc .ac3 .dts .m4b .dsf .dff .caf .mka .tak .ofr .spx .amr").Split(' '),Compare);
        static readonly HashSet<string> Generic=new HashSet<string>(new[]{"cover","front","folder"},Compare);
        static readonly Regex Prefix=new Regex(
            @"^(?:(?:cd|disc)\s*\d{1,2}\s*[-._ ]\s*)?(?:\d{1,3}\s*[.)、_]\s*(?=\D)|\d{1,3}\s*-\s+|0\d{1,2}\s+)(?=\S)",
            RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
        static readonly Regex Locale=new Regex(
            @"(?:[._ -]|\[|\()(?<lang>zh(?:[-_](?:hans|hant|cn|tw|hk))?|cn|chs|cht|中文|中译|翻译|简中|繁中|en(?:[-_](?:us|gb))?|eng|英文)(?:\]|\))?$",
            RegexOptions.CultureInvariant|RegexOptions.IgnoreCase);
        static readonly Regex Dashes=new Regex(@"\s*[-‐‑‒–—―﹣]\s*");
        static readonly Regex Spaces=new Regex(@"[\s_]+");

        static string Canonical(string value) {
            if(String.IsNullOrWhiteSpace(value))return "";
            try{return Spaces.Replace(value.Normalize(NormalizationForm.FormKC)," ").Trim();}
            catch(ArgumentException){return "";}
        }
        static string Key(string name) {return Dashes.Replace(Canonical(name),"-");}
        static string Clean(string name) {return Key(Prefix.Replace(Canonical(name),""));}
        static string AlbumKey(Track t) {
            string album=Canonical(t.album);
            string artist=Canonical(t.albumArtist);
            if(artist=="" && t.tagArtist)artist=Canonical(t.artist);
            return album=="" || artist=="" || artist=="未知歌手" ? "" : artist+"\n"+album;
        }

        // Do not remove parenthesized mix/live/version text. Only drop a track
        // prefix when punctuation or a leading zero makes it unambiguous.
        static string[] Aliases(Track t) {
            string name=Path.GetFileNameWithoutExtension(t.path);
            var result=new List<string>{Key(name),Clean(name)};
            string title=Key(t.title),artist=Key(t.artist);
            if(title!="" && artist!="" && artist!="未知歌手" && (t.tagTitle || t.tagArtist)){
                result.Add(artist+"-"+title);
                result.Add(title+"-"+artist);
            }
            string clean=Clean(name);
            int sep=clean.IndexOf('-');
            if(sep>0 && clean.LastIndexOf('-')==sep && sep+1<clean.Length)
                result.Add(clean.Substring(sep+1)+"-"+clean.Substring(0,sep));
            if(t.tagTitle)result.Add(title);
            return result.Where(k=>k!="").Distinct(Compare).ToArray();
        }

        enum Kind { Image, Original, Chinese }
        sealed class Candidate {
            public string path,stem;
            public Kind kind;
            public int rank;
        }
        sealed class Index {
            readonly Dictionary<string,List<Candidate>> map=new Dictionary<string,List<Candidate>>(Compare);
            readonly Dictionary<string,Track> owners=new Dictionary<string,Track>(Compare);
            public int audioCount;
            public bool incomplete;
            public void Claim(Track t,string[] names) {
                foreach(var name in names) {
                    Track other;
                    if(!owners.TryGetValue(name,out other))owners[name]=t;
                    else if(other!=t)owners[name]=null;
                }
            }
            void Add(string key,Candidate value) {
                if(key=="")return;
                List<Candidate> choices;
                if(!map.TryGetValue(key,out choices))map[key]=choices=new List<Candidate>();
                choices.Add(value);
            }
            public void Register(FileInfo file) {
                string ext=file.Extension.ToLowerInvariant();
                var kind=Kind.Image;
                int rank=Array.IndexOf(Art,ext);
                if(rank<0) {
                    rank=Array.IndexOf(Words,ext);
                    if(rank<0)return;
                    kind=Kind.Original;
                }
                if(file.Length==0 || file.Length>(kind==Kind.Image ? 10000000 : 1000000))return;
                string stem=Path.GetFileNameWithoutExtension(file.Name);
                if(kind!=Kind.Image) {
                    var m=Locale.Match(stem);
                    if(m.Success && m.Index>0) {
                        string tag=m.Groups["lang"].Value.ToLowerInvariant();
                        if(tag=="英文" || tag.StartsWith("en",StringComparison.Ordinal))rank+=10;
                        else {
                            kind=Kind.Chinese;
                            if(tag!="zh")rank+=tag=="zh-hans" || tag=="zh-cn"?4:8;
                        }
                        stem=stem.Substring(0,m.Index);
                    }
                }
                string key=Key(stem),clean=Clean(stem);
                var item=new Candidate {path=file.FullName,stem=stem,kind=kind,rank=rank};
                Add(key,item);
                if(!Compare.Equals(key,clean))Add(clean,item);
            }
            // Several formats for the same stem are fine. Never pick a winner
            // between equal names in different directories or competing stems.
            string Select(string key,Kind kind,bool requireOriginalKey) {
                List<Candidate> group;
                if(!map.TryGetValue(key,out group))return null;
                Candidate best=null;
                bool tied=false;
                foreach(var c in group) {
                    if(c.kind!=kind || (requireOriginalKey && !Compare.Equals(Key(c.stem),key)))continue;
                    if(best==null || c.rank<best.rank){best=c;tied=false;}
                    else if(c.rank==best.rank && !Compare.Equals(c.path,best.path))tied=true;
                }
                if(best==null)return null;
                if(tied)return "";
                foreach(var c in group) {
                    if(c.kind!=kind || (requireOriginalKey && !Compare.Equals(Key(c.stem),key)))continue;
                    if(!Compare.Equals(Path.GetDirectoryName(c.path),Path.GetDirectoryName(best.path)) ||
                       !Compare.Equals(c.stem,best.stem))return "";
                }
                return best.path;
            }
            public string Pick(Track t,string[] aliases,Kind kind,bool local,bool exactOnly) {
                if(incomplete)return null;
                string baseName=Key(Path.GetFileNameWithoutExtension(t.path));
                foreach(var alias in aliases) {
                    bool exact=Compare.Equals(alias,baseName);
                    if(exactOnly && !exact)continue;
                    if(kind==Kind.Image && Generic.Contains(alias))continue;
                    if(owners[alias]!=t && !(local && exact))continue;
                    string found=Select(alias,kind,exact);
                    if(found==null && !exactOnly && exact && owners[alias]==t)
                        found=Select(alias,kind,false);
                    if(found!=null)return found==""?null:found;
                }
                return null;
            }
            public string CommonArt() {
                if(incomplete)return null;
                foreach(string key in new[]{"cover","front","folder"}) {
                    string path=Select(key,Kind.Image,true);
                    if(!String.IsNullOrEmpty(path))return path;
                }
                return null;
            }
        }

        // Prune reparse points and hidden subdirectories, while allowing
        // hidden jacket files such as Folder.jpg in a selected album folder.
        static Index Scan(string root,bool recursive) {
            var index=new Index();
            if(String.IsNullOrWhiteSpace(root))return index;
            try {
                string full=Path.GetFullPath(root);
                if(recursive && Compare.Equals(full,Path.GetPathRoot(full)))return index;
                var todo=new Stack<Tuple<DirectoryInfo,int>>();
                todo.Push(Tuple.Create(new DirectoryInfo(full),0));
                int remaining=60000,folders=4096;
                while(todo.Count>0) {
                    var pair=todo.Pop();
                    if((pair.Item1.Attributes & FileAttributes.ReparsePoint)!=0)continue;
                    foreach(var entry in pair.Item1.EnumerateFileSystemInfos()) {
                        if(--remaining<0){index.incomplete=true;return index;}
                        var dir=entry as DirectoryInfo;
                        if(dir!=null) {
                            if(!recursive || (dir.Attributes & (FileAttributes.Hidden|FileAttributes.ReparsePoint|FileAttributes.System))!=0)continue;
                            if(pair.Item2>=14 || --folders<0){index.incomplete=true;return index;}
                            todo.Push(Tuple.Create(dir,pair.Item2+1));
                            continue;
                        }
                        var file=entry as FileInfo;
                        if(file==null)continue;
                        if(Audio.Contains(file.Extension))index.audioCount++;
                        if((file.Attributes & FileAttributes.ReparsePoint)==0)index.Register(file);
                    }
                }
            } catch(IOException){index.incomplete=true;}
              catch(UnauthorizedAccessException){index.incomplete=true;}
              catch(System.Security.SecurityException){index.incomplete=true;}
              catch(ArgumentException){index.incomplete=true;}
              catch(NotSupportedException){index.incomplete=true;}
            return index;
        }

        internal static void Match(List<Track> library,string extraFolder) {
            if(library==null || library.Count==0)return;
            var items=library.Where(t=>t!=null && !String.IsNullOrWhiteSpace(t.path)).ToArray();
            var names=new Dictionary<Track,string[]>();
            var extra=Scan(extraFolder,true);
            foreach(var t in items) {
                t.artFile=t.wordFile=t.translationFile=t.sharedArtTrack=null;
                names[t]=Aliases(t);
                extra.Claim(t,names[t]);
            }
            foreach(var group in items.GroupBy(t=>Path.GetDirectoryName(t.path),Compare)) {
                var local=Scan(group.Key,false);
                var tracks=group.ToArray();
                foreach(var t in tracks)local.Claim(t,names[t]);
                // Do not borrow the jacket of a mixed directory or one for
                // which the player has indexed only part of the audio files.
                string album=AlbumKey(tracks[0]);
                bool whole=local.audioCount==tracks.Length && !local.incomplete;
                bool uniform=whole && (tracks.Length==1 ||
                    (album!="" && tracks.All(t=>Compare.Equals(album,AlbumKey(t)))));
                string common=uniform?local.CommonArt():null;
                var siblings=tracks.Where(t=>t.embedded && AlbumKey(t)!="")
                    .GroupBy(AlbumKey,Compare).ToDictionary(g=>g.Key,
                        g=>g.Select(t=>t.path).OrderBy(path=>path,Compare).First(),Compare);
                foreach(var t in tracks) {
                    var aliases=names[t];
                    if(!t.embedded) {
                        t.artFile=local.Pick(t,aliases,Kind.Image,true,false) ?? common;
                        string sibling;
                        if(t.artFile==null && siblings.TryGetValue(AlbumKey(t),out sibling))
                            t.sharedArtTrack=sibling;
                        if(t.artFile==null && t.sharedArtTrack==null)
                            t.artFile=extra.Pick(t,aliases,Kind.Image,false,false);
                    }
                    bool embedded=!String.IsNullOrWhiteSpace(t.lyric);
                    t.wordFile=local.Pick(t,aliases,Kind.Original,true,embedded);
                    if(!embedded && t.wordFile==null)
                        t.wordFile=extra.Pick(t,aliases,Kind.Original,false,false);
                    t.translationFile=local.Pick(t,aliases,Kind.Chinese,true,false)
                        ?? extra.Pick(t,aliases,Kind.Chinese,false,false);
                }
            }
        }
    }
}
