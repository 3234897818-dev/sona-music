'use strict';
const panel=$('#panel'), pane=$('#pane'), actions=$('#panelActions'), dialog=$('#dialog');
const prefs={glass:true,disc:true,meter:true,keys:true,tray:true,float:false,eq:true,
  bars:false,floatSize:100,barsSize:114,floatLock:false,barsLock:false,
  translate:false,
  bands:[0,0,0,0,0,0],bass:0,lists:[],offsets:{},...JSON.parse(localStorage.getItem('studio')||'{}')};
let registered=[],selectedList='',panelName='',priorLine=-1,lyrics=[],lyricNote='';
let panelTimer;
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
function storePrefs(){
  try{localStorage.setItem('studio',JSON.stringify(prefs));backupPreferences();}catch{notice('设置保存失败，请检查可用空间');}
}
function btn(label,fn,cls='',symbol=''){
  const node=make('button',cls);
  node.type='button';
  if(symbol)node.innerHTML=icon(symbol);
  node.append(document.createTextNode(label));node.onclick=fn;
  return node;
}
function iconButton(symbol,label,fn) {
  const el=btn('',fn);
  setIcon(el,symbol,label);
  return el;
}
function closePanel(animate=true){
  if(panelName==='festival'||panelName==='festivalTune'){window.SonaFestival?.close();$('#panelBack').setAttribute('aria-label','返回');}
  if(panelName==='lyrics'){stopLyricMotion();lyricBar.restore();}
  const visible=!panel.hidden;
  panel.hidden=true;panelName='';pane.replaceChildren();actions.replaceChildren();
  $('#words').setAttribute('aria-expanded','false');
  $('#words').classList.remove('on');$('#equalizer').classList.remove('on');
  $('#prefs').classList.remove('selected');clearTimeout(panelTimer);
  if(visible && animate===true)animatePage(list.hidden?$('#empty'):list,-1);
}
function openPanel(name){
  const changed=panelName!==name;
  revealLibrary();hideMenu();closePanel(false);
  panelName=name;panel.hidden=false;
  $('#panel h2').textContent={settings:'播放设置',matches:'音乐资料与翻译',lyrics:'歌词',sound:'均衡器'}[name];
  pane.className=name;pane.scrollTop=0;
  if(name==='settings')showSettings();
  if(name==='matches')material.show();
  if(name==='festival'||name==='festivalTune')window.SonaFestival.show(name==='festivalTune');
  if(name==='sound')showSound();
  if(name==='lyrics')showLyrics();
  if(changed)animatePage(panel,1);
}
function togglePanel(name){
  if(root.classList.contains('compact'))send('compact');
  if(panelName===name)closePanel();else openPanel(name);
}
$('#panelBack').onclick=()=>{
  if(panelName==='matches')openPanel('settings');
  else if(panelName==='festivalTune')openPanel('festival');
  else if(panelName==='festival')openPanel('settings');
  else closePanel();
};
let lyricReturn=null;
// The compact view owns only a presentation layer. The right-hand panel and
// split remain untouched, including when a track change delivers fresh lyrics.
const miniSheet=$('#miniLyrics'),miniTranslate=$('#miniTranslate');
let miniReading=false;
function lyricsVisible(){
  return compactView.matches ? miniReading : panelName==='lyrics';
}
function syncMiniHeader(){
  if(!miniReading)return;
  $('#miniTitle').textContent=current?.title || 'Sona Music';
  $('#miniArtist').textContent=current?.artist || '';
  const pic=$('#miniCover');
  if(current){
    pic.onerror=()=>{pic.onerror=null;pic.src=current.fallback;};
    if(pic.getAttribute('src')!==current.art)pic.src=current.art;
  }else pic.removeAttribute('src');
  $('#miniHome').hidden=!current;
  miniTranslate.setAttribute('aria-checked',String(prefs.translate));
  miniTranslate.dataset.tip=translationHint();
}
// Measure only untransformed boxes. Both hover states share one scroll
// geometry; the controls move independently over the bottom lyric rows.
function fitMiniSheet(){
  if(!miniReading)return;
  const time=$('#deck .time'), track=$('#timeline');
  const room=modePlayer.clientHeight-time.offsetTop-time.offsetHeight;
  const drop=Math.max(0,room-clamp(Math.round(modePlayer.clientHeight*.028),12,22));
  modePlayer.style.setProperty('--lyrics-drop',drop+'px');
  miniSheet.style.bottom=(modePlayer.clientHeight-track.offsetTop-drop)+'px';
}
const miniBox=new ResizeObserver(fitMiniSheet);
function miniWordsButton(open){
  const words=$('#words');
  words.setAttribute('aria-expanded',String(open));
  words.classList.toggle('on',open);
  words.setAttribute('aria-controls',compactView.matches?'miniLyrics':'panel');
  words.dataset.tip=miniReading?'返回播放画面':'歌词';
  words.setAttribute('aria-label',words.dataset.tip);
}
function setMiniReading(open){
  if(open===miniReading)return;
  closeFaceMenu();hideMenu();
  stopLyricMotion();clearTimeout(panelTimer);scrollHold=0;priorLine=-1;
  miniReading=open;
  root.classList.toggle('miniReading',open);
  modePlayer.classList.toggle('quiet',open && !root.matches(':hover') && !modePlayer.contains(document.activeElement));
  $('#stage').inert=$('#deck .song').inert=open;
  miniSheet.inert=!open;
  progressMeter.sync();
  miniWordsButton(open);
  if(open){
    syncMiniHeader();
    fitMiniSheet();
    for(const box of [modePlayer,$('#deck'),$('#stage'),$('#timeline'),$('#play')])miniBox.observe(box);
    drawLyrics();
  }else{
    miniBox.disconnect();
    if(miniSheet.contains(document.activeElement) || document.activeElement===miniTranslate ||
        document.activeElement===$('#miniHome'))$('#words').focus({preventScroll:true});
    // Leave the outgoing text in place until its opacity transition completes.
    const clear=()=>{if(!miniReading)miniSheet.replaceChildren();};
    if(reduceMotion.matches)clear();else setTimeout(clear,210);
    lineNodes=[];
  }
}
function finishLyricsMode(mini){
  if(mini){
    // The right pane keeps its own page. Mini starts on the current player face.
    if(miniReading)setMiniReading(false);
    miniWordsButton(false);
  }else{
    if(miniReading)setMiniReading(false);
    miniWordsButton(panelName==='lyrics');
    if(panelName==='lyrics')showLyrics();
  }
}
$('#miniHome').onclick=()=>setMiniReading(false);
miniTranslate.onclick=()=>applyOption('translate',!prefs.translate);
function showSongLyrics(){
  if(modePlan)return;
  if(compactView.matches){setMiniReading(!miniReading);return;}
  const hiddenRight=split===1;
  if(split===0 || split===1)restoreSplit();
  if(panelName!=='lyrics'){
    lyricReturn={panel:panelName,top:panelName?pane.scrollTop:list.scrollTop};
    openPanel('lyrics');
  }else if(!hiddenRight){
    const previous=lyricReturn;lyricReturn=null;
    if(previous?.panel){openPanel(previous.panel);pane.scrollTop=previous.top;}
    else {closePanel();if(previous)list.scrollTop=previous.top;}
  }else {scrollHold=0;syncLine(true);}
}
$('#words').onclick=showSongLyrics;
$('#desktopBars').onclick=()=>applyOption('bars',!prefs.bars);
$('#equalizer').onclick=()=>togglePanel('sound');
$('#prefs').onclick=()=>togglePanel('settings');
search.addEventListener('focus',()=>{if(panelName!=='lyrics')closePanel(false);});
function applyGlass(){
  root.classList.toggle('glass',prefs.glass);
  send('glass:'+(prefs.glass?(dark?'dark':'light'):'off'));
}
// Migrate the old boolean without changing anyone's saved appearance.
const artFaces=[
  {key:'disc',name:'黑胶唱片',short:'黑胶'},
  {key:'spectrum',name:'环形频谱',short:'频谱'},
  {key:'cover',name:'专辑封面',short:'封面'}
];
if(!artFaces.some(f=>f.key===prefs.face))prefs.face=prefs.disc?'disc':'cover';
const faceButton=$('#discToggle'),faceMenu=$('#faceMenu'),orbit=$('#orbit');
let artRevision=0;
function setFace(key,animate=true){
  const index=artFaces.findIndex(f=>f.key===key);
  if(index<0)return;
  const player=$('#player'),next=artFaces[(index+1)%artFaces.length];
  const change=animate && prefs.face!==key;
  if(key!==prefs.face && turn)endTurn(false);
  if(key!==prefs.face && needle.held)needle.cancel();
  prefs.face=key;prefs.disc=key==='disc';
  if(change){
    storePrefs();
    player.classList.add('swappingArt');
  }
  // Vinyl and the spectrum share a blurred stage, with independent foregrounds.
  root.classList.toggle('vinyl',key!=='cover');
  root.classList.toggle('spectrum',key==='spectrum');
  disc.inert=key!=='disc' || !current;
  orbit.inert=key!=='spectrum' || !current;
  faceButton.classList.toggle('on',key!=='cover');
  setIcon(faceButton,key,artFaces[index].name+' · 单击切换到'+next.name+'，右键选择播放画面');
  faceButton.dataset.tip='切换到'+next.name+' · 右键选择画面';
  for(const option of all('[data-face]'))option.setAttribute('aria-pressed',String(option.dataset.face===key));
  progressMeter.setRing(key==='spectrum');
  if(!change)return;
  const revision=++artRevision;
  const transitions=player.getAnimations({subtree:true}).filter(a=>
    a.transitionProperty && (a.effect.target===disc || a.effect.target===orbit || a.effect.target===player.querySelector('.shade') ||
    a.effect.target?.matches?.('.scene img,.scene canvas,#deck,#artist,#timeline,.transport')));
  Promise.allSettled(transitions.map(a=>a.finished)).then(()=>{
    if(revision===artRevision)player.classList.remove('swappingArt');
  });
}
function closeFaceMenu(focus=false){
  faceMenu.hidden=true;
  faceButton.setAttribute('aria-expanded','false');
  if(focus)faceButton.focus({preventScroll:true});
}
function faceOptions(host,popup=false){
  host.addEventListener('keydown',e=>{if(e.code==='Space')e.stopPropagation();});
  for(const face of artFaces){
    const option=btn(popup?face.name:face.short,()=>{
      if(popup)closeFaceMenu(true);
      setFace(face.key);
    },'',popup?face.key:'');
    option.dataset.face=face.key;
    option.setAttribute('aria-pressed',String(face.key===prefs.face));
    option.setAttribute('aria-label',face.name);
    if(popup){
      const mark=make('span','mark');mark.innerHTML=icon('check');option.append(mark);
    }
    host.append(option);
  }
}
function showFaceMenu(){
  if(!faceMenu.hidden){closeFaceMenu();return;}
  hideMenu();
  faceMenu.hidden=false;
  faceButton.setAttribute('aria-expanded','true');
  const b=faceButton.getBoundingClientRect(),p=$('#player').getBoundingClientRect();
  faceMenu.style.left=clamp(b.right-p.left-faceMenu.offsetWidth,8,p.width-faceMenu.offsetWidth-8)+'px';
  faceMenu.style.top=(b.bottom-p.top+6)+'px';
  faceMenu.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
}
faceOptions(faceMenu,true);
faceButton.onclick=()=>{
  closeFaceMenu();
  const i=artFaces.findIndex(f=>f.key===prefs.face);
  setFace(artFaces[(i+1)%artFaces.length].key);
};
faceButton.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();showFaceMenu();};
faceButton.onkeydown=e=>{
  if(e.key!=='ArrowDown')return;
  e.preventDefault();e.stopPropagation();showFaceMenu();
};
faceMenu.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();};
faceMenu.onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeFaceMenu(true);return;}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();e.stopPropagation();
    const options=[...faceMenu.children];
    options[(options.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)+options.length)%options.length].focus();
  }
};
document.addEventListener('pointerdown',e=>{
  if(!faceMenu.hidden && !e.target.closest('#faceMenu,#discToggle'))closeFaceMenu();
},true);
document.addEventListener('focusin',e=>{
  if(!faceMenu.hidden && !e.target.closest('#faceMenu,#discToggle'))closeFaceMenu();
});
window.addEventListener('resize',()=>{if(!faceMenu.hidden)closeFaceMenu();});
function applyOption(key,value){
  prefs[key]=value;storePrefs();

  if(key==='meter')progressMeter.enable(value);
  if(key==='glass')applyGlass();
  if(['tray','keys'].includes(key))send(key+':'+(value?'on':'off'));
  if(key==='float' || key==='bars')configureOverlay(key);
  if(key==='bars'){
    progressMeter.setDesktop(value);
    const bars=$('#desktopBars');
    bars.classList.toggle('on',!!value);
    bars.setAttribute('aria-pressed',String(!!value));
    bars.dataset.tip=value?'关闭桌面频谱':'开启桌面频谱';
  }
  if(key==='float'){
    syncLine(true);
    if(panelName==='lyrics')$('#floatBtn')?.classList.toggle('chosen',value);
  }
  if(key==='translate')changeTranslation();
  material.option(key,value);
  if(key==='eq')syncEqualizer();
  const toggle=$('[data-option="'+key+'"]');
  if(toggle)toggle.setAttribute('aria-checked',String(value));
  if(key==='tray')all('[data-window="close"]').forEach(b=>{
    b.dataset.tip=value?'收起到系统托盘':'关闭';
    b.setAttribute('aria-label',b.dataset.tip);
  });
}

function switcher(key,title) {
  const b=btn('',()=>applyOption(key,!prefs[key]),'switch');
  b.dataset.option=key;b.setAttribute('role','switch');b.setAttribute('aria-label',title);
  b.setAttribute('aria-checked',String(prefs[key]));
  return b;
}
function setting(key,title,hint) {
  const item=make('div','setting');
  const text=make('div');
  text.append(make('strong','',title));
  if(hint)text.append(make('small','',hint));
  item.append(text,switcher(key,title));pane.append(item);
}
const overlayNames={float:'桌面歌词',bars:'桌面频谱'};
function overlaySize(key){
  return clamp(Math.round(Number(prefs[key+'Size'])||100),50,180);
}
function paintOverlayControls(key){
  const controls=$('[data-overlay="'+key+'"]');
  if(!controls)return;
  controls.hidden=!prefs[key];
  const size=overlaySize(key),locked=!!prefs[key+'Lock'];
  const range=controls.querySelector('input'),pin=controls.querySelector('.pin');
  range.value=String(size);range.disabled=locked;
  range.style.setProperty('--percent',((size-50)/1.3)+'%');
  range.setAttribute('aria-valuetext',size+'%');
  controls.querySelector('output').textContent=size+'%';
  pin.setAttribute('aria-pressed',String(locked));
  pin.textContent=locked?'解锁':'固定';
  pin.dataset.tip=locked?'解锁后可拖动和缩放':'固定位置，让鼠标点击穿过';
  controls.querySelector('.resetSurface').disabled=locked;
}
function configureOverlay(key,reset=false){
  send(['overlay',key,+!!prefs[key],overlaySize(key),+!!prefs[key+'Lock'],+reset].join(':'));
  paintOverlayControls(key);
}
function overlaySetting(key,hint){
  const title=overlayNames[key];
  setting(key,title,hint);
  const row=pane.lastElementChild;
  row.classList.add('desktopSetting');
  const controls=make('div','surfaceControls');
  controls.dataset.overlay=key;
  const scale=make('input');
  scale.type='range';scale.min='50';scale.max='180';scale.step='1';
  scale.setAttribute('aria-label',title+'大小');
  scale.oninput=()=>{
    prefs[key+'Size']=scale.valueAsNumber;
    configureOverlay(key);
  };
  scale.onchange=storePrefs;
  const pin=btn('',()=>{
    prefs[key+'Lock']=!prefs[key+'Lock'];
    configureOverlay(key);storePrefs();
    if(prefs[key+'Lock'])notice(title+'已固定，可在这里解锁');
  },'pin');
  const reset=btn('复位',()=>{
    prefs[key+'Size']=100;
    configureOverlay(key,true);storePrefs();
  },'resetSurface');
  reset.dataset.tip='恢复默认位置和大小';
  const size=make('label','scaleRow');
  size.append(scale,make('output'));
  controls.append(size,pin,reset);row.append(controls);
  paintOverlayControls(key);
}
function overlayEdit(data){
  const key=data.key;
  if(!Object.hasOwn(overlayNames,key))return;
  if(data.action==='close'){applyOption(key,false);return;}
  if(data.action==='lock')prefs[key+'Lock']=true;
  else if(data.action==='size')prefs[key+'Size']=data.value;
  else return;
  paintOverlayControls(key);storePrefs();
}
function showSettings(){
  $('#prefs').classList.add('selected');
  material.entry();
  setting('glass','毛玻璃背景','让封面色彩透过音乐库');
  const faceRow=make('div','setting faceSetting'),choices=make('div','faceChoices');
  choices.setAttribute('role','group');choices.setAttribute('aria-label','播放画面');
  faceOptions(choices);faceRow.append(make('strong','','播放画面'),choices);pane.append(faceRow);
  if(window.SonaFestival)window.SonaFestival.entry();
  setting('meter','律动进度条','黑胶和封面页可显示律动音条，鼠标靠近时恢复进度条。环形频谱页始终使用普通进度条。');
  overlaySetting('float','透明悬浮歌词，拖动调整位置，滚轮缩放。固定后鼠标可穿透。');
  overlaySetting('bars','播放时显示，暂停时自动隐藏。可拖动、缩放和固定。');
  lyricSettings();
  setting('tray','关闭窗口时收起到托盘','单击托盘图标恢复，右击可控制播放或退出');
  setting('keys','全局快捷键','在其他应用中也可以控制 Sona Music');
  const shortcuts=make('div','bindings');
  shortcuts.id='bindings';pane.append(shortcuts);
  drawKeys();
  const footer=make('div','settingsFooter');
  footer.append(btn('关于 Sona Music',showAbout,'quiet'),
                btn('退出 Sona Music',()=>{save();send('quit');},'quiet'));
  pane.append(footer);
}
function showAbout(){
  const body=make('div','musicAbout'), lib=make('section','aboutLibrary');
  const links=make('div','aboutLinks');
  links.append(btn('查看许可',()=>send('license:lgpl'),'textBtn'),
               btn('查看对应源码',()=>send('license:source'),'textBtn'));
  lib.append(make('strong','','TagLibSharp 2.3.0'),
    make('p','','用于读取歌曲标签和内嵌封面，遵循 GNU LGPL 2.1。'),
    make('small','','© 2006–2007 Brian Nickel · © 2009–2020 其他贡献者'),links);
  body.append(make('p','','本播放器不提供音乐资源。请使用你有权使用的音乐和封面。'),
              lib,btn('所有第三方许可与源码',()=>send('about'),'aboutFolder','folder'));
  const ok=promptBox('Sona Music',body,'关闭',()=>{},'about','note');
  $('#dialogTitle').append(make('small','','1.0 Beta 2.2'));
  $('#dialogMark').replaceChildren($('#brandbar .emblem').cloneNode(true));
  ok.focus({preventScroll:true});
}
function drawKeys(){
  const host=$('#bindings');
  if(!host)return;
  host.replaceChildren();
  if(!prefs.keys)return;
  const bindings={play:['播放 / 暂停','P'],prev:['上一首','['],next:['下一首',']'],up:['提高音量','='],down:['降低音量','−'],lyrics:['桌面歌词','L'],show:['打开 Sona Music','M']};
  for(const [name,[label,key]] of Object.entries(bindings)){
    const row=make('div','bind');
    row.append(make('span','',label),make('kbd','',(registered.includes(name)?'':'已占用 · ')+'Ctrl + Alt + '+key));
    host.append(row);
  }
}
function shortcut(command){
  if(command==='lyrics')applyOption('float',!prefs.float);
  if(command==='bars')applyOption('bars',!prefs.bars);
  if(command==='up'||command==='down'){volume(Number(vol.value)+(command==='up'?5:-5));save();}
  if(!current)return;
  if(command==='play')toggle();
  if(command==='next')step(1);
  if(command==='prev')step(-1);
}

// Mirror the existing six EQ bands on the native bus. The Web Audio
// graph is only needed when a machine has to use the compatibility player.
let context,preamp,lowShelf,filters=[],mediaSource;
const frequencies=[60,230,910,3600,8000,14000];
const presets={'原声':[0,0,0,0,0,0],'流行':[2,-1,1,3,2,1],'人声':[-3,-1,2,4,1,-1],'摇滚':[4,2,-2,2,4,3],'爵士':[2,1,-1,1,2,3]};
async function prepareSound(){
  if(audio.native){setLevels();return;}
  if(prefs.eq && !context){
    context=new AudioContext();
    preamp=context.createGain();
    lowShelf=context.createBiquadFilter();
    lowShelf.type='lowshelf';lowShelf.frequency.value=115;
    filters=frequencies.map((f,i)=>{
      const filter=context.createBiquadFilter();
      filter.type=i===0?'lowshelf':i===frequencies.length-1?'highshelf':'peaking';
      filter.frequency.value=Math.min(f,context.sampleRate*.46);filter.Q.value=.85;
      return filter;
    });
    mediaSource=context.createMediaElementSource(audio.element||audio);
    mediaSource.connect(preamp);
    let tail=preamp;
    for(const filter of [lowShelf,...filters]){tail.connect(filter);tail=filter;}
    tail.connect(context.destination);setLevels();
  }
  if(context && context.state==='suspended')await context.resume();
}
function setLevels(){
  if(audio.native){audio.equalize(prefs.eq?[prefs.bass,...prefs.bands]:null);return;}
  if(!context)return;
  const now=context.currentTime;
  const bass=prefs.eq?prefs.bass:0;
  const bands=prefs.bands.map(db=>prefs.eq?db:0);
  lowShelf.gain.setTargetAtTime(bass,now,.018);
  filters.forEach((f,i)=>f.gain.setTargetAtTime(bands[i],now,.018));
  const headroom=Math.max(0,...bands,bass+Math.max(0,bands[0],bands[1]));
  preamp.gain.setTargetAtTime(10**(-headroom/20),now,.018);
}
function syncEqualizer(){
  if(prefs.eq)prepareSound().catch(()=>notice('音频处理暂时不可用'));
  setLevels();
  $('#eqToggle')?.setAttribute('aria-checked',String(prefs.eq));
  $('#equalizer').classList.toggle('enabled',prefs.eq);
}
function showSound(){
  $('#equalizer').classList.add('on');
  const toggle=switcher('eq','启用均衡器');toggle.id='eqToggle';actions.append(toggle);
  const choices=make('div','presets');
  const faders=make('div','bands');
  const bassBox=make('div','bass');
  pane.append(choices,faders,bassBox);
  function mark(){
    Array.from(choices.children).forEach(b=>b.classList.toggle('chosen',presets[b.textContent].every((v,i)=>prefs.bands[i]===v)));
  }
  function slider(key,i,label,min,max){
    const group=make('label','fader');
    const output=make('span');
    const input=make('input');input.type='range';input.min=min;input.max=max;
    const isBass=key==='bass';
    input.value=isBass?prefs.bass:prefs.bands[i];
    const display=()=>{
      output.textContent=(input.value>0?'+':'')+input.value+(isBass?' dB':'');
      input.style.setProperty('--gain',100*(Number(input.value)-min)/(max-min)+'%');
    };
    input.oninput=()=>{
      if(isBass)prefs.bass=Number(input.value);else prefs.bands[i]=Number(input.value);
      prefs.eq=true;syncEqualizer();display();mark();storePrefs();
    };
    input.setAttribute('aria-label',label);
    group.append(output,input,make('span','',label));display();
    return group;
  }
  for(const [name,values] of Object.entries(presets)){
    choices.append(btn(name,()=>{
      prefs.bands=values.slice();
      if(name==='原声')prefs.bass=0;
      applyOption('eq',true);openPanel('sound');
    },'chip'));
  }
  frequencies.forEach((f,i)=>faders.append(slider('bands',i,f>=1000?f/1000+'k':String(f),-12,12)));
  bassBox.append(slider('bass',0,'重低音',0,12));
  pane.append(make('p','hint','频率单位 Hz，增益范围 ±12 dB。提升增益时会自动预留音量余量。'));
  mark();
}

