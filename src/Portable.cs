using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace Sona {
    public sealed partial class PlayerWindow {
        static readonly string[] PortableKeys={"player","studio","sona.split","sona.both"};
        // Rebuild only the player's four localStorage entries on a new
        // WebView profile. Never overwrite newer settings inside a live profile.
        string Mirror {get{return Path.Combine(storage,"preferences.json");}}
        async Task RestorePreferences(){
            if(!File.Exists(Mirror))return;
            try{
                var dict=json.Deserialize<Dictionary<string,string>>(File.ReadAllText(Mirror));
                var safe=new Dictionary<string,string>();
                foreach(var k in PortableKeys){
                    string v;
                    if(!dict.TryGetValue(k,out v) || v==null)continue;
                    if(k=="player" || k=="studio"){
                        if(!v.StartsWith("{") || json.DeserializeObject(v)==null)continue;
                    }
                    safe[k]=v;
                }
                var body=json.Serialize(safe);
                await core.AddScriptToExecuteOnDocumentCreatedAsync("if (location.origin==='https://sona.example'){for (const [k,v] of Object.entries("+body+")){if(localStorage.getItem(k)===null)localStorage.setItem(k,v);}}");
            }catch(Exception e){System.Diagnostics.Debug.WriteLine(e.Message);}
        }
        string lastMirror;
        void MirrorPreferences(string body){
            if(body.Length>8000000 || body==lastMirror)return;
            var data=json.Deserialize<Dictionary<string,string>>(body);
            if(data==null || !data.ContainsKey("player") || data.Keys.Any(k=>!PortableKeys.Contains(k)))return;
            var temp=Mirror+".tmp";
            File.WriteAllText(temp,body,new UTF8Encoding(false));
            if(File.Exists(Mirror))File.Replace(temp,Mirror,null);
            else File.Move(temp,Mirror);
            lastMirror=body;
        }
    }
}
