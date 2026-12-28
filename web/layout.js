'use strict';

const splitter=$('#splitter');
const playerSlot=$('#playerSlot'), librarySlot=$('#librarySlot');
// The mini player is an explicit mode. Resizing it never opens the library.
const compactView={get matches(){return root.classList.contains('compact');}};
let modePlan=null, modeFrame=0, focusSearchAfterMode=false;
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
// Match the initial pane at 1090 x 738, even after a divider reset.
const defaultRatio=366/1090;
const savedSplit=Number(localStorage.getItem('sona.split') ?? defaultRatio);
let split=Number.isFinite(savedSplit) ? Math.max(0,Math.min(1,savedSplit)) : defaultRatio;
let lastSplit=Number(localStorage.getItem('sona.both')) || defaultRatio;
// Materialize missing defaults for the per-install preference mirror.
if(localStorage.getItem('sona.split')===null)localStorage.setItem('sona.split',String(split));
if(localStorage.getItem('sona.both')===null)localStorage.setItem('sona.both',String(lastSplit));
let moving=null, glideFrame=0, visibleWidth=-1;
let viewport=innerWidth, miniLayout=compactView.matches, following=false;
const slimPlayer=148, slimLibrary=188;
function limitSplit(fraction) {
  if(fraction<=0 || fraction>=1)return fraction<=0?0:1;
  return Math.max(slimPlayer/viewport,Math.min(1-slimLibrary/viewport,fraction));
}
// Use one shared CSS position at rest. During an outer resize the renderer
// can fit both panes and the divider in the same layout, with no JS writes.
const roundUnits=CSS.supports('width','round(nearest, 50%, 1px)');
function followWindow(){
  root.classList.remove('settlingSplit');
  librarySlot.style.removeProperty('--return-width');
  let edge=miniLayout||split===1?'100%':split===0?'0px':
    'clamp('+slimPlayer+'px, '+(split*100)+'%, calc(100% - '+slimLibrary+'px))';
  if(roundUnits)edge='round(nearest, '+edge+', 1px)';
  playerSlot.style.width=librarySlot.style.left=edge;
  splitter.style.left='clamp(5px, calc('+edge+' - 9px), calc(100% - 23px))';
  splitter.style.transform='none';
  visibleWidth=miniLayout?viewport:Math.round(limitSplit(split)*viewport);
  following=true;
}
function paintSplit(x) {
  const width=Math.round(Math.max(0,Math.min(viewport,x)));
  if(width===visibleWidth)return;
  if(following){following=false;splitter.style.left='0px';}
  visibleWidth=width;
  // Only the two slots need layout. Keep the hit area under the pointer.
  playerSlot.style.width=width+'px';
  librarySlot.style.left=width+'px';
  const left=Math.max(5,Math.min(width-9,viewport-23));
  splitter.style.transform='translate3d('+left+'px,0,0)';
}
const disc=$('#record');
// Keep the grooved texture at a fixed resolution, including on vertical drags.
// Older WebView runtimes use the observer fallback for CSS length division.
if(!CSS.supports('scale','calc(1px / 1px)')){
  new ResizeObserver(([entry])=>{
    const {width,height}=entry.contentRect;
    const p=modePlan?.shown ?? +compactView.matches;
    disc.style.scale=String(Math.min(height*(.82-.02*p),width*(.74-.04*p),520)/520);
    $('#orbit').style.scale=String(Math.min(height*(1-.02*p),width*(.86-.06*p),620)/540);
  }).observe($('#stage'));
}
function setMode(value){
  const mini=compactView.matches;
  const playerOnly=!mini && value===1;
  const libraryOnly=!mini && value===0;
  root.classList.toggle('playerFull',playerOnly);
  root.classList.toggle('libraryFull',libraryOnly);
  playerSlot.inert=libraryOnly;
  librarySlot.inert=mini||playerOnly;
  splitter.setAttribute('aria-valuenow',Math.round(100*value));
  splitter.dataset.tip=playerOnly||libraryOnly?'单击或向内拖动恢复分栏':'左右拖动调整宽度，拖至边缘收起，双击恢复默认分栏';
  splitter.setAttribute('aria-valuetext',playerOnly?'仅播放画面':libraryOnly?'仅音乐库':'左右分栏');
}
function changeSplit(value,animate=true,velocity=0) {
  cancelAnimationFrame(glideFrame);
  split=limitSplit(value);
  if(split>0 && split<1)lastSplit=split;
  localStorage.setItem('sona.split',String(split));
  localStorage.setItem('sona.both',String(lastSplit));backupPreferences();
  setMode(split);
  const from=visibleWidth;
  const to=compactView.matches?innerWidth:Math.round(split*innerWidth);
  if(!animate || Math.abs(from-to)<2 || reduceMotion.matches){followWindow();return;}
  // Restoring from player-only mode slides in one fully laid-out list.
  // Avoid reflowing every row and lyric on every frame of that reveal.
  if(from===viewport && to>0)librarySlot.style.setProperty('--return-width',(viewport-to)+'px');
  else librarySlot.style.removeProperty('--return-width');
  root.classList.add('settlingSplit');
  const distance=to-from;
  const duration=Math.min(265,122+Math.abs(distance)*.32);
  // Continue at the release velocity, then brake to zero. Clamping keeps
  // the interpolation monotone even on a very quick flick toward the edge.
  const entry=Math.max(0,Math.min(2,velocity*duration/distance));
  let last=performance.now(),elapsed=0,interval=1000/60;
  function settle(now){
    const dt=Math.max(0,now-last);
    elapsed+=Math.min(dt,Math.max(10,interval*1.35));
    if(dt>0 && dt<40)interval+=(dt-interval)*.25;
    last=now;
    const t=Math.min(1,elapsed/duration);
    const p=t*t*(3-2*t)+entry*t*(1-t)*(1-t);
    paintSplit(from+distance*p);
    if(t<1)glideFrame=requestAnimationFrame(settle);
    else {glideFrame=0;followWindow();}
  }
  glideFrame=requestAnimationFrame(settle);
}
function resizeLayout() {
  if(modePlan){syncModeLayout();return;}
  const width=innerWidth, mini=compactView.matches;
  if(following && viewport===width && mini===miniLayout)return;
  if(moving)finishSplit(null,true);
  const modeChanged=mini!==miniLayout;
  viewport=width;miniLayout=mini;
  if(modeChanged || !following){
    cancelAnimationFrame(glideFrame);glideFrame=0;
    setMode(limitSplit(split));
    followWindow();
  }else visibleWidth=mini?viewport:Math.round(limitSplit(split)*viewport);
}
// Drive the shell from the same display clock as the player. Interpolate
// the contents from the size actually delivered by WebView2, not a second timer.
const modePlayer=$('#player'),modeLibrary=$('#library');
// Bind layout to the current viewport once per transition. The browser can
// place the two panes and their controls without a second JS style pass.
function bindModeLayout(m){
  const dx=m.miniW-m.fullW,dy=m.miniH-m.fullH;
  if(Math.hypot(dx,dy)<=30 || !CSS.supports('opacity','calc(1px / 1px)'))return;
  const byWidth=Math.abs(dx)>=Math.abs(dy);
  const axis=byWidth?'100vw':'100vh',start=byWidth?m.fullW:m.fullH,delta=byWidth?dx:dy;
  const fraction='clamp(0, calc(('+axis+' - '+start+'px) / '+delta+'px), 1)';
  const edge='calc(100% - '+m.right+'px * (1 - '+fraction+'))';
  const fade='min(1, calc('+fraction+' * 1.24))';
  playerSlot.style.width=librarySlot.style.left=edge;
  modePlayer.style.setProperty('--mini',fraction);
  modeLibrary.style.opacity='calc(1 - '+fade+' * '+fade+' * (3 - 2 * '+fade+'))';
  m.bound=true;
}
function syncModeLayout(){
  const m=modePlan;
  if(!m || m.bound)return;
  const dx=m.miniW-m.fullW, dy=m.miniH-m.fullH;
  const d=dx*dx+dy*dy;
  const p=d>900?Math.max(0,Math.min(1,((innerWidth-m.fullW)*dx+(innerHeight-m.fullH)*dy)/d)):m.requested;
  if(m.shown===p && m.width===innerWidth)return;
  m.shown=p;m.width=innerWidth;
  visibleWidth=Math.max(0,Math.round(innerWidth-(1-p)*m.right));
  playerSlot.style.width=librarySlot.style.left=visibleWidth+'px';
  modePlayer.style.setProperty('--mini',String(p));
  const fade=Math.min(1,p*1.24);
  modeLibrary.style.opacity=String(1-fade*fade*(3-2*fade));
}
function startModeTransition(data){
  cancelAnimationFrame(modeFrame);
  if(moving)finishSplit(null,true);
  cancelAnimationFrame(glideFrame);glideFrame=0;
  clearMove();hideMenu();
  if(!data.mini && miniReading)setMiniReading(false);
  const p0=data.start/100000, end=data.mini?1:0;
  const normalLeft=split===1?data.fullW:split===0?0:
    Math.max(slimPlayer,Math.min(data.fullW-slimLibrary,split*data.fullW));
  modePlan={...data,requested:p0,shown:-1,right:Math.round(data.fullW-normalLeft)};
  following=false;
  root.classList.remove('settlingSplit');
  root.classList.add('changingMode');
  root.classList.toggle('compact',data.mini);
  root.classList.toggle('playerFull',split===1);
  root.classList.toggle('libraryFull',split===0);
  playerSlot.inert=false;librarySlot.inert=true;
  librarySlot.style.setProperty('--shelf',modePlan.right+'px');
  librarySlot.style.setProperty('--shelf-h',data.fullH+'px');
  librarySlot.style.setProperty('--shelf-w',data.fullW+'px');
  setIcon($('#compact'),data.mini?'expand':'mini',data.mini?'返回音乐库':'迷你模式');
  bindModeLayout(modePlan);
  syncModeLayout();
  const distance=Math.hypot(data.fullW-data.miniW,data.fullH-data.miniH);
  const modeSpeed=16/9;
  const duration=reduceMotion.matches?0:.95*Math.min(560,390+distance*.1)*Math.sqrt(Math.abs(end-p0))/modeSpeed;
  let last,elapsed=0,cadence=1000/60;
  function tick(now){
    if(!modePlan || modePlan.token!==data.token)return;
    // Don't turn an old first frame or a long main-thread stall into a
    // single large jump. Adapt the time budget to the display's cadence.
    if(last!==undefined){
      const step=Math.max(0,now-last);
      elapsed+=Math.min(step,Math.max(13,1.55*cadence));
      if(step>0 && step<45)cadence+=.22*(step-cadence);
    }
    last=now;
    const t=duration>0?Math.min(1,elapsed/duration):1;
    // Gentle asymmetric smoothstep. Keep both ends at zero velocity,
    // spreading peak travel over more frames while retaining the soft stop.
    const k=t*t*(3-2*t+2.12*(1-t)*(1-t));
    modePlan.requested=p0+(end-p0)*k;
    const value=t===1?end*100000:Math.max(1,Math.min(99999,Math.round(modePlan.requested*100000)));
    if(distance<=30)syncModeLayout();
    if(t>0 && value!==modePlan.sent){
      modePlan.sent=value;
      send('modeFrame:'+data.token+':'+value);
    }
    if(t<1)modeFrame=requestAnimationFrame(tick);
  }
  if(duration && !document.hidden)modeFrame=requestAnimationFrame(tick);
  else send('modeFrame:'+data.token+':'+end*100000);
}
function finishModeTransition(data){
  if(modePlan && modePlan.token!==data.token)return;
  cancelAnimationFrame(modeFrame);modeFrame=0;modePlan=null;
  root.classList.toggle('compact',data.value);
  root.classList.remove('changingMode');
  modePlayer.style.removeProperty('--mini');
  modeLibrary.style.removeProperty('opacity');
  for(const prop of ['--shelf','--shelf-h','--shelf-w'])librarySlot.style.removeProperty(prop);
  following=false;
  resizeLayout();
  setIcon($('#compact'),data.value?'expand':'mini',data.value?'返回音乐库':'迷你模式');
  finishLyricsMode(data.value);
  if(!data.value && focusSearchAfterMode){search.focus();search.select();}
  focusSearchAfterMode=false;
}