// Enhanced LRC marks word starts with <mm:ss.xx>. Plain LRC gives only line start times.
function timecode(minutes,seconds){return Number(minutes)*60+Number(seconds.replace(':','.'));}
function parseLines(text) {
  const offset=Number(text.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1]||0)/1000;
  const timed=[],plain=[];
  for(let part of text.replace(/^\ufeff/,'').split(/\r?\n/)) {
    part=part.trim();if(!part)continue;
    const karaoke=part.match(/^\[(\d+),(\d+)\](.*)$/);
    if(karaoke){
      const start=Number(karaoke[1])/1000;
      let body='';
      const words=[];
      for(const item of karaoke[3].matchAll(/\((\d+),(\d+),\d+\)(.*?)(?=\(\d+,\d+,\d+\)|$)/g)){
        const from=Number(item[1])/1000;
        words.push({time:from,pos:body.length});
        body+=item[3];
        words.push({time:(Number(item[1])+Number(item[2]))/1000,pos:body.length});
      }
      if(body.trim())timed.push({start,words,body});
      continue;
    }
    const stamps=[];
    for(;;) {
      const m=part.match(/^\[(\d{1,3}):(\d{1,2}(?:[.:]\d+)?)\]\s*/);
      if(!m)break;
      stamps.push(timecode(m[1],m[2])-offset);
      part=part.slice(m[0].length);
    }
    if(!stamps.length){if(!/^\[\w+:/.test(part) && !part.startsWith('{"'))plain.push(part);continue;}
    const points=[];
    let cursor=0,body='';
    for(const m of part.matchAll(/<(\d{1,3}):(\d{1,2}(?:[.:]\d+)?)>/g)){
      body+=part.slice(cursor,m.index);
      points.push({time:timecode(m[1],m[2])-offset,pos:body.length});
      cursor=m.index+m[0].length;
    }
    body+=part.slice(cursor);
    for(const start of stamps) {
      const words=points.map(p=>({time:p.time+start-stamps[0],pos:p.pos}));
      timed.push({start,body,words});
    }
  }
  const result=[];
  for(const row of timed.sort((a,b)=>a.start-b.start)){
    const prior=result[result.length-1];
    if(prior && Math.abs(prior.start-row.start)<.001){
      if(!prior.body)result[result.length-1]=row;
      else if(row.body && row.body!==prior.body)prior.translation=row.body;
    } else result.push(row);
  }
  return result.length?result:plain.map(body=>({body,words:[],start:null}));
}
const measure=document.createElement('canvas').getContext('2d');
measure.font='600 22px "Segoe UI","Microsoft YaHei UI",sans-serif';
function fractionAt(row,time,end){
  if(!row?.body || time<row.start)return 0;
  if(!row.words.length)return clamp((time-row.start)/Math.max(.1,end-row.start),0,1);
  if(!row.ranges) {
    const total=measure.measureText(row.body).width || 1;
    row.ranges=row.words.map(p=>({time:p.time,f:measure.measureText(row.body.slice(0,p.pos)).width/total}));
  }
  let before={time:row.start,f:0},after={time:end,f:1};
  for(const p of row.ranges){
    if(p.time>time){after=p;break;}
    before=p;
  }
  return clamp(before.f+(after.f-before.f)*clamp((time-before.time)/Math.max(.001,after.time-before.time),0,1),0,1);
}
let sentLine='',scrollHold=0,lineNodes=[];
function syncLine(force=false){
  if(!current || (!prefs.float && !lyricsVisible()))return;
  const time=(turn?.holding?turn.preview:audio.currentTime)+(prefs.offsets[current.id]||0);
  const timed=indexLines();
  let lo=0,hi=timed.length;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(lyrics[timed[mid]].start<=time)lo=mid+1;else hi=mid;
  }
  const index=timed[lo-1]??-1;
  const row=lyrics[index];
  const progress=fractionAt(row,time,lyrics[timed[lo]]?.start ?? Math.min(length(),(row?.start||0)+6));
  if(lyricsVisible()){
    if(priorLine!==index || force){
      lineNodes[priorLine]?.classList.remove('active');
      const node=lineNodes[index];node?.classList.add('active');
      setLyricFocus(index,priorLine,force);
      if(miniReading && index===-1 && timed.length && time<lyrics[timed[0]].start && !scrollHold){
        cancelAnimationFrame(scrollFrame);scrollFrame=0;
        lineNodes[timed[0]]?.parentElement?.scrollTo(0,0);
      }
      priorLine=index;
    }
    lineNodes[index]?.style.setProperty('--sung',(progress*100).toFixed(2)+'%');
  }
  if(prefs.float){
    const text=row?.body || (current.title+' · '+current.artist);
    const packet=JSON.stringify({text,progress:Math.round(progress*1000)/1000});
    if(packet!==sentLine || force){send('line:'+packet);sentLine=packet;}
  }
}
setInterval(()=>{if(!audio.paused && prefs.float && (!lyricsVisible() || document.hidden))syncLine();},42);
audio.addEventListener('seeked',()=>syncLine(true));
function drawLyrics(){
  if(!lyricsVisible())return;
  clearTimeout(panelTimer);priorLine=-1;scrollHold=0;
  const container=make('div','lines');
  container.onwheel=()=>{
    releaseLyricScroll(container);
    scrollHold=Date.now()+3300;
    clearTimeout(panelTimer);panelTimer=setTimeout(()=>{container.classList.remove('browsing');scrollHold=0;recenterLyrics(false);},3500);
  };
  lineNodes=lyrics.map(line=>{
    const el=make('button','line');
    const span=make('span','',line.body || '···');
    if(!line.body)el.classList.add('gap');
    el.append(span);
    if(prefs.translate && line.translation)el.append(make('small','',line.translation));
    if(line.start!==null)el.onclick=()=>{scrollHold=0;container.classList.remove('browsing');audio.currentTime=clamp(line.start-(prefs.offsets[current.id]||0),0,length());};
    else el.disabled=true;
    container.append(el);
    return el;
  });
  const timed=indexLines().length>0;
  if(!timed)container.classList.add('plain');
  const tools=document.createDocumentFragment();
  if(!lyrics.length){
    const empty=make('div','emptyShelf');
    empty.innerHTML=icon('note');
    empty.append(make('p','',lyricNote||'暂无歌词'));
    if(current)material.missing(empty);
    container.append(empty);
  }
  material.badge(container);
  if(timed && !miniReading){
    const offset=make('span','offset');
    const adjust=delta=>{
      const val=clamp(Math.round(((prefs.offsets[current.id]||0)+delta)*4)/4,-30,30);
      prefs.offsets[current.id]=val;
      offset.textContent=(val>0?'+':'')+val.toFixed(2)+' s';
      if(delta){storePrefs();syncLine(true);}
    };
    adjust(0);
    const minus=btn('−',()=>adjust(-.25),'offsetBtn'),plus=btn('+',()=>adjust(.25),'offsetBtn');
    minus.dataset.tip='歌词延后 0.25 秒';plus.dataset.tip='歌词提前 0.25 秒';
    for(const control of [minus,plus])control.setAttribute('aria-label',control.dataset.tip);
    const adjuster=make('div','lyricOffset');
    adjuster.append(minus,offset,plus);tools.append(adjuster);
  }
  (miniReading?miniSheet:pane).replaceChildren(container);
  if(!miniReading)lyricBar.tools(tools);
  updateTranslationControls();
  prepareLyricMotion(container,timed);syncLine(true);
}
// The library and lyrics share one search input. Keep it mounted while the
// first keystroke switches back to results (including an active IME session).
const lyricBar=(()=>{
  const bar=$('#library .toolbar'), anchor=make('div','lyricFinder');
  const field=search.closest('.search'), divider=bar.querySelector('.divider');
  const head=panel.querySelector('header'), back=$('#panelBack'), title=head.querySelector('h2');
  const equalizer=$('#equalizer'), settings=$('#prefs'), theme=$('#theme');
  const more=iconButton('dots','更多歌词选项',()=>expand(!extras.classList.contains('open')));
  const extras=make('div','lyricExtras'), timing=make('div','lyricTools');
  const source=make('div','lyricSources'), system=make('div','lyricSystem');
  field.before(anchor);anchor.append(field);
  extras.id='lyricExtras';more.id='lyricMore';
  more.setAttribute('aria-controls',extras.id);more.setAttribute('aria-expanded','false');
  extras.append(source,timing,system);
  function expand(open){
    more.setAttribute('aria-expanded',String(open));
    extras.classList.toggle('open',open);
  }
  // Let a passing pointer reach the next control without opening search.
  let revealTimer;
  function retract(){
    clearTimeout(revealTimer);field.classList.remove('reveal');
  }
  field.addEventListener('pointerenter',e=>{
    if(panelName!=='lyrics' || e.buttons || e.pointerType==='touch')return;
    revealTimer=setTimeout(()=>{
      if(panelName!=='lyrics' || !field.matches(':hover'))return;
      expand(false);field.classList.add('reveal');
    },105);
  });
  field.addEventListener('pointerleave',retract);
  // The pointer may move between both panes. Only leaving the whole WebView
  // dismisses the toolbar. A button clicked with the mouse must not pin it.
  function revealBar(){
    if(panelName==='lyrics')bar.classList.add('barVisible');
  }
  function dismissBar(){
    if(panelName!=='lyrics')return;
    retract();expand(false);
    if(document.activeElement===search)search.blur();
    bar.classList.remove('barVisible');
  }
  // Only lyrics views follow the window boundary. Standard playback stays visible.
  function revealWindow(){
    modePlayer.classList.remove('quiet');
    revealBar();
  }
  function dismissWindow(){
    modePlayer.classList.toggle('quiet',miniReading);
    closeFaceMenu();
    if(!heldRow?.active)hidePeek();
    dismissBar();
  }
  root.addEventListener('pointerenter',revealWindow);
  root.addEventListener('pointerleave',dismissWindow);
  window.addEventListener('blur',dismissWindow);
  window.addEventListener('focus',()=>{if(root.matches(':hover'))revealWindow();});
  // A keyboard user can expose the controls without moving the mouse.
  modePlayer.addEventListener('focusin',()=>modePlayer.classList.remove('quiet'));
  modePlayer.addEventListener('keydown',()=>modePlayer.classList.remove('quiet'));
  modePlayer.addEventListener('focusout',e=>{
    if(miniReading && !modePlayer.contains(e.relatedTarget) && !root.matches(':hover'))modePlayer.classList.add('quiet');
  });
  bar.addEventListener('focusin',e=>{
    revealBar();
    if(!field.contains(e.target))retract();
  });
  function mount(controls){
    expand(false);
    if(!bar.classList.contains('lyricBar')){
      bar.classList.add('lyricBar');head.hidden=true;
      bar.classList.toggle('barVisible',root.matches(':hover') || bar.contains(document.activeElement));
      anchor.before(back,title);divider.before(actions);
      system.append(equalizer,settings,theme);
    }
    source.replaceChildren(...controls);
    actions.replaceChildren(translationSwitch(),more,extras);
  }
  function tools(nodes){
    timing.replaceChildren(nodes);
    timing.hidden=!timing.querySelector('button');
  }
  function restore(){
    retract();expand(false);
    bar.classList.remove('lyricBar','barVisible');
    divider.before(equalizer,settings,theme);
    head.append(back,title,actions);head.hidden=false;
    timing.replaceChildren();source.replaceChildren();
  }
  document.addEventListener('pointerdown',e=>{
    if(extras.classList.contains('open') && !extras.contains(e.target) && !more.contains(e.target))expand(false);
  },true);
  bar.addEventListener('focusout',e=>{
    if(!actions.contains(e.relatedTarget))expand(false);
    if(!bar.contains(e.relatedTarget) && !root.matches(':hover'))bar.classList.remove('barVisible');
  });
  bar.addEventListener('keydown',e=>{
    if(!bar.classList.contains('lyricBar'))return;
    revealBar();
    if(e.code==='Space' && e.target.closest('button'))e.stopPropagation();
    if(e.key==='Escape' && extras.classList.contains('open')){
      e.stopPropagation();e.preventDefault();expand(false);more.focus({preventScroll:true});
    }
  });
  new ResizeObserver(()=>{if(!more.offsetWidth)expand(false);}).observe(more);
  return {mount,tools,restore};
})();
function showLyrics(){
  $('#words').setAttribute('aria-expanded','true');
  $('#words').classList.add('on');
  const desktop=iconButton('desktop','桌面悬浮歌词',()=>applyOption('float',!prefs.float));
  desktop.id='floatBtn';desktop.classList.toggle('chosen',prefs.float);
  const controls=[desktop];
  if(current){
    controls.push(iconButton('folder','导入本地歌词',()=>send('words:'+current.id+':pick')));
    controls.push(iconButton('refresh','重新读取本地歌词',()=>send('words:'+current.id+':offline')));
  }
  lyricBar.mount(controls);
  drawLyrics();
}
function resetTrack(){
  lyrics=[];lyricNote='请选择一首歌';priorLine=-1;sentLine='';
  librarySlot.style.removeProperty('--backdrop');$('#label').removeAttribute('src');
  root.classList.remove('hasTrack','albumArt');
  disc.inert=true;
  orbit.inert=true;
  ringImage?.clearRect(0,0,ringCover.width,ringCover.height);
  progressMeter.setCover(null);progressMeter.sync();
  if(prefs.float)send('line:'+JSON.stringify({text:'Sona Music',progress:0}));
  if(miniReading){syncMiniHeader();drawLyrics();}
  else if(lyricsVisible())openPanel('lyrics');
}
function updateArt(song){
  syncMiniHeader();
  const label=$('#label');
  label.onerror=()=>{
    if(current?.id!==song.id)return;
    if(label.getAttribute('src')!==song.fallback)label.src=song.fallback;
    else {label.onerror=null;progressMeter.setCover(null);}
  };
  label.src=song.art;

  root.classList.toggle('albumArt',song.embedded);
  root.classList.add('hasTrack');
  disc.inert=prefs.face!=='disc';
  orbit.inert=prefs.face!=='spectrum';
}
function activateTrack(t) {
  material.track(t);updateArt(t);
  lyrics=[];priorLine=-1;sentLine='';lyricNote='正在读取本地歌词…';
  if(miniReading){syncMiniHeader();drawLyrics();}
  else if(lyricsVisible())openPanel('lyrics');
  send('words:'+t.id+':offline');
  syncLine(true);
}
function receiveMedia(msg){
  if(msg.kind==='words' && msg.id===current?.id) {
    if(msg.manual){notice('请选择 1 MB 以内的有效歌词文件');return;}
    lyrics=msg.ok?parseLines(msg.text):[];
    lyricNote=msg.error?'未能读取本地歌词':'可导入歌词，也可将同名 LRC 放在歌曲旁边';
    mergeTranslations(lyrics,msg.translation);
    material.words(msg);drawLyrics();syncLine(true);
  }
  if(msg.kind==='art'){
    const song=byId.get(msg.id);
    if(!song)return;
    if(!msg.ok){notice('请选择 8 MB 以内的 JPG、PNG 或 WebP 图片');return;}
    song.embedded=true;song.art='cover/'+msg.id+'?t='+Date.now();
    const image=list.querySelector('[data-id="'+msg.id+'"] img');if(image)image.src=song.art;
    const preview=peekTracks.querySelector('[data-id="'+msg.id+'"] img');if(preview)preview.src=song.art;
    updatePlaylistImages(song);
    if(current?.id===song.id) {
      updateArt(song);scene(song);
      if(navigator.mediaSession?.metadata)navigator.mediaSession.metadata.artwork=[{src:song.art}];
    }
  }
}
function coverMenu(){
  if(!current)return;
  const id=current.id;
  const box=make('div');
  material.coverMenu(box);
  box.append(btn('选择本地图片',()=>{dialog.close();send('art:'+id+':pick');},'optionRow','folder'));
  promptBox('歌曲封面',box,'完成',()=>{});
}
const ringCover=$('#ringCover'),ringImage=ringCover.getContext('2d');
$('#label').addEventListener('load',e=>{
  const img=e.currentTarget,side=Math.min(img.naturalWidth,img.naturalHeight);
  if(!current || !side || img.currentSrc!==img.src)return;
  progressMeter.setCover(img);
  if(!ringImage)return;
  ringImage.clearRect(0,0,ringCover.width,ringCover.height);
  ringImage.imageSmoothingQuality='high';
  ringImage.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,
    0,0,ringCover.width,ringCover.height);
  if(prefs.face==='spectrum' && !reduceMotion.matches)
    ringCover.animate([{opacity:.5},{opacity:1}],{duration:180,easing:'ease-out'});
});
// Pointer taps are handled by the same recognizer as a drag. A keyboard
// click has no pointer sequence and needs its own activation.
for(const target of [$('#ringArt'),$('#labelHit')]){
  target.onclick=e=>{if(!e.detail)showSongLyrics();};
}
$('#player').addEventListener('contextmenu',e=>{e.preventDefault();if(!e.target.closest('#miniLyrics'))coverMenu();});
bridge.addEventListener('message',({data})=>{
  if(data.kind==='action')shortcut(data.command);
  if(data.kind==='overlayEdit')overlayEdit(data);
  if(data.kind==='keys'){registered=data.registered;drawKeys();}
  if(data.kind==='glass')root.classList.toggle('nativeGlass',data.native);
  if(data.kind==='words'||data.kind==='art')receiveMedia(data);
});
for(const key of ['keys','tray','float','bars'])applyOption(key,prefs[key]);
selectTheme();setFace(prefs.face,false);
progressMeter.enable(prefs.meter);
volume(state.volume??Number(vol.defaultValue));controls();if(audio.native)setLevels();
$('#equalizer').classList.toggle('enabled',prefs.eq);
// Search suggestions stay local. Commit only an explicit choice, never live typing.
const searchPalette=(()=>{
  const maxAge=30*86400000, limit=30;
  const box=make('div'), field=search.closest('.search');
  box.id='searchSuggestions';
  box.setAttribute('role','listbox');
  box.setAttribute('aria-label','搜索建议');
  box.inert=true;
  document.body.append(box);
  search.setAttribute('role','combobox');
  search.setAttribute('aria-autocomplete','list');
  search.setAttribute('aria-controls',box.id);
  search.setAttribute('aria-expanded','false');
  let selected=-1, choices=[], composing=false, committed='';
  const clean=value=>value.trim().replace(/\s+/g,' ');
  function history(){
    const now=Date.now(), seen=new Set(), valid=[];
    const old=Array.isArray(prefs.searchHistory)?prefs.searchHistory:[];
    for(const entry of old){
      if(typeof entry?.text!=='string' || !entry.text.trim() || entry.text.length>128 ||
         !Number.isFinite(entry.at) || entry.at<=now-maxAge || entry.at>now ||
         !Number.isSafeInteger(entry.count) || entry.count<1)continue;
      const key=playlistKey(entry.text);
      if(seen.has(key))continue;
      seen.add(key);valid.push(entry);
      if(valid.length===limit)break;
    }
    if(valid.length!==old.length){prefs.searchHistory=valid;storePrefs();}
    return valid;
  }
  function commit(){
    const text=clean(search.value), key=playlistKey(text);
    if(!text || text.length>128 || key===committed || composing)return;
    const old=history(), previous=old.find(item=>playlistKey(item.text)===key);
    const record={text,at:Date.now(),count:(previous?.count||0)+1};
    prefs.searchHistory=[record,...old.filter(item=>item!==previous)].slice(0,limit);
    committed=key;storePrefs();
  }
  function forget(entry){
    const before=history();
    prefs.searchHistory=entry?before.filter(item=>item!==entry):[];
    committed='';storePrefs();show();
    if(!entry)notice('搜索记录已清空',()=>{
      const latest=history();
      const keep=new Set(latest.map(item=>playlistKey(item.text)));
      prefs.searchHistory=[...latest,...before.filter(item=>!keep.has(playlistKey(item.text)))].slice(0,limit);
      history();storePrefs();
      if(!box.inert)show();
    });
  }
  function close(){
    box.classList.remove('shown');box.inert=true;
    search.setAttribute('aria-expanded','false');
    search.removeAttribute('aria-activedescendant');
    selected=-1;choices=[];
  }
  function reset(){committed='';close();}
  function place(){
    if(box.inert)return;
    const r=field.getBoundingClientRect(), frame=$('#librarySlot').getBoundingClientRect();
    if(r.width<2 || frame.width<100 || root.classList.contains('compact')){close();return;}
    const width=Math.min(Math.max(r.width,342),frame.width-18,innerWidth-18);
    box.style.width=width+'px';
    box.style.left=Math.round(clamp(r.left,9,Math.min(frame.right,innerWidth)-width-9))+'px';
    box.style.top=Math.round(r.bottom+7)+'px';
    box.style.maxHeight=Math.max(40,innerHeight-r.bottom-19)+'px';
  }
  function use(item){
    close();search.blur();
    if(panelName==='lyrics')closePanel(false);
    if(item.playlist){
      search.value=item.text;commit();
      if(tab!=='lists')switchTab('lists');
      openList(item.playlist);return;
    }
    // Reusing an old query in a different tab should still lead to its matches.
    if(!item.track){
      const key=playlistKey(item.text), match=t=>t.key.includes(key);
      const sameTab=tab==='lists'?prefs.lists.some(p=>playlistKey(p.name).includes(key)):rows.some(match);
      if(!sameTab){
        if(tab!=='all' && tracks.some(t=>!removed.has(t.id) && match(t)))switchTab('all');
        else if(tab!=='lists' && prefs.lists.some(p=>playlistKey(p.name).includes(key)))switchTab('lists');
      }
    }
    search.value=item.text;commit();render(true);
    if(item.track && rows.some(t=>t.id===item.track.id))choose(item.track.id);
  }
  function heading(text,clear=false){
    const head=make('div','searchHeading',text);
    if(clear){
      const remove=btn('清空',()=>forget(),'clearHistory');
      remove.tabIndex=-1;remove.setAttribute('aria-label','清空全部搜索记录');head.append(remove);
    }
    box.append(head);
  }
  function add(parent,item){
    const row=make('div','searchRow'), button=btn('',()=>use(item),'searchChoice');
    button.tabIndex=-1;button.id='suggestion-'+choices.length;
    button.setAttribute('role','option');button.setAttribute('aria-selected','false');
    if(item.track){
      const img=make('img');img.alt='';img.draggable=false;img.src=item.track.art;
      img.onerror=()=>{img.onerror=null;img.src=item.track.fallback;};
      button.append(img);
    }else if(item.icon)button.innerHTML=icon(item.icon);
    const text=make('span','searchText',item.text);
    if(item.track)text.append(make('small','',item.track.artist));
    button.append(text);
    if(item.kind)button.append(make('small','searchKind',item.kind));
    row.append(button);
    if(item.entry){
      const del=btn('',()=>forget(item.entry),'forgetSearch','close');
      del.tabIndex=-1;del.setAttribute('aria-label','删除搜索记录 '+item.text);row.append(del);
    }
    choices.push(button);parent.append(row);
  }
  function idle(entries){
    if(!entries.length){
      const picks=new Set();
      if(tab==='lists'){
        const samples=prefs.lists.slice(0,3);
        if(samples.length)heading('试试搜索');
        for(const playlist of samples)add(box,{text:playlist.name,playlist,icon:'queue',kind:'歌单'});
        return;
      }
      for(const t of rows){
        if(!t.title.trim())continue;
        picks.add(t.title);if(picks.size===3)break;
      }
      if(picks.size)heading('试试搜索');
      for(const text of picks)add(box,{text,icon:'search'});
      return;
    }
    const hot=entries.filter(e=>e.count>=2).sort((a,b)=>b.count-a.count||b.at-a.at).slice(0,3);
    const recent=entries.filter(e=>!hot.includes(e)).slice(0,5);
    if(hot.length){
      heading('常搜',true);
      const group=make('div','frequentSearch');box.append(group);
      for(const entry of hot)add(group,{text:entry.text,entry});
    }
    if(recent.length){
      heading('最近搜索',!hot.length);
      for(const entry of recent)add(box,{text:entry.text,icon:'search',entry});
    }
  }
  function matching(query){
    const artists=new Map(), songs=[], first=[];
    for(const track of rows){
      const title=playlistKey(track.title);
      if(title.includes(query) && title)(title.startsWith(query)?first:songs).push(track);
      const key=playlistKey(track.artist);
      if(key.includes(query) && !artists.has(key))artists.set(key,track.artist);
    }
    const lists=prefs.lists.filter(item=>playlistKey(item.name).includes(query));
    if(!first.length && !songs.length && !artists.size && !lists.length)return;
    heading('搜索建议');
    for(const playlist of lists.slice(0,tab==='lists'?5:1))add(box,{text:playlist.name,playlist,kind:'歌单',icon:'queue'});
    for(const text of [...artists.values()].slice(0,2))add(box,{text,kind:'歌手',icon:'search'});
    for(const track of [...first,...songs].slice(0,5-choices.length))add(box,{text:track.title,track,kind:'歌曲'});
  }
  function show(){
    if(document.activeElement!==search || composing)return;
    const entries=history(), query=playlistKey(search.value);
    selected=-1;choices=[];search.removeAttribute('aria-activedescendant');
    box.replaceChildren();
    if(query)matching(query);else idle(entries);
    if(!choices.length){close();return;}
    box.inert=false;place();
    if(box.inert)return;
    box.scrollTop=0;box.classList.add('shown');search.setAttribute('aria-expanded','true');
  }
  function keys(e){
    if(composing || e.isComposing || e.keyCode===229){e.stopPropagation();return;}
    if(e.key==='Escape' && !box.inert){
      e.preventDefault();e.stopPropagation();close();return;
    }
    if(e.key==='Escape' && panelName==='lyrics'){
      e.preventDefault();e.stopPropagation();search.blur();return;
    }
    if(e.key==='Enter'){
      if(selected<0 && panelName==='lyrics')closePanel(false);
      if(selected>=0){
        e.preventDefault();e.stopPropagation();choices[selected].click();
      }else if(search.value.trim() && choices.length && (tab==='lists' || !rows.length)){
        e.preventDefault();e.stopPropagation();choices[0].click();
      }else if(search.value.trim())commit();
      return;
    }
    if(!['ArrowDown','ArrowUp'].includes(e.key) || e.altKey || e.ctrlKey)return;
    if(box.inert)show();
    if(!choices.length)return;
    e.preventDefault();e.stopPropagation();
    choices[selected]?.setAttribute('aria-selected','false');
    const step=e.key==='ArrowDown'?1:-1;
    selected=selected===-1 && step<0?choices.length-1:(selected+step+choices.length)%choices.length;
    const button=choices[selected];
    button.setAttribute('aria-selected','true');search.setAttribute('aria-activedescendant',button.id);
    button.scrollIntoView({block:'nearest'});
  }
  // Preserve input focus during clicks. A plain Enter still uses the original first result.
  box.addEventListener('mousedown',e=>e.preventDefault());
  search.addEventListener('focus',show);
  search.addEventListener('click',()=>{if(box.inert)show();else sweep();});
  search.addEventListener('blur',close);
  search.addEventListener('keydown',keys);
  search.addEventListener('input',()=>{committed='';show();});
  search.addEventListener('compositionstart',()=>{composing=true;close();});
  search.addEventListener('compositionend',()=>{composing=false;show();});
  list.addEventListener('click',e=>{
    if(e.target.closest('.openPlaylist,.playPlaylist'))commit();
  },true);
  document.addEventListener('pointerdown',e=>{
    if(!box.inert && !box.contains(e.target) && !field.contains(e.target))close();
  },true);
  window.addEventListener('blur',close);
  const watch=new ResizeObserver(place);
  watch.observe(field);watch.observe($('#librarySlot'));
  history();
  function sweep(){
    const old=prefs.searchHistory;
    history();if(old!==prefs.searchHistory && !box.inert)show();
  }
  window.addEventListener('focus',sweep);
  setInterval(sweep,3600000);
  return {commit,reset,show};
})();
send('scan');

;/* Sona · festival-calendar */
// Sona · offline festival dates. No clock timers, network, storage or audio access.
(() => {
  'use strict';

  // The .NET host computes the lunar dates for regular months at startup.
  // Count local civil days as UTC serials to avoid daylight-saving offsets.
  function all(date = new Date(), prefs = {}) {
    if (!date || typeof date.getTime !== 'function' || !Number.isFinite(date.getTime())) return [];
    prefs = prefs || {};
    const y=date.getFullYear(), m=date.getMonth(), d=date.getDate();
    const hits=[];
    const anchors=window.sonaLunar?.[y];
    if (prefs.cn!==false && anchors) {
      const [first,fifth,seventh,eighth,previousTwelfth]=anchors;
      const number=(Date.UTC(y,m,d)-Date.UTC(y,0,1))/86400000;
      const littleNewYear=previousTwelfth+(Number(prefs.xiaonian)===24?23:22);
      if (number===littleNewYear || (number>=first-1 && number<first+7))hits.push('spring');
      if (number===first+14)hits.push('lantern');
      if (number===fifth+4)hits.push('duanwu');
      if (number===seventh+6)hits.push('qixi');
      if (number===eighth+14)hits.push('moon');
    }
    if (prefs.west !== false) {
      if (m === 9 && d === 31) hits.push('halloween');
      if (m === 11 && d >= 20 && d <= 26) hits.push('christmas');
    }
    return hits;
  }

  function active(date, prefs) { return all(date, prefs)[0] || ''; }
  window.SonaCalendar = Object.freeze({active, all});
})();


;/* Sona · festival-prints */
'use strict';
// Small, self-contained vector scenes for the theme selector. No remote resources.
window.SonaPrint=(()=>{
 const group=(x,y,s,body,deg=0)=>'<g transform="translate('+x+' '+y+') rotate('+deg+') scale('+s+')">'+body+'</g>';
 const path=(d,c,o=1)=>'<path fill="'+c+'" opacity="'+o+'" d="'+d+'"/>';
 const line=(d,c,w=1,o=1)=>'<path fill="none" stroke="'+c+'" opacity="'+o+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round" d="'+d+'"/>';
 const dot=(x,y,r,c,o=1)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" opacity="'+o+'"/>';
 const many=(n,cb)=>Array.from({length:n},(_,i)=>cb(i)).join('');
 const spark=(x,y,size,c)=>group(x,y,size,path('M0-9Q1-1 7 0Q1 1 0 9Q-1 1-7 0Q-1-1 0-9',c));
 function floret(x,y,s,c,u=5){
   return group(x,y,s,many(u,i=>group(0,0,1,path('M0 0C-4-2-9-15-2-14L0-12L3-14C10-12 4-2 0 0',c,.94),i*360/u))+dot(0,0,2.8,'#ffda89')+many(6,i=>group(0,0,1,dot(1,-4,.8,'#ffebba'),i*60)));
 }
 const pine=(x,y,s,c,snow)=>group(x,y,s,path('M0-90L-9-65L-4-68L-15-48L-8-51L-21-31L-12-33L-26-9L-3-12L-3 0H3V-12L26-9L12-33L21-31L8-51L15-48L4-68L9-65Z',c)+(snow?path('M0-90L-10-65L-3-67L0-70L8-67L0-90M-6-61L-16-48L-8-49L-1-54L12-50L4-59L-4-59M-8-47L-22-30L-7-34L-1-39L15-34L6-45L0-42M-12-29L-26-9L-7-14L-1-18L16-15L10-24L-2-23Z','#ecf8ff',.86):''));
 const lamp=(x,y,s,main,core)=>group(x,y,s,line('M0-23V-100','#f4ce95',1.3)+path('M-10-23H10L12-18Q37 0 12 19L10 22H-10L-12 19Q-37 0-12-18Z',main)+path('M-9-18Q-22 0-9 18H9Q22 0 9-18Z',core,.7)+line('M-8-18Q-20 0-8 18M8-18Q20 0 8 18M0-18V18','#fff3c3',.8,.8)+line('M-10-19H10M-10 19H10M0 21V33M-2 30V42M2 30V42','#ffcd79',2.9)+dot(0,27,2.8,main));
 const haze=(x,y,col)=>many(4,i=>line('M'+(x+i*10)+' '+(y+i*5)+'h'+(67-i*14),col,1,.45));
 const hills=(c,d)=>path('M-6 105L25 83L52 86L91 62L100 66L132 47L168 72L186 70L254 103V180H-6Z',c,.48)+path('M-5 117L52 88L73 98L104 91L147 100L211 70L254 85V180H-5Z',c,.56)+path('M-5 97Q54 93 115 129L186 108L249 112V180H-5',d);
 const petal=(x,y,s,c,a)=>group(x,y,s,path('M0 0 Q16-9 23 0 Q14 6 0 0',c),a);
 const glow=(x,y,r,c)=>dot(x,y,r*1.6,c,.09)+dot(x,y,r*1.23,c,.13)+dot(x,y,r,c);
 function scene(id,back,mid,ink,sun){
  let drawing='',front='',seed=id.length*71;
  const rand=()=>((seed=(seed*16807)%2147483647)/2147483647);
  const flecks=many(34,()=>dot(Math.round(rand()*240),Math.round(rand()*135),rand()*1.45+.3,'#fff5d8',.32+rand()*.64));
  switch(id){
   case 'christmas':
     drawing=glow(165,60,24,'#ffe7b8')+hills('#5f8794',ink)+many(10,i=>pine(i*30-9,108,.38+rand()*.44,'#194856',true))+path('M0 104Q43 78 116 106T240 95V178H0','#b7d4dc')+path('M0 119Q69 104 138 119T240 94V178H0','#54879a');
     front=pine(62,121,.91,'#12404a',true)+pine(17,137,.92,'#0b2f3d',true)+pine(219,140,1.09,'#174553',true)+spark(62,38,1.04,'#ffdf97')+path('M109 86L128 69L145 86V101H109Z','#6c3833')+path('M128 69L158 70L174 87H145Z','#fff6e1')+path('M145 87H171V101H145Z','#3b3938')+line('M107 86L128 68L146 86','#fff',4)+path('M121 90H132V100H121ZM150 89H157V96H150','#ffda80')+flecks;break;
   case 'spring':case 'lantern':
     drawing=glow(153,61,26,sun)+hills('#612234',ink);
     if(id==='lantern')drawing+=many(19,()=>group(rand()*252,42+rand()*91,.28+rand()*.66,path('M-8-10Q0-14 8-10L5 11H-5Z','#ff9660')+dot(0,7,3.8,'#ffeda1')));
     else drawing+=path('M69 108V81H56Q91 73 110 58Q137 75 176 80H161V108M99 61V53L83 55L110 39L138 54H124V61Z',ink)+line('M55 79Q75 81 110 58Q133 76 175 79M83 54L110 38L138 54','#ffb36a',1.4);
     if(id==='spring'){
       front=lamp(193,46,.76,'#e64b2a','#ffa448')+group(40,51,.59,line('M0-100V84','#ffc04d',2.5)+path('M-19 0L0-19L19 0L0 19Z','#e74421')+line('M-19 0L0-19L19 0L0 19Z','#ffe69b',2.4)+'<text x="0" y="6" fill="#fff4bd" text-anchor="middle" font-size="17" font-weight="bold">福</text>'+many(8,i=>group(i%2?9:-9,25+Math.floor(i/2)*11,1,path('M-5-9H5V9H-5Z','#ff4d23')+line('M-5-7H5M-5 7H5','#ffdb71',2.6),i%2?-34:34)))+flecks;break;
     }
     front=(lamp(47,49,1.27,'#ea4129','#ff9250')+lamp(85,19,.6,'#e4442e','#ffa85e'))+lamp(216,33,.78,'#db432d','#ffa45d')+flecks;break;
   case 'qixi':{drawing=glow(150,37,14,sun)+hills('#706191',ink)+line('M23 98Q74 23 217 64','#fff7fe',3,.6)+line('M0 88Q130 3 240 77','#cb95ee',14,.25);front=spark(86,55,1.4,'#fff7df')+spark(157,49,1.85,'#ffedcf')+flecks+many(6,i=>group(i*25+53,89-i*5,.7,line('M-10-5Q-4-6 0 0Q4-6 10-5','#251c4d',2)));break;}
   case 'duanwu':
     drawing=glow(131,55,20,sun)+hills('#327773',ink)+path('M0 96Q89 100 154 91T240 89V182H0Z',mid)+haze(101,99,sun)+haze(23,111,sun);
     front=group(139,93,1.03,path('M-63-6Q0 4 56-8L70-27L81-22L68-20L60 0Q0 16-42 5Z','#a83c2e')+line('M-43-2L-54 9M-24-2L-35 10M-4-2L-15 10M17-3L7 9M36-4L26 9','#fff1af',2)+dot(69,-23,2,'#fffaaa'));
     front+=group(142,93,.95,line('M0-4V-43','#ffe394',2.3)+path('M-1-43L-28-35L-1-29Z','#e55527')+line('M-56-6Q-2 8 53-6L69-29L85-27','#fed976',3)+path('M65-26L57-36L70-31L75-39L76-31L87-27L80-24L74-24L70-19Z','#ad4523')+dot(70,-27,1.8,'#fff5b9'));
     front+=many(6,i=>group(10+i*16,0,rand()*.65+.42,line('M0-2Q-8 42 8 88',ink,1.6)+many(5,j=>petal(1,9+j*14,.87,ink,j%2?62:115))));break;
   case 'moon':
     drawing=glow(140,53,35,sun)+hills('#495585',ink)+haze(161,46,'#fff4d6')+haze(22,69,'#e8e5cf')+flecks;
     front=line('M0 0Q68 63 101 8M55 35L47 75','#2a3441',4)+many(12,()=>floret(rand()*99,rand()*61,.28+rand()*.46,'#ffc265'));break;
   case 'halloween':
     drawing=glow(144,62,26,sun)+hills('#322244',ink)+path('M0 120V80L35 61V55H27L50 30L73 55H65V62L87 78H77V125Z',ink)+path('M47 52H54V63H47ZM34 73H43V84H34ZM57 73H64V84H57Z','#ffbc60');
     front=group(148,74,1,path('M-18 15V-4C-18-32 18-32 18-4Q18 9 24 11Q22 17 14 13Q8 21 3 15Q-7 23-11 14Q-13 18-18 15Z','#fff5ea')+path('M-17 7Q-5 18 17 6L22 11Q22 17 14 13Q8 21 3 15Q-7 23-11 14Q-13 18-18 15Z','#e1d8ff')+dot(-8,-5,2.5,ink)+dot(4,-5,2.5,ink)+dot(-12,-1,2.5,'#ffbab4')+dot(9,-1,2.5,'#ffbab4')+line('M-5 0Q-2 4 1 0',ink,1.7),-11)+[[82,54,.66,-9],[109,44,.91,11],[192,66,.83,-16],[88,78,.44,20],[202,45,.43,5]].map(([x,y,r,a])=>group(x,y,r,path('M0 5Q-2 1-6 3Q-6-2-11-1L-15-7Q-8-8-3-2L-2-5L0-3L2-5L3-2Q8-8 15-7L11-1Q6-2 6 3Q2 1 0 5Z',ink),a)).join('')+spark(21,41,.65,'#ffe98a')+spark(168,48,.72,'#fff5ca');break;
  }
  return '<g>'+drawing+'</g><g class="fsDrift">'+front+'</g>';
 }
 return entry=>{
  const [id,name,tale,when,back,mid,ink,sun]=entry,k='print-'+id;
  return '<svg aria-hidden="true" viewBox="0 0 240 170" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="'+k+'" x2="0" y2="1"><stop stop-color="'+back+'"/><stop offset=".62" stop-color="'+mid+'"/><stop offset="1" stop-color="'+ink+'"/></linearGradient></defs><rect width="240" height="170" fill="url(#'+k+')"/>'+scene(id,back,mid,ink,sun)+'</svg>';
 };
})();


