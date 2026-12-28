'use strict';
const $ = selector => document.querySelector(selector);
const all = selector => Array.from(document.querySelectorAll(selector));
const iconPaths = {
  split:'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM10 4v16',
  gear:'M10 2h4l.6 2.4 2 .9L19 4l2.5 3.5L20 9.4l.3 2.1 2 1.5-1.2 4-2.6.1-1.4 1.6.2 2.3-3.8 1.2L12 20l-2.1-.1L8 21.2 4.6 19l.7-2.4L4 15l-2.3-.6V10L4 9.3l1.3-1.9L5 5l3.3-2L10 4ZM15.8 12a3.8 3.8 0 1 0-7.6 0 3.8 3.8 0 1 0 7.6 0',
  disc:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M5.8 11a6.5 6.5 0 0 1 5-5.2m7.4 7.2a6.5 6.5 0 0 1-5 5.2',
  spectrum:'M12 1v5m3-3v3.8m3-1.7-1.9 2.4m4.3.4-2.6 1.3M23 12h-4m1.4 4.1-2.6-1.3m.2 4.1-1.9-2.4M15 21v-3.8m-3 5.8v-5m-3 3v-3.8m-3 1.7 1.9-2.4m-4.3-.4 2.6-1.3M1 12h4M3.6 7.9l2.6 1.3M6 5.1l1.9 2.4M9 3v3.8',
  cover:'M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1Zm-1 14 5-5 3 3 4-5 6 7M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  bars:'M3 10v4m4.5-9v14M12 2v20m4.5-15v10M21 9v6',
  tune:'M5 3v9m0 5v4M12 3v3m0 5v10M19 3v10m0 5v3M2.5 14.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0M9.5 8.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0M16.5 15.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0',
  dots:'M5 12h.1m6.9 0h.1m6.9 0h.1',
  desktop:'M2 5h20v12H2zM12 17v4m-5 0h10',
  list:'M3 5h18M3 11h11M3 17h8M18 13v8m-4-4h8',
  mini:'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 11h7v6h-7z',
  expand:'M3 9V4h6M15 4h6v5M21 15v5h-6M9 20H3v-5',
  heart:'M20.8 5.7C18.6 3.4 14.5 3.3 12 6.6 9.5 3.3 5.4 3.4 3.2 5.7.6 8.4 1.2 12 4 15l8 7 8-7c2.8-3 3.4-6.6.8-9.3Z',
  min:'M4 12h16',max:'M5 5h14v14H5z',restore:'M8 8h12V3H8v5M16 8v12H4V8h12',
  close:'M5 5l14 14M19 5 5 19',
  search:'M16.7 16.7 22 22M19 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  moon:'M20.8 14.3A9 9 0 0 1 9.7 3.2a9 9 0 1 0 11.1 11.1Z',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  add:'M12 4v16M4 12h16',
  locate:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 2v3m0 14v3M2 12h3m14 0h3M14.6 12a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 1 1 5.2 0',
  sort:'M3 6h11M3 12h8M3 18h5M18 4v16m-4-4 4 4 4-4',
  sequential:'M3 6h12M3 12h18m-4-4 4 4-4 4M3 18h12',
  shuffle:'M3 6h2.4c5.8 0 7.1 12 13.1 12H21m-3-3 3 3-3 3M3 18h2.4c2.1 0 3.4-1.6 4.5-3.5M14 9.3C15.4 7 16.7 6 18.5 6H21m-3-3 3 3-3 3',
  play:'M6 4.5c0-1.6 1.5-2.2 2.7-1.5l12 7.5c1.2.7 1.2 2.3 0 3l-12 7.5C7.5 21.7 6 21 6 19.5Z',
  pause:'M5 5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 10 5v14a1.5 1.5 0 0 1-1.5 1.5h-2A1.5 1.5 0 0 1 5 19ZM14 5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 19 5v14a1.5 1.5 0 0 1-1.5 1.5h-2A1.5 1.5 0 0 1 14 19Z',
  next:'M4 5c0-1.2 1.1-1.8 2.1-1.2L17 10.9c.9.6.9 1.6 0 2.2L6.1 20.2c-1 .6-2.1 0-2.1-1.2ZM18 5a1.4 1.4 0 0 1 2.8 0v14a1.4 1.4 0 0 1-2.8 0Z',
  repeat:'M2.5 12V9A3 3 0 0 1 5.5 6H21l-3.2-3.2M21 6l-3.2 3.2M21.5 12v3a3 3 0 0 1-3 3H3l3.2-3.2M3 18l3.2 3.2',
  volume:'M3 9h4l5-4v14l-5-4H3zM15.5 8.6a5 5 0 0 1 0 6.8M18.4 5.4a9.1 9.1 0 0 1 0 13.2',
  muted:'M3 9h4l5-4v14l-5-4H3zM16.5 9.5l5 5m0-5-5 5',
  queue:'M3 6h17M3 12h10M3 18h8M16 12l6 3.5-6 3.5Z',
  back:'M14.5 5 7 12l7.5 7',check:'M4 12l5 5L20 6',
  folder:'M2 6a2 2 0 0 1 2-2h6l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z',
  refresh:'M20 10a8 8 0 1 0-1 6M20 4v6h-6',
  note:'M9 17V5l12-2v12M9 8l12-2M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M21 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0'
};
iconPaths.prev=iconPaths.next;
iconPaths.one=iconPaths.repeat+'M10.8 10.8 12.4 10v4.3';
function icon(name) {
  const solid=['play','pause','prev','next'].includes(name);
  const transform=name==='prev'?' transform="translate(24,0) scale(-1,1)"':'';
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="'+(solid?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(solid?0:1.75)+'" stroke-linecap="round" stroke-linejoin="round"><path'+transform+' d="'+iconPaths[name]+'"/></svg>';
}
function setIcon(node,name,label) {
  node.dataset.icon=name;
  node.innerHTML=icon(name);
  if(label) {
    node.dataset.tip=label;
    node.setAttribute('aria-label',label);
  }
}
all('[data-icon]').forEach(el=>setIcon(el,el.dataset.icon,el.dataset.tip));
const bridge=window.chrome.webview;
const send=message=>bridge.postMessage(message);
const audio=window.sonaNative?new SonaTransport($('#audio'),bridge):$('#audio'), list=$('#list'), search=$('#search'), seek=$('#seek'), vol=$('#volume');
const root=document.documentElement;
// Keep a portable copy outside the WebView cache for a new Windows profile.
let mirrorPending=false;
function backupPreferences(){
  if(mirrorPending)return;
  mirrorPending=true;
  queueMicrotask(()=>{
    mirrorPending=false;
    try{
      const data={};
      for(const k of ['player','studio','sona.split','sona.both']){
        const v=localStorage.getItem(k);
        if(v!==null)data[k]=v;
      }
      if(data.player)send('prefs:'+JSON.stringify(data));
    }catch{}
  });
}
function readState() {
  try {return JSON.parse(localStorage.getItem('player') || '{}') || {};} catch {return {};}
}
const state=readState();
const fav=new Set(state.fav || []);
let recent=state.recent || [];
const removed=new Set(state.removed || []), manualOrder=state.manualOrder || {};
let queueSource=state.queueSource || (state.fullQueue || !state.queue?'all':'queue');
let partialQueue=!!state.partialQueue, nextGap=state.nextGap || 0;
let tracks=[], byId=new Map(), rows=[], folders=[], extras=0;
let current=null, queue=[], order=[], sort=state.sort || 'title', tab='all', previousTab='all';
// Keep the original portable preference keys, with one exclusive playback mode.
// Older saves could enable shuffle and repeat-one simultaneously.
let shuffle=!!state.shuffle, loop=shuffle?1:(state.loop??1), dark=state.dark??true;
const playModes=[
  {symbol:'sequential',title:'顺序播放'},
  {symbol:'repeat',title:'列表循环'},
  {symbol:'one',title:'单曲循环'},
  {symbol:'shuffle',title:'随机播放'}
];
function modeIndex(){return shuffle?3:loop;}
function cycleMode(){
  const next=(modeIndex()+1)%playModes.length, wasShuffled=shuffle;
  shuffle=next===3;loop=shuffle?1:next;
  if(shuffle!==wasShuffled){
    newOrder(current?.id);
    if(tab==='queue'){render();locate();}
    else refreshPeek();
  }
  controls();save();notice(playModes[next].title);
}
let wasVolume=state.volume || state.wasVolume || Number(vol.defaultValue), seeking=false, busy=false, firstScan=true;
let noticeTimer, lastSaved=0;
// A small fixed set of vector scenes; each album keeps its colors when reordered.
const coverMemo=new Map();
function localArtwork(track) {
  const palette=[
    ['19263f','cd7764','ffdd9e','281f38'],['122c41','59b0af','e3edd2','19354b'],
    ['362454','a888c5','fdd5b6','492950'],['132c2c','708765','f2d99a','153a32'],
    ['201b3d','54669e','e2bbd9','222246'],['662c41','e08681','fff1c5','502239'],
    ['173555','68a2be','fbe9bb','13283d'],['24222d','99755b','fff3c6','30262a']
  ];
  const key=track.album?.trim() || track.id;
  let seed=0;
  for(const ch of key)seed=(Math.imul(31,seed)+ch.codePointAt(0))>>>0;
  seed%=palette.length*4;
  if(coverMemo.has(seed))return coverMemo.get(seed);
  const [a,b,c,d]=palette[seed%palette.length], scene=Math.floor(seed/palette.length);
  const x=[196,308,181,253][scene], y=[206,190,182,240][scene];
  const hills=Array.from({length:5},(_,i)=>{
    const h=261+i*47;
    return '<path fill="#'+d+'" opacity="'+(.33+i*.16)+'" d="M0 '+h+' Q 128 '+(h-120*Math.cos(i+scene))+' 256 '+h+' T512 '+(h-25)+' V512H0Z"/>';
  }).join('');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">'+
   '<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#'+a+'"/><stop offset=".48" stop-color="#'+b+'"/><stop offset=".8" stop-color="#'+c+'"/></linearGradient></defs>'+
   '<rect width="512" height="512" fill="url(#sky)"/><circle cx="'+x+'" cy="'+y+'" r="83" fill="#'+c+'"/>'+
   '<circle cx="'+x+'" cy="'+y+'" r="104" stroke="#'+c+'" stroke-opacity=".5" fill="none"/>'+hills+'</svg>';
  const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  coverMemo.set(seed,url);return url;
}
const fmt=seconds=>{
  const n=Math.max(0,Math.floor(seconds||0));
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
};
function save() {
  if(firstScan || (!tracks.length && state.current && !current))return;
  const data={fav:[...fav],recent,volume:Number(vol.value),wasVolume,loop,shuffle,dark,sort,
    current:current?.id,position:audio.currentTime,queue,order,queueSource,partialQueue,nextGap,
    removed:[...removed],manualOrder,fullQueue:queueSource==='all' && !partialQueue};
  try {localStorage.setItem('player',JSON.stringify(data));backupPreferences();} catch {notice('无法保存偏好设置');}
}
function notice(text,undo,caption='撤销') {
  clearTimeout(noticeTimer);
  const el=$('#notice');
  el.textContent=text;el.hidden=false;
  el.classList.toggle('undoable',!!undo);
  if(undo){
    const button=make('button','',caption);
    button.onclick=()=>{clearTimeout(noticeTimer);el.hidden=true;undo();};
    el.append(button);
  }
  noticeTimer=setTimeout(()=>el.hidden=true,undo?6000:2600);
}
function selectTheme() {
  root.classList.toggle('dark',dark);
  setIcon($('#theme'),dark?'sun':'moon',dark?'浅色模式':'深色模式');
  applyGlass();
}
function volume(n) {
  vol.value=n;
  audio.volume=Number(vol.value)/100;
  if(audio.volume>0)wasVolume=Number(vol.value);
  vol.style.setProperty('--level',vol.value+'%');
  vol.dataset.tip='音量 '+vol.value+'%';
  vol.setAttribute('aria-valuetext',vol.value+'%');
  const button=$('#mute'), symbol=audio.volume?'volume':'muted';
  if(button.dataset.icon!==symbol)setIcon(button,symbol);
  button.dataset.tip=audio.volume?'音量 '+vol.value+'% · 单击静音':'已静音 · 单击恢复音量';
  button.setAttribute('aria-label','静音');
  button.setAttribute('aria-pressed',String(!audio.volume));
}
function controls() {
  const playing=!audio.paused;
  root.classList.toggle('playing',playing);
  for(const button of [$('#play'),$('#listPlay')])setIcon(button,playing?'pause':'play',playing?'暂停 · 空格':'播放 · 空格');
  const modeButton=$('#loop'),mode=playModes[modeIndex()];
  modeButton.classList.toggle('on',modeIndex()!==0);
  if(modeButton.dataset.icon!==mode.symbol || modeButton.dataset.tip!==mode.title){
    const changed=modeButton.dataset.icon!==mode.symbol;
    setIcon(modeButton,mode.symbol,mode.title);
    modeButton.setAttribute('aria-label','播放模式 · '+mode.title+'，点击切换');
    if(changed && !reduceMotion.matches)modeButton.firstElementChild.animate(
      [{opacity:.32,transform:'scale(.74)'},{opacity:1,transform:'scale(1)'}],
      {duration:175,easing:'cubic-bezier(.2,.8,.25,1)'});
  }
  all('.track.current .thumb svg').forEach(svg=>svg.outerHTML=icon(playing?'pause':'play'));
  updatePlaylistPlayback();
  for(const el of all('.transport button:not(#mute),#listControls button,#love,#seek,#locate'))el.disabled=!current;
}
function heart(button,id) {
  const liked=fav.has(id);
  button.classList.toggle('liked',liked);
  button.setAttribute('aria-pressed',String(liked));
  button.dataset.tip=liked?'取消喜欢':'加入我喜欢';
  button.setAttribute('aria-label',button.dataset.tip);
}
function like(id) {
  if(fav.has(id))fav.delete(id);else fav.add(id);
  syncSource('likes');
  if(current)heart($('#love'),current.id);
  if(tab==='likes'||(tab==='queue' && queueSource==='likes'))render();
  else {
    const btn=list.querySelector('[data-id="'+id+'"] button');
    if(btn)heart(btn,id);
  }
  save();
}
function make(tag,cls,text) {
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
}
const collator=new Intl.Collator('zh-CN',{sensitivity:'base',numeric:true});
const alphabet=(a,b)=>collator.compare(a.title,b.title) || collator.compare(a.artist,b.artist);
function sorted(view=tab) {
  if(view==='lists')return [];
  if(view==='custom')return activeList()?.songs.map(id=>byId.get(id)).filter(Boolean) || [];
  if(view==='history')return recent.map(id=>byId.get(id)).filter(Boolean);
  if(view==='queue')return order.map(id=>byId.get(id)).filter(Boolean);
  const visible=tracks.filter(t=>view==='likes'?fav.has(t.id):!removed.has(t.id));
  const compare=sort==='artist'?(a,b)=>collator.compare(a.artist,b.artist)||alphabet(a,b):
    sort==='new'?(a,b)=>b.modified-a.modified:sort==='length'?(a,b)=>b.seconds-a.seconds:alphabet;
  const manual=manualOrder[view];
  if(!manual)return visible.sort(compare);
  const rank=new Map(manual.map((id,i)=>[id,i]));
  return visible.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity)||compare(a,b));
}
function render(reset=false) {
  resetRowGesture();refreshPeek();
  const query=search.value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
  $('#clear').hidden=!search.value;
  rows=sorted().filter(t=>!query || t.key.includes(query));
  const queueTab=tab==='queue';
  const libraryTab=tab==='lists', custom=tab==='custom';
  $('#tabs nav').hidden=queueTab;
  $('#queueBack').hidden=!queueTab;
  $('#queueBack').dataset.tip='返回';
  $('#qcount').textContent=order.length;
  $('#count').textContent=tracks.reduce((n,t)=>n+Number(!removed.has(t.id)),0);
  $('#sort').hidden=queueTab || tab==='history' || custom || libraryTab;
  $('#add').hidden=libraryTab || custom;
  $('#locate').hidden=libraryTab;
  $('#newPlaylist').hidden=!libraryTab;
  $('#playlistHeader').hidden=!custom;
  if(custom)refreshPlaylistHeading();
  const selectedTab=custom?'lists':tab;
  for(const el of all('nav button[data-view]')){
    el.classList.toggle('selected',el.dataset.view===selectedTab);
    if(el.dataset.view===selectedTab)el.setAttribute('aria-current','page');
    else el.removeAttribute('aria-current');
  }
  search.placeholder=libraryTab?'搜索歌单、歌曲、歌手':'搜索歌曲、歌手';
  search.setAttribute('aria-label',search.placeholder);
  list.setAttribute('aria-label',libraryTab?'我的歌单':'歌曲列表');
  list.classList.toggle('playlistGrid',libraryTab);
  if(libraryTab){renderPlaylists(query,reset);return;}
  const fragment=document.createDocumentFragment();
  for(const t of rows) {
    const selected=current?.id===t.id;
    const row=make('div','track'+(selected?' current':''));
    row.dataset.id=t.id;row.tabIndex=0;
    row.setAttribute('role','listitem');
    const picture=make('div','thumb');
    const img=new Image();
    img.draggable=false;img.loading='lazy';img.src=t.art;img.alt='';img.onerror=()=>{img.onerror=null;img.src=t.fallback;};
    picture.append(img);
    picture.insertAdjacentHTML('beforeend',icon(selected&&!audio.paused?'pause':'play'));
    const info=make('div','info');
    info.dataset.tip=t.title+' · '+t.artist;
    info.append(make('strong','',t.title),make('small','',t.artist));
    row.append(picture,info);
    if(selected) {
      const eq=make('span','equal');
      eq.innerHTML='<i></i><i></i><i></i>';
      row.append(eq);
    }
    const btn=make('button');
    btn.innerHTML=icon('heart');heart(btn,t.id);
    const extra=make('button','more');
    setIcon(extra,'dots','歌曲选项 · 添加到歌单');
    row.append(btn,make('span','length',t.seconds?fmt(t.seconds):'–:––'),extra);
    fragment.append(row);
  }
  const oldTop=list.scrollTop;
  list.replaceChildren(fragment);
  list.scrollTop=reset?0:oldTop;
  list.hidden=!rows.length;
  $('#empty').hidden=!!rows.length;
  const welcome=!tracks.length && !busy;
  $('#empty').classList.toggle('welcome',welcome);
  $('#pickFiles').hidden=!welcome;
  $('#pickFiles').onclick=()=>send('files');
  if(rows.length)return;
  const empty=$('#empty p'), action=$('#emptyAction');
  action.hidden=false;
  if(!tracks.length) {
    empty.textContent=busy?'正在读取音乐…':'添加你的音乐';
    action.textContent='选择文件夹';action.onclick=()=>send('folder');action.hidden=busy;
  } else if(tab==='all' && !query && removed.size){
    empty.textContent='全部音乐中暂时没有歌曲';action.textContent='恢复已移除的歌曲';action.onclick=restoreTracks;
  } else if(tab==='queue' && !query){
    empty.textContent='播放队列为空';action.textContent='浏览全部音乐';action.onclick=()=>switchTab('all');
  } else if(tab==='custom' && !query) {
    empty.textContent='这张歌单还没有歌曲';action.textContent='添加歌曲';action.onclick=editSongs;
  } else if(query) {
    empty.textContent='没有找到匹配的歌曲';action.textContent='清除搜索';action.onclick=()=>{search.value='';render(true);};
  } else {
    empty.textContent=tab==='likes'?'点歌曲旁的爱心，收藏喜欢的音乐':'听过的歌曲会显示在这里';
    action.textContent='浏览全部音乐';action.onclick=()=>switchTab('all');
  }
}
function locate(align='center') {
  const row=list.querySelector('.current');
  if(!row || !list.clientHeight)return;
  const margin=10;
  const top=row.offsetTop, bottom=top+row.offsetHeight;
  if(align==='nearest'){
    if(top<list.scrollTop+margin)list.scrollTop=top-margin;
    else if(bottom>list.scrollTop+list.clientHeight-margin)list.scrollTop=bottom-list.clientHeight+margin;
  } else {
    list.scrollTop=align==='start'?top-margin:top-(list.clientHeight-row.offsetHeight)/2;
  }
}
function switchTab(next) {
  searchPalette.reset();
  closePanel();
  revealLibrary();
  if(next==='queue' && tab!=='queue')previousTab=tab;
  const sections=['all','likes','history','lists','custom','queue'];
  const direction=sections.indexOf(next)-sections.indexOf(tab);
  if(tab==='lists')rememberShelf();
  const returning=next==='lists' && (tab==='custom' || tab==='queue');
  hideMenu();
  tab=next;search.value=returning?shelfPosition.query:'';render(true);
  if(returning)list.scrollTop=shelfPosition.top;
  if(direction)animatePage(list.hidden?$('#empty'):list,direction);
  if(direction && tab==='custom')animatePage($('#playlistHeader'),direction);
  if(tab==='queue')locate();
}
function randomize(ids,head) {
  let shuffled=ids.filter(i=>i!==head);
  for(let i=shuffled.length-1;i>0;i--) {
    const n=Math.floor(Math.random()*(i+1));
    [shuffled[i],shuffled[n]]=[shuffled[n],shuffled[i]];
  }
  if(head && ids.includes(head))shuffled.unshift(head);
  return shuffled;
}
function newOrder(id) {order=shuffle?randomize(queue,id):queue.slice();}
function choose(id) {
  searchPalette.commit();
  if(tab!=='queue' || search.value.trim()) {
    queueSource=viewKey();partialQueue=!!search.value.trim();
    queue=rows.map(t=>t.id);
    newOrder(id);
  }
  if(id===current?.id){toggle();if(tab==='queue')render();save();return;}
  load(id,true);
}
list.onclick=e=>{
  const row=e.target.closest('.track');
  if(!row)return;
  if(e.target.closest('.trash')){removeRow(row);return;}
  if(e.target.closest('.more')){trackMenu(row.dataset.id);return;}
  if(e.target.closest('button'))like(row.dataset.id);
  else choose(row.dataset.id);
};
list.onkeydown=e=>{
  if(e.key==='Enter' && e.target.matches('.track'))choose(e.target.dataset.id);
};
let sceneToken=0;
// Bake the soft layer once per cover. Stretching this texture keeps
// splitter movement independent of the size of the blur kernel.
function softCover(image) {
  const texture=document.createElement('canvas');
  const scale=240/Math.max(image.naturalWidth,image.naturalHeight);
  const width=Math.max(1,Math.round(image.naturalWidth*scale));
  const height=Math.max(1,Math.round(image.naturalHeight*scale));
  const sample=document.createElement('canvas');
  sample.width=width;
  sample.height=height;
  sample.getContext('2d').drawImage(image,0,0,width,height);
  texture.width=width;
  texture.height=height;
  const ctx=texture.getContext('2d',{alpha:false});
  ctx.filter='blur(6px)';
  const pad=16;
  ctx.drawImage(sample,-pad,-pad,width+pad*2,height+pad*2);
  return texture;
}
function scene(t) {
  const token=++sceneToken;
  const container=$('#scenery');
  const img=new Image();
  img.onload=()=>{
    if(token!==sceneToken)return;
    const old=Array.from(container.children);
    const layer=make('div','scene');
    const soft=softCover(img);
    layer.append(img,soft);
    container.append(layer);
    librarySlot.style.setProperty('--backdrop','url("'+soft.toDataURL('image/jpeg',.88)+'")');
    requestAnimationFrame(()=>requestAnimationFrame(()=>layer.classList.add('shown')));
    setTimeout(()=>old.forEach(pic=>pic.remove()),750);
  };
  img.onerror=()=>{img.onerror=null;img.src=t.fallback;};
  img.src=t.art;
}
function load(id,start=false,resume=0) {
  const t=byId.get(id);
  if(!t)return;
  if(turn)endTurn(false,false);
  needle.reset();
  current=t;
  seeking=false;
  audio.pause();
  audio.src='audio/'+id;
  if(resume>0 && (!t.seconds || resume<t.seconds-1))audio.currentTime=resume;
  $('#title').textContent=t.title;
  $('#title').dataset.tip=t.title;
  $('#title').classList.toggle('long',t.title.length>20);
  $('#artist').textContent=t.artist;
  $('#artist').dataset.tip=t.artist;
  heart($('#love'),id);
  activateTrack(t);
  scene(t);send('title:'+t.title+' — '+t.artist);
  if('mediaSession' in navigator) {
    navigator.mediaSession.metadata=new MediaMetadata({title:t.title,artist:t.artist,album:t.album,artwork:[{src:t.art}]});
  }
  progress();controls();render();
  animateTrack();
  if(start)play();

  save();
}
async function play() {
  if(!current || needle.held || !audio.paused)return;
  const target=current;
  try {
    if(await needle.engage(prepareSound) && current===target && !needle.held)await audio.play();
  }catch(err){
    if(err.name!=='AbortError'){needle.reset();notice('无法播放，请检查音频文件');}
  }
}
function pausePlayer(){
  if(needle.landing)needle.reset();
  audio.pause();
}
function toggle() {if(audio.paused && !needle.landing)play();else pausePlayer();}
function step(delta,automatic=false) {
  if(!current || !order.length)return;
  const here=order.indexOf(current.id);
  if(automatic && loop===2 && here!==-1){audio.currentTime=0;play();return;}
  let index=here===-1?Math.min(nextGap,order.length)+(delta<0?-1:0):here+delta;
  if(automatic && index>=order.length && loop===0) {
    audio.currentTime=0;save();return;
  }
  if(index>=order.length && shuffle && order.length>1) {
    order=randomize(queue);
    if(order[0]===current.id)order.push(order.shift());
    index=0;
  }
  const target=order[(index+order.length)%order.length];
  load(target,true);
  if(tab!=='history')locate('nearest');
}
function length() {return Number.isFinite(audio.duration)?audio.duration:(current?.seconds||0);}
audio.onloadedmetadata=()=>{
  if(!current || !Number.isFinite(audio.duration))return;
  current.seconds=audio.duration;
  const el=list.querySelector('.current .length');
  if(el)el.textContent=fmt(audio.duration);
  progress();
};
audio.ontimeupdate=()=>{
  progress();
  if(!audio.paused && Date.now()-lastSaved>=2500){lastSaved=Date.now();save();}
};
audio.onplay=controls;
audio.onplaying=()=>{
  startClock();
  if(!current)return;
  recent=[current.id,...recent.filter(id=>id!==current.id)].slice(0,200);
  if(tab==='history')render();
  else if(peekAnchor && peekKey==='history' && !heldRow)refreshPeek();
  controls();save();
};
audio.onpause=()=>{stopClock();progress();controls();save();};
audio.onended=()=>step(1,true);
audio.onerror=()=>{if(current)notice('无法播放，请检查音频文件或系统解码器');};
const menu=$('#menu');
function hideMenu() {menu.hidden=true;menu.dataset.owner='';}
function menuItem(text,name,action,selected=false) {
  const button=make('button',selected?'picked':'');
  if(name)button.innerHTML=icon(name);
  button.append(document.createTextNode(text));
  if(selected)button.insertAdjacentHTML('beforeend',icon('check'));
  button.onclick=()=>{hideMenu();action();};
  menu.append(button);
}
function sourceRow(name,command) {
  const div=make('div','source');
  const label=make('span','',name);
  label.dataset.tip=name;
  const button=make('button');
  setIcon(button,'close','从音乐库移除，保留本地文件');
  button.onclick=()=>{
    if(button.dataset.confirm) {hideMenu();send(command);return;}
    label.textContent='仅从音乐库移除？';
    button.dataset.confirm='yes';setIcon(button,'check','确认移除');
  };
  div.append(label,button);menu.append(div);
}
function openMenu(mode) {
  if(menu.dataset.owner===mode){hideMenu();return;}
  menu.dataset.owner=mode;menu.hidden=false;menu.replaceChildren();
  if(mode==='sort') {
    for(const [kind,name] of Object.entries({title:'歌曲名称',artist:'歌手名称',new:'最近修改',length:'时长从长到短'})) {
      menuItem(name,'',()=>{
        sort=kind;delete manualOrder[tab];render(true);
        if(queueSource==='all'||queueSource==='likes')syncSource(queueSource);
        save();
      },!manualOrder[tab] && sort===kind);
    }
  } else {
    menuItem('添加文件夹','folder',()=>send('folder'));
    menuItem('添加音乐文件','note',()=>send('files'));
    menuItem('音乐资料与翻译','note',()=>openPanel('matches'));
    menuItem('刷新音乐库','refresh',()=>send('scan'));
    if(removed.size)menuItem('已移除的歌曲','trash',restoreTracks);
    if(folders.length || extras)menu.append(make('hr'));
    folders.forEach((dir,i)=>sourceRow(dir,'remove:'+i));
    if(extras)sourceRow('单独添加的文件 · '+extras,'clearExtras');
  }
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#menu,#add,#sort'))hideMenu();});
$('#add').onclick=()=>openMenu('add');
$('#sort').onclick=()=>openMenu('sort');
$('#theme').onclick=()=>{dark=!dark;selectTheme();save();};
$('#compact').onclick=()=>{
  if(compactView.matches || modePlan){send('compact');return;}
  // Measure the current pane after split changes, in logical pixels.
  send(['compact',playerSlot.clientWidth,playerSlot.clientHeight].join(':'));
};
$('#locate').onclick=()=>{
  if(!list.querySelector('.current'))switchTab('all');
  locate();
};
$('#love').onclick=()=>like(current.id);
$('#prev').onclick=()=>step(-1);
$('#next').onclick=()=>step(1);
$('#play').onclick=toggle;
// The speaker toggles mute immediately. The slider stays available while
// moving across the gap, adjusting the range or navigating with Tab.
(()=>{
  const group=$('#volumeControl'),button=$('#mute');
  let drag=null,leaveTimer=0;
  function show(visible){
    clearTimeout(leaveTimer);
    group.classList.toggle('open',visible);
    button.setAttribute('aria-expanded',String(visible));
    vol.inert=!visible;
  }
  function leave(){
    clearTimeout(leaveTimer);
    leaveTimer=setTimeout(()=>{
      if(drag===null && !group.matches(':hover') && !group.querySelector(':focus-visible'))show(false);
    },95);
  }
  button.addEventListener('click',()=>{
    volume(audio.volume?0:wasVolume);save();
  });
  button.addEventListener('pointerenter',e=>{
    if(!e.buttons && e.pointerType!=='touch')show(true);
  });
  group.addEventListener('pointerleave',leave);
  root.addEventListener('pointerleave',()=>{if(drag===null)show(false);});
  group.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))show(true);});
  group.addEventListener('focusout',leave);
  vol.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0)return;
    drag=e.pointerId;show(true);
  });
  function release(e){
    if(drag===e.pointerId){drag=null;leave();}
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])
    document.addEventListener(type,release,true);
  group.addEventListener('keydown',e=>{
    if(e.code==='Space')e.stopPropagation();
    if(e.key==='Escape' && drag===null){
      e.stopPropagation();e.preventDefault();button.focus({preventScroll:true});show(false);
    }
  });
  window.addEventListener('blur',()=>{drag=null;show(false);});
  vol.oninput=()=>volume(vol.value);
  vol.onchange=save;
})();
$('#loop').onclick=cycleMode;
$('#queueBack').onclick=()=>switchTab(previousTab);
$('#clear').onclick=()=>{search.value='';searchPalette.reset();render(true);search.focus();searchPalette.show();};
search.oninput=()=>{closePanel();render(true);};
all('nav button[data-view]').forEach(btn=>btn.onclick=()=>switchTab(btn.dataset.view));
all('[data-window]').forEach(btn=>btn.onclick=()=>{save();send(btn.dataset.window);});
document.addEventListener('keydown',e=>{
  if($('#dialog').open)return;
  if(needle.held && e.key==='Escape'){e.preventDefault();needle.cancel();return;}
  if(turn && e.key==='Escape'){e.preventDefault();endTurn(false);return;}
  if(e.ctrlKey && e.key.toLowerCase()==='f') {
    e.preventDefault();
    if(root.classList.contains('compact'))send('compact');
    revealLibrary();
    if(root.classList.contains('compact') || root.classList.contains('changingMode'))focusSearchAfterMode=true;
    else setTimeout(()=>{search.focus();search.select();searchPalette.show();},80);
    return;
  }
  if(e.key==='Escape') {
    if(!menu.hidden)hideMenu();
    else if(miniReading)setMiniReading(false);
    else if(root.classList.contains('compact'))send('compact');
    else if(panelName==='festivalTune')openPanel('festival');
    else if(panelName==='festival')openPanel('settings');
    else if(!$('#panel').hidden)closePanel();
    else if(search.value){search.value='';render(true);}
    else if(!restoreSplit()){
      search.blur();
      if(tab==='queue')switchTab(previousTab);
      else if(tab==='custom')switchTab('lists');
    }
    return;
  }
  if(e.target===search) {
    if(e.key==='Enter' && !e.isComposing && tab==='lists'){
      list.querySelector('.openPlaylist')?.click();search.blur();
    }else if(e.key==='Enter' && !e.isComposing && rows.length){choose(rows[0].id);search.blur();}
    return;
  }
  if(e.target.closest('#festivalEntry,.fsBar,#pane:is(.festival,.festivalTune),.fsDone,.chTouch,.sc-hit,#festivalBoat'))return;
  if(!current || e.ctrlKey || e.altKey)return;
  if(e.code==='Space' && e.target.closest('.playlistGrid button,#playlistHeader button,#newPlaylist,#panel button[role=switch],#panelBack,#miniTranslate,#miniHome,#desktopBars,#loop'))return;
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)toggle();return;}
  if(e.target.matches('input'))return;
  if(e.key==='ArrowRight'||e.key==='ArrowLeft') {
    e.preventDefault();
    const dir=e.key==='ArrowRight'?1:-1;
    if(e.shiftKey)step(dir);
    else audio.currentTime=Math.max(0,Math.min(length(),audio.currentTime+dir*5));
  }
  if(e.key==='ArrowUp'||e.key==='ArrowDown') {
    e.preventDefault();volume(Number(vol.value)+(e.key==='ArrowUp'?5:-5));save();
  }
});
if('mediaSession' in navigator) {
  for(const [action,fn] of Object.entries({previoustrack:()=>step(-1),nexttrack:()=>step(1),play,pause:pausePlayer,
    seekto:e=>audio.currentTime=e.seekTime})) {
    try {navigator.mediaSession.setActionHandler(action,fn);} catch {}
  }
}
function updateLibrary(msg) {
  busy=false;
  folders=msg.folders;extras=msg.extraCount;
  tracks=msg.songs.sort(alphabet);
  tracks.forEach(t=>{
    t.fallback=localArtwork(t);
    t.art=t.embedded?'cover/'+t.id:t.fallback;
    t.key=[t.title,t.artist,t.album].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
  });
  byId=new Map(tracks.map(t=>[t.id,t]));
  const wasFirst=firstScan;
  firstScan=false;
  if(!tracks.length) {
    material.empty();
    if(turn)endTurn(false,false);
    needle.reset();current=null;queue=[];order=[];audio.pause();audio.removeAttribute('src');audio.load();
    $('#title').textContent='Sona Music';$('#artist').textContent='本地音乐播放器';
    for(const id of ['#title','#artist'])delete $(id).dataset.tip;
    $('#title').classList.remove('long');
    send('title:Sona Music');
    if('mediaSession' in navigator)navigator.mediaSession.metadata=null;
    $('#scenery').replaceChildren();sceneToken++;progress();
    resetTrack();controls();render(true);save();return;
  }
  if(!wasFirst){
    searchPalette.reset();search.value='';tab='all';
    const message='音乐库已更新 · '+tracks.length+' 首';
    if(!prefs.sourceTip && !panelName && tracks.some(t=>!t.hasWords||!t.embedded)){
      prefs.sourceTip=true;storePrefs();
      notice(message,()=>openPanel('matches'),'补全资料');
    }else notice(message);
  }
  const selected=byId.get(msg.open) || byId.get(wasFirst?state.current:current?.id) || tracks[0];
  const savedQueue=wasFirst?state.queue:queue;
  const keep=Array.isArray(savedQueue) && !msg.open;
  if(!keep){queueSource='all';partialQueue=false;}
  queue=keep?savedQueue.filter(id=>byId.has(id)):[];
  if(queueSource==='all' && !partialQueue)queue=sorted('all').map(t=>t.id);
  if(msg.open && !queue.includes(selected.id)){queue.unshift(selected.id);queueSource='queue';}
  const savedOrder=wasFirst?state.order:order;
  if(shuffle && keep && savedOrder && savedOrder.length===queue.length && savedOrder.every(id=>queue.includes(id))) {
    order=savedOrder.slice();
  } else newOrder(selected.id);
  if(current?.id===selected.id && !msg.open && !audio.error) {
    current=selected;activateTrack(selected);scene(selected);controls();render();save();
  } else load(selected.id,!!msg.open,wasFirst&&!msg.open?state.position:0);
  locate(wasFirst?'start':'center');
  material.library();
}
bridge.addEventListener('message',({data})=>{
  switch(data.kind) {
    case 'library': updateLibrary(data);break;
    case 'busy': busy=true;if(!tracks.length)render();break;
    case 'error': busy=false;notice(data.message);render();break;
    case 'state':
      root.classList.toggle('maximized',data.max);
      for(const control of all('[data-window="max"]'))setIcon(control,data.max?'restore':'max',data.max?'还原':'最大化');
      break;
    case 'modePlan':startModeTransition(data);break;
    case 'compact':finishModeTransition(data);break;
  }
});
// The web surface fills the window, including the native resize border.
for(const [edge,left,top,right,bottom,cursor] of [
  [10,0,6,null,6,'ew'],[11,null,6,0,6,'ew'],[12,6,0,6,null,'ns'],[15,6,null,6,0,'ns'],
  [13,0,0,null,null,'nwse'],[14,null,0,0,null,'nesw'],[16,0,null,null,0,'nesw'],[17,null,null,0,0,'nwse']
]) {
  const hit=make('div','edge');
  for(const [pos,n] of Object.entries({left,top,right,bottom}))if(n!==null)hit.style[pos]=n+'px';
  if(left===null||right===null)hit.style.width='5px';
  if(top===null||bottom===null)hit.style.height='5px';
  hit.style.cursor=cursor+'-resize';
  hit.dataset.edge=edge;
  document.body.append(hit);
}
window.addEventListener('pagehide',save);
// studio.js initializes the saved preferences before requesting the library.