function restoreSplit(){
  if(split!==0 && split!==1)return false;
  changeSplit(lastSplit);return true;
}
function revealLibrary(){
  if(split===1)restoreSplit();
}
function finishSplit(event,cancelled=false){
  if(!moving || (event && event.pointerId!==moving.id))return;
  const drag=moving;
  moving=null;
  root.classList.remove('draggingSplit');
  if(splitter.hasPointerCapture(drag.id))splitter.releasePointerCapture(drag.id);
  if(cancelled){changeSplit(split);return;}
  if(!drag.moved){if(!restoreSplit())changeSplit(split);return;}
  const x=event.clientX-drag.offset;
  const speed=event.timeStamp-drag.time<70 ? drag.speed : 0;
  if(x<slimPlayer)changeSplit(0,true,speed);
  else if(viewport-x<slimLibrary)changeSplit(1,true,speed);
  else changeSplit(x/viewport,false);
}
splitter.onpointerdown=e=>{
  if(modePlan || moving || e.button!==0 || !e.isPrimary)return;
  cancelAnimationFrame(glideFrame);
  splitter.setPointerCapture(e.pointerId);
  moving={id:e.pointerId,start:e.clientX,offset:e.clientX-visibleWidth,moved:false,
    time:e.timeStamp,lastX:e.clientX,speed:0};
  root.classList.remove('settlingSplit');
  root.classList.add('draggingSplit');
};
splitter.onpointermove=e=>{
  if(!moving || moving.id!==e.pointerId)return;
  if(!moving.moved && Math.abs(e.clientX-moving.start)<3)return;
  if(!moving.moved){
    moving.moved=true;
    if(split===0 || split===1)setMode(.5);
  }
  // Browser pointermove events already track display refresh. Scheduling
  // the write in another frame makes the divider trail fast reversals.
  const dt=Math.max(1,e.timeStamp-moving.time);
  const speed=(e.clientX-moving.lastX)/dt;
  moving.speed=dt>60?speed:.45*moving.speed+.55*speed;
  moving.time=e.timeStamp;
  moving.lastX=e.clientX;
  paintSplit(e.clientX-moving.offset);
};
splitter.onpointerup=e=>finishSplit(e);
splitter.onpointercancel=splitter.onlostpointercapture=e=>finishSplit(e,true);
window.addEventListener('blur',()=>finishSplit(null,true));
splitter.ondblclick=()=>changeSplit(defaultRatio);
splitter.onkeydown=e=>{
  const delta=e.shiftKey ? 0.1 : 0.04;
  const pos=visibleWidth/innerWidth;
  const keys={Home:0,End:1,Enter:defaultRatio,ArrowLeft:pos-delta,ArrowRight:pos+delta};
  if(!(e.key in keys))return;
  e.preventDefault();e.stopPropagation();
  let next=keys[e.key];
  if(e.key==='ArrowRight')next=pos===0?lastSplit:(1-next)*viewport<slimLibrary?1:next;
  if(e.key==='ArrowLeft')next=pos===1?lastSplit:next*viewport<slimPlayer?0:next;
  changeSplit(next);
};
all('.restore').forEach(el=>el.onclick=restoreSplit);
$('#listPlay').onclick=toggle;
$('#listPrev').onclick=()=>step(-1);
$('#listNext').onclick=()=>step(1);
window.addEventListener('resize',resizeLayout);
resizeLayout();