;/* Sona · festival-air */
/* Ambient layer. Both panes use the same world coordinates; the particle
   fields stay put while the splitter reveals / clips them. No audio graph. */
(()=>{
  'use strict';
  const TAU=Math.PI*2,rand=Math.random,clamp=x=>Math.min(1,Math.max(0,x));
  // species, projected count at 1152×720, vertical and horizontal speed,
  // size in CSS pixels, colour and highlight.
  const themes={
    christmas:[['snow',103,34,4,10.8,'#edfbff','#ffffff'],['haze',10,49,8,29,'#e3f3ff','#ffffff'],['crystal',15,29,3,23,'#fffefa','#e2f5ff']],
    spring:[['snow',47,27,5,5.4,'#fff4ec','#ffffff'],['foil',26,27,4,8,'#ffe9a0','#e3944e'],['firework',4,0,0,140,'#ffcf87','#ff9386'],['glint',26,-14,4,7,'#ffc871','#fff2bc']],
    lantern:[['snow',38,28,4,5.1,'#fffaf6','#ffffff'],['lantern',13,-19,6,37,'#fb6b33','#ffe5a5'],['light',51,-15,4,11,'#ffc586','#ffd486']],
    duanwu:[['willow',32,29,17,20,'#52bf95','#cce6a6'],['ripple',6,0,0,47,'#89d3bc','#bcf5eb'],['rain',46,184,23,13,'#ade1de','#cff8ef']],
    qixi:[['star',109,-2,3,6,'#ead9ff','#b2d8ff'],['meteor',3,67,-94,93,'#c4dcff','#ffecfa'],['mist',5,-1,6,247,'#b18bef','#739be8']],
    moon:[['bloom',18,21,8,10,'#ffdd89','#fff2bc'],['mist',8,0,12,276,'#d1e6ff','#fffbe4'],['star',48,-1,2,6,'#eeeaff','#dfedff']],
    halloween:[['bat',8,-8,48,23,'#71509a','#c092dc'],['ember',45,-26,-6,11,'#ff9a4c','#ffdd89'],['mist',4,2,-7,209,'#8b61d6','#983e78']]
  };
  const sprites=new Map();
  function stamp(k,c){
    const key=k+c;
    if(sprites.has(key))return sprites.get(key);
    const im=document.createElement('canvas');
    im.width=im.height=k==='firework'?300:k==='mist'?200:k==='lantern'||k==='crystal'?108:54;
    const g=im.getContext('2d'),q=im.width/64;
    g.scale(q,q);g.translate(32,32);
    g.fillStyle=g.strokeStyle=c;g.lineWidth=1.9;g.lineCap='round';
    const path=d=>g.fill(new Path2D(d));
    function halo(r,a){
      const v=g.createRadialGradient(0,0,0,0,0,r);
      v.addColorStop(0,c);v.addColorStop(.33,c+'9b');v.addColorStop(1,c+'00');
      g.save();g.globalAlpha=a;g.fillStyle=v;g.fillRect(-r,-r,r*2,r*2);g.restore();
    }
    function oval(x,y,rx,ry){g.beginPath();g.ellipse(x,y,rx,ry,0,0,TAU);g.fill();}
    switch(k){
      case 'snow': halo(31,.53);oval(0,0,15,15);break;
      case 'light':case 'ember':halo(31,.64);oval(0,0,5,k==='ember'?10:5);break;
      case 'mist':case 'haze':case 'glint':halo(32,k==='mist' ? .23 : .72);break;
      case 'star':halo(31,.5);path('M0 -28Q1 -2 22 0Q1 2 0 28Q-1 2 -22 0Q-1 -2 0 -28');break;
      case 'meteor':case 'rain':{
        const v=g.createLinearGradient(-31,0,31,0);
        v.addColorStop(0,c+'00');v.addColorStop(1,c);
        g.strokeStyle=v;g.lineWidth=k==='meteor' ? .95 : 2.9;
        g.beginPath();g.moveTo(-31,0);g.lineTo(29,0);g.stroke();
        if(k==='meteor'){g.translate(27,0);halo(5,.87);oval(0,0,.96,.96);}
        break;
      }
      case 'lantern':{
        g.scale(.87,1);halo(32,.38);
        const v=g.createLinearGradient(0,-23,0,21);
        v.addColorStop(0,'#e75832');v.addColorStop(.48,c);v.addColorStop(.78,'#ffd589');v.addColorStop(1,'#ed7d38');
        g.fillStyle=v;path('M-18 -10 Q-18 -21 0 -22 Q18 -21 18 -10 L11 15 Q0 19 -11 15 Z');
        g.strokeStyle='#ffeeaa88';g.lineWidth=.85;g.stroke(new Path2D('M-6 -21 L-5 16 M6 -21 L5 16'));
        g.fillStyle='#ffecb4';oval(0,15,10,1.8);g.fillRect(-.9,17,1.8,7);
        g.fillStyle='#ff9160';path('M0 21 L3 29 H-3 Z');break;
      }
      case 'scale':
        g.stroke(new Path2D('M-21 -7 Q0 -25 21 -7 Q16 9 0 19 Q-16 9 -21 -7 M-13 0 Q0 -9 13 0'));break;
      case 'bat':path('M0 -7L5 -12L4 -6 Q15 -23 31 -14 Q22 -10 23 -3 Q12 -5 12 4 Q3 2 0 11 Q-3 2 -12 4 Q-12 -5 -23 -3 Q-22 -10 -31 -14 Q-15 -23 -4 -6 L-5 -12Z');break;
      case 'petal':path('M0 24 Q-27 1 -7 -23 L-1 -18 L4 -24 Q24 -13 0 24');break;
      case 'bloom':
        for(let i=0;i<5;i++){g.rotate(TAU/5);oval(0,-13,9,12);}
        g.fillStyle='#ffa957';oval(0,0,5,5);break;
      case 'willow':path('M-29 8 Q0 -15 29 -8 Q8 8 -29 8');break;
      case 'maple':
        path('M0 -28 L6 -13 L13 -16 L10 -3 L23 -9 L21 -2 L30 -1 L14 12 L16 17 L1 15 L1 27 L-1 27 L-1 15 L-16 17 L-14 12 L-30 -1 L-21 -2 L-23 -9 L-10 -3 L-13 -16 L-6 -13Z');
        g.strokeStyle='#9c403c8b';g.stroke(new Path2D('M0 -15L0 16M-17 0L0 13L17 0'));break;
      case 'foil':path('M-16 -23 L12 -20 Q19 0 14 20 L-13 24 Q-6 1 -16 -23');break;
      case 'crystal':
        halo(31,.22);g.lineWidth=3.15;g.lineJoin='round';
        for(let j=0;j<6;j++){
          g.rotate(TAU/6);g.stroke(new Path2D('M0 0 V28 M-6.4 16 L0 22 L6.4 16 M-3.6 10 L0 14 L3.6 10'));
          oval(0,27,1.9,1.9);
        }
        oval(0,0,3,3);break;
      case 'ripple':
        g.beginPath();g.arc(0,0,28,0,TAU);g.stroke();g.globalAlpha=.5;g.beginPath();g.arc(0,0,20,0,TAU);g.stroke();break;
      case 'firework':
        for(let j=0;j<39;j++){
          g.rotate(TAU/39);g.globalAlpha=.3+.65*rand();
          let r=15+15*rand();
          g.lineWidth=.37;g.stroke(new Path2D('M0 '+(r*.5)+' Q0 '+(r*.82)+' 1 '+r));
          oval(1,r,.48,.48);oval(1,r-2,.31,.31);
        }break;
    }
    sprites.set(key,im);return im;
  }

  const media=typeof audio==='object'?audio:null;
  const meter=typeof progressMeter==='object'?progressMeter:null;
  let panes=[],ro,events,frame=0,last=0,clock=0,theme='',cfg={},transition=null,items=[];
  let W=0,H=0,energy=0,ref=-56,tap=false,split=0;
  const gust={x:0,y:0,dx:0,dy:0,at:-1000};
  function refreshMeter(){
    const active=!!(theme&&cfg.response&&cfg.motion&&cfg.opacity&&cfg.density&&!document.hidden);
    if(tap===active)return;
    tap=active;
    meter?.sync?.();
  }
  function sample(time,dt){
    let t=0;
    if(tap&&media&&!media.paused){
      if(media.native && media.levels && time-media.spectrumAt<180){
        const raw=media.levels;
        let peak=-110;
        for(let i=0;i<raw.length;i++)peak=Math.max(peak,raw[i]);
        ref=Math.max(-60,peak,ref-dt*10);
        for(let i=1;i<16;i++) t+=clamp(10**((raw[i]-ref)/35))*clamp((raw[i]+87)/14);
      }else if(!media.native){
        const bands=meter?.airBands;
        if(bands)for(let i=1;i<16;i++)t+=bands[i];
      }
    }
    t=clamp(t/12)*cfg.response;
    energy+=(t-energy)*(1-Math.exp(-dt*(t>energy?38:6)));
  }
  function generate(){
    const groups=themes[theme];
    if(!groups || !cfg.density)return [];
    const mass=Math.min(2.3,Math.pow(W*H/830000,.78))*(cfg.density*1.94);
    const result=[];
    for(const [k,total,vy,vx,size,primary,secondary] of groups){
      const count=Math.round(total*mass);
      for(let i=0;i<count;i++){
        const depth=k==='crystal'?.74+.38*rand():.40+.66*rand();
        const cycle=k==='meteor'||k==='firework'||k==='ripple';
        const base= k==='rain' ? .47 : k==='haze' ? .56 : k==='bat' ? .69 : .95;
        result.push({k,im:stamp(k,i%3?primary:secondary),depth,vx,vy,
          size:size*depth,x:rand(),y:rand(),
          dx:0,dy:0,a:base*(.36+.62*depth),phase:rand()*TAU,turn:rand()-.5,
          life:cycle?rand():0,span:k==='meteor'?5+rand()*4:k==='firework'?3.6+rand()*4:2+rand()*1.8});
      }
    }
    return result;
  }
  function resize(){
    const left=panes[0],right=panes[1];
    const nw=Math.max(1,left.w+right.w),nh=Math.max(1,left.h,right.h);
    const old=W*H;
    split=left.w;W=nw;H=nh;
    // Allocate at most ~1.75 MP in total and reuse the backing store while
    // dragging. The visible size stays synchronized to CSS on every frame.
    const px=Math.min(1.6,devicePixelRatio||1,Math.sqrt(1750000/(W*H)));
    for(const p of panes){
      const {w,h,c}=p;
      if(w<1||h<1)continue;
      const bw=Math.max(128,Math.ceil(w*px/128)*128);
      const bh=Math.max(128,Math.ceil(h*px/128)*128);
      if(c.width!==bw)c.width=bw;
      if(c.height!==bh)c.height=bh;
      p.sx=bw/w;p.sy=bh/h;
    }
    if(!old || Math.abs(Math.log(old/(W*H)))>.12 || Math.abs(Math.log(generatedSize/(W*H)))>.30){
      // Preserve existing particle positions and resize the pool gradually.
      adjustCount();
    }
    schedule();
  }
  let generatedSize=1;
  function adjustCount(){
    const fresh=generate();
    generatedSize=W*H;
    const grouped=new Map();
    for(const p of items){
      if(!grouped.has(p.k))grouped.set(p.k,[]);
      grouped.get(p.k).push(p);
    }
    items=fresh.map(p=>grouped.get(p.k)?.shift()||p);
  }
  function mount(){
    events=new AbortController();
    const signal=events.signal;
    ro=new ResizeObserver(entries=>{
      for(const entry of entries){
        const item=panes.find(p=>p.host===entry.target);
        if(item){item.w=entry.contentRect.width;item.h=entry.contentRect.height;}
      }
      if(panes.length===2)resize();
    });
    for(const [i,selector] of ['#player','#library'].entries()){
      const host=document.querySelector(selector),c=document.createElement('canvas');
      c.className='sona-festival-air';
      c.setAttribute('aria-hidden','true');
      c.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;contain:strict;';
      if(!i)host.querySelector('.shade').after(c);
      else host.prepend(c);
      const node=document.querySelector(i?'#librarySlot':'#playerSlot');
      const r=node.getBoundingClientRect();
      panes.push({host:node,c,g:c.getContext('2d'),w:r.width,h:r.height,sx:1,sy:1});
      ro.observe(node);
    }
    resize();
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){cancelAnimationFrame(frame);frame=0;last=0;}
      else schedule();
      refreshMeter();
    },{signal});
    window.addEventListener('pointermove',e=>{
      if(!cfg.interactive||!cfg.motion||!cfg.opacity||!cfg.density||document.hidden)return;
      const now=performance.now(),dt=now-gust.at;
      gust.dx=dt<100?(e.clientX-gust.x)/Math.max(dt,7):0;
      gust.dy=dt<100?(e.clientY-gust.y)/Math.max(dt,7):0;
      gust.x=e.clientX;gust.y=e.clientY;gust.at=now;
    },{passive:true,signal});
  }
  function stampPane(p,offset,im,x,y,width,height,angle,a){
    if(p.w<1||p.h<1||a<.004)return;
    const g=p.g;
    g.setTransform(p.sx,0,0,p.sy,(x-offset)*p.sx,y*p.sy);
    if(angle)g.rotate(angle);
    g.globalAlpha=Math.min(1,a);
    g.drawImage(im,-width*.5,-height*.5,width,height);
  }
  function drawPool(pool,dt,opacity,force,rightInk){
    const drift=Math.sin(.55*clock)+.45*Math.sin(.19*clock);
    for(const p of pool){
      const kind=p.k;
      const phase=p.phase+clock*(.57+p.depth*.35);
      const flutter=Math.sin(phase),glide=Math.cos(phase*.84);
      let size=p.size,h=1,angle=0,fade=p.a,dx=p.vx,dy=p.vy;
      if(kind==='firework'||kind==='ripple'||kind==='meteor'){
        p.life+=dt/p.span;
        if(p.life>1){p.life-=1;p.x=rand();p.y=rand();}
        const q=p.life*(kind==='meteor'?4.2:kind==='firework'?2.7:1.3);
        if(q>=1)continue;
        fade*=Math.sin(Math.PI*q)**.7;
        if(kind==='meteor')angle=Math.atan2(dy,dx);
        else if(kind==='ripple'){size*=.22+q;h=.23;fade*=.66;}
        else {size*=(.16+q*(2-q))*(1+.27*energy);dy=q*22;angle=.1*flutter;}
      }else if(kind==='rain'){
        angle=Math.atan2(dy,dx)+.018*drift;
      }else if(kind==='mist'){
        size*=1.54;h=.39;dy+=glide*3;
      }else if(kind==='bat'){
        h=.59+.39*Math.sin(phase*13);dy+=glide*29;angle=.19*glide;
      }else if(kind==='light'||kind==='glint'||kind==='star'||kind==='ember'){
        fade*=.24+.72*(.5+.5*Math.sin(phase*2.45));
        size*=1+energy*.53;dx+=glide*8;
        if(kind==='ember')dy-=energy*22;
      }else if(kind==='lantern'){
        angle=glide*.13;dx+=drift*7;dy+=flutter*3;fade*=.78+.15*energy;
      }else{
        const snow=kind==='snow'||kind==='crystal'||kind==='haze';
        dx+=(drift*10+flutter*15)*(snow?1:1.34);
        dy+=glide*5-energy*8;
        if(kind==='crystal'){
          angle=p.phase+clock*p.turn*.98+.21*flutter;
          h=.92+.08*Math.cos(phase*1.71);
          fade=Math.min(1,fade*1.18);
        }else if(!snow){
          angle=p.phase*flutter+clock*p.turn*1.6;
          h=.62+.32*Math.cos(phase*2.9);
        }
      }
      const inertia=Math.exp(-dt*3.25);
      p.dx*=inertia;p.dy*=inertia;
      if(force>0&&kind!=='mist'&&kind!=='firework'&&kind!=='ripple'){
        const mx=p.x*W-gust.x,my=p.y*H-gust.y;
        const d2=mx*mx+my*my;
        if(d2<11664){
          const strength=(1-d2/11664)*force*dt;
          p.dx+=(mx*23+gust.dx*270)*strength;
          p.dy+=(my*23+gust.dy*270)*strength;
        }
      }
      p.x+=dt*(dx*p.depth+p.dx)/W;
      p.y+=dt*(dy*p.depth+p.dy)/H;
      const pad=Math.min(size*.55,85);
      if(p.y*H>H+pad){p.y=-pad/H;p.x=rand();}
      else if(p.y*H<-pad){p.y=1+pad/H;p.x=rand();}
      if(p.x*W>W+pad)p.x=-pad/W;
      else if(p.x*W<-pad)p.x=1+pad/W;
      const x=p.x*W,y=p.y*H;
      // Keep stronger contrasts around the record, a quieter footer under the song title.
      if(x-size*.65<split)stampPane(panes[0],0,p.im,x,y,size,size*h,angle,opacity*fade*(1-.46*clamp((p.y-.51)*5)));
      if(x+size*.65>split)stampPane(panes[1],split,p.im,x,y,size,size*h,angle,opacity*fade*rightInk);
    }
  }
  function schedule(){
    if(theme&&!frame&&!document.hidden)frame=requestAnimationFrame(draw);
  }
  function draw(time){
    frame=0;
    if(!theme||document.hidden)return;
    const dt=cfg.motion&&last?Math.min(.044,Math.max(0,time-last)*.001):0;
    last=time;sample(time,dt);
    const elapsed=dt*(.36+1.29*cfg.speed);
    clock+=elapsed;
    for(const {g,c} of panes){g.resetTransform();g.clearRect(0,0,c.width,c.height);}
    if(!cfg.opacity||!cfg.density){transition=null;return;}
    const rightInk=document.documentElement.classList.contains('dark') ? .57 : .38;
    const force=cfg.interactive&&cfg.motion?clamp(1-(time-gust.at)/158):0;
    const mix=transition?clamp((time-transition.start)/360):1;
    if(mix<1)drawPool(transition.old,elapsed,(1-mix)*cfg.opacity,0,rightInk);
    else transition=null;
    drawPool(items,elapsed,cfg.opacity*mix,force,rightInk);
    if(cfg.motion)schedule();
  }
  function destroy(){
    cancelAnimationFrame(frame);
    ro?.disconnect();events?.abort();
    for(const p of panes)p.c.remove();
    frame=last=W=H=clock=energy=0;gust.at=-1000;
    theme='';transition=ro=events=null;panes=[];items=[];sprites.clear();
    refreshMeter();
  }
  function apply(id,options={}){
    if(!Object.prototype.hasOwnProperty.call(themes,id)){destroy();return;}
    const changed=theme!==id,previous=cfg;
    cfg={interactive:options.interactive!==false,motion:options.motion!==false};
    for(const [k,v] of Object.entries({density:.54,speed:.5,opacity:.73,response:.55})){
      cfg[k]=Number.isFinite(options[k])?clamp(options[k]):v;
    }
    if(!cfg.motion){energy=0;transition=null;}
    if(changed){
      transition=cfg.motion&&cfg.opacity&&cfg.density&&items.length?{old:items,start:performance.now()}:null;
      items=[];theme=id;last=0;gust.at=-1000;
      if(!panes.length)mount();else adjustCount();
    }else if(previous.density!==cfg.density)adjustCount();
    refreshMeter();schedule();
  }
  window.SonaAir={apply,destroy,get needsMeter(){return tap;},get pulse(){return energy;}};
})();

;/* Sona · festival-decor */
// Sona's seasonal details use the deck's original pivot and the compositor's seek thumb.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const deck=$('player'), seek=$('seek'), NS='http://www.w3.org/2000/svg';
  if (!deck || !seek) return;
  const designs = {
    christmas:['star','#ffe1a3'], halloween:['pumpkin','#ffbc7e'],
    spring:['knot','#ffdb86'], lantern:['lantern','#ffb964'],
    duanwu:['reed','#89e4b5'], qixi:['stars','#e4d3ff'],
    moon:['moon','#ffe8b3']
  };
  const rotate = (n, shape) => Array.from({length:n},(_,i)=>'<g transform="rotate('+i*360/n+' 12 12)">'+shape+'</g>').join('');
  const symbols = {
    star:'<path fill="#fff3c5" stroke="#fffbee" stroke-linejoin="round" stroke-width="1.1" d="M12 1.5 15.2 8 22.5 9.1 17.2 14.3 18.5 21.6 12 18.1 5.5 21.6 6.8 14.3 1.5 9.1 8.8 8Z"/><path fill="#ffd77f" d="M12 3v10l-5 6.7 5-2.7 5 2.7-1.1-6L21 9.6l-6.4-1z"/>',
    lantern:'<path d="M8 1h8v3H8zm0 16h8v2H8zm3 2h2v4h-2z"/><ellipse cx="12" cy="10.5" rx="10" ry="7.5" fill="#ff7956"/><ellipse cx="12" cy="10.5" rx="5.6" ry="7.3" fill="#ffb66d"/><ellipse cx="12" cy="10.5" rx="2.1" ry="7.3" fill="#ffe7a7"/>',
    knot:'<g stroke="currentColor" stroke-width="2.6" fill="none" stroke-linejoin="round">'+rotate(4,'<path d="m12 2 5 5-5 5-5-5z"/>')+'</g><circle cx="12" cy="12" r="2" fill="#c53d2a"/>',
    reed:'<path d="M12 1q1-1 3 2l7 13q1 3-2 4H4q-3-1-2-4L9 3q2-3 3-2"/><path fill="#348668" d="M2 16 21 13l-9-2zM8 6l5 14h-2z"/><path stroke="#fff2ba" fill="none" stroke-width="1.5" d="m6 9 15 6M18 8 3 16"/>',
    stars:'<path d="M10 1Q11 11 20 12 11 13 10 23 9 13 1 12 9 11 10 1M19 1Q19 5 23 6 19 7 19 11 18 7 15 6 18 5 19 1"/>',
    moon:'<circle cx="12" cy="12" r="10.1" fill="#303748" stroke="#fff4d5" stroke-width="1"/><path class="fest-lit" fill="#fff2c9"/>',
    pumpkin:'<path d="M10 7q-2-6 4-6l1 2q-4 0-3 4"/><rect x="1" y="5" width="22" height="16" rx="8"/><path fill="#714136" d="m5 12 1-4 4 4zm14 0-1-4-4 4zM6 15h4l2 2 1-2h5q-6 7-12 0"/>'
  };
  const hat = '<defs><linearGradient id="fd-felt" x1="0" x2="1" y1="0" y2=".8"><stop stop-color="#ff644e"/><stop offset=".48" stop-color="#dc2d33"/><stop offset="1" stop-color="#830e22"/></linearGradient></defs>'+
    '<path d="M14 18Q16 7 26 5 19 4 10 11l-5 1Q14 0 27 1q12 0 13 16L28 24Z" fill="url(#fd-felt)"/><path fill="#ff8773" d="M9 9Q21-2 31 3 20 1 9 9"/>'+
    '<path d="M15 15Q26 10 39 16C44 18 42 25 38 24Q27 19 16 23C11 24 10 17 15 15Z" fill="#fff8ec"/><circle cx="6" cy="13" r="5.5" fill="#fff8ec"/>';
  const bow = '<defs><linearGradient id="fd-velvet" x1="0" x2=".18" y1="0" y2="1"><stop stop-color="#ff7667"/><stop offset=".18" stop-color="#ee4743"/><stop offset=".54" stop-color="#b91428"/><stop offset=".85" stop-color="#851225"/><stop offset="1" stop-color="#da2933"/></linearGradient></defs>'+
    '<g fill="url(#fd-velvet)" transform="rotate(-11)">'+[1,-1].map(k=>'<g transform="scale('+k+' 1)">'+
      '<path d="M1 0Q6 30 26 38L25 25 36 25Q17 19 9 1"/><path d="M2 2Q43-35 44-11L42 10Q40 28 2 5Z"/><path d="M5 3Q25-2 41 10 33 20 5 3" fill="#700c20"/><path d="M8 0Q25-15 33-13L9 3" fill="#ff9380" opacity=".38"/></g>').join('')+
    '<rect x="-9" y="-9" width="18" height="21" rx="6"/><path d="M-5-6q5-3 10 0" stroke="#ff8d72" stroke-width="2" fill="none"/></g>';
  const tassel='<g fill="none" stroke-width="4.1" stroke="#f85d3e" stroke-linejoin="round"><path d="M0 0V24L16 40 0 56-16 40 0 24M0 49l-9-9 9-9 9 9ZM0 56v13"/></g><path fill="#e34631" d="M-4 67h8l4 28H-8Z"/><circle cy="64" r="5" fill="#fce29d"/><circle cy="40" r="4" fill="#ffde8b"/>';
  let mode='',hooks=null;
  let parts=[];
  function piece(parent,tag,kind,box='',content=''){
    const el=document.createElementNS(NS,tag);
    el.setAttribute('class','fd-piece '+kind);
    el.setAttribute('aria-hidden','true');
    if (box) el.setAttribute('viewBox',box);
    el.innerHTML=content;
    parent.append(el);parts.push(el);
    return el;
  }
  function destroy(){
    if(!mode)return;
    hooks.abort();
    for(const el of parts) el.remove();
    parts=[];
    mode='';
    delete deck.dataset.ornament;
    deck.classList.remove('fd-gold','fd-motion');
    deck.style.removeProperty('--fd-tint');
  }
  function moonPhase(path){
    let last=-1;
    function sync(){
      const progress=Math.min(1,Math.max(0,Number(seek.value)/(Number(seek.max)||1)));
      if (Math.abs(progress-last)<.0005 && progress!==0 && progress!==1)return;
      last=progress;
      const x=Math.cos(progress*Math.PI)*9.8;
      path.setAttribute('d','M12 2.2a9.8 9.8 0 0 1 0 19.6a'+Math.abs(x).toFixed(3)+' 9.8 0 0 '+(x>0?0:1)+' 0-19.6');
    }
    const stream=typeof audio!=='undefined'?audio:$('audio');
    const options={signal:hooks.signal};
    if(stream)for(const ev of ['timeupdate','seeked','ended','loadedmetadata','emptied']) stream.addEventListener(ev,sync,options);
    seek.addEventListener('input',sync,options);
    sync();
  }
  function heartBurst(symbol){
    const love=$('love');
    love.addEventListener('click',()=>{
      if(!love.classList.contains('liked') || document.hidden)return;
      for(let i=0;i<9;i++){
        const a=2*Math.PI*i/9,d=24+Math.random()*9;
        const x=Math.cos(a)*d, y=Math.sin(a)*d;
        const p=piece(love,'svg','fd-spark','0 0 24 24',symbols.stars);
        const fx=p.animate([{transform:'scale(.25)',opacity:.1},{opacity:1,offset:.16},
          {transform:'translate('+x+'px,'+y+'px) scale(.7) rotate('+i*18+'deg)',opacity:0}],
          {duration:470+Math.random()*120,easing:'cubic-bezier(.15,.58,.3,1)'});
        fx.onfinish=()=>{p.remove();const at=parts.indexOf(p);if(at!==-1)parts.splice(at,1);};
      }
    },{signal:hooks.signal});
  }
  function apply(id,{motion=true,interactive=true}={}){
    if(!Object.hasOwn(designs,id))return destroy();
    const key=[id,motion,interactive].join('/');
    if(mode===key)return;
    destroy();
    mode=key;hooks=new AbortController();
    const [symbol,color]=designs[id];
    const gold=['spring','lantern'].includes(id);
    deck.dataset.ornament=id;
    deck.classList.toggle('fd-gold',gold);
    deck.classList.toggle('fd-motion',motion);
    deck.style.setProperty('--fd-tint',color);
    const dot=piece($('thumb'),'svg','fd-thumb','0 0 24 24',symbols[symbol]);
    if(id==='moon')moonPhase(dot.querySelector('.fest-lit'));
    if(id==='christmas'){
      piece(deck.querySelector('.brandName'),'svg','fd-hat','0 0 44 25',hat);
      // Companion to the needle, in the same stroke coordinate system.
      piece($('armTravel'),'g','fd-bow','',bow).setAttribute('transform','translate(280 -64) rotate(-9)');
    }else if(gold){
      piece($('tonearm'),'g','fd-knot','',tassel).setAttribute('transform','translate(260 -69)');
    }else{
      piece($('tonearm'),'g','fd-pin','',symbols[symbol==='moon'?'stars':symbol]).setAttribute('transform','translate(247 -97) scale(1.08)');
    }
    if(interactive && motion)heartBurst(symbol);
  }
  window.SonaDecor={apply,destroy};
})();


