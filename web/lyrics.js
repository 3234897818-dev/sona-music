'use strict';
// The existing player remains the only clock. Animation frames only paint it.
let lyricFrame=0,scrollFrame=0,resizeFrame=0,lyricResize=null;
let indexedLines=null,lyricTimeline=[];
function indexLines(){
  if(indexedLines!==lyrics){
    lyricTimeline=[];
    lyrics.forEach((line,i)=>{if(line.start!==null)lyricTimeline.push(i);});
    indexedLines=lyrics;
  }
  return lyricTimeline;
}
function stopLyricMotion(){
  cancelAnimationFrame(lyricFrame);cancelAnimationFrame(scrollFrame);cancelAnimationFrame(resizeFrame);
  lyricFrame=scrollFrame=resizeFrame=0;
  if(lyricResize)lyricResize.disconnect();
  lyricResize=null;
}
function lyricClock(){
  if(lyricFrame || !lyricsVisible() || audio.paused || document.hidden || !indexLines().length)return;
  function paint(){
    lyricFrame=0;
    if(!lyricsVisible() || audio.paused || document.hidden)return;
    syncLine();lyricFrame=requestAnimationFrame(paint);
  }
  lyricFrame=requestAnimationFrame(paint);
}
audio.addEventListener('playing',lyricClock);
document.addEventListener('visibilitychange',lyricClock);
function releaseLyricScroll(host){
  cancelAnimationFrame(scrollFrame);scrollFrame=0;
  host.classList.add('browsing');
}
function prepareLyricMotion(host,timed){
  stopLyricMotion();clearTimeout(panelTimer);scrollHold=0;priorLine=-1;
  if(!timed)return;
  lyricResize=new ResizeObserver(()=>{
    cancelAnimationFrame(resizeFrame);
    resizeFrame=requestAnimationFrame(()=>recenterLyrics(true));
  });
  lyricResize.observe(host);
  lyricClock();
}
function focusLyric(node,immediate){
  if(!node || !node.isConnected || Date.now()<scrollHold)return;
  const host=node.parentElement;
  const center=miniReading?Math.min(node.offsetHeight*.5,host.clientHeight*.36):Math.min(42,node.offsetHeight*.5);
  const target=clamp(node.offsetTop+center-host.clientHeight*(miniReading ? .48 : .42),0,Math.max(0,host.scrollHeight-host.clientHeight));
  const from=host.scrollTop,delta=target-from;
  cancelAnimationFrame(scrollFrame);scrollFrame=0;
  if(immediate || reduceMotion.matches || Math.abs(delta)<2){host.scrollTop=target;return;}
  const begin=performance.now(),duration=clamp(312+Math.abs(delta)*.5,325,490);
  function step(now){
    const p=clamp((now-begin)/duration,0,1);
    const t=1-Math.pow(1-p,4)*(1+2.6*p);
    host.scrollTop=from+delta*t;
    scrollFrame=p<1?requestAnimationFrame(step):0;
  }
  scrollFrame=requestAnimationFrame(step);
}
function recenterLyrics(immediate){
  if(lyricsVisible())focusLyric(lineNodes[priorLine],immediate);
}
function setLyricFocus(index,previous,force){
  // Touch only a small neighborhood on each change, including after a seek.
  for(const k of new Set([previous,index])){
    for(let i=Math.max(0,k-3);i<=k+3;i++){
      const node=lineNodes[i];if(!node)continue;
      const gap=Math.abs(i-index);
      node.classList.toggle('near',gap===1);
      node.classList.toggle('mid',gap===2);
    }
  }
  focusLyric(lineNodes[index],force || previous<0 || Math.abs(index-previous)>2);
}
function mergeTranslations(rows,extra){
  if(!extra || !rows.length)return;
  const translated=parseLines(extra);
  if(!translated.length)return;
  // A plain text companion is safe to pair by index only with equal line counts.
  const visible=rows.filter(row=>row.body.trim());
  if(translated[0].start===null){
    if(visible.length===translated.length)visible.forEach((row,i)=>{
      if(!row.translation && row.body!==translated[i].body)row.translation=translated[i].body;
    });
    return;
  }
  let next=0;
  for(const row of visible){
    if(row.start===null || row.translation)continue;
    while(next<translated.length && translated[next].start<row.start-.28)next++;
    let best=next;
    if(best+1<translated.length && Math.abs(translated[best+1].start-row.start)<Math.abs(translated[best].start-row.start))best++;
    const line=translated[best];
    if(line && Math.abs(line.start-row.start)<=.28){
      if(line.body && line.body!==row.body)row.translation=line.body;
      next=best+1;
    }
  }
}
function translationHint(){
  if(current && lyrics.length && !lyrics.some(x=>x.translation))return prefs.autoZh?'正在尝试本机英译中':'暂无译文 · 在音乐资料中开启本机英译中';
  return prefs.translate?'隐藏中文译文':'显示中文译文';
}
function updateTranslationControls(){
  for(const button of [$('#translateLyrics'),$('#miniTranslate')]){
    if(!button)continue;
    button.setAttribute('aria-checked',String(prefs.translate));
    button.dataset.tip=translationHint();
  }
}
function translationSwitch(){
  const b=btn('',()=>applyOption('translate',!prefs.translate),'translationToggle');
  b.id='translateLyrics';
  b.dataset.option='translate';
  b.setAttribute('role','switch');
  b.setAttribute('aria-label','中文翻译');
  b.setAttribute('aria-checked',String(prefs.translate));
  b.dataset.tip=translationHint();
  b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+
    '<path d="M2.5 5h12M8.5 2.5V5M12.5 5c-1.4 5.4-5 9.2-10 11.5M5.2 8.1a18 18 0 0 0 6.3 6.1M12.5 21l4.6-11.5L21.7 21M14 17.4h6.2"/></svg>';
  return b;
}
// Toggle only the second line, keeping the reading position fixed.
function changeTranslation(){
  syncMiniHeader();
  if(lyricsVisible()){
    const host=(miniReading?miniSheet:pane).querySelector('.lines');
    if(host && lineNodes.length){
      const reading=Date.now()<scrollHold || priorLine<0;
      const bounds=host.getBoundingClientRect();
      const visible=[];
      for(const row of lineNodes){
        const r=row.getBoundingClientRect();
        if(r.bottom>bounds.top && r.top<bounds.bottom)visible.push([row,r.top]);
      }
      const anchor=reading?visible[0]?.[0]:lineNodes[priorLine];
      const anchorY=anchor?.offsetTop;
      cancelAnimationFrame(scrollFrame);scrollFrame=0;
      for(let i=0;i<lineNodes.length;i++){
        const line=lineNodes[i],tr=line.querySelector('small');
        if(!prefs.translate)tr?.remove();
        else if(!tr && lyrics[i]?.translation)line.append(make('small','',lyrics[i].translation));
      }
      if(anchor)host.scrollTop+=anchor.offsetTop-anchorY;
      if(!reduceMotion.matches){
        for(const [line,oldY] of visible){
          line.getAnimations().filter(a=>a.id==='translationShift').forEach(a=>a.cancel());
          const dy=oldY-line.getBoundingClientRect().top;
          if(Math.abs(dy)>.5)line.animate([{translate:'0 '+dy+'px'},{translate:'0 0'}],
             {duration:210,easing:'cubic-bezier(.18,.74,.2,1)',id:'translationShift'});
          const caption=line.querySelector('small');
          if(caption)caption.animate([{opacity:0},{opacity:1}],{duration:155,easing:'ease-out'});
        }
      }
    }
  }
  if(prefs.translate && lyricsVisible() && lyrics.length && !lyrics.some(x=>x.translation))notice(translationHint());
  updateTranslationControls();
}
function lyricSettings(){
  setting('translate','显示本地译文','支持双语 LRC，或将同名 .zh.lrc 译文放在歌曲旁边。');
}