// Only blank space starts a move. Keep clicks, wheel scrolling, the list
// scrollbar, and drags on playback/volume/EQ controls inside the web view.
let pendingMove=null, skipMoveClick=false, gestureId=0;
function canMoveWindow(e){
  const node=e.target;
  if(!node.closest('#library,#player') ||
      node.closest('button,input,select,textarea,label,a,dialog,#menu,#faceMenu,#timeline,#volumeControl.open,.playlistCard,#record,#orbit,.thumb,.info strong,.info small,.length,.equal,[contenteditable]'))return false;
  if(e.pointerType==='touch' && node.closest('#miniLyrics'))return false;
  if(node.matches('#list,#pane') && node.scrollHeight>node.clientHeight &&
      e.clientX>=node.getBoundingClientRect().left+node.clientLeft+node.clientWidth-2)return false;
  return true;
}
function clearMove(){
  const m=pendingMove;
  pendingMove=null;
  if(m?.node.hasPointerCapture(m.id))m.node.releasePointerCapture(m.id);
}
function notifyWindow(m,action,x,y){
  send([action,m.token,m.hit,Math.round(x),Math.round(y)].join(':'));
}
document.addEventListener('pointerdown',e=>{
  if(!e.isPrimary || e.button!==0)return;
  skipMoveClick=false;
  clearMove();
  const edge=Number(e.target.dataset.edge);
  if(modePlan || e.pointerType!=='mouse' || (!edge && !canMoveWindow(e)))return;
  const m=pendingMove={node:e.target,id:e.pointerId,x:e.clientX,y:e.clientY,
    token:++gestureId,hit:edge||2,started:!!edge};
  e.target.setPointerCapture(e.pointerId);
  if(edge)notifyWindow(m,'drag',m.x,m.y);
},true);
document.addEventListener('pointermove',e=>{
  const m=pendingMove;
  if(!m || m.started || m.id!==e.pointerId || !(e.buttons&1))return;
  if(Math.max(Math.abs(e.clientX-m.x),Math.abs(e.clientY-m.y))<3)return;
  m.started=skipMoveClick=true;
  notifyWindow(m,'drag',m.x,m.y);
},true);
document.addEventListener('pointerup',e=>{
  const m=pendingMove;
  if(!m || m.id!==e.pointerId)return;
  const dx=e.clientX-m.x,dy=e.clientY-m.y;
  if(Math.max(Math.abs(dx),Math.abs(dy))>=(m.hit===2?3:1)){
    // A fast flick can finish before the host receives the first move.
    // The host consumes only one of the two messages per gesture.
    skipMoveClick=true;
    notifyWindow(m,'drop',dx,dy);
  }
  clearMove();
},true);
for(const type of ['pointercancel','lostpointercapture']){
  document.addEventListener(type,e=>{if(pendingMove?.id===e.pointerId)clearMove();},true);
}
window.addEventListener('blur',clearMove);
document.addEventListener('click',e=>{
  if(skipMoveClick && e.detail>0){
    skipMoveClick=false;
    e.preventDefault();e.stopImmediatePropagation();
  }
},true);
document.addEventListener('dblclick',e=>{
  if(e.button===0 && e.target.closest('#brandbar,.toolbar') && canMoveWindow(e) && !compactView.matches){
    send('max');
  }
});
function animatePage(node,direction=1){
  if(reduceMotion.matches)return;
  node.getAnimations().forEach(a=>a.cancel());
  node.animate([
    {opacity:.34, transform:'translateX('+(direction<0?-12:12)+'px)'},
    {opacity:1, transform:'none'}
  ],{duration:225,easing:'cubic-bezier(.22,.75,.18,1)'});
}
function animateTrack(){
  if(reduceMotion.matches)return;
  const credit=$('.credit');
  credit.getAnimations().forEach(a=>a.cancel());
  credit.animate([{opacity:.5,transform:'translateY(5px)'},{opacity:1,transform:'none'}],
    {duration:240,easing:'ease-out'});
}