;/* Sona · festival-snow */
// Winter accumulation in the record's 520-unit local space. The browser
// compositor carries the entire layer when the split or window size changes.
(() => {
  'use strict';
  const disc=document.getElementById('record'), root=document.documentElement;
  const tau=2*Math.PI, rim=260, spin=tau/21;
  const sat=x=>Math.max(0,Math.min(1,x));
  const smooth=x=>sat(x)**2*(3-2*sat(x));
  const sq=x=>x*x;
  const normal=(x,defaultValue)=>Number.isFinite(x)?sat(x):defaultValue;
  const profiles={christmas:1,spring:.52,lantern:.4};
  const width=928, height=560, cx=464, cy=438;
  let state=null;

  // Snow is a soft continuous ridge with local waves, overhangs and
  // teardrop-shaped patches. A fixed profile avoids flicker as snow builds.
  const banks=[[-187,7,4],[-155,12,10],[-124,6,8],[-80,10,14],[-62,5,7],
    [-24,8,4],[13,14,9],[58,5,7],[96,10,15],[114,6,6],[159,12,8],[188,6,4]];
  const deposits=[];
  for(let i=-115;i<=115;i++){
    const x=i*2, a=Math.asin(x/rim);
    const roll=Math.sin(.050*x) +.52*Math.sin(.099*x+1.3)+.23*Math.sin(.23*x-1.25)+.08*Math.sin(.63*x);
    let lip=0;
    for(const [loc,r,depth] of banks)lip+=depth*Math.exp(-sq((x-loc)/r));
    const envelope=smooth((230-Math.abs(x))/36)*(.37+.63*Math.cos(a*1.32));
    deposits.push({ x,a,y:-Math.sqrt(sq(rim)-sq(x)),
      mound:envelope*(12+2.4*roll+2.4*Math.sin(x/33)),
      skirt:envelope*(8+2.1*Math.cos(x/12)-roll),
      lip:lip*Math.min(1,1.5*envelope), lag:Math.abs(x)/280+.066*Math.sin(x*.096) });
  }
  function drawCap(s,ctx){
    const amount=smooth(s.snow), thick=s.scale*Math.pow(amount,.72);
    if(thick<.002)return;
    ctx.save();
    ctx.rotate(s.offset);
    for(const p of deposits){
      const mass=thick*smooth((.38+.76*amount-p.lag)*3.3);
      p.top=p.y-mass*p.mound;
      p.depth=mass*(p.mound+p.skirt+amount*p.lip);
    }
    // A few contiguous, close-valued layers give the underside a cold
    // reflected light without resorting to per-frame blur on the canvas.
    function band(top,bottom,dy,color){
      ctx.beginPath();
      for(const p of deposits) ctx.lineTo(p.x,p.top+dy+p.depth*top);
      for(let i=deposits.length-1;i>=0;i--){
        const p=deposits[i];
        ctx.lineTo(p.x,p.top+dy+p.depth*bottom);
      }
      ctx.closePath();ctx.fillStyle=color;ctx.fill();
    }
    band(.35,1,5*thick,'#010c2033');
    band(.18,1,2*thick,'#3453787a');
    band(0,1,0,'#aac7dd');
    band(0,.91,0,'#d7ebf7');
    band(0,.73,0,'#ebf7ff');
    band(0,.42,0,'#f9fdff');
    band(.09,.22,0,'#ffffff');
    ctx.fillStyle='#fff';
    ctx.beginPath();
    for(let i=2;i<deposits.length;i+=3){
      const p=deposits[i];
      if(p.depth<5)continue;
      const y=p.top+p.depth*(.55+.26*Math.sin(1.253*i));
      const r=thick*(.7+.4*Math.cos(i*2.13));
      ctx.moveTo(p.x+r,y);ctx.arc(p.x,y,r,0,tau);
    }
    ctx.fill();
    ctx.restore();
  }
  function release(s,loss,rate,base){
    // Release along the instantaneous tangent with a smaller outward kick.
    // Quick reverse strokes visibly reverse the spray.
    s.credit+=loss*(52+86*s.density);
    const random=Math.random, dir=Math.sign(rate), power=Math.min(2.25,Math.abs(rate));
    while(s.credit>=1 && s.grains.length<148){
      s.credit--;
      const angle=base+(random()+random()-1)*.997;
      const d=rim+(random()-.5)*14, sin=Math.sin(angle),cos=Math.cos(angle);
      const velocity=dir*(72+107*power+random()*134);
      const lift=42+random()*154;
      s.grains.push({x:d*sin,y:-d*cos,vx:cos*velocity+sin*lift,vy:sin*velocity-cos*lift,
        age:0,life:.43+random()*.54,r:.85+random()**2*4.05,flat:.66+random()*.34,
        roll:angle,omega:(random()-.5)*11});
    }
    s.credit%=1;
  }
  function drawSpray(s,ctx,dt){
    const grains=s.grains, friction=Math.exp(-1.08*dt);
    for(let i=grains.length-1;i>=0;i--){
      const g=grains[i];
      g.age+=dt;
      if(g.age>=g.life){grains[i]=grains[grains.length-1];grains.pop();continue;}
      g.vx*=friction;g.vy=g.vy*friction+440*dt;
      g.x+=g.vx*dt;g.y+=g.vy*dt;g.roll+=dt*g.omega;
      const fade=1-smooth((g.age/g.life-.21)/.79);
      const r=g.r*(.32+.68*fade);
      ctx.fillStyle=i%3?'#fcfeff':'#d2eafd';ctx.globalAlpha=fade;
      ctx.beginPath();ctx.ellipse(g.x,g.y,r,g.flat*r,g.roll,0,tau);ctx.fill();
    }
    ctx.globalAlpha=1;
  }
  function hand(){
    if(typeof turn!=='undefined' && turn?.holding && !turn.ring) return turn.base+turn.angle;
    if(typeof handRotation!=='undefined')return handRotation;
    return parseFloat(disc.querySelector('.grooves')?.style.rotate)||0;
  }
  function flags(){
    const c=root.classList;
    if(document.hidden || c.contains('libraryFull') || c.contains('miniReading') ||
       !c.contains('vinyl') || c.contains('spectrum') || !c.contains('hasTrack'))return 'off';
    return disc.classList.contains('held')?'hand':c.contains('playing')?'spin':'rest';
  }
  function start(s){
    if(!s.raf && s===state && s.mode!=='off')s.raf=requestAnimationFrame(now=>tick(s,now));
  }
  function sync(s,force=false){
    const next=flags();
    if(s.mode===next && !force)return;
    const was=s.mode;
    s.mode=next;
    if(next==='off'){
      cancelAnimationFrame(s.raf);s.raf=0;
      s.grains.length=0;
      return;
    }
    if(!s.initialized || was==='off' && next==='spin'){
      s.initialized=true;
      s.snow=next==='spin'?0:.27;
      s.offset=0;
    }
    if(was==='off' || !was)s.angle=hand();
    s.last=performance.now();s.repaint=true;
    start(s);
  }
  function tick(s,now){
    s.raf=0;
    if(s!==state || s.mode==='off')return;
    const holding=s.mode==='hand',running=s.mode==='spin';
    // Once still, accumulation needs far fewer redraws than a flying flake.
    if(!s.repaint && !running && !holding && !s.grains.length && !s.offset && now-s.last<38){start(s);return;}
    const dt=Math.min(.06,Math.max(.001,(now-s.last)*.001));
    s.last=now;s.repaint=false;
    const angle=hand(),delta=s.interactive?Math.atan2(Math.sin(angle-s.angle),Math.cos(angle-s.angle)):0;
    s.angle=angle;
    const move=delta+(running?spin*dt:0);
    if(!s.motion){
      s.snow=running?0:.8;s.offset=0;s.grains.length=0;
    }else if(move && s.snow>0){
      const loss=Math.min(s.snow,Math.abs(move)*2.83);
      const drift=Math.sign(move)*Math.min(Math.abs(move),.37);
      release(s,loss,move/dt,s.offset+drift*.5);
      s.offset+=drift;
      s.snow-=loss;
      if(s.snow===0)s.offset=0;
    }else if(!running && !holding){
      s.offset*=Math.exp(-6*dt);
      if(Math.abs(s.offset)<.0005)s.offset=0;
      s.snow=Math.min(1,s.snow+dt*(.097+.034*s.density));
    }
    const ctx=s.ctx;
    ctx.clearRect(-cx,-cy,width,height);
    if(s.snow>0)drawCap(s,ctx);
    if(s.grains.length)drawSpray(s,ctx,dt);
    if(s.motion && (s.grains.length || running && s.snow>0 || holding && s.interactive && s.snow>0 ||
       !running && !holding && (s.snow<1 || s.offset)))start(s);
  }
  function destroy(){
    const s=state;
    if(!s)return;
    state=null;
    cancelAnimationFrame(s.raf);
    s.observer.disconnect();
    document.removeEventListener('visibilitychange',s.visibility);
    s.canvas.remove();
  }
  function apply(id,{motion=true,interactive=true,density,opacity}={}){
    if(!disc || !Object.hasOwn(profiles,id))return destroy();
    if(!state){
      const canvas=document.createElement('canvas');
      canvas.id='festivalSnow';
      canvas.setAttribute('aria-hidden','true');
      canvas.style.cssText='position:absolute;pointer-events:none;user-select:none;left:'+(rim-cx)+'px;top:'+(rim-cy)+'px;width:'+width+'px;height:'+height+'px;transition:opacity 180ms ease';
      const dpr=Math.min(2,Math.max(1,window.devicePixelRatio||1));
      canvas.width=Math.ceil(width*dpr);canvas.height=Math.ceil(height*dpr);
      const ctx=canvas.getContext('2d');
      if(!ctx)return;
      ctx.setTransform(dpr,0,0,dpr,cx*dpr,cy*dpr);
      disc.insertBefore(canvas,document.getElementById('turnDial'));
      const s=state={canvas,ctx,grains:[],credit:0,mode:'',raf:0,angle:0};
      s.visibility=()=>sync(s);
      document.addEventListener('visibilitychange',s.visibility);
      s.observer=new MutationObserver(s.visibility);
      for(const element of [root,disc])s.observer.observe(element,{attributes:true,attributeFilter:['class']});
    }
    const s=state;
    s.motion=motion;s.interactive=interactive;
    s.density=normal(density,.65);
    s.scale=profiles[id]*(.73+.43*s.density);
    s.canvas.style.opacity=String(Math.pow(normal(opacity,.88),.43));
    sync(s,true);
  }
  window.SonaSnow={apply,destroy};
})();


;/* Sona · festival-riders */
'use strict';
// Original artwork. The common wave-contact point is (130,85); animated
// details are child groups so neither hit-testing nor seeking follows the gait.
window.SonaRiders=(()=>{
 const sleigh=`<svg viewBox="0 0 260 90" aria-hidden="true" class="drHull">
 <defs>
  <linearGradient id="rideRed" x2=".2" y2="1"><stop stop-color="#ff7951"/><stop offset=".42" stop-color="#ef3029"/><stop offset="1" stop-color="#841327"/></linearGradient>
  <linearGradient id="rideMetal" x2=".2" y2="1"><stop stop-color="#fffddd"/><stop offset=".27" stop-color="#ffdb70"/><stop offset=".72" stop-color="#f0a036"/><stop offset="1" stop-color="#fff4aa"/></linearGradient>
  <linearGradient id="rideBrown" x2=".12" y2="1"><stop stop-color="#ffd184"/><stop offset=".48" stop-color="#d97831"/><stop offset="1" stop-color="#803422"/></linearGradient>
  <linearGradient id="rideFur" x2=".05" y2="1"><stop stop-color="#fff"/><stop offset=".65" stop-color="#fffdea"/><stop offset="1" stop-color="#bddde9"/></linearGradient>
  <radialGradient id="rideNose"><stop stop-color="#ff6841"/><stop offset="1" stop-color="#fd3130" stop-opacity="0"/></radialGradient>
  <linearGradient id="fawn" x1=".3" y1=".15" x2=".6" y2=".89"><stop stop-color="#ffcb81"/><stop offset=".33" stop-color="#df7b36"/><stop offset=".7" stop-color="#bb552a"/><stop offset="1" stop-color="#803535"/></linearGradient>
  <radialGradient id="rudolf" cx=".3" cy=".26" r=".8"><stop stop-color="#fff7ba"/><stop offset=".33" stop-color="#ff7779"/><stop offset=".66" stop-color="#ff2637"/><stop offset="1" stop-color="#b90020"/></radialGradient>
  <radialGradient id="chime" cx=".31" cy=".26" r=".8"><stop stop-color="#fcfffb"/><stop offset=".53" stop-color="#ffdd67"/><stop offset="1" stop-color="#b8510b"/></radialGradient>
 </defs>
 <g fill="none" stroke-linecap="round" stroke-linejoin="round">
 <g class="rideFlakes" fill="#eefeff">
   <path d="M-3 75Q5 73 29 77Q8 78-3 75M-8 81Q10 82 23 81Q1 85-8 81"/>
   <circle cx="-1" cy="69" r="1.5"/><circle cx="7" cy="78" r="1.5"/>
 </g>
 <!-- Narrow gilt runners; the curved blade is the contact reference. -->
 <path d="M14 81H100C128 81 125 64 116 68M36 67L29 81M85 67L90 81" stroke="url(#rideMetal)" stroke-width="3.5"/>
 <g class="rideCab">
 <path d="M9 43Q31 51 63 50T106 48L90 67H28Z" fill="#6b152f"/>
 <g transform="rotate(-15 22 35)">
   <path d="M9 31H37V52H9Z" fill="#038879" stroke="#bffcdf" stroke-width="1.5"/>
   <path d="M7 28H39V34H7Z" fill="#45cea6"/>
   <path d="M23 30C7 25 12 16 22 27C29 14 39 23 24 30M23 30V50" stroke="#ffd065" stroke-width="3.4"/>
 </g>
 <path fill="#ffc669" d="M28 37H46V54H28Z"/><path stroke="#c52836" stroke-width="3" d="M36 37V51M28 42H46"/>
 <!-- Tailored coat and a trailing stocking cap, drawn in profile. -->
 <path d="M43 57Q40 37 53 29Q66 25 69 37L75 49Q91 48 96 57Z" fill="url(#rideRed)" stroke="#fc8054" stroke-width="1.4"/>
 <path d="M43 47L58 51" stroke="#45172b" stroke-width="5"/>
 <path d="M44 19Q40 31 48 37Q56 39 60 26V19" fill="url(#rideFur)"/>
 <path d="M44 21Q48 13 54 11Q65 9 69 21L69 25Q77 27 67 32L53 35Q45 30 44 21" fill="#ffc188"/>
 <path d="M44 20Q39 9 32 19C40 6 47 1 56 4Q67 6 70 16Z" fill="url(#rideRed)" stroke="#ff9e77" stroke-width="1.1"/>
 <path d="M34 14Q47 2 54 5L46 10Z" fill="#fff1b3" opacity=".66"/>
 <circle cx="32" cy="19" r="5.2" fill="url(#rideFur)"/>
 <path d="M45 20Q57 15 69 17" stroke="#fffefa" stroke-width="6.2"/>
 <circle cx="63" cy="23" r="2.1" fill="#341629"/><circle cx="57" cy="26" r="3" fill="#ff8972"/>
 <path d="M51 24Q60 35 67 30Q73 28 71 35Q75 40 80 37C78 48 58 44 55 36Q49 32 51 24" fill="url(#rideFur)"/>
 <path d="M56 31Q69 24 73 31Q66 30 63 34Z" fill="#fff"/>
 <circle cx="70" cy="27" r="3" fill="#ff8863"/>
 <g class="rideHand">
  <path stroke-width="9" stroke="#de2428" d="M54 37Q57 52 71 50L87 39"/>
  <path stroke="#ff785c" stroke-width="2" d="M52 35Q58 48 69 47L82 39"/>
  <path d="M78 41L85 49" stroke="url(#rideFur)" stroke-width="5"/>
  <path d="M84 39Q79 31 87 34Q96 24 97 36Q96 43 88 44Z" fill="#d61925" stroke="#ffa57e" stroke-width="1.6"/>
 </g>
 <path d="M7 43Q19 35 26 46Q35 57 55 57H81C100 57 99 44 107 46C116 50 103 68 88 70H38Q22 70 18 55Q16 45 7 43Z" fill="url(#rideRed)" stroke="url(#rideMetal)" stroke-width="3.2"/>
 <path d="M21 47Q34 63 65 62H89Q100 60 107 52" stroke="#ff8c49" stroke-width="1.8"/>
 <path d="M40 53L42 59L48 61L42 63L40 69L38 63L32 61L38 59Z" fill="#fff8cc"/>
 </g>
 <path class="rideRein" d="M93 37Q145 60 205 35M104 51Q151 66 205 40" stroke="#ffd880" stroke-width="1.85"/>
 <g class="rideDeer">
  <g class="rideLeg" stroke="#995131" fill="#422535"><path stroke-width="6" fill="none" d="M165 45L166 63"/><path stroke-width="3.8" fill="none" d="M166 63L175 76"/><path d="M-2-1H2L5 3L4 4H-2Z" stroke="none" transform="translate(175 76)"/></g>
  <g class="rideLeg" stroke="#a65632" fill="#422535"><path stroke-width="6" fill="none" d="M196 44L194 61"/><path stroke-width="3.8" fill="none" d="M194 61L201 78"/><path d="M-2-1H2L5 3L4 4H-2Z" stroke="none" transform="translate(201 78)"/></g>
  <path d="M156 38Q143 41 136 25Q146 29 160 31Z" fill="#ffeac5"/>
  <path d="M139 27Q156 26 161 35Q147 35 139 27" fill="#ea9048"/>
  <path d="M223 24Q218 33 211 46Q205 57 191 53Q173 48 165 54Q146 58 149 40C152 26 166 27 180 31Q196 35 206 25L217 16Z" stroke="#ffbd69" stroke-width="1.45" fill="url(#fawn)"/>
  <path d="M207 30Q215 20 220 23L224 26L219 37L215 36L214 43L211 42Q206 56 199 52Q210 44 207 30Z" fill="#fff1d0"/>
  <path d="M167 51Q172 44 187 48L203 49Q197 55 185 51Z" fill="#ffe1a9"/>
  <path d="M149 40Q157 34 160 42L156 51Q148 51 149 40" fill="#fff4d4"/>
  <g fill="#ffeab2"><circle cx="163" cy="33" r="2.2"/><circle cx="170" cy="36" r="1.8"/><circle cx="178" cy="35" r="1.7"/><circle cx="176" cy="41" r="1.6"/><circle cx="186" cy="38" r="1.3"/></g>
  <path d="M169 31Q180 43 173 50M178 41Q190 46 204 40" stroke="#ab2328" stroke-width="3.7"/>
  <path d="M171 31Q181 41 176 51" stroke="#ffec9b" stroke-width="1.65"/>
  <circle cx="177" cy="41" r="3.3" fill="url(#chime)"/>
  <g class="rideLeg" stroke="#e48c49" fill="#4a2330"><path stroke-width="7.8" fill="none" d="M161 44L149 62"/><path stroke-width="4.4" fill="none" d="M149 62L136 69"/><path d="M-2-1H2L5 3L4 4H-2Z" stroke="none" transform="translate(136 69)"/></g>
  <g class="rideLeg" stroke="#ffc37a" fill="#4a2330"><path stroke-width="7" fill="none" d="M201 44L217 54"/><path stroke-width="4.3" fill="none" d="M217 54L229 57"/><path d="M-2-1H2L5 3L4 4H-2Z" stroke="none" transform="translate(229 57)"/></g>
  <path d="M152 43Q152 34 165 35Q168 47 160 51Q152 50 152 43" fill="#ed994c"/>
  <path fill="#dd1228" stroke="#ffbf4c" stroke-width="1.65" d="M204 23Q211 31 220 31L217 39Q204 36 198 28Z"/>
  <circle cx="213" cy="41" r="5" fill="url(#chime)"/>
  <path stroke="#854325" stroke-width="1.25" d="M211 43H215M213 43V46"/>
  <g class="rideHead">
   <path stroke="#d48b34" stroke-width="4.2" d="M226 16Q241 16 240 3M237 12L246 10M233 14L232 6"/>
   <path stroke="url(#rideMetal)" stroke-width="4" d="M220 21C207 16 193 24 187 5M194 15L185 15M202 18Q197 13 200 4M211 18Q216 15 213 4M214 11L221 6"/>
   <path fill="#97512e" stroke="#ffc67f" stroke-width="1.2" d="M225 18Q226 6 234 3L233 17Z"/>
   <path d="M216 25Q216 11 227 12Q235 11 240 21L250 24Q253 32 240 34Q224 37 216 25" fill="url(#rideBrown)" stroke="#ffdb93" stroke-width="1.65"/>
   <path d="M221 27Q207 18 194 23Q205 33 219 31" stroke="#ffce84" stroke-width="1.6" fill="#97512f"/>
   <path d="M217 28Q208 24 200 24Q211 31 217 28" fill="#ffb694"/>
   <path d="M231 31Q240 23 250 25L248 31Q235 38 227 32Z" fill="#fff3d3"/>
   <path d="M236 30Q239 32 242 30" stroke="#88352b" stroke-width="1.3"/>
   <circle cx="225" cy="27" r="3.4" fill="#fb7061"/>
   <circle cx="231" cy="22" r="4.2" fill="#301429"/><circle cx="232" cy="20.6" r="1.48" fill="white"/>
   <circle cx="249" cy="24" r="13" fill="url(#rideNose)"/><circle cx="249" cy="24" r="5.5" fill="url(#rudolf)"/><circle cx="247" cy="22" r="1.6" fill="#fffcdb"/>
  </g>
 </g></g></svg>`;
 // The card portrait looks left. Normalize its local forward direction to +X
 // just once so the shared heading and wake follow its nose and tail.
 const ghost=`<svg viewBox="0 0 260 90" class="drHull" aria-hidden="true">
  <g class="rideSpirit" stroke-linejoin="round" stroke-linecap="round">
   <g transform="translate(260 0) scale(-1 1) translate(125 48) rotate(-11) scale(1.78)">
    <path d="M-18 15V-4C-18-32 18-32 18-4Q18 9 24 11Q22 17 14 13Q8 21 3 15Q-7 23-11 14Q-13 18-18 15Z" fill="#fff5ea"/>
    <path d="M-17 7Q-5 18 17 6L22 11Q22 17 14 13Q8 21 3 15Q-7 23-11 14Q-13 18-18 15Z" fill="#e1d8ff"/>
    <g class="rideEyes" fill="#1d1437">
      <circle cx="-8" cy="-5" r="2.5"/><circle cx="4" cy="-5" r="2.5"/>
    </g>
    <g fill="#ffbab4"><circle cx="-12" cy="-1" r="2.5"/><circle cx="9" cy="-1" r="2.5"/></g>
    <path d="M-5 0Q-2 4 1 0" fill="none" stroke="#1d1437" stroke-width="1.7"/>
   </g>
  </g></svg>`;
 function prepare(el,id){
   el.innerHTML='<div class="drBody">'+(id==='christmas'?sleigh:ghost)+'</div>';
   const part=name=>el.querySelector('.ride'+name);
   if(id==='christmas')return {deer:part('Deer'),legs:[...el.querySelectorAll('.rideLeg')],head:part('Head'),rein:part('Rein'),cab:part('Cab'),hand:part('Hand'),snow:part('Flakes')};
   return {eyes:part('Eyes'),body:part('Spirit')};
 }
 function move(st,playing){
   const art=st.art, swing=st.opt.motion?st.burst:0;
   if(!playing && !st.drag && !swing && !st.moving)return;
   const gait=st.clock*11.3;
   const phase=playing?Math.sin(gait):0;
   if(art.deer){
     const t=playing?Math.sin(gait*2):0;
     const lift=(playing?1.25*(1+t):0)+swing*5;
     // Opposing fore/hind diagonal pairs. A planted hoof follows the ground;
     // the recovering pair folds at the hock and sweeps forward.
     art.legs.forEach((leg,i)=>{
       const hind=i%2===0, far=i<2;
       const stride=gait+(far?Math.PI:0)+(hind?-.20:0);
       const step=playing?Math.sin(stride):(far?-1:1)*.65;
       const fold=playing?Math.max(0,Math.cos(stride)):0;
       
       const hip=hind?(far?165:161):(far?196:201);
       const x=hip+(hind?-8:9)+step*15+swing*(hind?-9:9);
       const y=77.6+lift-5*step*step-fold*16-swing*7;
       const kx=hip+(x-hip)*.48+(hind?-3:5)+fold*(hind?-6:8);
       const ky=44+(y-44)*.55+fold*(hind?2:-8);
       const [thigh,shin,hoof]=leg.children;
       thigh.setAttribute('d','M'+hip+' 44Q'+(hind?hip+7:hip)+' 56 '+kx+' '+ky);
       shin.setAttribute('d','M'+kx+' '+ky+'L'+x+' '+y);
       hoof.setAttribute('transform','translate('+x+' '+y+') rotate('+(-fold*44+step*8)+')');
     });
     art.deer.style.transform='translateY('+(-lift)+'px)';
     art.head.style.transform='rotate('+(t*2.8-swing*6)+'deg)';
     art.hand.style.transform='rotate('+(phase*4-swing*18)+'deg)';
     art.cab.style.transform='translateY('+((t-1)*.65)+'px)';
     art.snow.style.opacity=String(.18+Math.abs(phase)*.66+swing*.16);
     const dip=65+t*3-swing*8;
     art.rein.setAttribute('d','M93 '+(37+phase*2.7-swing*12)+'Q146 '+dip+' 209 '+(36-lift)+'M104 51Q150 '+(dip+9)+' 207 '+(39-lift));
   }else{
     const wave=playing?Math.sin(st.clock*4.1):0;
     art.body.style.transform='rotate('+(wave*3-swing*5)+'deg) translateY('+(-swing*6)+'px)';
     const blink=playing && st.clock%3.3<.13 && st.clock>.18;
     art.eyes.style.transform='scaleY('+(blink||swing>.65?.15:1)+')';
   }
 }
 function spray(st,power){
   const snow=st.id==='christmas';
   const burst=power>=.8;
   const n=burst?9:3;
   const back=st.face>0?(snow?0:13):(snow?100:87);
   for(let i=0;i<n;i++){
     const speck=document.createElement('i');
     speck.className='rideParticle'+(snow&&i%3===0?' star':'');
     const dir=burst&&i%2?1:-1;
     const x=burst?50+dir*(18+Math.random()*22):back;
     const w=burst?5+Math.random()*8:3+Math.random()*5;
     speck.style.cssText='top:'+(burst?50+Math.random()*22:57+Math.random()*20)+'px;left:'+x+'%;width:'+w+'px;height:'+w+'px;color:'+(snow?i%3?'#e3fcff':'#ffde85':i%2?'#fff5ea':'#e1d8ff');
     st.el.append(speck);st.dropCount++;
     const dx=st.face*dir*(22+Math.random()*42)*power;
     const dy=(burst?-(12+Math.random()*37):(Math.random()-.65)*13)*power;
     const a=speck.animate([0,.2,.5,1].map(t=>({transform:'translate('+dx*t+'px,'+(dy*t+t*t*18)+'px) rotate('+(130*t)+'deg) scale('+(1.12-.72*t)+')',opacity:t===0?0:t<.5?.94:1-t,offset:t})),{duration:410+Math.random()*270});
     a.onfinish=()=>{speck.remove();st.dropCount--;};
   }
 }
 return {prepare,move,spray};
})();


