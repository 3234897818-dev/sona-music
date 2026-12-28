'use strict';
// Sona Music. Local first. All native requests use current, opaque library IDs.
const material=(()=>{
  let caps={},jobs={},credits={},source={},revision=0,pending=[],timer=0,translated=false,skip=false;
  const ask=(op,extra={})=>send('discover:'+JSON.stringify({id:current?.id||'',op,...extra}));
  const hasNet=()=>!!(caps.project||caps.share);
  const fetching=()=>jobs.listen?.busy||jobs.lookup?.busy;
  function note(node,text){node.append(make('p','matchHint',text));}
  function connect(key,on){
    prefs[key]=on;storePrefs();option(key,on);
    if(panelName==='matches')show();
  }
  function stop(job){ask('cancel',{job});}
  function accept(title,body,button,fn){
    const id=current?.id;
    promptBox(title,make('p','matchConsent',body),button,()=>{if(id===current?.id)fn();});
  }
  function listen(manual=true){
    if(!current || lyrics.length || fetching() || !caps.voice)return;
    if(manual)accept('本机听写','请只处理你有权转写的音频。音频留在本机，识别可能有误，结果会保存在本地。切歌会停止任务。','开始听写',()=>ask('listen',{manual:true}));
    else ask('listen');
  }
  function lookup(){
    if(!current || !hasNet() || fetching() || lyrics.length)return;
    accept('匹配本曲歌词','使用已配置的来源按歌名、歌手及专辑查找，时长在本机核对。仅在你有权获取并显示这首歌词时继续。结果只在当前曲目显示，不保存、不做机器翻译。','有权使用并查找',()=>ask('lookup',{manual:true}));
  }
  function cover(){
    if(!current || current.embedded || jobs.cover?.busy)return;
    accept('查找开放授权封面','按需向 Openverse 或 Wikimedia 发送歌手和专辑名（无专辑时用歌名），可能从文件名推断。仅接受许可可核验的封面，仅留在本次会话。Openverse 未背书或认证本软件。','查找本曲',()=>ask('cover',{manual:true}));
  }
  function translate(manual=false) {
    if(!current||!caps.translate||source.online||jobs.translate?.busy||!lyrics.length)return;
    const lines=lyrics.map(x=>x.body.trim());
    const clean=lines.filter(x=>x && !/^\[.*\]$/.test(x)).join(' ').toLowerCase();
    const likely=/\b(i|a|my|we|you|the|to|is|it|let|in|of|never|can|good|am|that|and|will|be|do|are|no|me|your|with|for|he|she|hello|love|on|this|was|one|just|here|go|oh|but|have|tonight|at|through|from|how)\b/.test(clean);
    if(!manual&&!likely)return;
    const indexes=[];
    for(let i=0;i<lines.length;i++) {
      const l=lines[i];
      if(!lyrics[i].translation && l.length<=470 && /[A-Za-z]/.test(l) && !/[\u3000-\u9fff\uac00-\ud7af]|https?:\/\/|^\[.*\]$/i.test(l))indexes.push(i);
    }
    if(!indexes.length){if(manual)notice('没有缺少译文的英文行');return;}
    const values=indexes.map(n=>lines[n]);
    if(indexes.length>1500 || JSON.stringify(values).length>560000){if(manual)notice('歌词过长，请使用本地译文');return;}
    const run=()=>{
      if(source.online)return;
      pending=indexes;
      if(!prefs.translate){prefs.translate=true;storePrefs();changeTranslation();}
      ask('translate',{revision,lines:values,manual});
    };
    if(manual)accept('本机英译中','仅处理你有权翻译的英文文本。保留已有译文，机器结果保存在本机，可能有误。','开始翻译',run);
    else run();
  }
  function schedule(){
    clearTimeout(timer);
    timer=setTimeout(()=>{
      if(!current||audio.paused||skip)return;
      if(prefs.autoArt&&!current.embedded&&!jobs.cover)ask('cover');
      if(prefs.autoListen&&!lyrics.length&&!jobs.listen&&!source.online&&!jobs.lookup)listen(false);
    },1450);
  }
  audio.addEventListener('playing',schedule);
  function empty(){clearTimeout(timer);jobs={};source={};credits={};translated=false;skip=false;revision++;pending=[];}
  function track(t){empty();ask('current',{id:t.id});}
  function words(msg){
    source={machine:!!msg.machine,online:!!msg.online,label:msg.source,credit:msg.credit,url:msg.url};
    revision++;pending=[];translated=false;
    current.hasWords=!!lyrics.length;
    for(const key of ['translate','listen','lookup'])if(jobs[key]?.busy)delete jobs[key];
    if(prefs.autoZh && prefs.translate && !skip && !source.online)translate();
    if(!audio.paused)schedule();
    refresh();
  }
  function option(k,v){
    if(!['autoArt','autoListen','autoZh','translate'].includes(k))return;
    if(!v && k!=='translate')stop({autoArt:'cover',autoListen:'listen',autoZh:'translate'}[k]);
    if(v && (k==='autoZh'||k==='translate') && prefs.autoZh && prefs.translate && !translated && !skip)translate();
    if(v&&(k==='autoListen'||k==='autoArt')){skip=false;schedule();}
  }
  function entry(){
    const b=btn('',()=>openPanel('matches'),'matchEntry');
    const text=make('span');text.append(make('strong','','音乐资料与翻译'),make('small','','封面、歌词、本机听写与英译中'));
    b.innerHTML=icon('note');b.append(text);
    const arrow=make('span','matchNext');arrow.innerHTML=icon('back');b.append(arrow);pane.append(b);
  }
  function setSwitch(k,name,detail,allowed,consent){
    const el=make('div','setting'), text=make('div');
    text.append(make('strong','',name),make('small','',detail));
    const toggle=btn('',()=>{
      if(prefs[k])connect(k,false);
      else accept(name,consent,'开启',()=>{
        if(k==='autoZh'&&!prefs.translate)applyOption('translate',true);
        connect(k,true);
      });
    },'switch');
    toggle.setAttribute('role','switch');toggle.setAttribute('aria-label',name);toggle.dataset.option=k;
    toggle.disabled=!allowed;toggle.setAttribute('aria-checked',String(allowed&&!!prefs[k]));
    el.append(text,toggle);pane.append(el);
  }
  function creditNode(el) {
    if(!credits.license)return;
    const detail=make('details','matchCredit');
    detail.append(make('summary','',credits.source+' · '+credits.license));
    note(detail,credits.attribution);
    for(const url of [credits.url,credits.creatorUrl,credits.licenseUrl])if(url)detail.append(make('div','matchLink',url));
    el.append(detail);
  }
  function onlineInfo(el){
    note(el,caps.project?'配置了项目网址，可按需查询 Wikimedia Commons。':'封面检索使用 Openverse，未经 Openverse 背书或认证。');
    if(!caps.project)el.append(make('div','matchLink','https://docs.openverse.org/terms_of_service.html'));
  }
  function status(){
    const box=$('#currentMaterial');if(!box||panelName!=='matches')return;
    const allCount=tracks.length;
    const local=tracks.filter(x=>x.embedded).length, words=tracks.filter(x=>x.hasWords).length;
    box.replaceChildren();
    const header=make('div','matchSummary');
    header.append(make('strong','','音乐库'),make('span','',allCount+' 首'));
    const bars=make('div','matchCounts');
    for(const [title,value] of [['已有封面',local],['已有歌词',words]]){
      const tile=make('div');
      tile.append(make('span','',title),make('strong','',String(value)));
      const rail=make('div','matchRail'),level=make('i');
      level.style.width=(allCount?100*value/allCount:0)+'%';rail.append(level);tile.append(rail);bars.append(tile);
    }
    box.append(header,bars);
    if(!current)return;
    const song=make('div','matchTrack'), thumb=make('img');thumb.alt='';thumb.src=current.art;
    thumb.onerror=()=>{thumb.onerror=null;thumb.src=current?.fallback||'';};
    const title=make('div');
    title.append(make('strong','',current.title),make('small','',[credits.source,current.hasWords?source.label||'已有歌词':'待补歌词',translated?'本机英译中':''].filter(Boolean).join(' · ')));
    song.append(thumb,title);box.append(song);creditNode(box);
    if(source.credit)note(box,source.credit);
    const ops=make('div','matchActions');
    if(!current.embedded)ops.append(btn('查找封面',cover,'quiet'));
    if(!lyrics.length){
      if(caps.voice&&!fetching())ops.append(btn('本机听写',()=>listen(),'quiet'));
      if(hasNet()&&!fetching())ops.append(btn('匹配歌词',lookup,'quiet'));
    }else if(!source.online && caps.translate && !jobs.translate?.busy && lyrics.some(l=>l.body&&!l.translation)){
      ops.append(btn('本机英译中',()=>translate(true),'quiet'));
    }
    if(source.machine||translated)ops.append(btn('清除机器结果',()=>{
      accept('清除本曲的机器结果','移除本曲保存的听写和机器译文。手动导入和原始文件会保留。','清除',()=>{
        skip=true;jobs={};ask('forget');});
    },'quiet'));
    for(const [op,j] of Object.entries(jobs))if(j.busy)ops.append(btn('停止'+({cover:'查图',listen:'听写',lookup:'查询',translate:'翻译'}[op]||'任务'),()=>stop(op),'quiet'));
    box.append(ops);
    for(const j of Object.values(jobs))if(j.message)box.append(make('small',j.busy?'matchBusy':'matchHint',j.message));
  }
  function show(){
    const y=pane.scrollTop;
    pane.replaceChildren();
    const box=make('div','matchCard');box.id='currentMaterial';pane.append(box);status();
    const directory=make('div','setting'),desc=make('div');
    desc.append(make('strong','','独立资料文件夹'),make('small','matchPath',caps.folder||'可另外选择存放歌词、译文和图片的文件夹'));
    directory.append(desc,btn(caps.folder?'更换':'选择',()=>ask('folder'),'quiet'));
    if(caps.folder)directory.append(btn('移除',()=>ask('detach'),'quiet'));
    pane.append(directory);
    setSwitch('autoArt','播放时查找封面','仅在缺少封面时查询。开放授权曲库有限，未匹配时保留风景图。',true,
      '播放时按需发送歌手和专辑名，缺少专辑时用歌名，曲目信息可能来自文件名。服务为 Openverse 或 Wikimedia。仅使用可核对许可的封面，不上传音频。');
    setSwitch('autoListen','缺词时自动听写',caps.voice?'播放后在本机识别人声。限 15 分钟内，伴奏、合唱会影响结果。':caps.cpu?'请使用完整安装器勾选本机人声听写。':'此电脑不支持听写所需的 AVX2 指令。',!!caps.voice,
      '仅在播放你有权转写的本地音频时开启。识别会占用部分 CPU，切换歌曲会停止。结果保存在本机。');
    setSwitch('autoZh','自动英译中',caps.translate?'优先使用已有中文译文，缺少时离线翻译英文行。机器译文仅供参考。':'请使用完整安装器勾选离线英译中。',!!caps.translate,
      '请仅为你有权翻译的本地歌词或听写文字启用。机器译文保存在本机，可通过「译」切换显示。在线来源的文字不会送入翻译。');
    const sources=make('details','matchCredit matchDetails');
    sources.append(make('summary','','来源与授权'));
    if(caps.project)onlineInfo(sources);
    note(sources,(hasNet()?('歌词可用来源 · '+[caps.project?'LRCLIB':'',caps.share?'LrcShare':''].filter(Boolean).join('、')):'此构建未配置在线歌词。LRCLIB 需要真实项目网址，LrcShare 需要应用授权。')+' 在线歌词按单曲确认，不会后台批量下载。');
    note(sources,'本机听写使用 Whisper，英译中使用 OPUS-MT。仅在你有权处理音频与文本时启用。');
    pane.append(sources);
    if(!caps.project)onlineInfo(pane);
    pane.scrollTop=y;
  }
  function refresh(){if(panelName==='matches')status();}
  function missing(el){
    const holder=make('div','listenActions');
    if(fetching()){
      const k=jobs.listen?.busy?'listen':'lookup';
      el.querySelector('p').textContent=jobs[k].message;
      holder.append(btn('停止',()=>stop(k),'quiet'));
    }else{
      const feedback=jobs.listen?.message||jobs.lookup?.message;
      if(feedback)el.querySelector('p').textContent=feedback;
      if(caps.voice)holder.append(btn('本机听写',()=>listen(),'primary'));
      if(hasNet())holder.append(btn('匹配歌词',lookup,'quiet'));
      holder.append(btn('导入歌词',()=>send('words:'+current.id+':pick'),caps.voice?'quiet':'primary'));
    }
    el.append(holder);
    if(!miniReading)el.append(btn('音乐资料与翻译',()=>openPanel('matches'),'matchText'));
  }
  function badge(container){
    if(!lyrics.length)return;
    const info=[source.online?source.label:'',source.machine?'机器听写':'',translated&&prefs.translate?'机器翻译':''].filter(Boolean);
    if(!info.length)return;
    const label=make('div','originNote',[info.join(' · '),source.credit||'',source.url||''].filter(Boolean).join('\n'));
    container.append(label);
  }
  function coverMenu(box){
    if(!current.embedded)box.append(btn('查找开放授权封面',()=>{dialog.close();setTimeout(cover,0);},'optionRow','cover'));
    creditNode(box);onlineInfo(box);
  }
  bridge.addEventListener('message',({data:d})=>{
    if(d.kind==='sources'){caps=d;if(panelName==='matches')show();return;}
    if(d.kind==='artreset'){
      const t=byId.get(d.id);if(!t)return;
      t.embedded=false;t.art=t.fallback;updatePlaylistImages(t);render();return;
    }
    if(!current||current.id!==d.id)return;
    if(d.kind==='credits'){credits=d;refresh();}
    if(d.kind==='progressMedia'){
      jobs[d.op]=d;refresh();
      if(!lyrics.length && ['listen','lookup'].includes(d.op))drawLyrics();
      if(!d.busy && d.message && panelName!=='matches' && (d.op!=='translate'||!translated) && (d.op!=='cover'||!prefs.autoArt))notice(d.message);
    }
    if(d.kind==='localChinese' && d.revision===revision && !source.online) {
      let count=0;
      d.lines.forEach((str,i)=>{
        const row=lyrics[pending[i]];
        if(str && row && !row.translation && str!==row.body){row.translation=str;count++;}
      });
      translated=count>0;
      if(translated){changeTranslation();if(lyricsVisible())drawLyrics();refresh();}
    }
    if(d.kind==='art')queueMicrotask(refresh);
  });
  return {entry,show,track,words,empty,missing,badge,option,coverMenu,library:refresh};
})();