// Use the media clock for playback. A drag previews its own time until release.
const played=$('#played'), thumb=$('#thumb'), elapsed=$('#elapsed'), durationLabel=$('#duration'), hover=$('#hoverTime');
let clock=null, buffering=false;
function stopClock(){
  if(!clock)return;
  clock.fill.cancel();
  clock.dot.cancel();
  clock=null;
}
function startClock(){
  buffering=false;
  progress();
}
// Let the compositor interpolate the fill and thumb together. The native
// range and text are updated by media events, not re-laid out every frame.
function paintTime(seconds,total){
  const ratio=total?Math.max(0,Math.min(1,seconds/total)):0;
  const running=!seeking && !audio.paused && !audio.seeking && !buffering && total>seconds && !document.hidden;
  if(clock && (!running || total!==clock.total || audio.playbackRate!==clock.rate ||
      Math.abs(seconds-clock.start-clock.fill.currentTime/1000*clock.rate)>.09))stopClock();
  if(!clock){
    const fill='scaleX('+ratio+')', dot='translateX('+ratio*100+'%)';
    played.style.transform=fill;
    thumb.style.transform=dot;
    if(running){
      const rate=audio.playbackRate;
      const duration=(total-seconds)*1000/rate;
      clock={start:seconds,total,rate,
        fill:played.animate([{transform:fill},{transform:'scaleX(1)'}],{duration,fill:'forwards'}),
        dot:thumb.animate([{transform:dot},{transform:'translateX(100%)'}],{duration,fill:'forwards'})};
    }
  }
  const label=fmt(seconds);
  if(elapsed.textContent!==label)elapsed.textContent=label;
  const end=fmt(total);
  if(durationLabel.textContent!==end)durationLabel.textContent=end;
  const description=label+' / '+end;
  if(seek.getAttribute('aria-valuetext')!==description)seek.setAttribute('aria-valuetext',description);
}
function progress(){
  const total=length();
  if(!seeking){
    if(Number(seek.max)!==total)seek.max=String(total || 1);
    seek.value=String(audio.currentTime);
  }
  paintTime(seeking?seek.valueAsNumber:audio.currentTime,total);
  syncLine();
}
audio.addEventListener('waiting',()=>{buffering=true;progress();});
audio.addEventListener('seeking',progress);
document.addEventListener('visibilitychange',progress);
function previewAt(fraction){
  const ratio=Math.max(0,Math.min(1,fraction));
  const label=fmt(ratio*length());
  if(hover.textContent!==label)hover.textContent=label;
  // Use tabular digit widths to fit even long minute counts without
  // measuring the DOM on each pointer move.
  const inset='max(31px, 16px + '+(label.length/2)+'ch)';
  hover.style.left='clamp('+inset+', '+ratio*100+'%, 100% - '+inset+' - var(--cue-clearance, 0px))';
  hover.hidden=false;
}
function cancelScrub(){
  seeking=false;hover.hidden=true;
  $('#timeline').classList.remove('scrubbing');
  progress();
  progressMeter.sync();
}
seek.oninput=()=>{
  seeking=true;
  $('#timeline').classList.add('scrubbing');
  previewAt(seek.valueAsNumber/(length()||1));
  progress();
};
seek.onchange=()=>{
  if(length())audio.currentTime=Math.min(length(),seek.valueAsNumber);
  cancelScrub();save();
};
seek.onpointermove=e=>{
  const rect=seek.getBoundingClientRect();
  previewAt(seeking?seek.valueAsNumber/(length()||1):(e.clientX-rect.left-6)/(rect.width-12));
};
seek.onpointerleave=()=>{if(!seeking)hover.hidden=true;};
seek.onpointercancel=seek.onblur=cancelScrub;
seek.onpointerup=()=>requestAnimationFrame(()=>{if(seeking)cancelScrub();});
seek.onkeydown=e=>{
  if(e.key!=='ArrowLeft' && e.key!=='ArrowRight')return;
  e.preventDefault();e.stopPropagation();
  if(length())audio.currentTime=Math.max(0,Math.min(length(),audio.currentTime+(e.key==='ArrowLeft'?-5:5)));
  progress();save();
};
audio.addEventListener('emptied',cancelScrub);
audio.addEventListener('seeked',progress);
// Native WebView titles cannot match the current artwork. Use one overlay
// outside the two clipped panes. No layout work on ordinary pointer moves.
(()=>{
  const tip=$('#tip');
  // Suppress redundant bubbles here, not at the label or action source.
  // Native controls, screen readers, playback notices and the queue still
  // use their original descriptions and event handlers.
  const quietControls=[
    '[data-window]', '#clear', '#prefs', '#theme', '#sort', '#compact',
    '#miniHome', '#words', '#miniTranslate', '#mute', '#equalizer',
    '.transport button:not(#loop)', '#listControls button', '#love',
    '.track button[aria-pressed]', '.track .more:not(.trash)', '#queueBack',
    '#newPlaylist', '.playlistCard button', '#playlistBack', '#playlistArt',
    '#manageList', '#panelBack'
  ].join(',');
  const clipped=node=>node.scrollWidth>node.clientWidth+1 || node.scrollHeight>node.clientHeight+1;
  let anchor=null,delay=0;
  function dismiss(){
    clearTimeout(delay);anchor=null;
    tip.classList.remove('shown');
    tip.setAttribute('aria-hidden','true');
    observer.disconnect();
  }
  function present(){
    const node=anchor;
    if(!node?.isConnected || !node.matches(':hover') || !node.dataset.tip ||
      document.hidden || root.matches('.draggingSplit,.changingMode,.settlingSplit') ||
      $('#dialog').open || seeking){dismiss();return;}
    const b=node.getBoundingClientRect();
    if(!b.width || !b.height){dismiss();return;}
    if(node.matches(quietControls) ||
       (node.matches('#title,#artist') && !clipped(node)) ||
       (node.matches('.info,.playlistHeading') && !Array.from(node.children).some(clipped))){
      dismiss();return;
    }
    tip.textContent=node.dataset.tip;
    const w=tip.offsetWidth,h=tip.offsetHeight;
    const edge=9,limit=(n,hi)=>Math.max(edge,Math.min(n,hi-edge));
    const above=b.top-h-9,below=b.bottom+9;
    let x=b.left+(b.width-w)/2,y=below;
    if(node.id==='splitter'){
      x=b.right+7;if(x+w>innerWidth-edge)x=b.left-w-7;
      y=innerHeight/2-h/2;
    }else if(node.id==='record'){
      y=b.top+b.height*.70;
    }else if(below+h>innerHeight-edge || (node.closest('#deck') && above>edge)){
      y=above;
    }
    tip.style.left=Math.round(limit(x,innerWidth-w))+'px';
    tip.style.top=Math.round(limit(y,innerHeight-h))+'px';
    tip.setAttribute('aria-hidden','false');
    tip.classList.add('shown');
    observer.observe(node,{attributes:true,attributeFilter:['data-tip']});
  }
  const observer=new MutationObserver(present);
  document.addEventListener('pointerover',e=>{
    if(e.buttons || e.pointerType==='touch')return;
    const node=e.target.closest('[data-tip]');
    if(node===anchor)return;
    dismiss();
    if(!node || node.matches(quietControls))return;
    anchor=node;delay=setTimeout(present,430);
  },true);
  document.addEventListener('pointerout',e=>{
    if(anchor && !anchor.contains(e.relatedTarget instanceof Node?e.relatedTarget:null))dismiss();
  },true);
  for(const event of ['pointerdown','pointercancel','scroll','keydown','contextmenu','visibilitychange'])
    document.addEventListener(event,dismiss,true);
  window.addEventListener('blur',dismiss);
  window.addEventListener('resize',dismiss);
})();