;/* Sona · festival-boat */
'use strict';
// The oars share one local coordinate system. (130,85) is the waterline.
window.SonaBoat=(()=>{
 const tau=2*Math.PI,limit=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(x,y,t)=>x+(y-x)*t;
 const player=document.getElementById('player'), bar=document.getElementById('timeline'), meter=document.getElementById('meter');
 const orbit=document.getElementById('orbit'),rim=document.getElementById('ringBars'),artist=document.getElementById('artist');
 const hull=`<svg viewBox="0 0 260 90" class="drHull" fill="none" aria-hidden="true">
 <defs>
 <linearGradient id="drGold" x2=".3" y2="1"><stop stop-color="#fff6ab"/><stop offset=".47" stop-color="#ffc054"/><stop offset="1" stop-color="#bc542c"/></linearGradient>
 <linearGradient id="drHull" x2="0" y2="1"><stop stop-color="#3cdfb1"/><stop offset=".5" stop-color="#0a9186"/><stop offset="1" stop-color="#014046"/></linearGradient>
 <linearGradient id="drBlade" x2=".8" y2="1"><stop stop-color="#fff3b0"/><stop offset="1" stop-color="#f2a249"/></linearGradient>
 <pattern id="drScale" width="18" height="14" patternUnits="userSpaceOnUse">
 <path d="M0 0q0 11 9 11T18 0" stroke="#ffef9d" stroke-width="2.6" opacity=".88"/></pattern>
 </defs>
 <g stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">
 <path d="M40 66C21 59 18 29 5 24Q31 25 42 49L43 32L68 65" fill="#d14528" stroke="#ffcc70"/>
 <path d="M42 61L20 37L32 41L48 53" stroke="#f39939"/>
 <path d="M24 54Q123 74 203 52L211 41Q223 84 177 85H93Q43 83 24 54" fill="#98251e"/>
 <path d="M22 50Q105 71 178 57Q209 55 210 26L228 41Q221 76 186 83Q69 99 22 50" fill="url(#drHull)" stroke="#104b46"/>
 <path d="M42 62Q127 80 205 57L214 54Q175 111 42 62" fill="url(#drScale)"/>
 <path d="M27 55Q126 88 206 55" stroke="#d44223" stroke-width="9"/>
 <path d="M20 49Q109 79 198 55M53 72Q91 89 171 84Q202 80 214 64" stroke="#ffe392" stroke-width="4"/>
 <g class="drFlag"><path d="M142 62V12" stroke="#f7da85" stroke-width="4"/>
 <path d="M141 14Q124 5 98 18L109 25L95 33Q118 21 141 32Z" fill="#eb4330" stroke="#ffb54d"/>
 <path d="M126 17L120 22L127 27L133 21Z" fill="#ffec94"/><circle cx="142" cy="11" r="3.8" fill="#ffdf89"/></g>
 <g transform="translate(175,47)"><path d="M-14-6L-10 14L11 14L15-6" fill="#bd3020" stroke="#f6b749"/><ellipse cx="0" cy="-6" rx="15" ry="5.3" fill="#fff0bc" stroke="#f2b253"/><path d="M-8 9H10" stroke="#f48c35"/></g>
 ${[61,88,115,142].map((x,j)=>'<g transform="translate('+x+' '+[61,66,67,64][j]+')"><g class="drOar"><path d="M0-9V18" stroke="#793526" stroke-width="7"/><path d="M0-10V18" stroke="#f4d780" stroke-width="4.5"/><path d="M-3 11L-6 27L4 28L5 13Z" fill="url(#drBlade)" stroke="#cc7430" stroke-width="1.5"/></g></g>').join('')}
 <g class="drHead">
 <path d="M211 58Q204 71 182 66L193 54L179 49L196 42L177 29L205 33L200 21L219 26" fill="#eb4928" stroke="#ffac45"/>
 <path d="M212 30L190 13L196 14L189 1L205 12L201 2L213 13L217 22M218 22L231 5L230 16L237 12L229 26" fill="url(#drGold)" stroke="#f8b349"/>
 <path d="M206 58Q199 51 204 41Q190 30 211 22Q226 15 233 29L250 27L255 38L246 43L223 42L243 53L239 58Q219 57 211 50L214 62Z" fill="url(#drHull)" stroke="#ffdb73"/>
 <path d="M220 42L246 42L231 47L244 53L229 53Q221 50 220 42" fill="#e34526"/>
 <path d="M239 41L242 47L245 41M226 41L228 46L231 41" fill="#fffcdb" stroke="#fff3a4" stroke-width=".7"/>
 <circle cx="219" cy="31" r="8" fill="#fff8d6" stroke="#ffaf49"/><circle cx="221" cy="31" r="4.8" fill="#112b36"/>
 <path d="M205 19Q221 16 230 24" stroke="#e03525" stroke-width="6"/>
 <path d="M203 17Q215 15 229 22" stroke="#ffdc6c" stroke-width="3"/>
 <circle cx="248" cy="32" r="2.8" fill="#143d37"/>
 <path d="M246 35Q260 33 256 22M235 35Q260 56 251 63M218 57L225 68" stroke="#ffdd7b" stroke-width="2.7"/>
 </g>
 </g>
 </svg>`;
 let s=null;
 function makeBoat(id){
   const el=document.createElement('button');
   el.type='button';el.id='festivalBoat';el.dataset.rider=id;el.setAttribute('aria-label',({duanwu:'龙舟',christmas:'驯鹿雪橇',halloween:'小幽灵'})[id]+'，轻点跃起，左右拖动或按方向键移动');
   let art=null;
   if(id!=='duanwu')art=window.SonaRiders.prepare(el,id);
   else el.innerHTML='<div class="drBody">'+hull+'</div><svg class="drFoam" viewBox="0 0 260 38" aria-hidden="true"><g fill="none" stroke-linecap="round"><path d="M-8 19q18-8 32-4t31 3M30 27q18-3 31 0M66 13q14-6 37 1t35-1M145 15q14-4 34-1t33-2t34 0" stroke="#a3fff5" stroke-width="3.5"/><path d="M201 21q23-7 46-4M-21 24h17M98 25h53" stroke="#68cfd9" stroke-width="2.3"/></g></svg>';
   player.append(el);
   return {el,art};
 }
 function splash(st,speed){
   if(!st.opt.motion||document.hidden||st.dropCount>25)return;
   if(st.art){window.SonaRiders.spray(st,speed);return;}
   const n=Math.floor(4+speed*6);
   for(let i=0;i<n;i++){
      const drop=document.createElement('b');
      const side=i%2?1:-1,w=1.3+Math.random()*2.2;
      const d=(13+Math.random()*19)*speed,h=-(5+Math.random()*14)*speed;
      drop.className='drDrop';
      drop.style.cssText='width:'+w+'px;height:'+1.22*w+'px;left:'+(50+side*(25+Math.random()*18))+'%';
      st.el.append(drop);st.dropCount++;
      const anim=drop.animate([{transform:'translate(0,1px)',opacity:0},{transform:'translate('+side*d*.25+'px,'+h*.79+'px)',opacity:.94,offset:.24},{transform:'translate('+side*d*.49+'px,'+h+'px)',opacity:.82,offset:.45},{transform:'translate('+side*d+'px,8px) scale(.42)',opacity:0}],{duration:305+Math.random()*210,easing:'linear'});
      anim.onfinish=()=>{drop.remove();st.dropCount--;};
   }
 }
 function jump(st){
   if(!st.opt.motion)return;
   st.burst=1;st.landed=false;splash(st,1.2);schedule(st);
 }
 function measure(st){
   const ring=root.classList.contains('spectrum');
   const base=player.getBoundingClientRect();
   const r=(ring?orbit:meter).getBoundingClientRect();
   const text=artist.getBoundingClientRect();
   const range=document.createRange();range.selectNodeContents(artist);
   const art=range.getBoundingClientRect();
   const w=r.width;
   const boatW=st.id==='christmas'?limit(w*.303,77,131):
     st.id==='halloween'?limit(w*.265,68,115):limit(w*(ring?.248:.237),50,ring?108:112);
   const y=r.top+r.height/2-base.top;
   // Leave the left pendant its own touch area even at a radial peak.
   const charm=ring&&player.querySelector('#stage .chRig');
   const reserve=charm?charm.offsetLeft+charm.offsetWidth+4:0;
   const reach=boatW*(st.id==='halloween'?.37:.62);
   const span=(r.left-base.left+w*.5-reserve-reach)/Math.max(1,w*.524);
   const ringStart=charm?limit(.5-Math.asin(limit(span,0,1))/2.04,.09,.415):.09;
   st.box={ring,w,ringStart,x:r.left-base.left,y,baseX:base.left,baseY:base.top,
     width:boatW,artistBottom:text.bottom-base.top,artistRight:Math.min(text.right,art.right)-base.left,
     edge:Math.max(0,r.top-base.top),height:ring?r.height:meter.clientHeight};
   st.dirty=false;
   if(ring!==st.ring){
     st.ring=ring;st.drag=null;st.p=.52;st.speedX=st.direction*.016;st.height=0;st.pitch=0;st.burst=0;
     if(st.opt.motion)st.el.animate([{opacity:.06},{opacity:1}],{duration:190});
   }
 }
 // Contact contours in the 260 x 90 artwork space. Only silhouette
 // geometry is different. Motion, contact, rebound and timing are shared.
 const footprints={
   duanwu:{half:101,base:86,edge:[-101,57,-74,76,-43,85,28,86,58,84,78,76,101,54]},
   christmas:{half:121,base:82.75,edge:[-121,77,-116,82.75,-30,82.75,-12,78,-1,65,9,76,19,82,92,82,107,68,121,43]},
   halloween:{half:43,base:81,edge:[-43,59,-31,64,-16,74,0,79,17,81,30,79,38,70,43,55]}
 };
 function footprintAt(shape,x,cap){
   const a=shape.edge;
   const t=limit(x<0?Math.min(0,x+cap):Math.max(0,x-cap),-shape.half,shape.half);
   for(let i=2;i<a.length;i+=2){
     if(t<=a[i])return lerp(a[i-1],a[i+1],(t-a[i-2])/(a[i]-a[i-2]));
   }
   return shape.base;
 }
 function place(st,now){
   st.raf=0;
   if(!s||st!==s||document.hidden)return;
   const dt=st.last===now?0:Math.max(.001,Math.min(.034,(now-st.last||16)/1000));st.last=now;
   if(st.dirty||root.matches('.settlingSplit,.draggingSplit')||player.classList.contains('swappingArt'))measure(st);
   const b=st.box,{w,ring}=b, opt=st.opt;
   const valid=root.classList.contains('hasTrack')&&w>120&&!root.classList.contains('miniReading')&&!root.classList.contains('libraryFull');
   st.el.hidden=!valid;
   if(!valid)return;
   const playing=opt.motion&&!audio.paused&&!audio.seeking;
   const meterOpen=bar.classList.contains('showMeter');
   const isScrubbing=ring?orbit.classList.contains('held'):bar.classList.contains('scrubbing');
   const active=playing&&(ring||meterOpen);
   const sample=progressMeter.crest;
   const bands=progressMeter.airBands;
   let bass=0;
   if(playing){
     for(let i=0;i<10;i++)bass+=bands[i]*bands[i];
     bass=Math.sqrt(bass/10);
   }
   st.env=lerp(st.env,bass,1-Math.exp(-dt*11));
   const beat=Math.max(0,bass-st.env);
   const timeScale=.42+opt.speed*1.16;
   if(playing)st.clock+=dt*timeScale;
   const edge=ring?.09:limit((b.width/2+5)/w,.09,.29);
   const leftEdge=ring?b.ringStart:edge;
   if(st.drag?.moved){
     st.p=limit(st.drag.p,leftEdge,1-edge);
   }else if(playing&&!st.drag&&!isScrubbing&&!st.hover){
     if(st.speedX*st.direction<0)st.speedX=0;
     const drive=(.04+st.env*.030*opt.response)*st.direction*timeScale;
     st.speedX=lerp(st.speedX,drive,1-Math.exp(-dt*2.4));
     st.p=limit(st.p+st.speedX*dt,leftEdge,1-edge);
     if((st.p<=leftEdge+.001&&st.direction<0)||(st.p>=1-edge-.001&&st.direction>0)){
       st.direction*=-1;st.speedX=st.direction*.005;
     }
   }
   st.p=limit(st.p,leftEdge,1-edge);
   if(st.face!==st.direction){
     st.face=st.direction;
     st.body.style.transform='scaleX('+st.face+')';
     if(st.id==='halloween'&&st.opt.motion){
       st.turnFx?.cancel();
       st.turnFx=st.body.animate([{scale:'.85 1.035'},{scale:'1.035 .98',offset:.63},{scale:'1 1'}],{duration:156,easing:'ease-out'});
     }
   }
   // Map the actual rendered wave tips to a local tangent plane. This is
   // identical for every rider, including the rotated circular spectrum.
   const profile=footprints[st.id], half=profile.half;
   const pull=st.drag?.moved?1.055:1;
   const angle=ring?(st.p-.5)*2.04:0;
   const contactX=b.x+w*st.p;
   const room=b.y-b.artistBottom-2;
   const pitchLimit=.145;
   let scale=b.width/260*pull;
   const overlap=ring?0:limit((b.artistRight+half*scale+14-contactX)/16,0,1);
   if(overlap){
     // Size to the space above the maximum wave, not its momentary
     // amplitude. A bass note should never shrink the artwork.
     const spare=room-b.height*.5;
     const fit=limit(spare/(86+half*pitchLimit*1.55),.145,scale);
     scale=lerp(scale,fit,overlap);
   }
   const radius=ring?w*.39:0;
   const phase=parseFloat(rim.style.rotate)||0;
   const n=sample.radial.length;
   const stride=ring?tau/n:w*sample.step;
   const center=ring?(angle+.375*tau-phase)/stride:sample.n+(st.p-.5)/sample.step;
   const extent=half*scale;
   const reach=ring?Math.ceil(Math.atan2(extent+6,radius)/stride)+2:Math.ceil((extent+3)/Math.max(1,stride));
   const onWave=ring||(meterOpen&&sample.step>0);
   const points=st.contacts;
   let count=0,left=-Infinity,right=-Infinity;
   if(onWave){
     const base=Math.round(center);
     for(let k=base-reach;k<=base+reach;k++){
       if(!ring&&(k<0||k>sample.n*2))continue;
       const offset=(k-center)*stride;
       const i=ring?(k%n+n)%n:k;
       const r=ring?radius+w*.1*sample.radial[i]:0;
       const along=ring?r*Math.sin(offset):offset;
       const cap=ring?w*.006:stride*.21;
       if(Math.abs(along)>extent+cap)continue;
       const normal=ring?r*Math.cos(offset)-radius+cap:b.height*.5*sample.linear[i];
       const p=along/scale*st.face;
       const bottom=footprintAt(profile,p,cap/scale);
       const z=normal+(bottom-85)*scale;
       points[count++]=along;points[count++]=z;
       if(along<extent*.08)left=Math.max(left,z);
       if(along>-extent*.08)right=Math.max(right,z);
     }
   }
   // Tilt gradually into the wave. Then solve for the smallest translation
   // at that angle that rests on it. No empty spacer or independent bob.
   const slope=Number.isFinite(left-right)?(left-right)/Math.max(8,extent*1.28):0;
   const pitch=active?limit(slope,-pitchLimit,pitchLimit)*(.62+.38*opt.response):0;
   st.pitch=lerp(st.pitch,pitch,1-Math.exp(-dt*18));
   if(Math.abs(st.pitch-pitch)<.0006)st.pitch=pitch;
   const tangent=Math.tan(st.pitch);
   let support=-Infinity;
   for(let i=0;i<count;i+=2)support=Math.max(support,points[i+1]+tangent*points[i]);
   if(!count)support=(ring?w*.006:2)+(profile.base-85)*scale;
   // Bounded soft landing. Only a deliberate click launches a free jump.
   const lag=Math.max(0,(st.height-support)*Math.exp(-dt*42));
   st.height=support+(lag<.03?0:Math.min(.46,lag));
   const hit=Math.max(0,support-st.oldWave);st.oldWave=support;
   if(st.burst>0){
     st.burst=Math.max(0,st.burst-dt/0.54);
     if(st.burst<.11&&!st.landed){splash(st,.82);st.landed=true;}
   }
   const flight=4*st.burst*(1-st.burst);
   const lift=st.height+flight*lerp(18,limit(room-st.height-scale*(86+half*pitchLimit),0,18),overlap);
   if(playing&&now-st.sprayed>320&&opt.response>.12&&(beat>.32||hit>5.7)){
     splash(st,.48+opt.response*.44);st.sprayed=now;
   }
   const roll=angle+st.pitch-st.direction*flight*.13;
   const x=ring?b.x+w*.5+Math.sin(angle)*(radius+lift):contactX;
   const y=ring?b.y-Math.cos(angle)*(radius+lift):b.y-lift;
   if(ring)scale=Math.min(scale,Math.max(.14,(y-4)/(86*Math.abs(Math.cos(roll))+half*Math.abs(Math.sin(roll)))));
   st.el.style.transform='translate3d('+(x-(st.id==='halloween'?55:130)).toFixed(2)+'px,'+(y-85).toFixed(2)+'px,0) rotate('+roll.toFixed(4)+'rad) scale('+scale.toFixed(5)+')';
   st.el.style.opacity=isScrubbing?'.35':st.hover?'1':'.99';
   if(st.arc!==ring){st.arc=ring;st.el.dataset.surface=ring?'ring':'line';}
   if(st.art){
     window.SonaRiders.move(st,playing);
     st.moving=!!(playing||st.drag||st.burst>0);
     if(playing&&now-st.lastTrail>160&&st.dropCount<15){splash(st,.65);st.lastTrail=now;}
   }else if(playing||st.drag||st.moving){
     const drive=playing?Math.sin(st.clock*6.6)*16:0;
     const paddle='rotate('+(29+drive).toFixed(2)+'deg)';
     for(const o of st.oars)o.style.transform=paddle;
     st.flag.style.transform='rotate('+(-7+drive*.38)+'deg)';
     st.moving=playing;
   }
   if(playing||st.drag||st.burst>0||Math.abs(st.height-support)>.015||st.pitch!==pitch||player.classList.contains('swappingArt'))schedule(st);
 }
 function schedule(st){
   if(st===s&&!st.raf&&!document.hidden)st.raf=requestAnimationFrame(now=>place(st,now));
 }
 function init(id){
   const {el,art}=makeBoat(id);
   const st=s={el,art,id,lastTrail:0,body:el.querySelector('.drBody'),oars:el.querySelectorAll('.drOar'),flag:el.querySelector('.drFlag'),
     box:null,hover:false,drag:null,dirty:true,raf:0,clock:0,last:0,env:0,dropCount:0,sprayed:0,
     arc:null,p:.52,direction:1,face:1,oldWave:0,speedX:0,height:0,contacts:new Float32Array(250),pitch:0,burst:0,
     events:new AbortController()};
   function refresh(){st.dirty=true;schedule(st)}
   function listen(node,name,cb){node.addEventListener(name,cb,{signal:st.events.signal})}
   st.resize=new ResizeObserver(refresh);
   for(const n of [meter,bar,player,artist,orbit,document.getElementById('stage')])st.resize.observe(n);
   st.watch=new MutationObserver(refresh);
   for(const n of [root,player,orbit,bar])st.watch.observe(n,{attributes:true,attributeFilter:['class']});
   st.watch.observe(artist,{characterData:true,childList:true,subtree:true});
   listen(player,'transitionend',refresh);
   for(const event of ['play','pause','playing','seeked','emptied','loadedmetadata'])listen(audio,event,refresh);
   listen(document,'visibilitychange',()=>{cancelAnimationFrame(st.raf);st.raf=0;st.last=0;refresh()});
   listen(el,'pointerenter',()=>{st.hover=true;schedule(st)});
   listen(el,'pointerleave',()=>{st.hover=false;schedule(st)});
   listen(el,'pointerdown',e=>{
     if(!st.opt.interactive||e.button!==0||!e.isPrimary)return;
     e.stopPropagation();e.preventDefault();el.setPointerCapture(e.pointerId);
     st.drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,begin:st.p,p:st.p,lastX:e.clientX,moved:false};
     el.classList.add('caught');schedule(st);
   });
   listen(el,'pointermove',e=>{
     const d=st.drag;if(d?.pointer!==e.pointerId)return;
     if(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<4)return;
     d.moved=true;
     const b=st.box;
     d.p=d.begin+(e.clientX-d.x)/(b.w*(b.ring?.75:1));
     // Accumulate sub-pixel changes too. A slow drag must also turn the face.
     const delta=e.clientX-d.lastX;
     if(Math.abs(delta)>.8){st.direction=Math.sign(delta);d.lastX=e.clientX;}
     if(performance.now()-st.sprayed>110){splash(st,.74);st.sprayed=performance.now();}
     schedule(st);
   });
   function finish(e){
     const d=st.drag;if(d?.pointer!==e.pointerId)return;
     st.drag=null;st.speedX=0;el.classList.remove('caught');
     if(e.type==='pointerup'){
       if(d.moved){st.p=d.p;splash(st,.98);}
       else jump(st);
     }
     if(el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId);
     schedule(st);
   }
   for(const event of ['pointerup','pointercancel','lostpointercapture'])listen(el,event,finish);
   listen(el,'click',e=>{e.stopPropagation();if(!e.detail&&st.opt.interactive)jump(st)});
   listen(el,'keydown',e=>{
     if(!st.opt.interactive)return;e.stopPropagation();
     if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();st.direction=e.key==='ArrowLeft'?-1:1;st.p+=st.direction*.065;schedule(st);}
   });
   return st;
 }
 function destroy(){
   if(!s)return;
   const st=s;s=null;st.events.abort();cancelAnimationFrame(st.raf);st.resize.disconnect();st.watch.disconnect();st.el.remove();
 }
 function apply(id,options){
   if(!['duanwu','christmas','halloween'].includes(id)){destroy();return;}
   if(s&&s.id!==id)destroy();
   const st=s||init(id);st.dirty=true;st.opt=options;st.el.disabled=!options.interactive;
   if(!options.interactive){st.drag=null;st.hover=false;}
   if(!options.motion){st.burst=st.env=0;st.height=0;st.pitch=0;}
   st.el.classList.toggle('drStatic',!options.motion);
   schedule(st);
 }
 // Called at the end of a meter frame before the browser composites it.
 function syncCrest(now){
   if(!s||!s.opt.motion||document.hidden||audio.paused||s.el.hidden)return;
   cancelAnimationFrame(s.raf);
   place(s,now);
 }
 return {apply,destroy,syncCrest,leap(){
   if(!s||!s.opt.interactive||!s.opt.motion)return;
   jump(s);s.speedX=s.direction*.31;
 }};
})();


;/* Sona · festival-right */
// Over the right pane's tint, under every card and control. The main
// stage is the flexible gap in its header, with a second, deeper layer
// moving behind the shelves. No hit testing, audio or layout of its own.
window.SonaRight=(()=>{
 'use strict';
 const {sin,cos,exp,PI}=Math, tau=2*PI, sat=x=>Math.max(0,Math.min(x,1));
 const frac=x=>x-Math.floor(x);
 const rng=n=>frac(sin(n*13.727+9.4)*7212.614);
 let scene=null;
 const fireworks=[
   ['#ffe98d','#ffbe47','#ff8850','#fff7d4'],
   ['#ff815e','#ff5941','#ffb660','#ffdc82'],
   ['#ffe4a6','#ffcd74','#fff4d3','#fff5ec']
 ];
 // Draw once at high resolution. Small paper ribs and a brass cap survive
 // scaling down to the handful of pixels left between the gallery cards.
 function paperLamp(){
   const c=document.createElement('canvas');c.width=c.height=192;
   const g=c.getContext('2d');g.scale(2,2);g.translate(48,46);
   const circle=(x,y,r,fill)=>{g.fillStyle=fill;g.beginPath();g.arc(x,y,r,0,tau);g.fill()};
   const corona=g.createRadialGradient(0,0,1,0,0,47);
   for(const [p,col] of [[0,'#fff598dc'],[.37,'#ff9d1f6e'],[.69,'#f9691a26'],[1,'#ff832600']])corona.addColorStop(p,col);
   circle(0,0,47,corona);
   const shade=g.createRadialGradient(-2,3,.1,0,1,17);
   for(const [p,col] of [[0,'#fffbe1'],[.27,'#ffed98'],[.62,'#ffa224'],[.9,'#ea3420'],[1,'#aa201c']])shade.addColorStop(p,col);
   const paint=(path,c,s,w)=>{const p=new Path2D(path);if(c){g.fillStyle=c;g.fill(p)}if(s){g.lineWidth=w;g.strokeStyle=s;g.stroke(p)}};
   paint('M0 -23V-13 M0 13V26',null,'#ffd285',1.3);
   paint('M-5 -15H5Q17 -13 17 0T5 15H-5Q-17 13 -17 0T-5 -15',shade,'#ff9c3b',1);
   paint('M-5 -15C-13 -7 -13 8 -5 15M5 -15C13 -7 13 8 5 15M0 -14V14',null,'#ffdf83',1);
   paint('M-7 -16H7V-13H-7ZM-7 13H7V16H-7ZM0 21L3 31H-3Z','#ffcb69');
   circle(0,21,2.45,'#ff6a20');circle(0,-21,1.8,'#fff1a6');
   return c;
 }
 const lamp=paperLamp();
 function shade(g,x,y,r,fill){
   const f=g.createRadialGradient(x,y,0,x,y,r);
   f.addColorStop(0,fill);f.addColorStop(1,fill.slice(0,7)+'00');
   g.fillStyle=f;g.fillRect(x-r,y-r,r*2,r*2);
 }
 function pin(g,x,y,r,color){
   g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,tau);g.fill();
 }
 function shell(s,x,y,r,age,seed,accent=1){
   if(!accent||r<.1||age<-.43||age>1.66)return;
   const {g,opts:o}=s, light=s.light;
   accent*=clearance(s,x,y,r*.8);
   if(accent<.005)return;
   const colors=fireworks[seed%3], power=accent*o.opacity;
   g.save();g.translate(x,y);g.lineCap='round';
   if(age<0){
     let t=1+age/.43;
     g.globalAlpha=t*power;g.lineWidth=1.4;
     g.strokeStyle=light?'#cf5626':'#ffce82';g.beginPath();
     for(let i=0;i<=7;i++){
       const d=1-t+i*.014;g.lineTo(-r*.26*d,r*2.38*d*(.7+d));
     }
     g.stroke();pin(g,-r*.26*(1-t),r*2.38*(1-t)*(1.7-t),1.65,'#fff5b0');
     g.restore();return;
   }
   const blink=exp(-age*5);
   g.globalAlpha=power*sat(1.51-age);shade(g,0,0,r*(.83+age*.35),'#fb571b39');
   if(blink>.015){g.globalAlpha=power*blink;shade(g,0,0,r*.54,'#ffea99ef');pin(g,0,0,2.4,'#ffffdc')}
   const count=Math.round(26+o.density*22);
   for(let i=0;i<count;i++){
     const n=seed*53+i, inner=i%4===0;
     const a=(i+rng(n)*.34)*tau/count+seed, v=(.8+rng(n+1)*.31)*(inner?.54:1);
     const t=age*(.89+.25*rng(n+2)), life=sat((1.48-t)*1.16);
     if(!life)continue;
     const u=r*v*(1-exp(-2.48*t)), k=r*v*(1-exp(-2.48*Math.max(0,t-.20-life*.055)));
     const dx=cos(a),dy=sin(a),fall=r*(.24*t*t-.058*t);
     const px=u*dx,py=u*dy+fall, twinkle=.76+.24*cos(n*2.13+31*t);
     const ink=light?['#db4d29','#d72228','#c27919'][seed%3]:colors[i%4];
     g.strokeStyle=ink;g.globalAlpha=life*power*.96;
     g.lineWidth=.53+life*1.23;
     g.beginPath();g.moveTo(dx*k,dy*k+fall-r*.082*t);g.lineTo(px,py);g.stroke();
     g.globalAlpha=power*life*(.3+.7*twinkle);
     pin(g,px,py,.78+1.18*life,light?ink:colors[(i+3)%4]);
     if(age>.15&&i%2===0)pin(g,dx*u*.73,dy*u*.73+fall*1.1,.78,ink);
   }
   g.restore();
 }
 // Fade on approach instead of clipping half a lantern or wing. The
 // obstacle bounds are sampled once per layout change, never per frame.
 function clearance(s,x,y,pad){
   let fade=1;
   for(const q of s.controls){
     const dx=Math.max(q.left-x,x-q.right,0),dy=Math.max(q.top-y,y-q.bottom,0);
     fade=Math.min(fade,sat((Math.hypot(dx,dy)-pad*.48)/(pad*.8+4)));
   }
   return fade;
 }
 function lantern(s,x,y,r,t,alpha){
   alpha*=clearance(s,x,y,r);if(alpha<.005||r<.25)return;
   const g=s.g;
   g.save();g.globalAlpha=sat(alpha*s.opts.opacity*(.93+.085*sin(t*4)+.19*s.energy));
   g.translate(x,y);g.rotate(.15*sin(t*2.15));g.drawImage(lamp,-r*1.4,-r*1.4,r*2.8,r*2.8);g.restore();
 }
 // Hinge each membrane at the shoulder, with the tip following half a
 // beat behind the elbow. The ears stay upright through the stroke.
 const ears=new Path2D('M-3 -4L-4.2 -8L-.5 -5L4 -8L3 -4Q6 0 0 6Q-6 0 -3 -4Z');
 function bat(s,x,y,r,t,alpha,dir){
   alpha*=clearance(s,x,y,r*.74);if(alpha<.005||r<.25)return;
   const g=s.g,flap=sin(t*14),tip=sin(t*14-.93);
   g.save();g.globalAlpha=sat(alpha*s.opts.opacity);
   g.translate(x,y+flap*1.4);g.scale(dir*r/40,r/40);g.rotate(.19*cos(t*3));
   if(!s.light)shade(g,0,0,29,'#b88dff68');
   g.fillStyle=s.light?'#362447':'#180e2b';g.lineJoin='round';
   g.strokeStyle=s.light?'#775e95':'#cea2f8';g.lineWidth=.92;
   for(const j of [1,-1]){
     g.save();g.scale(j,1);
     const top=-6+flap*7, end=-10+tip*12;
     g.beginPath();g.moveTo(1,-2);
     g.quadraticCurveTo(9,top-4,21,end);
     g.quadraticCurveTo(16,end+2,16,top+5);
     g.quadraticCurveTo(11,top+4,10,top+10);
     g.quadraticCurveTo(5,top+7,1,5);
     g.closePath();g.fill();g.stroke();g.restore();
   }
   g.fill(ears);g.stroke(ears);pin(g,-1.4,-2,1,'#ffb75a');pin(g,1.4,-2,1,'#ffb75a');
   g.restore();
 }
 // A tapered, two-colour tail with an incandescent core and a few cooling flecks.
 function shootingStar(s,x,y,len,tilt,u,tint,power){
   if(u<0||u>1)return;
   const {g,light}=s, glint=sat(7*u)*sat(4.8*(1-u)), ink=light?'#664897':tint;
   const size=len*sat(5*u)*(.66+.34*sat((1-u)*2));
   if(size<.4)return;
   g.save();g.translate(x,y);g.rotate(-tilt);
   const a=sat(glint*power*s.opts.opacity*(.95+.5*s.energy));
   g.globalAlpha=a;g.globalCompositeOperation=light?'source-over':'lighter';
   const trace=g.createLinearGradient(-4,0,size,0);
   trace.addColorStop(0,light?'#5d3c9e':'#fffafd');
   trace.addColorStop(.17,ink+'e5');trace.addColorStop(.64,ink+'77');trace.addColorStop(1,ink+'00');
   g.fillStyle=trace;
   for(const [thick,opacity] of [[5,.14],[2.3,.36],[.92,1]]){
     g.globalAlpha=a*opacity;g.beginPath();g.moveTo(-1,-thick);
     g.quadraticCurveTo(size*.4,-thick*.47,size,0);g.quadraticCurveTo(size*.36,thick*.36,-1,thick);g.fill();
   }
   g.globalAlpha=a;shade(g,0,0,13,ink+'ce');
   for(let j=0;j<10;j++){
     const k=frac(j*.328+u*.35);
     g.globalAlpha=a*(1-k)*(.46+.44*sin(j*13+u*21));
     pin(g,k*size*.86,(rng(j+3)-.5)*(3+k*14),.54+.49*rng(j),ink);
   }
   g.globalAlpha=a;g.fillStyle=light?'#6848b2':'#fffefb';
   g.rotate(tilt+.12);g.beginPath();
   g.moveTo(-5,0);g.quadraticCurveTo(0,-.4,0,-7);g.quadraticCurveTo(.2,0,5,0);
   g.quadraticCurveTo(.4,0,0,7);g.quadraticCurveTo(0,.4,-5,0);g.fill();
   pin(g,0,0,1.65,light?'#573c87':'#ffffff');
   g.restore();
 }
 function starfall(s){
   const {w,h,mid,room,opts:o,time:t}=s;
   const gold=['#92e3ff','#cdacff','#ffc7ec'];
   // The high pass crosses the gallery's open header. The other streaks
   // travel behind the music rows at different depths and cadences.
   const span=Math.max(55,Math.min(room*.99,315)), delay=3.25-1.42*o.density;
   const u=frac((t+.24)/delay)*(1.51-.38*o.density);
   shootingStar(s,mid+span*(.45-u),37+u*109,Math.min(136,span*.55),Math.atan2(109,span),u,gold[Math.floor((t+.24)/delay)%3],1.04);
   for(let i=0;i<2+Math.floor(3*o.density);i++){
     const k=t/(3.8+rng(i)*2.36)+i*.458+.38, q=frac(k)*2.73, d=rng(i*81+Math.floor(k));
     const run=w*(.31+d*.39), drop=run*(.46+d*.24);
     shootingStar(s,w*(.61+.42*rng(43+i+Math.floor(k)))-q*run,h*(.09+.65*d)+q*drop,
        Math.min(164,run*.47),Math.atan2(drop,run),q,gold[i%3],.67);
   }
   const a=t-s.trigger;
   if(a<3.1)for(let i=0;i<7;i++){
     const k=(a-i*.167)/(1.12+.42*rng(i));
     const run=Math.min(380,w*.62), dy=run*(.29+.15*rng(i+3));
     shootingStar(s,mid+(.59-k+sin(i*11)*.24)*run,22+(i%3)*29+k*dy,run*.396,Math.atan2(dy,run),k,gold[i%3],.91);
   }
 }
 // Transparent painted leaves, stamped at several depths. A falling leaf
 // rolls around its midrib while its stem lags behind the lateral wind.
 function gildedLeaf(type){
   const c=document.createElement('canvas');c.width=c.height=112;
   const g=c.getContext('2d');g.translate(56,56);g.scale(2,2);
   const fan=type===0, shape=new Path2D(fan?
     'M0 13Q-5 3-23 -6Q-25 -10 -21 -12L-20 -15Q-15 -19 -13 -17Q-10 -22 -7 -19Q-3 -22 -1 -18L0 -8L3 -19Q7 -23 10 -19Q16 -20 17 -16Q22 -16 22 -11Q26 -7 21 -6Q6 2 0 13Z':
     'M0 -25L5 -13L10 -16L8 -4L17 -12L17 -7L24 -8L20 0L24 1L12 10L14 14L2 12L0 14L-2 12L-14 14L-12 10L-24 1L-20 0L-24 -8L-17 -7L-17 -12L-8 -4L-10 -16L-5 -13Z');
   const paint=g.createLinearGradient(-14,-18,11,14);
   const palette=[['#fff2ad','#ffc947','#c1731c'],['#ffd478','#f58d36','#af3b19'],['#fff1b7','#fbb456','#c6632d']][type];
   palette.forEach((color,j)=>paint.addColorStop(j*.5,color));
   g.fillStyle=paint;g.fill(shape);g.strokeStyle='#ffe9a498';g.lineWidth=.85;g.stroke(shape);
   g.save();g.clip(shape);
   g.beginPath();g.moveTo(0,-25);g.lineTo(1,15);g.lineTo(23,17);g.lineTo(25,-23);g.fillStyle='#a3371438';g.fill();
   g.beginPath();for(let i=-2;i<=2;i++){
     g.moveTo(0,12);g.quadraticCurveTo(i*4,-2,i*(fan?11:10),-(fan?20:23)+Math.abs(i)*5);
   }
   g.strokeStyle='#fff5b8af';g.lineWidth=1.1;g.stroke();g.restore();
   g.beginPath();g.moveTo(0,11);g.quadraticCurveTo(0,19,5,23);g.strokeStyle=palette[1];g.lineWidth=2.1;g.lineCap='round';g.stroke();
   return c;
 }
 // Summer foliage has a curved central fold and translucent edges.
 // Bake the two halves and fine veins once for each shade of green.
 function bambooLeaf(index){
   const c=document.createElement('canvas');c.width=c.height=128;
   const g=c.getContext('2d');g.translate(64,64);g.scale(2,2);
   const cols=[
     ['#e6faa0','#92dc65','#4cac56','#18704f'],
     ['#ceffb7','#6dda9a','#33b581','#087467'],
     ['#dff7ad','#ade260','#69b439','#246b3f']
   ][index];
   const tip=['M-7 21Q-15 0 12 -28Q17 8 -7 21Z','M-9 21Q-19 -5 15 -27Q15 15 -9 21Z','M-11 21Q-8 -16 18 -26Q10 14 -11 21Z'][index];
   const vein=['M-7 21Q-1 -6 12 -28','M-9 21Q-6 3 15 -27','M-11 21Q2 -10 18 -26'][index];
   const stem=['M-7 21L-9 27','M-9 21L-12 27','M-11 21L-14 26'][index];
   const body=new Path2D(tip);
   const coat=g.createLinearGradient(7,-22,-8,23);
   cols.forEach((color,i)=>coat.addColorStop(i/3,color));
   g.fillStyle=coat;g.fill(body);
   g.save();g.clip(body);
   g.fillStyle='#07553566';g.fill(new Path2D(vein+'L30 -29L30 27H-14Z'));
   g.strokeStyle='#e9ffc766';g.lineWidth=.7;
   for(let y=-12;y<=16;y+=6){
     const x=-y*.431;
     g.beginPath();g.moveTo(x-9,y-10);g.lineTo(x,y);g.lineTo(x+13,y-5);g.stroke();
   }
   g.restore();g.strokeStyle='#dbffbcbc';g.lineWidth=1.14;g.lineCap='round';g.stroke(new Path2D(vein));
   g.strokeStyle=cols[2];g.lineWidth=1.56;g.stroke(new Path2D(stem));return c;
 }
 const foliage=new Map();
 function leafFall(s){
   const green=s.id==='duanwu';
   if(!foliage.has(s.id))foliage.set(s.id,[0,1,2].map(green?bambooLeaf:gildedLeaf));
   const leaves=foliage.get(s.id);
   const {g,w,h,opts:o,time:t}=s;
   function one(j,x,y,d,u,a){
     const size=d*(green?1.24:1)*(1+s.energy*.085);
     const f=clearance(s,x,y,size*.54);
     if(f<.025||x<-size||x>w+size||y<-size||y>h+size)return;
     g.save();g.globalAlpha=sat(a*f*o.opacity);
     g.translate(x,y);g.rotate(.75*sin(u)+.27*cos(u*.43)+j*1.6);
     if(green){
       g.scale(.64+.44*Math.abs(cos(u*1.19)),.91+.11*sin(u*.93));
       g.rotate(.58*sin(u*.76+j));
     }else g.scale(.75+.24*sin(u*.89),.23+.77*Math.abs(cos(u*1.28)));
     g.drawImage(leaves[j%3],-size*.5,-size*.5,size,size);g.restore();
   }
   const amount=Math.round(6+o.density*16);
   for(let j=0;j<amount;j++){
     const d=rng(4+j),speed=31+28*d;
     const k=t*speed/(h+84)+frac(.57+j*.618), y=frac(k)*(h+84)-44;
     const u=t*(1.3+.8*rng(j+3))+j*1.16;
     const x=w*(.05+.90*rng(j+Math.floor(k)*51))+sin(u)*21+sin(t*.67+j)*15;
     one(j,x,y,12+d*16,u,.55+d*.32);
   }
   // A few slower leaves along the bare edges of the tile grid.
   for(let j=0;j<5;j++){
     const u=t*1.48+j*2.39,x=(j%2?w-18:18)+sin(u)*8;
     one(j+7,x,frac(t*.057+j*.218)*(h+48)-24,16+6*rng(j),u,.81);
   }
   for(let i=0;i<3;i++){
     const p=frac(t*.19+i*.33);
     one(i+2,s.mid+(i-1)*s.room*.26+24*sin(t*1.4+i),23+151*p,23+i*2,t*1.7+i,.94*sat(6*p)*sat(5-5*p));
   }
   const age=t-s.trigger;
   if(age<7.8)for(let j=0;j<11;j++){
     const k=age-.098*j;if(k<0)continue;
     one(j,s.mid+(rng(j+11)-.5)*s.room*.94+sin(j+k*2)*25,28+k*82+14*sin(j+k),18+10*rng(j+21),k*2.5+j,sat((7-k)*.84));
   }
 }
 function airShow(s){
   const {g,w,h,time:t,opts:o,id,mid,room}=s;
   const a=t-s.trigger, scale=Math.min(1,room/211), strength=.84+s.energy*.32;
   const up=sat(room/92);
   // Keep all major shapes inside the header's open center.
   if(id==='qixi')return starfall(s);
   if(id==='moon'||id==='duanwu')return leafFall(s);
   if(id==='spring'){
     g.globalCompositeOperation=s.light?'source-over':'lighter';
     const interval=1.86-o.density*.79, i=Math.floor((t+.43)/interval);
     for(let j=i-1;j<=i;j++){
       const age=t-j*interval, p=frac(j*.414+.24);
       shell(s,mid+(p-.5)*room*.61,81+sin(j*7)*14,(45+rng(j)*14)*scale*strength,age,j+204,up*.97);
       if(o.density>.36)shell(s,mid+(.48-p)*room*.56,61+cos(j*3.7)*16,32*scale,age-.57,j+185,up*.81);
     }
     if(a<2.24){
       for(let j=0;j<3;j++)shell(s,mid+(j-1)*room*.285,64+(j%2)*29,(34+11*(j%2))*scale,a-.12-j*.24,12+j,up);
     }
     const k=Math.floor((t+.43)/3.3);
     shell(s,(.18+rng(k+3)*.63)*w,h-109,41,t-k*3.3,k+12,.53);
     g.globalCompositeOperation='source-over';
   }else if(id==='lantern'){
     const n=2+Math.round(o.density*4);
     for(let j=0;j<n;j++){
       const p=frac(t*(.106+.024*rng(j+2))+j*.314+.35);
       const x=mid+((j+.5)/n-.5)*room*.85+sin(t*1.26+j*4)*7;
       lantern(s,x,168-201*p,scale*(17+15*rng(j+11)),t+j,up*sat(5*p)*sat((1-p)*5));
     }
     for(let j=0;j<6;j++){
       let p=frac(t*.056+j*.19);
       lantern(s,(j%2?w-14:14)+6*sin(t+j),h-(h+65)*p,12+j%3*2,t+j,.6*sat(10*p));
     }
     if(a<4.4)for(let i=0;i<3;i++){
       const p=(a-i*.175)/4;
       if(p>=0&&p<1)lantern(s,mid+(.12+.26*p)*(i-1)*room+sin(p*6+i)*7,176-204*p,scale*(26+i*2),t+i,up*sat(6*p)*sat(5*(1-p)));
     }
   }else{
     const n=1+Math.round(o.density*3);
     for(let i=0;i<n;i++){
       const p=frac(t*(.18+.04*rng(i+8))+i/n+.42);
       bat(s,mid+(p-.5)*room,80+sin(p*8+i*1.2)*23+i*4,scale*(28+11*(i%2)),t+i*1.6,up*sat(6*p)*sat(6-6*p),1);
     }
     if(a<2.9)for(let i=0;i<5;i++){
       const p=(a-i*.13)/2.15;
       if(p>=0&&p<1)bat(s,mid+(.5-p)*room,109-64*p+sin(i*4+p*7)*20,(21+i*4)*scale,t+i,up*sat(5*p)*sat(5-5*p),-1);
     }
     const f=frac(t*.079+.08);
     bat(s,(1-f)*w,h-106+sin(f*23)*13,27,t,.58,-1);
   }
 }
 function request(s){
   if(s===scene&&!document.hidden&&s.w>0&&s.h>0&&!s.raf)s.raf=requestAnimationFrame(s.tick);
 }
 function draw(s,now){
   s.raf=0;
   if(s!==scene||document.hidden)return;
   const dt=s.last&&s.opts.motion?Math.min(.05,(now-s.last)*.001):0;
   s.time+=dt*(.53+s.opts.speed*1.03);s.last=now;
   s.energy=s.opts.motion?window.SonaAir?.pulse||0:0;
   s.g.clearRect(0,0,s.w,s.h);
   if(!s.gallery && !['qixi','moon','duanwu'].includes(s.id)){
     s.g.save();s.g.translate(0,Math.min(102,s.h*.14));airShow(s);s.g.restore();
   }else airShow(s);
   if(s.opts.motion)request(s);
 }
 function destroy(){
   const s=scene;if(!s)return;scene=null;
   cancelAnimationFrame(s.raf);s.observe.disconnect();s.colors.disconnect();s.layout.disconnect();
   s.events.abort();s.canvas.remove();
 }
 function apply(id,opts){
   if(!['spring','lantern','halloween','moon','qixi','duanwu'].includes(id)||!opts.opacity||!opts.density)return destroy();
   if(scene?.id===id){scene.opts=opts;scene.last=0;request(scene);return}
   destroy();
   const host=document.querySelector('#library'), box=document.querySelector('#librarySlot');
   const c=document.createElement('canvas');
   c.id='festivalRight';c.dataset.festival=id;c.setAttribute('aria-hidden','true');
   c.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;contain:strict';
   host.append(c);
   const s=scene={id,opts,canvas:c,g:c.getContext('2d'),time:.38,energy:0,last:0,trigger:-20,events:new AbortController()};
   s.tick=t=>draw(s,t);
   function measure(){
     if(s!==scene)return;
     const r=box.getBoundingClientRect(), w=s.w=r.width,h=s.h=r.height;
     if(!w||!h){cancelAnimationFrame(s.raf);s.raf=s.last=0;return}
     const ratio=Math.min(2,devicePixelRatio||1,Math.sqrt(1000000/(w*h)));
     const x=Math.ceil(w*ratio/64)*64,y=Math.ceil(h*ratio/64)*64;
     if(c.width!==x)c.width=x;if(c.height!==y)c.height=y;
     s.g.setTransform(x/w,0,0,y/h,0,0);
     s.controls=Array.from(host.querySelectorAll('.toolbar>.search,.toolbar>button:not([hidden]),#panel header h2,.fsBadge,.fsDone,.fsTabs,.fsTune,.fsBar,#tabs nav,#tabs>button:not([hidden])')).filter(el=>el.getClientRects().length).map(el=>{
       const a=el.getBoundingClientRect();return {left:a.left-r.left,right:a.right-r.left,top:a.top-r.top,bottom:a.bottom-r.top};
     });
     s.gallery=!!host.querySelector('#pane.festival');
     s.mid=w*(s.gallery?.557:.64);s.room=Math.max(0,Math.min(370,w*.82-202));
     request(s);
   }
   const palette=()=>{const light=!document.documentElement.classList.contains('dark');if(light!==s.light){s.light=light;request(s)}};
   s.colors=new MutationObserver(palette);s.colors.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
   s.layout=new MutationObserver(measure);
   for(const key of ['#pane','#panelActions'])s.layout.observe(host.querySelector(key),{childList:true,attributes:true,attributeFilter:['class']});
   s.layout.observe(host.querySelector('#panel'),{attributes:true,attributeFilter:['hidden']});
   s.observe=new ResizeObserver(measure);s.observe.observe(box);palette();measure();
   document.addEventListener('visibilitychange',()=>{s.last=0;if(document.hidden){cancelAnimationFrame(s.raf);s.raf=0}else request(s)},{signal:s.events.signal});
   if(opts.motion)c.animate([{opacity:0},{opacity:1}],{duration:320,easing:'ease-out'});
 }
 function burst(id){if(scene?.id===id&&scene.opts.motion&&scene.opts.interactive)scene.trigger=scene.time}
 return {apply,destroy,burst};
})();