// Record scrubbing uses relative angle. A full turn spans one track. Keep
// the automatic spin paused and add the hand rotation in a separate layer.
const grooves=disc.querySelector('.grooves'),cueArc=$('#cueArc');
let turn=null,handRotation=0,ringRotation=0;
function rotateSurface(t,angle){
  if(t.ring){
    ringCover.style.rotate=angle+'rad';
    $('#ringBars').style.rotate=angle+'rad';
  }else grooves.style.rotate=angle+'rad';
}

function paintTurn(){
  const t=turn;
  if(!t?.holding)return;
  t.frame=0;
  rotateSurface(t,t.base+t.angle);
  seek.valueAsNumber=t.preview;
  t.cue.setAttribute('stroke-dashoffset',String(1-t.preview/t.total));
  paintTime(t.preview,t.total);
  syncLine();
}
function holdTurn(t){
  t.resume=!audio.paused || needle.landing;
  if(needle.landing)needle.reset();
  t.preview=Math.min(t.total,audio.currentTime);
  t.holding=true;
  seeking=true;
  t.hub.classList.add('held');
  audio.pause();
  stopClock();
  seek.max=String(t.total);
  progressMeter.sync();
  paintTurn();
}
function moveTurn(e){
  const t=turn;
  if(!t || t.id!==e.pointerId)return;
  const x=e.clientX-t.cx,y=e.clientY-t.cy;
  if(!t.moved){
    if(Math.hypot(e.clientX-t.x,e.clientY-t.y)<5)return;
    t.moved=true;
    if(!t.total)return;
    if(!t.holding)holdTurn(t);
  }
  if(!t.holding)return;
  // Crossing the spindle has no reliable direction. Pick up the angle
  // again on the other side instead of jumping through half the song.
  const radius=Math.hypot(x,y);
  if(radius<t.dead){t.last=null;return;}
  const angle=Math.atan2(y,x);
  if(t.last!==null){
    let d=angle-t.last;
    if(d>Math.PI)d-=Math.PI*2;
    if(d< -Math.PI)d+=Math.PI*2;
    // A fast stroke may cross the dead zone between two input samples.
    // Ignore that chord rather than interpreting it as a half revolution.
    if(Math.abs(d)>Math.PI/2){
      const chord=Math.hypot(x-t.px,y-t.py);
      if(Math.abs(t.px*y-t.py*x)<t.dead*chord)d=0;
    }
    t.angle+=d;
    t.preview=Math.min(t.total,Math.max(0,t.preview+d*t.total/(2*Math.PI)));
    if(!t.frame)t.frame=requestAnimationFrame(paintTurn);
  }
  t.last=angle;t.px=x;t.py=y;
}
function endTurn(commit,resume=true){
  const t=turn;
  if(!t)return;
  turn=null;
  if(t.frame)cancelAnimationFrame(t.frame);
  if(t.hub.hasPointerCapture(t.id))t.hub.releasePointerCapture(t.id);
  if(t.holding){
    t.hub.classList.remove('held');
    if(commit && t.moved && current?.id===t.song){
      const result=(t.base+t.angle)%(Math.PI*2);
      if(t.ring)ringRotation=result;else handRotation=result;
      // Seeking to the exact end then calling play() would restart at zero.
      audio.currentTime=Math.min(t.preview,Math.max(0,t.total-(t.resume ? .04 : 0)));
    }
    rotateSurface(t,t.ring?ringRotation:handRotation);
    cancelScrub();
    if(commit && t.moved)save();
    if(resume && t.resume && current?.id===t.song && audio.paused)play();
  }else if(commit && !t.moved && t.center && current?.id===t.song)showSongLyrics();
}
function bindTurn(hub,ring){
hub.addEventListener('pointerdown',e=>{
  if(e.button!==0 || !e.isPrimary || turn || seeking || !current || hub.inert || modePlan || needle.held || e.target.closest('#tonearm'))return;
  e.preventDefault();
  const box=hub.getBoundingClientRect(),cx=box.left+box.width/2,cy=box.top+box.height/2;
  const x=e.clientX-cx,y=e.clientY-cy,dead=Math.max(7,box.width*.045);
  const center=!!e.target.closest('#labelHit,#ringArt');
  const total=length();
  if(!center && !total)return;
  hub.setPointerCapture(e.pointerId);
  turn={id:e.pointerId,song:current.id,cx,cy,x:e.clientX,y:e.clientY,center,dead,total,hub,ring,
    cue:ring?$('#ringCue'):cueArc,frame:0,angle:0,base:ring?ringRotation:handRotation,
    px:x,py:y,last:Math.hypot(x,y)<dead?null:Math.atan2(y,x)};
  if(!center)holdTurn(turn);
});
hub.addEventListener('pointermove',e=>{
  if(!turn || e.pointerId!==turn.id)return;
  const points=e.getCoalescedEvents?.();
  if(points?.length)for(const p of points)moveTurn(p);
  else moveTurn(e);
});
hub.addEventListener('pointerup',e=>{
  if(turn?.id!==e.pointerId)return;
  moveTurn(e);endTurn(true);
});
for(const name of ['pointercancel','lostpointercapture'])
  hub.addEventListener(name,e=>{if(turn?.id===e.pointerId && turn.hub===hub)endTurn(false);});
}
bindTurn(disc,false);bindTurn($('#orbit'),true);
window.addEventListener('blur',()=>endTurn(false));
window.addEventListener('resize',()=>endTurn(false));
audio.addEventListener('play',()=>{if(turn?.holding && !audio.paused)endTurn(false,false);});
audio.addEventListener('error',()=>endTurn(false,false));