;/* Sona · festival-crackers */
'use strict';
// A paper firecracker garland suspended under the wordmark.
window.SonaCrackers=(()=>{
  const papers={spring:'福'};
  const css=`
    #sonaCrackers {
      --garland:min(17cqh,12.6cqw,88px);
      position:absolute; width:var(--garland); aspect-ratio:76/302;
      left:clamp(6px,calc(8cqw - var(--garland)*.5),78px); top:0;
      pointer-events:none; user-select:none; isolation:isolate;
      transform-origin:50% 0;
    }
    .spectrum #sonaCrackers {
      --garland:min(14.7cqh,10.7cqw,72px);
      left:clamp(4px,calc(6.4cqw - var(--garland)*.5),70px);
    }
    #sonaCrackers .sc-hang {position:absolute;inset:0;transform-origin:50% 0;pointer-events:none}
    #sonaCrackers .sc-hang>svg {width:100%;height:100%;position:absolute;inset:0;overflow:visible}
    #sonaCrackers .sc-hit {
      position:absolute;inset:2% 9% 7%;width:82%;height:91%;cursor:pointer;
      -webkit-app-region:no-drag;touch-action:manipulation;
      pointer-events:auto;transform:none;box-shadow:none;border:0;padding:0;
      background:transparent;outline-offset:3px;
    }
    #sonaCrackers .sc-hit:disabled {cursor:default;pointer-events:none}
    #sonaCrackers .sc-hit:not(:disabled):hover~svg {filter:brightness(1.14)}
    #sonaCrackers .sc-hit:focus-visible {outline:1px dashed #ffdb88b3}
    #sonaCrackers .sc-burst {position:absolute;pointer-events:none;inset:0;overflow:visible}
    #sonaCrackers .sc-spark {position:absolute;background:#ffd07a;border-radius:50%;opacity:0;pointer-events:none}
    .miniReading #sonaCrackers,.libraryFull #sonaCrackers {display:none}
    @container (width < 175px) or (height < 110px) {#sonaCrackers{display:none}}
  `;
  const defs='<defs>'+
    '<linearGradient id="scGold" x1="0" y1="0" x2=".9" y2=".75"><stop stop-color="#fff4af"/><stop offset=".24" stop-color="#efa734"/><stop offset=".54" stop-color="#fff7bd"/><stop offset=".81" stop-color="#ffc75e"/><stop offset="1" stop-color="#ab6227"/></linearGradient>'+
    '<linearGradient id="scRuby" x2=".85" y2=".95"><stop stop-color="#ff6036"/><stop offset=".42" stop-color="#df1c23"/><stop offset="1" stop-color="#7c0b1a"/></linearGradient>'+
    '<linearGradient id="scPaper"><stop stop-color="#911427"/><stop offset=".13" stop-color="#de1f22"/><stop offset=".37" stop-color="#ff6340"/><stop offset=".56" stop-color="#f93a2d"/><stop offset=".79" stop-color="#d91c20"/><stop offset="1" stop-color="#8b1023"/></linearGradient>'+
    '<linearGradient id="scBand"><stop stop-color="#bc702a"/><stop offset=".35" stop-color="#ffec9a"/><stop offset=".72" stop-color="#ffc253"/><stop offset="1" stop-color="#c76a21"/></linearGradient>'+
    '<g id="scTube"><path d="M-7 0Q0-4 7 0V26Q0 30-7 26Z" fill="url(#scPaper)" stroke="#8a0e1b" stroke-width=".7"/>'+
    '<path d="M-7 0Q0 3 7 0V5Q0 8-7 5ZM-7 21Q0 24 7 21V26Q0 29-7 26Z" fill="url(#scBand)"/>'+
    '<path d="M-7 7Q0 10 7 7M-7 19Q0 22 7 19" stroke="#ffcb6a" stroke-width="1.1" fill="none"/>'+
    '<path d="M0 10L2 13.8L0 17.5L-2 13.8Z" fill="#ffdb70"/>'+
    '<ellipse rx="7" ry="2.05" fill="#f38646"/><ellipse rx="5" ry="1.35" fill="#90211b"/>'+
    '<ellipse cy="26" rx="6.9" ry="1.9" fill="#9c2524"/><ellipse cy="26" rx="4.7" ry="1.1" fill="#e35a31"/></g></defs>';
  const count=12,positions=[];
  function garland(glyph){
    let tubes='';
    positions.length=0;
    for(let i=0;i<count;i++){
      const dir=i%2?1:-1,base=97+i*11.55,angle=dir*(30+Math.sin(i*3.8)*5);
      const x=dir*(7+.7*Math.cos(i*1.7)),a=angle*Math.PI/180;
      positions.push({x:38+x+Math.sin(a)*25,y:base+Math.cos(a)*25,dir});
      tubes+='<g class="sc-unit"><path d="M0 '+(base-9)+' Q'+x+' '+(base-6)+' '+x+' '+(base+1)+'" stroke="#ffc45a" stroke-width="1.9" fill="none"/><g transform="translate('+x+' '+base+') rotate('+(-angle)+')"><use href="#scTube"/></g></g>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-38 0 76 302" aria-hidden="true">'+defs+
      '<path d="M0-19V271" stroke="#961422" stroke-width="4"/><path d="M-.7 -19V268" stroke="#efbd68" stroke-width="1.2"/>'+
      '<g fill="url(#scGold)"><circle cy="5" r="3"/><circle cy="13" r="4.7"/><circle cy="88" r="4.8"/></g>'+
      '<g transform="translate(0 49) rotate(45)">'+
      '<rect x="-23" y="-23" width="46" height="46" rx="4" fill="url(#scRuby)" stroke="url(#scGold)" stroke-width="3.1"/>'+
      '<rect x="-19.4" y="-19.4" width="38.8" height="38.8" rx="2" stroke="#ffda75" stroke-width=".9" fill="none"/>'+
      '<path d="M-14-16H-16V-14M14-16H16V-14M-14 16H-16V14M14 16H16V14" fill="none" stroke="#ffde88" stroke-width="1.6"/><path d="M-17-9V-17H-8M17-9V-17H8M17 9V17H8M-17 9V17H-8" fill="none" stroke="#ef9836" stroke-width="1.3"/><path d="M-19-19H19L-19 10Z" fill="#fff4a6" opacity=".089"/></g>'+
      '<text x="0" y="60" fill="#ffeb9a" text-anchor="middle" font-family="KaiTi,STKaiti,FangSong,serif" font-size="32" font-weight="700">'+glyph+'</text>'+
      '<g class="chTail"><g fill="none" stroke="#e53021" stroke-width="4"><path d="M0 245Q-6 257-7 286M0 246V292M0 246Q5 264 7 287M-1 246Q-3 268-3 289M1 246Q4 273 4 290"/></g>'+
      '<path d="M0 249V287M-3 253L-6 280M3 253L6 280" stroke="#ff9064" fill="none" stroke-width="1.3"/>'+
      '<path d="M-5 244L5 244L6 258H-6Z" fill="url(#scBand)"/><circle cy="241" r="5" fill="url(#scGold)"/></g>'+
      '<g class="chGlow" fill="#fff1aa"><path d="M-23 33L-22 39L-17 40L-22 41L-23 47L-24 41L-29 40L-24 39Z"/><circle cx="19" cy="62" r="1.3"/></g>'+
      tubes+'</svg>';
  }
  let owner=null;
  function clearFuses(s){
    for(const anim of s.choreography)anim.cancel();
    s.choreography=[];s.layer.replaceChildren();s.firing=false;
  }
  function ignite(s){
    if(s.firing||!s.opts.interactive||!s.opts.motion||document.hidden)return;
    s.firing=true;
    const width=s.outer.offsetWidth;
    const beat=103/(.8+s.opts.speed*.44);
    const total=beat*count+840;
    s.units.forEach((tube,i)=>{
      const {x,y,dir}=positions[i],delay=(count-1-i)*beat;
      // Burn from bottom to top, then let the paper reappear smoothly in reverse.
      const duration=total-delay-(count-i)*14;
      s.choreography.push(tube.animate([{opacity:1},{opacity:.12,offset:105/duration},{opacity:.12,offset:1-295/duration},{opacity:1}],{duration,delay}));
      s.choreography.push(tube.animate([{filter:'brightness(1)'},{filter:'brightness(2.55) saturate(.68)',offset:.43},{filter:'brightness(1)'}],{duration:153,delay}));
      for(let j=0;j<10;j++){
        const p=document.createElement('i');p.className='sc-spark';
        const gold=j%3?'#ffd561':'#fff1c1';
        const size=Math.max(1.55,width*(j===0 ? .135 : .031+(j%3)*.014));
        p.style.cssText='left:'+x/76*100+'%;top:'+y/302*100+'%;width:'+size+'px;height:'+size+'px;background:'+gold+';box-shadow:0 0 '+(j?5:12)+'px #ff9d2e,0 0 2px #fff5bd';
        s.layer.append(p);
        const angle=(j/9)*Math.PI*2+i*.77;
        if(j>=8){
          p.style.background=j===8?'#ff4535':'#ffbe50';p.style.borderRadius='1px';
          p.style.height=(size*2.2)+'px';p.style.boxShadow='none';
        }
        const speed=j?width*(.28+.68*Math.random()):0;
        const vx=speed*(Math.sin(angle)+dir*.2),vy=speed*Math.cos(angle);
        const trail=[0,.15,.35,.65,1].map(t=>({
          offset:t,opacity:t===0 ? .4 : t<.35 ? .98 : Math.pow(1-t,.68),
          transform:'translate(-50%,-50%) translate('+vx*t+'px,'+(vy*t+width*(j>=8?1.24:.57)*t*t)+'px) rotate('+(t*(j>=8?425:0))+'deg) scale('+(1-t*.68)+')'
        }));
        const fx=p.animate(trail,{duration:j>=8?705:j?340+Math.random()*210:138,delay});
        s.choreography.push(fx);
      }
    });
    const jerk=s.hang.animate([
      {transform:'rotate(0deg)'},{transform:'rotate(2.7deg)',offset:.13},
      {transform:'rotate(-2deg)',offset:.3},{transform:'rotate(1.2deg)',offset:.51},
      {transform:'rotate(-.65deg)',offset:.66},{transform:'rotate(0deg)'}
    ],{duration:total,easing:'ease-in-out'});
    s.choreography.push(jerk);
    jerk.onfinish=()=>{if(s===owner)clearFuses(s)};
  }
  function destroy(){
    if(!owner)return;
    const s=owner;owner=null;
    
    clearFuses(s);s.outer.remove();
  }
  function apply(id,opts={}){
    if(!Object.hasOwn(papers,id)||opts.decor===false)return destroy();
    if(owner?.id!==id)destroy();
    if(!owner){
      const stage=document.getElementById('stage');
      if(!stage)return;
      const outer=document.createElement('div');
      outer.id='sonaCrackers';
      outer.innerHTML='<style>'+css+'</style><div class="sc-hang"><button type="button" class="sc-hit" aria-label="点燃鞭炮"></button>'+garland(papers[id])+'<div class="sc-burst" aria-hidden="true"></div></div>';
      const s=owner={id,outer,hang:outer.querySelector('.sc-hang'),button:outer.querySelector('button'),layer:outer.querySelector('.sc-burst'),
        units:[...outer.querySelectorAll('.sc-unit')],choreography:[]};
      // Position below the disc and ring to keep all scrub targets intact.
      stage.prepend(outer);
    }
    const s=owner;
    s.opts={motion:true,interactive:true,speed:.5,response:.6,...opts};
    s.button.disabled=!s.opts.interactive||!s.opts.motion;
    if(s.button.disabled)clearFuses(s);

  }
  return {apply,destroy,ignite(){if(owner)ignite(owner)},stop(){if(owner)clearFuses(owner)}};
})();


;/* Sona · ornament-silk */
'use strict';
// Silk, jade and gilded wood. One coordinate system for the entire pendant.
// Animated groups are deliberately kept outside the projected/transformed faces.
(()=>{
  const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
  const fill=id=>'url(#silk'+id+')';
  const stops=s=>s.split(' ').map((c,i,a)=>{
    const [color,opacity=1]=c.split('/');
    return '<stop offset="'+(i/(a.length-1)).toFixed(3)+'" stop-color="#'+color+'" stop-opacity="'+opacity+'"/>';
  }).join('');
  const linear=(k,p,x=1,y=0)=>'<linearGradient id="silk'+k+'" x2="'+x+'" y2="'+y+'">'+stops(p)+'</linearGradient>';
  const radial=(k,p,opt='cx=".30" cy=".24" r=".80"')=>'<radialGradient id="silk'+k+'" '+opt+'>'+stops(p)+'</radialGradient>';
  const glow=(x,y,w,h,c)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" fill="'+fill(c)+'"/>';
  const path=(d,c,edge='none',w=1,a=1)=>'<path d="'+d+'" fill="'+c+'" stroke="'+edge+'" stroke-width="'+w+'" opacity="'+a+'"/>';
  const stroke=(d,c,w=1,a=1)=>path(d,'none',c,w,a);
  const dot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
  const definition=pre=>
    linear(pre+'Gold','70351b e09534 fff1ac d28425 ffe891 a4541f')+
    linear(pre+'Band','fff6bd f5ba4c ad5325 ffd47d 87350e',0,1)+
    radial(pre+'Pearl','fffff4 e7f3cc c0dabe 698d82 8b7056')+
    radial(pre+'Jade','f0ffcf 9bf1c3 2fba9d 076362 01383a')+
    radial(pre+'Ruby','fff4af f96941 cd182b 92122b 5b132b')+
    linear(pre+'Red','651527 b9182d ff4633 fd8936 da261d 9c162c 54192c')+
    linear(pre+'Green','093b3a 027566 47c5aa 80efd0 008875 00403a');
  function bead(x,y,r,pre,k='Jade'){
    return dot(x,y,r+.8,'#4a251c')+dot(x,y,r,fill(pre+k))+
      stroke('M'+(x-r*.60)+' '+(y+r*.46)+' q'+(r*.6)+' '+(r*.5)+' '+(r*1.13)+' 0','#fff1b6',r*.10,.55)+
      dot(x-r*.32,y-r*.37,r*.18,'#fffbea');
  }
  function tassel(pre,x,y,w,h,k='Red'){
    return '<g transform="translate('+x+' '+y+') scale('+w/20+' '+h/60+')">'+
      path('M-5 6C-8 19-7 41-11 56Q0 62 11 56C7 44 8 21 5 6Z',fill(pre+k),'#401425',.65)+
      many(13,i=>{
        const t=(i-6)/6, bottom=59-3*t*t+Math.sin(i*4);
        return stroke('M'+t*5+' 8 Q'+t*5.3+' 37 '+(t*10)+' '+bottom, i%3?'#fff5ac':'#41112a',.66,i%3?.34:.52);
      })+path('M-5 0Q0-4 5 0L7 9Q0 12-7 9Z',fill(pre+'Gold'),'#84381d',1)+
      stroke('M-7 8Q0 11 7 8M-6 3Q0 6 6 3','#ffe5a2',1.3)+
      path('M-6 10Q0 14 6 10V13Q0 16-6 13Z',fill(pre+'Band'))+'</g>';
  }
  const g=fill('lGold'),b=fill('lBand');
  // A brocade shade carried by curved bamboo ribs under two brass collars.
  const lantern=`<defs>${definition('l')}
    ${radial('lSilk','ffe467 ffb62f ff6720 f72b20 d20e22 810c23 4b1121','cx=".47" cy=".52" r=".59"')}
    ${radial('lAura','fff2a1/.95 ffcd51/.66 ff6d16/.18 fb3312/0','cx=".5" cy=".5" r=".5"')}
    ${linear('lLight','fff6bb/.7 ffc479/.28 ff4e00/0',.14,.7)}
    ${linear('lThread','bc4c1d fff4af ffb638 fff9c1 b9321f',0,1)}
    <pattern id="silkLinen" width="3.6" height="3.6" patternUnits="userSpaceOnUse">
      <path d="M0 0L3.6 3.6M0 3.6L3.6 0" stroke="#ffe6bc" stroke-width=".43" opacity=".26"/>
    </pattern>
    <clipPath id="silkOval"><ellipse cx="60" cy="92" rx="55" ry="47"/></clipPath>
  </defs>
  <g stroke-linecap="round" stroke-linejoin="round" fill="none">
    ${stroke('M60 12V48','#edac53',2.8)}
    ${bead(60,19,6,'l','Ruby') + bead(60,28,3.2,'l','Gold')}
    <g class="chTail">
      ${stroke('M60 142V180','#ef9439',2.9)}
      ${bead(60,154,4,'l','Ruby') + bead(60,165,7,'l','Jade') + bead(60,174,3.2,'l','Pearl')}
      ${tassel('l',60,178,20,53)}
    </g>
    ${glow(60,92,68,65,'lAura')}
    ${glow(60,92,55,47,'lSilk')}
    <ellipse cx="60" cy="92" rx="55" ry="47" fill="url(#silkLinen)" stroke="#ff9550" stroke-width="1.25"/>
    <g class="chGlow">${glow(60,94,53,43,'lAura')}</g>
    <g clip-path="url(#silkOval)">
      ${[-1,1].map(sign=>'<g transform="translate(60 92) scale('+sign+' 1)">'+
        [1,.76,.4].map((k,i)=>{
          const d='M'+(20*k)+' -46C'+(57*k+2)+' -30 '+(57*k+2)+' 30 '+(20*k)+' 46';
          return stroke(d,'#8b0a17',i===2?4:3,.46)+stroke(d,fill('lThread'),i===2?1.65:1.4,i===2?.91:.73);
        }).join('')+'</g>').join('')}
      ${[-1,1].map(sign=>'<g transform="translate(60 92) scale(1 '+sign+')">'+
       stroke('M-51 24Q0 51 51 24',fill('lThread'),2.1)+
       stroke('M-52 20Q0 46 52 20','#ffe483',.85)+
       many(13,i=>dot((i-6)*7,35.2-(i-6)**2*.24,1.08,'#ffde73'))+'</g>').join('')}
      ${path('M14 83Q24 50 58 51Q33 56 23 84Q18 93 14 83',fill('lLight'))}
    </g>
    <g class="chRosette"><g transform="translate(60 92)">
      ${many(6,i=>'<g transform="rotate('+i*60+')">'+path('M0-3C-5-7-5-12 0-16C5-12 5-7 0-3','#ca2518','#ffe689',1.2)+'</g>')}
      ${bead(0,0,3.8,'l','Gold')}
    </g></g>
    ${[-1,1].map(sign=>'<g transform="translate(60 92) scale(1 '+sign+')">'+
       path('M-21 43Q0 48 21 43L18 52Q0 56-18 52Z',g,'#6a2817')+
       stroke('M-20 45Q0 49 20 45M-18 51Q0 55 18 51','#fff0a2',1.35)+
       path('M-13 54H13L7 59H-7Z',b,'#62231a')+'</g>').join('')}
  </g>`;
  // The two front leaf faces meet at a slightly off-centre ridge.
  // Separate clipping regions keep the veins aligned with each fold.
  const left='M53 49Q58 43 60 52L76 156Q73 162 65 158L9 126Q2 122 8 112Q28 76 53 49Z';
  const right='M56 47Q60 44 67 51Q94 71 112 99Q118 107 111 115L78 156Q73 162 69 156Z';
  const sdG=fill('dGold');
  function twine(d,shadow=true){
    return (shadow?'<g transform="translate(0 2)">'+stroke(d,'#071f20',7.8,.62)+'</g>':'')+
      stroke(d,'#5a371d',5.8)+stroke(d,'#d7a459',4.5)+
      stroke(d,'#ffeda3',2.9)+
      '<path d="'+d+'" stroke="#fffce3" stroke-width="2.9" stroke-dasharray=".8 3.4" opacity=".77"/>';
  }
  const duanwu=`<defs>${definition('d')}
    ${linear('dL','c6db69 7eb863 279465 0b6954 043c36',.68,.75)}
    ${linear('dR','52ac75 126d54 06443b 062f30 031e29',.82,.4)}
    ${linear('dPanel','8db966 4da468 168359 195747 043f37',.12,.98)}
    ${linear('dFurl','84be67 439c53 1f7c49 0f6046 00433c',.36,.87)}
    ${linear('dFlap','749744 35886b 0c6952 04463a 052a2a',1,.35)}
    ${linear('dFold','f2e397 9dc75f 288959')}
    ${linear('dCord','721d23 eb4227 f46e46 f6a04a b31b27')}
    ${radial('dSun','fffac4/.62 bbe787/.38 a0dbd9/.12 8effdd/0','cx=".5" cy=".5" r=".5"')}
    <path id="sdLeft" d="${left}"/><clipPath id="sdLeftClip"><use href="#sdLeft"/></clipPath>
    <path id="sdRight" d="${right}"/><clipPath id="sdRightClip"><use href="#sdRight"/></clipPath>
  </defs>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    ${stroke('M60 12V49','#ffc156',3.8)}
    ${bead(60,15,3.9,'d','Ruby')}${bead(60,26,7.8,'d')}${bead(60,36.6,3.8,'d','Pearl')}
    ${path('M55 39H65L69 51L49 52Z',sdG,'#99452b',1.1)}
    <g class="chTail">
      ${stroke('M61 141C61 164 51 158 48 180M62 145Q70 159 74 171L73 182','#54381a',4)}
      ${stroke('M61 141C61 164 51 158 48 180M62 145Q70 159 74 171L73 182','#ffd071',2.1)}
      ${bead(72,167,4.4,'d','Ruby')}${bead(73,175,3.8,'d','Pearl')}
      ${tassel('d',73,180,13,39,'Green')}
      ${bead(51,167,3,'d','Pearl')}${bead(49,177,6.6,'d')}${bead(49,185,2.9,'d','Ruby')}
      ${tassel('d',49,189,16,45)}
    </g>
    <use href="#sdLeft" fill="url(#silkdL)" stroke="#193b26" stroke-width="3.2"/>
    <use href="#sdRight" fill="url(#silkdR)" stroke="#10362a" stroke-width="3.2"/>
    <g clip-path="url(#sdLeftClip)">
      ${many(16,i=>stroke('M'+(17+2*i)+' 120 Q'+(27+2*i)+' 80 '+(37+2.2*i)+' 40','#ebffac',.82,i%3?.25:.43))}
      ${path('M9 80Q36 105 83 115L71 169L-1 129Z',fill('dPanel'),'#00432d',2.5)}
      ${many(11,i=>stroke('M0 '+(81+4*i)+'Q42 '+(112+4*i)+' 80 '+(116+3*i),'#8ff0ad',.88,.26))}
      ${path('M0 105Q32 95 62 54L82 113Q50 124 14 143Z',fill('dFurl'),'#0b4f34',2.6)}
      ${many(13,i=>stroke('M3 '+(105+3.5*i)+'Q33 '+(95+4*i)+' 66 '+(54+5*i),'#d4fc98',.82,i%3?.26:.44))}
      ${stroke('M9 101Q38 89 62 55',fill('dFold'),2.2)}
      ${stroke('M13 110Q44 99 67 72','#a4d86c',1.4,.55)}
      ${path('M-1 103Q33 112 83 99L82 168L-1 142Z',fill('dPanel'),'#054e2f',3)}
      ${stroke('M8 105Q44 111 70 102','#cdde83',1.9)}
      ${many(13,i=>stroke('M0 '+(108+i*3)+'Q28 '+(112+i*3.5)+' 84 '+(103+i*4),'#b5ed90',.8,i%4?.23:.48))}
      ${path('M4 111Q16 118 71 156L22 144L0 123Z','#12392a')}
      ${path('M4 117Q35 138 75 152L79 164L19 144Z','#063d33','#589e4d',1.05)}
      <g class="chGlow">${glow(39,78,38,63,'dSun')}</g>
    </g>
    <g clip-path="url(#sdRightClip)">
      ${many(12,i=>stroke('M56 '+(41+i*5)+'Q99 '+(64+i*6)+' 115 '+(106+i*3),'#7cd4a5',1,.22))}
      ${path('M84 59Q76 86 67 117L76 160L119 114L109 62Z',fill('dFlap'),'#033627',2.7)}
      ${many(11,i=>stroke('M'+(85+3*i)+' 62Q'+(81+2*i)+' 94 '+(57+3*i)+' 139','#9dd480',.9,.25))}
      ${stroke('M91 63Q82 100 69 125','#3c9967',1.4)}
      ${path('M62 110Q91 99 110 79L118 122L74 172Z',fill('dFlap'),'#063229',2.5)}
      ${many(11,i=>stroke('M56 '+(116+4*i)+'Q91 '+(98+3*i)+' 116 '+(74+3.3*i),'#69c883',.9,.31))}
      ${path('M75 129Q89 123 118 105L75 161Z','#02392d','#2b8250',1.3)}
      ${stroke('M67 108Q92 100 111 78','#b5c865',1.75,.8)}
    </g>
    ${stroke('M57 48Q68 88 73 158','#062e23',3.5,.75)}
    ${stroke('M58 49Q67 92 72 158','#b1d36b',1.7)}
    ${stroke('M7 115Q23 79 54 49Q58 45 64 50Q94 71 112 101','#d5e99c',1.9,.83)}
    ${stroke('M8 124Q41 145 68 158Q75 161 80 154L111 115','#7fc46d',1.5,.70)}
    <!-- Both passes bend over the ridge. Their shadows sit on the leaves. -->
    ${twine('M22 89Q47 105 68 110Q91 100 104 87')}
    ${twine('M18 95Q42 109 68 116Q91 106 108 93')}
    ${twine('M24 134Q43 117 63 94Q74 79 87 69')}
    ${twine('M32 138Q49 117 67 98Q80 82 92 73')}
    ${stroke('M23 91Q45 107 68 113Q91 103 105 90','#b83d22',1.8)}
    ${stroke('M28 136Q47 116 65 96L90 71','#9e4924',1.45)}
    <g class="chBow">
      ${['#881a2d','#f43d2f','#ff9257'].map((c,i)=>stroke('M55 109C40 85 30 105 55 109C73 91 78 110 55 109C70 127 47 129 55 109C38 121 36 108 55 109Z',c,[6.7,4.4,1.4][i])).join('')}
      ${stroke('M52 116Q52 127 43 133M59 116Q66 121 67 131','#c2392e',3.5)}
      ${bead(43,134,2.75,'d','Gold')}${bead(67,131,2.8,'d','Gold')}
      ${bead(55,109,7,'d','Gold')}${bead(55,109,5.2,'d')}
    </g>
  </g>`;
  window.SonaOrnamentArt=Object.assign(window.SonaOrnamentArt||{},{lantern,duanwu});
})();


;/* Sona · ornament-moon */
// Sona · traditional pendants. All contours share a 120×240 viewBox.
// Rigid enamel parts and their movable joints are separate vector groups.
(()=>{
  'use strict';
  const many=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const place=(x,y,art,k=1,a=0)=>'<g transform="translate('+x+' '+y+') rotate('+a+') scale('+k+')">'+art+'</g>';
  const paint=c=>c[0]==='@'?'url(#'+c.slice(1)+')':c;
  const tag=(f,c,w,o)=>' fill="'+paint(f)+'"'+(c?' stroke="'+paint(c)+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"':'')+(o<1?' opacity="'+o+'"':'')+'/>';
  const p=(d,f,c,w=1,o=1)=>'<path d="'+d+'"'+tag(f,c,w,o);
  const l=(d,c,w=1,o=1)=>p(d,'none',c,w,o);
  const e=(x,y,w,h,f,c,t=1,o=1)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'"'+tag(f,c,t,o);
  const dot=(x,y,r,f,c,w,o)=>e(x,y,r,r,f,c,w,o);
  const stops=arr=>arr.map((s,i)=>'<stop offset="'+(i/(arr.length-1)).toFixed(3)+'" stop-color="'+s+'"/>').join('');
  const grad=(id,...colors)=>'<linearGradient id="'+id+'" x1="0" y1="0" x2=".73" y2="1">'+stops(colors)+'</linearGradient>';
  const cross=(id,...colors)=>'<linearGradient id="'+id+'" x1="0" y1=".1" x2="1" y2=".25">'+stops(colors)+'</linearGradient>';
  const cab=(id,...colors)=>'<radialGradient id="'+id+'" cx=".34" cy=".23" r=".84">'+stops(colors)+'</radialGradient>';
  const glow=(id,c)=>'<radialGradient id="'+id+'"><stop stop-color="'+c+'"/><stop offset=".39" stop-color="'+c+'" stop-opacity=".43"/><stop offset="1" stop-color="'+c+'" stop-opacity="0"/></radialGradient>';
  const wrap=(cls,art)=>'<g class="'+cls+'">'+art+'</g>';


  const gleam=p('M0-10Q1-1 7 0Q1 1 0 10Q-1 1-7 0Q-1-1 0-10Z','#fffbee');
  const defs=key=>grad(key+'Gold','#995620','#fff4bc','#f2c05a','#fff4c3','#bd702b','#ffe594','#935027')+
    cross(key+'Wire','#a25a2f','#fff3ad','#ebb961','#fff6cf','#be7837')+
    cab(key+'Pearl','#ffffff','#fff5de','#f2d3bd','#ab7d61','#eed6ad')+
    glow(key+'Glimmer','#fff1bd');
  function clasp(key,gem){
    const metal='@'+key+'Gold';
    return l('M60 11c-7 0-6 10 0 12c6-2 7-12 0-12Z',metal,2.1)+
      e(60,19.5,4.5,2.4,metal)+
      p('M60 17C69 24 70 30 60 35C50 30 51 24 60 17Z',gem,metal,2.4)+
      p('M58 23q-4 4-1 6l3-7Z','#fff',null,0,.76)+
      e(60,34,5,2.1,'@'+key+'Wire')+e(60,37,2.8,3,metal);
  }
  const moonGold='@omGold', wire='@omWire', silver='@oqSilver';
  const ray=p('M0-13Q1-2 9 0Q1 1 0 13Q-1 1-9 0Q-1-2 0-13Z','@omGold','#fff2c8',.8);
  const quartz=(colour,rim)=>p('M0-22L10-4L6 11L0 19L-6 11L-10-4Z',colour,rim,1.6)+
    p('M0-22L-3-4L0 19L-9-4Z','#fff',null,0,.44)+
    p('M0-22L4-4L0 19L-3-4Z','#fff',null,0,.21)+
    p('M10-4L6 10L0 19L4-4Z','#271386',null,0,.36)+
    l('M-9-4L-3-4L0-21M-3-4L4-4L0 18M4-4L9-4','#fff',.73,.71);
  // The maria lie under a thin veil of luminous mineral dust. Local depressions
  // shade toward the upper left with a sliver of light at the far rim.
  const sea='#c69755', ochre='#c88d45';
  const basins=[
    'M32 42Q50 36 57 50L60 54L56 57Q68 62 57 69Q61 75 49 78Q39 84 33 78Q27 84 29 88Q24 89 27 93L24 99L19 96Q18 112 10 112L14 70Z',
    'M68 55L73 59Q87 55 87 66L83 74Q94 76 94 84L87 91Q88 96 80 95L77 91Q67 95 64 88L67 81L63 78Q61 72 67 69Q63 65 68 55Z',
    'M86 91Q96 87 101 96L98 101L89 103Q85 99 86 91ZM68 99Q71 91 78 96Q85 98 82 104Q80 108 74 107Q67 106 68 99Z',
    'M30 96Q38 88 45 94Q50 98 46 104Q45 108 39 109L37 106Q34 112 29 110L25 105Z',
    'M49 40Q53 49 63 51Q72 54 77 50L77 41Z',
    'M92 70Q96 61 103 69Q108 75 102 78Q93 82 92 70Z',
    'M6 90Q18 91 15 106L21 103L20 109Q32 114 30 119Q26 123 23 131L12 129Z'
  ].map((d,i)=>p(d,i%2?ochre:sea,null,0,[.30,.33,.27,.24,.24,.37,.25][i])).join('');
  let seed=7118;
  const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
  const craters=many(134,()=>{
    const a=rnd()*Math.PI*2,d=Math.sqrt(rnd()),x=60+Math.cos(a)*d*51,y=92+Math.sin(a)*d*51;
    const r=.32+Math.pow(rnd(),3)*2.7,tilt=Math.sqrt(1-.87*d*d);
    return place(x.toFixed(2),y.toFixed(2),'<g transform="scale('+tilt.toFixed(2)+' 1)">'+
      dot(0,0,1,'#b17b44','#fffde6',.3,.16)+l('M-.54 .62Q.63 1.25 .92-.3','#fffdf3',.45,.6)+'</g>',
      r.toFixed(2),(a*57.296).toFixed(1));
  });
  const moon=[
   '<defs>',defs('om'),cab('omJade','#fbfff5','#a9efd6','#239b8c','#1f5962'),
   cab('omStone','#fff','#fffde4','#ffeead','#fbd07d','#eb9446'),
   glow('omFire','#ffffcf'),
   '<radialGradient id="omCorona"><stop offset=".64" stop-color="#ffeb84" stop-opacity=".93"/><stop offset="1" stop-color="#ffce67" stop-opacity="0"/></radialGradient>',
   '<linearGradient id="omRibbon"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".68"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>',
   '<clipPath id="omWindow"><circle cx="60" cy="92" r="50.8"/></clipPath></defs>',
   '<g class="omHalo" opacity=".45">',dot(60,92,67,'@omCorona'),'</g>',
   clasp('om','@omJade'),
   dot(60,92,54,moonGold,'#ffe0a2',1),dot(60,92,51.7,'@omStone','#ac681c',1),
   '<g clip-path="url(#omWindow)">',basins,craters,
   place(48,120,many(26,i=>place(0,0,l('M0 0L0 '+(-7-rnd()*32).toFixed(2),'#fffef0',.3+rnd()*.86,.42),1,i*13.8+rnd()*6))),
   dot(48,120,11,'@omFire'),dot(48,120,2.9,'#b2854e','#fffde6',1.5,.6),
   dot(34,78,5.2,'@omFire'),dot(33,78,1.8,'#e9ce8d','#fffed9',1),
   '<g class="omShine">',p('M-16 36H21L-18 148H-55Z','@omRibbon'),'</g></g>',
   dot(60,92,50.9,'none','#fffbe5',1.15),
   wrap('chGlow',dot(27,51,10,'@omGlimmer')+place(27,51,gleam,.82)+place(103,123,gleam,.56)),
   wrap('chTail',l('M60 146V222',wire,1.5)+e(60,149,3.5,5,'none',moonGold,2)+
      dot(60,157,3.5,moonGold)+dot(60,164,4.4,'@omPearl',moonGold,1.5)+
      place(60,188,quartz('@omJade',moonGold),.91)+dot(60,209,2.4,moonGold)+place(60,220,ray,.58)+place(56,182,gleam,.51))
  ].join('');
  const star=gem=>dot(0,0,24,'@oqGlow')+p('M0-22L5-5L15 0L5 5L0 22L-5 5L-15 0L-5-5Z',gem,'#fff5df',1.85)+
    p('M0-21L0 0L-5-5ZM0 0L5 5L0 21ZM0 0L-5 5L-14 0ZM0 0L5-5L14 0Z','#fffffb',null,0,.76)+dot(0,0,3,'#fff');
  const moonlet='M46 43C-5 96 79 158 110 102A51 51 0 1 1 46 43Z';
  const qixi=[
    '<defs>',defs('oq'),cross('oqSilver','#a596bb','#ecfaff','#ffebc7','#fdfcff','#998bb8'),
    cab('oqAzure','#ffffff','#83e3ff','#4482ee','#47359f'),
    cab('oqLilac','#ffeaff','#ffc3fc','#ac63e7','#4531ab'),
    grad('oqDusk','#ccefff','#7396ef','#383eab','#6756cf','#ddc2ff','#fff1cb'),
    glow('oqGlow','#efe6ff'),'</defs>',
    clasp('oq','@oqLilac'),
    l('M60 36Q28 38 14 68M60 36Q100 33 110 80L110 102',silver,1.4),
    l('M55 37L55 61M93 46L93 66',silver,1.2),
    dot(55,51,2.6,'@oqPearl',silver,1),dot(93,55,3.2,'@oqAzure',silver,1),
    p(moonlet,'@oqDusk',silver,2.85),
    l('M26 63Q-1 112 51 138M56 139Q77 143 91 129','#dfedff',1.34,.93),
    l('M32 88Q38 125 81 125','#ffe1a6',1.22,.72),
    many(23,()=>{let a=rnd()*2.5+1.1,r=(26+14*rnd());let x=60+Math.cos(a)*r,y=92+Math.sin(a)*r;return x<29||y>125?dot(x,y,.4+rnd(),'#ffffed'):''}),
    wrap('chGlow',place(23,91,gleam,.92)+place(42,123,gleam,.65)+place(74,133,gleam,.44)+place(110,101,gleam,.74)+place(34,57,gleam,.34)),
    '<g class="oqBridge" opacity="0">',l('M35 92Q74 65 109 91','#ffefb5',1.32),dot(74,77,28,'@oqGlow'),place(74,77,gleam,1.2),'</g>',
    wrap('oqBlue',place(55,77,star('@oqAzure'),1.04)),wrap('oqPink',place(93,77,star('@oqLilac'),.82)),
    wrap('chTail',l('M60 143V221M40 139V166M80 139V158',silver,1.48)+
       dot(40,150,2.2,'@oqPearl')+dot(80,148,2.1,'@oqPearl')+
       place(40,168,star('@oqLilac'),.42)+place(80,161,star('@oqAzure'),.37)+
       e(60,148,3.8,5,'none',silver,1.8)+dot(60,157,4.7,'@oqAzure',silver,1.6)+dot(60,165,2.7,'@oqPearl')+
       place(60,190,quartz('@oqLilac',silver))+place(57,183,gleam,.68)+dot(60,214,2.5,'@oqPearl')+place(60,223,gleam,.67))
  ].join('');
  window.SonaOrnamentArt=Object.assign(window.SonaOrnamentArt||{},{moon,qixi});
})();

;/* Sona · ornament-glass */
// Original relief pieces for the Sona preview, in one 120 x 240 local space.
// Each material has a unique fragment ID so transitions can overlap safely.
(() => {
  'use strict';
  const stops = colors => colors.split(' ').map((c,i,a) => {
    const [hex,alpha=1]=c.split('/');
    return `<stop offset="${i/(a.length-1)}" stop-color="#${hex}" stop-opacity="${alpha}"/>`;
  }).join('');
  function make(id) {
    let defs = '';
    const register=(type,key,attr,content)=>{
      const k='ogl-'+id+'-'+key;
      defs+='<'+type+' id="'+k+'" '+attr+'>'+content+'</'+type+'>';
      return 'url(#'+k+')';
    };
    const metal=(k,c,axis='x2="1" y2="0"')=> register('linearGradient',k,axis,stops(c));
    const radial=(k,c,x=.5,y=.5,r=.5)=> register('radialGradient',k,'cx="'+x+'" cy="'+y+'" r="'+r+'"',stops(c));
    const vertical=(k,c)=>metal(k,c,'x2="0" y2="1"');
    const gold=metal('brass','8a4416 ffc26a fff9c6 e89532 ffe99a ac5a1f 6b3019');
    const edge=metal('filigree','ffce6a fff9d6 c16d27 ffe583 a44521 ffe399','x1=".12" y1="0" x2=".92" y2="1"');
    const bead=radial('goldball','ffffe8 ffe188 f7af3b 984319 50251d',.30,.22,.8);
    const pearl=radial('pearl','ffffff fdf7fa e8dcdb c8a9c0 b2a497',.32,.25,.75);
    const ruby=radial('ruby','fff3dc ff7581 e81948 8f0834 530e29',.33,.16,.78);
    const shine=radial('shine','fffee9 fff9cb/.71 ffe99e/.25 ffecac/0');
    const n=(x,y,r,fill,extra='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'" '+extra+'/>';
    const glint=(x,y,s=1)=>`<g transform="translate(${x} ${y}) scale(${s})">${n(0,0,11,shine)}<path fill="#fffdeb" d="M0-9Q.8-1 7 0Q.8.8 0 9Q-.9 1-7 0Q-1-1 0-9Z"/></g>`;
    const drop=(x,y,s,gem=ruby)=>`<g transform="translate(${x} ${y}) scale(${s})">
      <path d="M0-13C-1-9-9-2-9 3A9 9 0 0 0 9 3C9-2 1-9 0-13Z" fill="${gem}" stroke="${edge}" stroke-width="2.2"/>
      <path d="M0-10L-6 2L-1 7L4 1Z" fill="#fff0eb" opacity=".18"/>
      <ellipse transform="rotate(26)" cx="-3.5" cy="2" rx="1.5" ry="3.3" fill="#fff5d7" opacity=".86"/>
    </g>`;
    const loop=(y,rx=4.7,ry=6)=>`<ellipse cx="60" cy="${y}" rx="${rx}" ry="${ry}" fill="none" stroke="${edge}" stroke-width="2.6"/>`;
    const top=loop(17)+n(60,23,3.8,bead);
    const art=body=>'<defs>'+defs+'</defs><g fill="none" stroke="none" stroke-linecap="round" stroke-linejoin="round">'+body+'</g>';
    if(id==='christmas'){
      const sky=radial('sky','ffffdc 7fcbd8 3883a7 154470 0d1c45',.68,.64,.68);
      const snow=vertical('snow','feffff d7f7ff 83cbdc 5692b1');
      const glass=radial('glass','e5ffff/0 e5ffff/0 5ba8c8/.03 6493ac/.10 c1f8ff/.54',.51,.49,.51);
      const glow=radial('light','fff3a2 ffca54/.6 ff8f23/.20 f27932/0');
      const satin=metal('silk','810b29 e42e3b ff6e51 d60d25 8e0e24','x2=".22" y2="1"');
      const dome=register('clipPath','dome','',n(60,114,49.4,'#fff'));
      const tree=(x,y,s,c='#08445b')=>`<g transform="translate(${x} ${y}) scale(${s})">
        <path fill="${c}" d="M-3 0V-5L-19-4L-10-16L-16-15L-8-27L-12-26L-5-38L-8-37L0-58L8-37L5-38L12-26L8-27L16-15L10-16L19-4L3-5V0Z"/>
        <path fill="#eefbff" d="M0-58L-8-39L-2-42L1-46L7-39L3-51ZM-6-37L-12-27L-2-32L0-36L10-28L6-35L1-39L-1-36ZM-8-25L-16-16L-4-20L0-24L12-18L6-26L2-25L-1-29L-5-25ZM-10-14L-18-5L-8-9L-3-13L0-12L3-17L10-11L17-6L9-15L3-20L-3-16Z"/>
      </g>`;
      const flakes=Array.from({length:42},(_,i)=>n(11+(i*37+i*i*6)%99,65+(i*53+i*i*2)%100,[.82,1.07,1.42,.58,.92,1.7,.76][i%7],'#fff','opacity="'+[.57,.95,.83,.75][i%4]+'"')).join('');
      const bow=`<path d="M58 46C45 45 40 27 28 32C21 35 19 55 27 59C38 65 48 50 58 51L59 45Z" fill="${satin}" stroke="#7e1822" stroke-width="1"/>
        <path fill="#821027" d="M57 48C29 34 22 47 28 54Q32 58 46 51Z"/>
        <path d="M58 46Q31 19 26 43Q31 33 47 44L58 49Z" fill="#ff5c4b"/>
        <path d="M27 38Q32 29 46 40M28 57Q32 62 54 49" stroke="#ffb36d" stroke-width="1.35"/>
        <path fill="${satin}" stroke="#9d1028" d="M57 48Q26 57 23 75L35 69L40 79Q40 61 60 55Z"/>
        <path stroke="#ffb86a" stroke-width="1.2" d="M26 72Q31 61 45 55"/>`;
      return art(`${top}
        <path d="M60 22V58" stroke="#bd6727" stroke-width="4.8"/><path d="M59 22V58" stroke="#ffe59d" stroke-width="2.5"/>
        <g class="chTail">
          ${loop(169)}${n(60,176,4,bead)}
          <g transform="translate(60 193)" fill="none" stroke="${edge}" stroke-width="2.45">
            ${Array.from({length:6},(_,i)=>'<path transform="rotate('+i*60+')" d="M0 0V-17M-4-12L0-8L4-12"/>').join('')}
          </g>
          ${n(60,193,4.6,ruby)}${n(60,211,3.2,bead)}${drop(60,222,.72)}
        </g>
        ${n(60,114,51.7,sky,'stroke="'+edge+'" stroke-width="2"')}
        <g clip-path="${dome}">
          ${n(77,87,19,shine)}
          <path d="M80 77A10 10 0 1 0 87 92A11 11 0 0 1 80 77Z" fill="#fff6c8"/>
          <path d="M0 124L30 96L48 117L65 101L74 110L90 95L121 134Z" fill="#85c5d3"/>
          <path d="M26 104L30 96L39 107L30 103L26 111ZM54 111L65 101L73 110L63 106ZM84 102L90 95L99 106L88 100Z" fill="#e1faff"/>
          ${tree(21,133,.64,'#226480')}${tree(97,135,.68,'#296787')}
          <path d="M3 127Q20 121 43 127T114 121V171H3Z" fill="#e3f9ff"/>
          ${tree(36,138,.97)}
          <g stroke="#7d2c20" stroke-width="1.2">
            <path d="M52 119L67 103L88 119V140H52Z" fill="#d66133"/>
            <path d="M72 114H93V137H72Z" fill="#9b342a"/>
            <path d="M83 100H89V117H83Z" fill="#ac4632"/>
            <path d="M48 120L65 102L83 103L98 120H79L65 107L53 121Z" fill="#562440"/>
          </g>
          <path d="M48 120L65 102Q72 100 84 103L97 118M65 103L80 119" stroke="#fff" stroke-width="5"/>
          <path d="M68 105L83 106L94 116H80Z" fill="#bedeea"/>
          <path d="M83 100H89" stroke="#fff" stroke-width="3"/>
          <path d="M59 139V121H69V139M76 132V123H83V132Z" fill="#fff1a5"/>
          ${n(64,118,2.5,'#fffbbb')}
          <path d="M64 122V132M59 127H69" stroke="#a24d27" stroke-width="1.3"/>
          ${tree(92,142,.48)}
          <path d="M1 133Q30 124 60 139Q85 133 115 127V172H1Z" fill="${snow}"/>
          <path d="M30 143Q60 146 95 135Q58 142 42 139Z" fill="#93d6e7"/>
          <path d="M65 139Q79 145 61 149Q44 153 58 160L65 162Q52 154 70 150Q85 145 65 139" fill="#fff"/>
          <g class="chGlow">${n(64,126,17,glow)}${n(79,127,11,glow)}${glint(50,93,.6)}</g>
          <g class="chFlurry">${flakes}<g transform="translate(0 -100)">${flakes}</g></g>
          ${n(60,114,49.6,glass)}
          <path d="M17 111A42 42 0 0 1 48 74Q25 98 24 111Z" fill="#e5fdff" opacity=".31"/>
          <path d="M101 124Q96 144 77 153" stroke="white" stroke-width="3.8" opacity=".65"/>
          <path d="M17 105Q21 87 37 79" stroke="white" stroke-width="3.8" opacity=".92"/>
          <path d="M20 131Q23 138 29 143" stroke="#fff" stroke-width="2.1" opacity=".75"/>
        </g>
        ${n(60,114,49.6,'none','stroke="#f9ffff" stroke-width="1.3" opacity=".85"')}
        <path d="M48 161Q60 166 72 161L70 166Q60 170 50 166Z" fill="${gold}"/>
        <path d="M43 68V57Q60 48 77 57V68Q72 71 67 66Q60 73 53 66Q47 71 43 68Z" stroke="#a6622e" fill="${gold}"/>
        <path d="M44 61Q60 55 76 61" stroke="#fff2ad" stroke-width="2"/>
        ${bow}<g transform="translate(120 0) scale(-1 1)">${bow}</g>
        ${n(60,48,9,bead)}${n(60,48,5.3,ruby)}${glint(57,45,.65)}
      `);
    }

    // A low, five-lobed jack-o'-lantern topped with a mulberry felt hat.
    const violet=metal('hat','392054 745199 382559 201531 70409b');
    const trim=metal('ribbon','ae312d ff8248 ffba3b f5601c 9b2439');
    const amber=radial('fire','ffffed ffffc2 ffe74a ff9c1d',.48,.59,.65);
    const flame=radial('flame','fff39c/.65 ffb327/.21 ff840e/0');
    const fruit=radial('fruit','ffda64 ff9c20 f36102 cc3308 761223',.39,.25,.79);
    const rind=radial('rind','ffcd51 ff7805 e84207 941e06 4c1225',.35,.3,.79);
    const inner=vertical('cut','431316 792200 c34a0d ffc636');
    const plum=radial('plum','fff6fb e0b3ff 9e5bf3 6733a2 321d4f',.33,.15,.82);
    const eyes='M27 105Q38 111 52 114Q49 125 37 121Q30 119 27 105ZM93 105Q82 111 68 114Q71 125 83 121Q90 119 93 105Z';
    const teeth='M60 117L55 126L65 126ZM24 125Q30 130 40 132L41 138L49 139L49 134Q64 136 76 132L77 137L84 135L84 130L96 124Q88 142 73 145L72 140L65 141L65 148Q40 152 24 125Z';
    const duo=a=>a+'<g transform="translate(120 0) scale(-1 1)">'+a+'</g>';
    return art(`
      ${top}<path stroke="#fcca77" stroke-width="2.4" d="M60 22V58"/>
      <g class="chTail">
        <path d="M60 142V202" stroke="#eaa54e" stroke-width="2"/>
        ${loop(169,4.1,6.5)}${n(60,179,4.2,bead)}${n(60,189,5.9,plum)}${n(60,196,3.1,bead)}
        ${drop(60,212,1.16,plum)}${glint(56,210,.54)}
      </g>
      <g class="chShade"><g transform="translate(0 14.4) scale(1 .82)">
        ${duo(`<path d="M49 86C-4 70-14 159 42 155L55 120Z" fill="${rind}" stroke="#853024" stroke-width=".72"/>
        <ellipse cx="43" cy="120" rx="25" ry="40" transform="rotate(9 43 120)" fill="${fruit}"/>
        <path d="M19 97Q7 108 11 129M35 90Q25 94 23 107" stroke="#ffdf86" stroke-width="2" opacity=".68"/>`)}
        <ellipse cx="60" cy="120" rx="22" ry="43" fill="${fruit}"/>
        <path d="M43 104Q47 90 56 88M81 107Q77 92 69 89" stroke="#ffe78a" stroke-width="2.3" opacity=".78"/>
        <g class="chEyes"><path d="${eyes}" stroke="${inner}" stroke-width="4.8" fill="${amber}"/></g>
        <path d="${teeth}" stroke="${inner}" stroke-width="3.9" fill="${amber}"/>
        <ellipse class="chGlow" fill="${flame}" cx="60" cy="127" rx="52" ry="36"/>
        ${glint(37,115,.53)}${glint(87,135,.62)}
        </g>
        <g class="chHat">
         <g transform="rotate(-12 60 79)">
          <path fill="${violet}" stroke="#b589c6" stroke-width="1.4" d="M24 78Q43 32 65 30Q82 27 93 56Q76 43 73 53Q76 66 89 80Z"/>
          <path d="M35 56Q49 37 62 34L48 57Z" fill="#cf91f7" opacity=".28"/>
          <path fill="${trim}" stroke="${edge}" stroke-width="1.4" d="M31 63Q55 58 75 61L82 73L25 76Z"/>
          <path fill="#381636" stroke="${gold}" stroke-width="3" d="M47 61L60 60L62 73L47 74Z"/>
          <path stroke="${edge}" stroke-width="2.3" d="M60 67H55"/>
          <path d="M7 80C16 71 43 70 60 70Q93 69 105 80Q98 91 57 85Q15 88 7 80Z" fill="${violet}" stroke="${edge}" stroke-width="2.2"/>
          ${n(93,56,4.3,bead)}${glint(94,55,.72)}${glint(61,43,.67)}
         </g>
        </g>
      </g>`);
  }
  window.SonaOrnamentArt=Object.assign(window.SonaOrnamentArt||{},{
    christmas:make('christmas'),halloween:make('halloween')
  });
})();


;/* Sona · festival-charms */
'use strict';
// A pivoted cord, a second joint for tassels, and short, silent interactions.
window.SonaCharms=(()=>{
 const PI=Math.PI, tau=2*PI, sin=Math.sin, cos=Math.cos, abs=Math.abs;
 const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const meta={
   spring:['福字鞭炮','轻点鞭炮，拨动挂绳','#ffcb71'],
   duanwu:['五彩粽子香囊','轻点香囊，让龙舟跃起','#90f5c1'],
   lantern:['锦绣圆灯','轻点圆灯，放飞花灯','#ffb75a'],
   qixi:['星月相逢','轻点双星，唤起流星雨','#e5cdff'],
   moon:['鎏金满月','轻点满月，月光拂过秋叶','#fff2af'],
   christmas:['雪景水晶球','轻点圣诞球，雪橇腾空','#d6faff'],
   halloween:['南瓜巫师灯','点亮南瓜灯，唤醒小幽灵','#ffb15c']
 };
 const paths={
   spark:new Path2D('M0 -1Q.055 -.115 .83 0Q.055 .115 0 1Q-.055 .115 -.83 0Q-.055 -.115 0 -1'),
   leaf:new Path2D('M-1 .27Q-.75 -.55 1 -.32Q.66 .46 -1 .27'),
   petal:new Path2D('M0 .94Q-1.12 -.1 -.35 -.82L0 -.66L.35 -.82Q1.12 -.1 0 .94'),
   bat:new Path2D('M-1 -.41Q-.61 -.48 -.17 -.05L-.13 -.29L0 -.14L.13 -.29L.17 -.05Q.61 -.48 1 -.41Q.84 -.28 .87 .06Q.61 0 .48 .18Q.21 .12 0 .49Q-.21 .12 -.48 .18Q-.61 0 -.87 .06Q-.84 -.28 -1 -.41'),
   light:new Path2D('M-.7 -.72Q0 -1.09 .7 -.72L.45 .76Q0 .93 -.45 .76Z')
 };
 let owner=null;
 const air=()=>!audio.paused&&!audio.seeking;
 const glyph=(s,cls)=>s.node.querySelector('.'+cls);
 function emit(s,type,count=10){
   if(!s.visible||!s.opts.motion||document.hidden||s.opts.density===0)return;
   const stage=s.stage.getBoundingClientRect(),box=s.node.getBoundingClientRect();
   const seedX=box.left+box.width*.5-stage.x,seedY=box.top+box.height*(s.id==='spring'?.19:.441)-stage.top;
   const rng=Math.random,scale=clamp(s.node.offsetWidth/84,.5,1.3);
   const pieces=Math.max(1,Math.ceil(count*(.36+s.opts.density*.94)));
   const palette={
      spring:['#fcb34e','#ffefae','#ed4332','#ffd38b'],duanwu:['#b4ffc4','#e7fabb','#75e3c4','#fff2be'],
      qixi:['#fff4e3','#a5dfff','#f7a7e1','#ddd3ff'],moon:['#fce7ac','#ffdb72','#fff8df'],
      christmas:['#fff','#d8faff','#b2ccff'],
      halloween:['#452643','#23183a','#190e32'],lantern:['#ffae3f','#ffefac','#fd7845']
   }[s.id];
   for(let i=0;i<pieces&&s.particles.length<72;i++){
     const u=i/Math.max(1,pieces-1);
     const q={type,age:-i*.018,life:.7+rng()*.58,x:seedX,y:seedY,theta:rng()*tau,
       rx:(24+rng()*55)*scale,ry:(26+rng()*72)*scale,spin:(rng()-.5)*7,
       size:(1.8+3*rng())*scale,color:palette[i%palette.length],side:rng()<.38?-1:1};
     if(type==='bat'||type==='light'){
       q.age=-.015-i*.147;q.life=type==='bat'?1.15+rng()*.41:1.75+rng()*.45;
       q.rx=stage.width*(.16+.64*u);q.ry=clamp(seedY-4,48,stage.height*.58);q.size=(type==='bat'?8:7)+rng()*5;
     }
     if(type==='leaf'||type==='petal')q.size*=1.52;
     if(type==='snow')q.life+=.55;
     s.particles.push(q);
   }
   if(!s.field){
     const layer=document.createElement('canvas');layer.className='chSparkField';layer.setAttribute('aria-hidden','true');
     s.stage.append(layer);s.field=layer;s.ctx=layer.getContext('2d');sizeCanvas(s);
   }
   wake(s);
 }
 function sizeCanvas(s){
   if(!s.field)return;
   const ratio=Math.min(1.8,devicePixelRatio||1),w=Math.ceil(s.stage.clientWidth*ratio),h=Math.ceil(s.stage.clientHeight*ratio);
   if(s.field.width!==w||s.field.height!==h){
     s.field.width=w;s.field.height=h;s.ctx.setTransform(ratio,0,0,ratio,0,0);
   }
 }
 function particles(s,dt){
   const g=s.ctx;if(!g)return;
   g.clearRect(0,0,s.field.width,s.field.height);
   for(let i=s.particles.length-1;i>=0;i--){
     const p=s.particles[i];p.age+=dt;
     if(p.age<0)continue;
     const u=p.age/p.life;
     if(u>=1){s.particles.splice(i,1);continue}
     const a=p.theta,kind=p.type;
     let x,y,rotation=0,sy=1,r=p.size;
     const k=1-(1-u)**2,alpha=clamp(u*9)*clamp((1-u)*2.6);
     if(kind==='bat'||kind==='light'){
       x=p.x+k*p.rx+sin(7*u+a)*8;
       y=p.y-u*p.ry-sin(PI*u)*11+sin(u*12+a)*4;
       rotation=sin(a+u*8)*.15;
       if(kind==='bat'){sy=.13+.96*abs(cos(u*21));rotation-=.16}
       r*=.3+sin(PI*u)**.7;
     }else if(kind==='snow'||kind==='leaf'||kind==='petal'){
       x=p.x+cos(a)*p.rx*k+sin(a+u*6)*u*20;
       y=p.y-(.48+.48*sin(a))*p.ry*4*u*(1-u)+u**2*p.ry;
       rotation=a+p.spin*u;sy=kind==='snow'?1:.4+.6*abs(cos(a+6*u));
     }else{
       x=p.x+cos(a)*p.rx*k+u*19;
       y=p.y+sin(a)*p.ry*k+30*u;
       rotation=p.spin*u;r*=1-u*.38;
     }
     g.save();g.globalAlpha=alpha*clamp(s.opts.opacity*1.15);g.translate(x,y);g.rotate(rotation);g.scale(r,r*sy);
     g.fillStyle=p.color;
     if(kind==='light'){
       g.shadowColor='#ff9b3d';g.shadowBlur=10;g.fill(paths.light);
       g.fillStyle='#fff7ad';g.beginPath();g.ellipse(0,.64,.38,.16,0,0,tau);g.fill();
       g.fillStyle='#fffacf';g.beginPath();g.ellipse(0,.36,.14,.31,0,0,tau);g.fill();
     }else if(kind==='snow'){
       if(i%3===0)g.fill(paths.spark);
       else{g.beginPath();g.arc(0,0,.49,0,tau);g.fill()}
     }else if(kind==='star'){
       g.fill(paths.spark);g.globalAlpha*=.13;g.beginPath();g.arc(0,0,1.42,0,tau);g.fill();
     }else g.fill(paths[kind]);
     g.restore();
   }
   if(!s.particles.length){s.field.remove();s.field=s.ctx=null}
 }
 function animate(s,cls,frames,duration,delay=0){
   const el=glyph(s,cls);
   if(!el)return;
   const a=el.animate(frames,{duration,delay,easing:'cubic-bezier(.35,0,.22,1)'});
   s.clips.add(a);
   a.onfinish=a.oncancel=()=>s.clips.delete(a);
 }
 function activate(s){
   if(!s.opts.interactive||!s.opts.motion||s!==owner||document.hidden)return;
   const now=performance.now();
   if(now-s.fired<(s.id==='spring'?2150:680))return;
   s.fired=now;window.SonaRight?.burst(s.id);s.pulse=1;s.v+=s.id==='spring'?-.29:-.5;s.tailV+=.73;
   for(const a of s.clips)a.cancel();
   switch(s.id){
     case 'spring':
       window.SonaCrackers.ignite();break;
     case 'lantern':
       animate(s,'chRosette',[{transform:'rotate(0deg)'},{transform:'rotate(65deg)',offset:.7},{transform:'rotate(60deg)'}],870);
       emit(s,'light',5);break;
     case 'duanwu':
       animate(s,'chBow',['scale(1)','scale(1.16)','scale(.95)','scale(1)'].map(transform=>({transform})),640);
       window.SonaBoat?.leap();emit(s,'leaf',11);break;
     case 'moon':
       animate(s,'omShine',[{transform:'translateX(0)'},{transform:'translateX(155px)'}],1260);
       animate(s,'omHalo',[{opacity:.45},{opacity:1,offset:.35},{opacity:.45}],1470);
       emit(s,'leaf',12);break;
     case 'qixi':
       for(const [c,x,y] of [['oqBlue',12,0],['oqPink',-12,0]]){
         const to='translate('+x+'px,'+y+'px) scale(.68)';
         animate(s,c,[{transform:'translate(0,0)'},{transform:to,offset:.32},{transform:to,offset:.58},{transform:'translate(0,0)'}],1460);
       }
       animate(s,'oqBridge',[{opacity:0},{opacity:1,offset:.34},{opacity:1,offset:.55},{opacity:0}],1350);
       emit(s,'star',17);break;
     case 'christmas':
       window.SonaBoat?.leap();s.whirl=1;emit(s,'snow',24);break;
     case 'halloween':
       window.SonaBoat?.leap();
       animate(s,'chEyes',[1,.06,1,1,.06,1].map(v=>({transform:'scaleY('+v+')'})),790);
       animate(s,'chHat',[0,-8,5,-3,0].map(v=>({transform:'rotate('+v+'deg)'})),880);
       emit(s,'bat',6);break;
   }
   wake(s);
 }

 function update(s,t){
   s.raf=0;
   if(owner!==s||!s.visible||document.hidden||!s.opts.motion)return;
   const dt=s.last?clamp((t-s.last)/1000,.001,.05):1/60;
   s.last=t;
   const tempo=.55+.86*s.opts.speed;
   const playing=air(),touch=s.drag,live=playing&&s.opts.response>0;
   const bands=live?progressMeter.airBands:null;
   let bass=0;
   if(bands)for(let i=0;i<10;i++)bass+=bands[i]*bands[i];
   bass=Math.sqrt(bass*.1)*s.opts.response;
   s.low+=(bass-s.low)*(1-Math.exp(-dt*5));
   s.beat=Math.max(s.beat*Math.exp(-dt*6.5),clamp(3.6*(bass-s.low)));
   s.pulse*=Math.exp(-dt*2.6);
   s.whirl*=Math.exp(-dt*2.15);
   s.clock+=dt*tempo;
   const wave=(sin(s.clock*1.4)+.36*sin(s.clock*2.9+.58))*(playing?.025:.008);
   const breeze=wave+s.low*.056*sin(s.clock*3.38)+s.beat*.046*cos(s.clock*6.8);
   const aim=touch?touch.aim:breeze;
   const k=touch?32:(6.8+1.14*tempo);
   const steps=Math.ceil(dt*120),h=dt/steps;
   // Two damped pivots. Substeps bound the angular error on a slow frame.
   for(let i=0;i<steps;i++){
     const old=s.v;
     const force=k*k*sin(aim-s.angle)-(touch?54:3.2)*s.v;
     s.v+=force*h;
     s.angle+=s.v*h;
     if(s.angle>s.max){s.angle=s.max;if(s.v>0)s.v*=-.25}
     if(s.angle<-.59){s.angle=-.59;if(s.v<0)s.v*=-.25}
     s.tailV+=(-159*s.tail-4.35*s.tailV)*h-(s.v-old)*.46;
     s.tail=clamp(s.tail+s.tailV*h,-.44,.44);
   }
   s.stretch+=((touch?touch.stretch:0)-s.stretch)*(1-Math.exp(-dt*16));
   const bump=s.pulse*1.8+s.beat*1.6;
   s.node.style.transform='rotate('+s.angle.toFixed(5)+'rad) translateY('+(s.stretch-bump).toFixed(2)+'px)';
   for(const n of s.tails)n.style.transform='rotate('+s.tail.toFixed(4)+'rad)';
   if(s.lights.length){
     const glow=clamp(.48+sin(s.clock*2.36)*.10+s.low*.16+s.beat*.26+s.pulse*.82+(s.hover?.22:0));
     for(const n of s.lights)n.style.opacity=glow.toFixed(3);
   }
   if(s.snow){
     s.snowAt=(s.snowAt+dt*(15+7*tempo+130*s.whirl+abs(s.v)*19))%100;
     s.snow.style.transform='translateY('+s.snowAt.toFixed(2)+'px)';
   }
   if(s.units.length){
     const tilt=s.tail*.49+.1*sin(s.clock*1.8)*s.low;
     for(let i=0;i<s.units.length;i++){
       s.units[i].style.transform='rotate('+(tilt*(.72+i*.06)+.018*sin(3*s.clock-i*.52)).toFixed(4)+'rad)';
     }
   }
   particles(s,dt*tempo);
   wake(s);
 }
 function wake(s){
   if(!s.raf&&s===owner&&s.visible&&!document.hidden&&s.opts.motion)s.raf=requestAnimationFrame(t=>update(s,t));
 }
 function release(s){
   const p=s.drag;
   s.drag=null;s.node.classList.remove('isHeld');
   if(p && s.hit.hasPointerCapture(p.id))s.hit.releasePointerCapture(p.id);
   return p;
 }
 function stop(s){
   if(s.id==='spring')window.SonaCrackers?.stop();
   cancelAnimationFrame(s.raf);s.last=s.raf=0;
   release(s);
   for(const a of s.clips)a.cancel();
   s.clips.clear();
   s.field?.remove();s.ctx=s.field=null;s.particles.length=0;
   s.angle=s.tail=s.v=s.tailV=s.stretch=s.low=s.beat=s.pulse=s.whirl=0;s.hover=false;
   s.node.style.transform='';
   for(const n of [...s.tails,...s.units])n.style.transform='';
   for(const n of s.lights)n.style.opacity='';
 }
 function reset(s){
   if(owner!==s)return;
   if(!s.visible||document.hidden||!s.opts.motion)stop(s);else wake(s);
 }
 function bind(s){
   const {node,hit,stage,events}=s;
   const on=(e,type,fn)=>e.addEventListener(type,fn,{signal:events.signal});
   const resize=()=>{
     if(s!==owner)return;
     const distance=Math.max(node.clientHeight*.73,1);
     // Limit the return arc by the broadest part of the ornament or firecrackers.
     const span=node.clientWidth;
     const margin=s.id==='spring'?span*.135:span*.027;
     s.max=clamp((node.offsetLeft+margin-1)/(s.id==='spring'?distance:node.clientHeight*.55),.05,.35);
     sizeCanvas(s);
   };
   s.observer=new ResizeObserver(resize);s.observer.observe(stage);s.observer.observe(node);
   s.watcher=new IntersectionObserver(([e])=>{s.visible=e.isIntersecting;reset(s)});s.watcher.observe(node);
   on(document,'visibilitychange',()=>reset(s));
   on(window,'blur',()=>{release(s);s.hover=false});
   on(hit,'pointerenter',e=>{
     if(hit.disabled||s.drag||!s.opts.motion)return;
     s.hover=true;
     if(e.pointerType==='mouse'&&!e.buttons)s.v+=clamp(-e.movementX*.012,-.38,.38);
   });
   on(hit,'pointerleave',()=>{s.hover=false});
   on(hit,'pointerdown',e=>{
     if(e.button!==0||!e.isPrimary||hit.disabled||s.drag)return;
     e.preventDefault();e.stopPropagation();
     hit.setPointerCapture(e.pointerId);
     const box=node.getBoundingClientRect();
     s.drag={id:e.pointerId,x:e.clientX,y:e.clientY,base:s.angle,aim:s.angle,stretch:0,velocity:0,
       radius:Math.max(box.height*.38,e.clientY-box.top),t:e.timeStamp,moved:false};
     s.node.classList.add('isHeld');s.v=0;
   });
   on(hit,'pointermove',e=>{
     const d=s.drag;if(!d||e.pointerId!==d.id)return;
     const x=e.clientX-d.x,y=e.clientY-d.y;
     if(!d.moved&&Math.hypot(x,y)<4)return;
     d.moved=true;
     const next=clamp(d.base-Math.atan2(x,Math.max(30,d.radius+y)),-.53,s.max);
     const v=(next-d.aim)/clamp((e.timeStamp-d.t)/1000,.007,.07);
     d.velocity=clamp(.48*d.velocity+.52*v,-3,3);d.aim=next;d.t=e.timeStamp;
     d.stretch=clamp(y*.135,-3,7);
     if(s.snow)s.whirl=clamp(abs(d.velocity)*.42);
   });
   const up=e=>{
     if(!s.drag||e.pointerId!==s.drag.id)return;
     const d=release(s);
     if(e.type!=='pointerup')return;
     if(d.moved){
       const push=clamp(1-(e.timeStamp-d.t)/95);
       s.v=clamp((d.aim-s.angle)*10+d.velocity*push,-2.6,2.6);
       s.tailV-=s.v*.36;
       if(s.snow)s.whirl=.85;
     }else activate(s);
   };
   for(const evt of ['pointerup','pointercancel','lostpointercapture'])on(hit,evt,up);
   on(hit,'click',e=>{e.stopPropagation();if(e.detail===0)activate(s)});
   on(hit,'keydown',e=>{
     if(hit.disabled)return;
     if(e.code==='Space'||e.key==='Enter')e.stopPropagation();
     if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
       s.v+=e.key==='ArrowLeft'?.75:-.75;e.preventDefault();e.stopPropagation();
     }
   });
   resize();
 }
 function rig(stage,id){
   if(id==='spring')return stage.querySelector('#sonaCrackers');
   const n=document.createElement('div');n.className='chRig';n.dataset.season=id;
   const tone=meta[id][2],asset=window.SonaOrnamentArt?.[id];
   if(!asset)return null;
   n.innerHTML='<button type="button" class="chTouch"></button>'+
    '<svg viewBox="0 0 120 240" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">'+
    '<g class="chCord"><path d="M60-19V16" stroke="#66412d" stroke-width="3.4"/><path d="M59.5-18V15" stroke="'+tone+'" stroke-width="1.8"/><circle cx="60" cy="4" r="3" fill="'+tone+'"/></g>'+
    '<g class="chShade">'+asset+'</g></svg>';
   stage.prepend(n);
   return n;
 }
 function destroy(){
   const s=owner;if(!s)return;
   owner=null;stop(s);s.observer.disconnect();s.watcher.disconnect();s.events.abort();
   if(s.id==='spring')window.SonaCrackers.destroy();else s.node.remove();
 }
 function apply(id,opts){
   if(!Object.hasOwn(meta,id)||opts.decor===false||opts.charm===false){destroy();return;}
   const stage=document.getElementById('stage');
   if(owner&&owner.id!==id)destroy();
   if(id==='spring')window.SonaCrackers.apply(id,opts);
   if(!owner){
     const node=rig(stage,id);if(!node)return;
     const s=owner={id,stage,node,opts,events:new AbortController(),hit:node.querySelector('.chTouch,.sc-hit'),
        tails:node.querySelectorAll('.chTail'),lights:node.querySelectorAll('.chGlow'),
        snow:node.querySelector('.chFlurry'),units:node.querySelectorAll('.sc-unit'),
        hover:false,visible:false,drag:null,angle:-.045,v:.22,tail:0,tailV:0,max:.21,stretch:0,low:0,
        snowAt:0,pulse:0,whirl:0,beat:0,fired:-1e6,clock:0,last:0,raf:0,particles:[],clips:new Set()};
     s.hit.setAttribute('aria-label',meta[id][0]+' · '+meta[id][1]);
     bind(s);
     if(opts.motion&&!reduce.matches)node.animate([{opacity:0},{opacity:1}],{duration:240,easing:'ease-out'});
   }
   const s=owner;
   s.opts=opts;s.hit.disabled=!opts.interactive||!opts.motion;
   if(s.hit.disabled){
     release(s);s.hover=false;
     if(!s.opts.interactive){for(const a of s.clips)a.cancel();s.particles.length=0;s.pulse=0;s.whirl=0;}
   }
   reset(s);
 }
 return {apply,destroy,hint:id=>meta[id]?.[1]};
})();


;/* Sona · festival */
'use strict';
window.SonaFestival=(()=>{
 const cards=[
 ['spring','春节','岁岁平安','小年 · 除夕至初七','#6b1529','#eb7140','#500f20','#ffcf86'],
 ['duanwu','端午节','端阳听雨','五月初五','#206057','#60b39c','#0c4744','#fff6ab'],
 ['lantern','元宵节','灯火阑珊','正月十五','#302245','#bb5044','#3c1728','#ffc588'],
 ['qixi','七夕节','星河入梦','七月初七','#281f59','#8965bc','#231945','#f7cfef'],
 ['moon','中秋节','月满人间','八月十五','#151940','#4e6aa3','#142347','#ffedbe'],
 ['christmas','圣诞节','初雪','12 月 20–26 日','#163651','#498996','#0b333e','#ffeece'],
 ['halloween','万圣节','午夜幽灵','10 月 31 日','#271838','#915389','#1d1437','#ffb763']
 ];
 const byKey=new Map(cards.map(t=>[t[0],t]));
 const western=new Set(['christmas','halloween']);
 const defaults={mode:'manual',id:'halloween',cn:true,west:true,interactive:true,motion:true,decor:true,charm:true,charmScale:1.03,air:true,density:.77,speed:.50,response:1,opacity:.82,xiaonian:23};
 const cfg={...defaults,...prefs.festival};
 if(!byKey.has(cfg.id))cfg.id=defaults.id;
 if(!['manual','auto','off'].includes(cfg.mode))cfg.mode='auto';
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const glyph={
   tick:'M4 12l5 5L20 6',tune:'M4 6h9m4 0h3M4 12h3m4 0h9M4 18h9m4 0h3M17 6a2 2 0 1 1-4 0a2 2 0 1 1 4 0M11 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0M17 18a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
   next:'M9 5l7 7-7 7',back:'M15 5l-7 7 7 7',note:'M9 17V6l11-3v12M9 9l11-3M9 17q0 4-4 4c-5 0-3-6 4-5M20 15q0 4-4 4c-5 0-3-6 4-5',
   sparkle:'M12 2C12 9 10 11 3 12Q12 13 12 22Q13 13 21 12Q12 11 12 2M20 2v5M17.5 4.5h5'
 };
 const symbol=n=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+glyph[n]+'"/></svg>';
 const html=(node,s)=>{node.innerHTML=s;return node};
 const button=(name,cls,fn,ic='')=>{
  const b=btn('',fn,cls);
  if(ic)b.innerHTML=symbol(ic);
  if(name)b.append(make('span','',name));
  return b;
 };
 let category='all',id='',tileMap=new Map(),chosen,modeBox,grid,summary,lastScroll=0;
 let lastDecor='',lastSnow='',renderer='',glow=null;
 const currentDay=()=>new Date();
 const today=()=>SonaCalendar.active(currentDay(),cfg);
 const actual=()=>cfg.mode==='off'?'':cfg.mode==='auto'?today():cfg.id;
 const niceDate=t=>t[3];
 const saveOptions=()=>{prefs.festival={...cfg};storePrefs();};
 if(!prefs.festival)saveOptions();
 function paint() {
   id=actual();const art=byKey.get(id);
   const motion=cfg.motion&&!reduced.matches;
   const options={...cfg,motion};
   document.getElementById('stage').style.setProperty('--ch-scale',String(clamp(cfg.charmScale,.75,1.2)));
   const body=document.body;
   body.dataset.festival=id;
   const stateTag=document.getElementById('fsState');
   if(stateTag)stateTag.textContent=status();
   if(!glow){glow=make('div','fsGlow');glow.setAttribute('aria-hidden','true');$('#player').append(glow);}
   if(art){
     for(const [idx,key] of ['sky','air','ink','gold'].entries())body.style.setProperty('--fs-'+key,art[idx+4]);
   }
   const flag=id+'|'+cfg.air+'|'+motion+'|'+cfg.interactive+'|'+cfg.density+'|'+cfg.speed+'|'+cfg.opacity+'|'+cfg.response;
   if(renderer!==flag){window.SonaAir?.apply(cfg.air?id:'',options);window.SonaRight?.apply(cfg.air?id:'',options);renderer=flag;}
   const dec=id+'|'+cfg.decor+'|'+cfg.interactive+'|'+motion;
   if(lastDecor!==dec){window.SonaDecor?.apply(cfg.decor?id:'',options);lastDecor=dec;}
   const snow=dec+'|'+cfg.air+'|'+cfg.density+'|'+cfg.opacity;
   if(lastSnow!==snow){window.SonaSnow?.apply(cfg.air&&cfg.opacity&&cfg.density?id:'',options);lastSnow=snow;}
   for(const effect of [window.SonaBoat,window.SonaCharms])effect?.apply(cfg.decor?id:'',options);
   glow.style.opacity=art?'.58':'0';
   window.sonaRingLighting=(cfg.decor&&id==='christmas');
   sync();
 }
 function sync(){
   for(const [k,b] of tileMap){
     const ok=id===k;
     b.setAttribute('aria-pressed',String(ok));
     b.querySelector('small').textContent=niceDate(byKey.get(k));
   }
   for(const el of modeBox?.children||[])el.setAttribute('aria-pressed',String(cfg.mode===el.dataset.mode));
   if(!summary)return;
   const d=new Date(),badge=document.getElementById('fsToday');
   if(badge)badge.textContent=(d.getMonth()+1)+' 月 '+d.getDate()+' 日';
   const t=byKey.get(id);
   chosen.textContent=t?t[2]:(cfg.mode==='auto'?'今天没有节日':'原生界面');
   summary.textContent=(cfg.mode==='auto'?'今日 · ':'')+(t?t[1]+'  ·  '+niceDate(t):cfg.mode==='auto'?'使用原生界面':'所有节日效果已关闭');
   if(cfg.mode==='manual'&&cfg.interactive&&cfg.decor&&cfg.motion&&!reduced.matches){
     const hint=cfg.charm?window.SonaCharms?.hint(id):'';
     if(hint)summary.textContent=hint;
     else if(id==='duanwu')summary.textContent='轻点龙舟，左右拖动掌舵';
     else if(id==='christmas')summary.textContent='轻点雪橇，左右拖动驯鹿';
     else if(id==='halloween')summary.textContent='轻点小幽灵，左右拖动漂移';
   }
   if(grid && grid.isConnected)grid.dataset.selected=id;
 }
 function change(){
   paint();saveOptions();
 }
 function status(){
   if(cfg.mode==='off')return '原生';
   if(cfg.mode==='manual')return byKey.get(cfg.id)[1];
   return id?'自动 · '+byKey.get(id)[1]:'自动';
 }
 function entry(){
   const row=button('','setting festivalEntry',()=>{lastScroll=0;openPanel('festival')});
   row.id='festivalEntry';row.setAttribute('aria-controls','panel');
   const copy=make('div','fsIntro'),end=make('span','fsEnd'),tag=make('span','fsState',status());
   tag.id='fsState';
   copy.append(make('strong','','节日主题'),make('small','','七款节日挂件、背景动效与频谱互动'));
   end.append(tag,html(make('i'),symbol('next')));
   row.append(copy,end);pane.append(row);
 }
 function sky(){
   const row=make('div','fsShelf');
   const tabs=make('div','fsTabs');
   for(const [key,n] of [['all','全部'],['cn','传统节日'],['west','西方节日']]){
     const b=button(n,'',()=>{
       if(category===key)return;
       category=key;
       for(const c of tabs.children)c.setAttribute('aria-pressed',String(c===b));
       filter();pane.scrollTop=0;
     });
     b.setAttribute('aria-pressed',String(key===category));
     tabs.append(b);
   }
   const adjust=button('调节','fsTune',()=>{lastScroll=pane.scrollTop;openPanel('festivalTune')},'tune');
   row.append(tabs,adjust);
   pane.append(row);
   grid=make('div','fsGrid');tileMap.clear();
   for(const t of cards){
     const [key,name]=t;
     const b=button('','fsTile',()=>{
       cfg.mode='manual';cfg.id=key;
       change();
       if(cfg.motion&&!reduced.matches)b.animate([{transform:'scale(.976)'},{transform:'scale(1)'}],{duration:210,easing:'cubic-bezier(.2,.68,.28,1)'});
     });
     b.dataset.key=key;
     b.setAttribute('aria-label',name+' · '+t[2]);
     const img=html(make('div','fsPicture'),SonaPrint(t));
     const label=make('div','fsLabel');label.append(make('strong','',name),make('small','',niceDate(t)));
     b.append(img,label,html(make('i','fsTick'),symbol('tick')));
     tileMap.set(key,b);grid.append(b);
   }
   pane.append(grid);
   filter();
   const control=make('div','fsBar');
   const cap=make('div','fsCaption');chosen=make('strong');summary=make('small');cap.append(chosen,summary);
   modeBox=make('div','fsModes');
   for(const [key,n] of [['off','原生'],['manual','手动'],['auto','自动']]){
     const b=button(n,'',()=>{cfg.mode=key;change();});
     b.dataset.mode=key;modeBox.append(b);
   }
   control.append(cap,modeBox);panel.append(control);
   sync();
 }
 function filter(){
   for(const [key,b] of tileMap)b.hidden=category!=='all' && ((category==='west')!==western.has(key));
   if(grid&&cfg.motion&&!reduced.matches)grid.animate([{opacity:.38,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:180,easing:'ease-out'});
 }
 function options(){
   const stack=make('div','fsOptions');pane.append(stack);
   const addTitle=name=>stack.append(make('h3','',name));
   const row=(label,key)=>{
      const r=make('div','fsOption'),text=make('label','',label);text.htmlFor='fs-'+key;r.append(text);stack.append(r);return r;
   };
   function syncCharm(){
     const scale=document.getElementById('fs-charmScale');
     if(scale)scale.closest('.fsOption').hidden=!cfg.charm||!cfg.decor;
     const b=document.getElementById('fs-charm');
     if(b){b.disabled=!cfg.decor;b.setAttribute('aria-checked',String(cfg.charm&&cfg.decor));}
   }
   function adjust(key,label,low=0,high=100){
     const r=row(label,key),out=make('output'),scale=make('input');
     scale.id='fs-'+key;scale.type='range';scale.min=low;scale.max=high;scale.value=Math.round(cfg[key]*100);
     const set=()=>{out.textContent=scale.value+'%';scale.style.setProperty('--val',((scale.valueAsNumber-low)/(high-low)*100)+'%')};
     set();scale.oninput=()=>{cfg[key]=scale.valueAsNumber/100;set();paint()};scale.onchange=saveOptions;
     r.append(scale,out);
   }
   function toggleKey(key,name){
     const r=row(name,key);
     const b=button('','switch',()=>{cfg[key]=!cfg[key];b.setAttribute('aria-checked',String(cfg[key]));change();syncCharm();});
     b.setAttribute('aria-checked',String(cfg[key]));b.setAttribute('aria-label',name);b.id='fs-'+key;b.setAttribute('role','switch');r.append(b);
   }
   function pick(key,name,set){
     const r=row(name,key),input=make('select');input.id='fs-'+key;
     for(const [v,n] of set){const o=make('option','',n);o.value=v;o.selected=v===cfg[key];input.append(o)}
     input.onchange=()=>{cfg[key]=Number(input.value);change();syncCharm();};r.append(input);
   }
   addTitle('特效强度');
   adjust('density','密度');adjust('speed','速度');adjust('opacity','透明度');adjust('response','音乐响应');
   addTitle('播放画面');
   toggleKey('air','背景特效');toggleKey('decor','节日装饰');toggleKey('charm','悬挂饰品');adjust('charmScale','挂件大小',75,120);toggleKey('motion','动态效果');toggleKey('interactive','互动效果');
   syncCharm();addTitle('按日期切换');
   stack.append(make('small','fsHelp','选择「自动」后，Sona Music 会按电脑本地日期切换主题。节日结束后恢复原生界面。'));
   toggleKey('cn','中国传统节日');toggleKey('west','西方节日');
   pick('xiaonian','小年日期',[[23,'腊月廿三'],[24,'腊月廿四']]);
   stack.append(make('small','fsHelp','小年、除夕至正月初七共用春节主题。农历日期由系统在本机换算。'));
   stack.append(button('恢复节日主题默认设置','fsReset',()=>{Object.assign(cfg,defaults);change();openPanel('festivalTune')}));
 }
 function close(){
  if(panelName==='festival')lastScroll=pane.scrollTop;
  panel.querySelector('.fsBar')?.remove();tileMap.clear();summary=null;modeBox=null;grid=null;
 }
 function show(tune=false){
    $('#prefs').classList.add('selected');
    const back=$('#panelBack');back.setAttribute('aria-label',tune?'返回节日主题':'返回');
    $('#panel h2').textContent=tune?'氛围调节':'节日主题';
    if(tune){
      const done=button('完成','fsDone',()=>openPanel('festival'));actions.append(done);options();
    }else {
      const badge=make('span','fsBadge');
      badge.id='fsToday';actions.append(badge);
      sky();pane.scrollTop=lastScroll;
    }
 }
 let lastDate=currentDay().toDateString();
 const refresh=()=>{
   const next=currentDay().toDateString();
   if(next!==lastDate||(cfg.mode==='auto'&&actual()!==id)){lastDate=next;paint()}
 };
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 setInterval(refresh,30000);
 reduced.addEventListener('change',paint);
 paint();
 return {show,close,entry,paint,get active(){return id}};
})();