// The artwork, grip and cue share the SVG's 520-unit coordinate space.
// All input (including shortcuts) waits for the needle to reach the groove.
const needle=(()=>{
  const arm=$('#tonearm'), sweep=$('#armSweep'), marker=$('#landingGuide');
  const rest=-6, deg=180/Math.PI;
  let hand=null, parked=false, landing=false, flight=null, revision=0;
  const rotate=a=>'rotate('+a+'deg)';
  function groove(){
    return 20+11*(length()?clamp(audio.currentTime/length(),0,1):0);
  }
  function angle(){
    const m=new DOMMatrixReadOnly(getComputedStyle(sweep).transform);
    return Math.atan2(m.b,m.a)*deg;
  }
  function stopAt(value){
    flight?.cancel();flight=null;
    sweep.classList.remove('following');
    sweep.style.transform=rotate(value);
  }
  async function swingTo(value){
    const start=angle();
    stopAt(value);
    if(reduceMotion.matches || document.hidden || !root.classList.contains('vinyl') ||
        root.classList.contains('spectrum') || Math.abs(start-value)<.08)return;
    const duration=clamp(88+Math.abs(start-value)*3.4,105,245);
    const motion=flight=sweep.animate([{transform:rotate(start)},{transform:rotate(value)}],
      {duration,easing:'cubic-bezier(.25,.75,.28,1)'});
    // A minimized WebView can suspend its animation timeline.
    let timer;
    try{
      await Promise.race([motion.finished,new Promise(done=>{timer=setTimeout(done,duration+55);})]);
    }catch{}finally{
      clearTimeout(timer);
      if(flight===motion){flight=null;motion.cancel();}
    }
  }
  function release(){
    if(!hand)return;
    const id=hand.id;
    cancelAnimationFrame(hand.frame);hand=null;disc.classList.remove('movingArm');
    if(arm.hasPointerCapture(id))arm.releasePointerCapture(id);
  }
  function reset(){
    revision++;landing=parked=false;
    release();swingTo(rest);
  }
  async function engage(prepare){
    const token=++revision;
    landing=true;parked=false;
    try{
      await prepare();
      if(token!==revision)return false;
      await swingTo(groove());
      if(token!==revision)return false;
      // Metadata or a seek may have finished during the approach.
      stopAt(groove());
      return true;
    }finally{if(token===revision)landing=false;}
  }
  function follow(){
    if(!audio.paused && !hand && !parked && !landing){
      sweep.classList.add('following');
      sweep.style.transform=rotate(groove());
    }
  }
  for(const event of ['timeupdate','seeked','play','playing','loadedmetadata'])audio.addEventListener(event,follow);
  audio.addEventListener('pause',()=>{
    if(audio.paused && !parked && !hand && !landing)swingTo(rest);
  });
  function pivot(){
    const r=disc.getBoundingClientRect(), scale=r.width/520;
    const cx=r.left+r.width/2, cy=r.top-84*scale;
    // Keep the top corner of the headshell clear of the lyrics button.
    const clearance=$('#words').getBoundingClientRect().bottom+5-cy;
    const bound=deg*(Math.asin(clamp(clearance/(Math.hypot(249,115)*scale),-1,1))-Math.atan2(115,249));
    return {cx,cy,limit:clamp(bound,-27,-8),dead:Math.max(7,scale*22)};
  }
  function raise(){
    revision++;landing=false;parked=true;
    audio.pause();swingTo(Math.max(-17,pivot().limit));
  }
  function move(e){
    const h=hand;
    if(!h || e.pointerId!==h.id)return;
    if(!h.moved && Math.hypot(e.clientX-h.x,e.clientY-h.y)<3.5)return;
    h.moved=true;
    const dx=e.clientX-h.cx,dy=e.clientY-h.cy;
    if(Math.hypot(dx,dy)<h.dead){h.last=null;return;}
    const theta=Math.atan2(dy,dx);
    if(h.last!==null){
      const d=theta-h.last;
      // Integrate only the legal arc. Reversing direction works at once
      // after overshooting a stop, even if the pointer crossed +/- pi.
      h.angle=clamp(h.angle+deg*Math.atan2(Math.sin(d),Math.cos(d)),h.limit,h.target);
    }
    h.last=theta;
    if(!h.frame)h.frame=requestAnimationFrame(()=>{
      h.frame=0;
      if(hand===h)sweep.style.transform=rotate(h.angle);
    });
  }
  function finish(accept){
    if(!hand)return;
    const h=hand;
    release();
    if(!accept){
      stopAt(h.initial);parked=h.parked;
      if(h.running && h.song===current?.id)play();
      else if(!parked)swingTo(rest);
      return;
    }
    stopAt(h.angle);
    if(!h.moved){if(h.running)raise();else play();return;}
    // A small magnetic zone makes it easy to land on a moving groove.
    if(h.target-h.angle<=2.3)play();
    else parked=true;
  }
  arm.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0 || !current || hand || turn || seeking || modePlan || disc.inert)return;
    e.preventDefault();e.stopPropagation();
    const p=pivot(),dx=e.clientX-p.cx,dy=e.clientY-p.cy;
    const initial=angle();
    hand={...p,id:e.pointerId,x:e.clientX,y:e.clientY,angle:initial,initial,parked,
      target:groove(),song:current.id,running:!audio.paused || landing,
      last:Math.hypot(dx,dy)<p.dead?null:Math.atan2(dy,dx),frame:0,moved:false};
    revision++;landing=false;parked=true;
    arm.setPointerCapture(e.pointerId);
    marker.style.transform=rotate(hand.target);
    disc.classList.add('movingArm');
    stopAt(initial);audio.pause();
  });
  arm.addEventListener('pointermove',e=>{
    if(!hand || e.pointerId!==hand.id)return;
    const samples=e.getCoalescedEvents?.();
    if(samples?.length)for(const sample of samples)move(sample);
    else move(e);
  });
  arm.addEventListener('pointerup',e=>{
    if(e.pointerId!==hand?.id)return;
    e.stopPropagation();move(e);finish(true);
  });
  for(const type of ['pointercancel','lostpointercapture'])
    arm.addEventListener(type,e=>{if(hand?.id===e.pointerId)finish(false);});
  for(const type of ['blur','resize'])window.addEventListener(type,()=>finish(false));
  arm.addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.code==='Space'){
      e.preventDefault();e.stopPropagation();
      if(!e.repeat && !hand){if(!audio.paused || landing)raise();else play();}
    }
  });
  return {engage,reset,cancel:()=>finish(false),get held(){return !!hand;},get landing(){return landing;}};
})();