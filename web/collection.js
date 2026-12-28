'use strict';
// Playback follows its source until the user edits the queue independently.
// A filtered drag permutes the matching slots only, leaving all others in place.
iconPaths.trash='M3.5 6.5h17M9 6.5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2.5M5.5 7l1 12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2l1-12M10 10v7m4-7v7';
const viewKey=()=>tab==='custom'?'custom:'+selectedList:tab;
const sourceNameFor=key=>({all:'全部音乐',history:'最近播放',likes:'我喜欢',queue:'播放队列'}[key] ||
    prefs.lists.find(p=>'custom:'+p.id===key)?.name || '播放队列');
const rowEase='cubic-bezier(.2,.78,.2,1)';
function weave(base,visible){
  const inBase=new Set(base), ids=visible.filter(id=>inBase.has(id)), moving=new Set(ids);
  let index=0;
  return base.map(id=>moving.has(id)?ids[index++]:id);
}
function setQueueIds(ids){
  // Removing the current item leaves the audio playing. Keep a cursor at
  // the gap, so Next still selects its successor, including in shuffle.
  const active=current?.id, index=order.indexOf(active);
  const keep=new Set(ids), before=index<0?nextGap:index;
  nextGap=order.slice(0,before).filter(id=>keep.has(id)).length;
  queue=ids;
  if(!shuffle)order=queue.slice();
  else {
    const prior=new Set(order);
    order=order.filter(id=>keep.has(id)).concat(ids.filter(id=>!prior.has(id)));
  }
}
function syncSource(key){
  if(queueSource!==key || key==='queue' || key==='history')return;
  const ids=key.startsWith('custom:')?
    (prefs.lists.find(p=>'custom:'+p.id===key)?.songs || []).filter(id=>byId.has(id)):
    sorted(key).map(t=>t.id);
  if(partialQueue){
    const subset=new Set(queue);
    setQueueIds(ids.filter(id=>subset.has(id)));
  }else setQueueIds(ids);
}
function playlistFor(key){
  return key.startsWith('custom:')?prefs.lists.find(item=>'custom:'+item.id===key):null;
}
// Both lists edit the source being viewed. Keep filtered-out tracks in place.
function applyRowOrder(key,base,visible){
  if(key==='queue'){
    order=weave(order,visible);
    if(!shuffle)queue=order.slice();
    queueSource='queue';partialQueue=false;
  }else{
    const item=playlistFor(key);
    if(item){
      item.songs=weave(item.songs,visible);storePrefs();
      if(viewKey()===key)refreshPlaylistHeading();
    }else if(key==='history')recent=weave(recent,visible);
    else if(key==='all' || key==='likes')manualOrder[key]=weave(base,visible);
    else return;
    if(key===queueSource){
      queue=weave(queue,visible);
      if(!shuffle)order=queue.slice();
    }
  }
  save();
}
function commitOrder(from,to){
  const base=sorted().map(t=>t.id);
  rows.splice(to,0,rows.splice(from,1)[0]);
  applyRowOrder(viewKey(),base,rows.map(t=>t.id));
}

// Removal is a collection edit only. No filesystem operations or host
// commands are issued. Keep an independent way to reverse library removals.
function restoreTracks(){
  const box=make('div','pickSongs'), selected=new Set();
  for(const id of removed){
    const t=byId.get(id);
    const row=make('label','optionRow'), input=make('input');input.type='checkbox';
    input.onchange=()=>input.checked?selected.add(id):selected.delete(id);
    row.append(input,make('span','',t?t.title+' · '+t.artist:'暂未连接的本地歌曲'));box.append(row);
  }
  promptBox('已移除的歌曲',box,'恢复所选',()=>{
    if(!selected.size)return;
    for(const id of selected)removed.delete(id);
    syncSource('all');switchTab('all');save();notice('已恢复 '+selected.size+' 首歌曲');
  });
}
let armedRow=null;
function disarm(){
  if(!armedRow)return;
  const button=armedRow.querySelector('.trash');
  armedRow.classList.remove('armed');
  if(armedRow.matches('.peekSong'))button?.remove();
  else if(button){button.classList.remove('trash');setIcon(button,'dots','歌曲选项 · 添加到歌单');}
  armedRow=null;
}
function armRemoval(e){
  e.preventDefault();
  const row=e.target.closest('.track,.peekSong'), previous=armedRow;
  disarm();
  if(!row || row===previous || heldRow || row.parentElement.classList.contains('removing'))return;
  const mini=row.matches('.peekSong');
  armedRow=row;row.classList.add('armed');
  const button=mini?make('button'):row.querySelector('.more');
  if(mini){button.type='button';row.insertBefore(button,row.lastElementChild);}
  button.classList.add('trash');
  setIcon(button,'trash','从「'+sourceNameFor(mini?peekKey:viewKey())+'」移除');
}
document.addEventListener('pointerdown',e=>{
  if(armedRow && !armedRow.contains(e.target))disarm();
},true);
function insertAt(ids,id,index){
  if(index<0 || ids.includes(id))return;
  ids.splice(Math.min(ids.length,index),0,id);
}
function refreshCollection(){
  if(current)heart($('#love'),current.id);
  render();save();
}
function removeRow(row){
  const list=row.parentElement, mini=list===peekTracks;
  if(row!==armedRow || list.classList.contains('removing'))return;
  const id=row.dataset.id, key=mini?peekKey:viewKey(), item=playlistFor(key);
  // Undo may happen while the preview is fading or before its first
  // reflow. Force the next open to clear any retained exit transforms.
  if(mini)peekRendered=null;
  const refresh=()=>{
    list.classList.remove('removing');
    if(!mini || key!=='queue' || tab==='queue')refreshCollection();
    else {disarm();refreshPeek();save();}
  };
  const source=item?.songs || recent, index=source.indexOf(id);
  const wasCover=item?.coverId===id;
  const qi=queue.indexOf(id), oi=order.indexOf(id), oldSource=queueSource, wasPartial=partialQueue;
  const linked=key==='queue' || key===queueSource;
  if(key==='all')removed.add(id);
  else if(key==='likes')fav.delete(id);
  else if(item){item.songs=item.songs.filter(x=>x!==id);if(wasCover)delete item.coverId;storePrefs();}
  else if(key==='history')recent=recent.filter(x=>x!==id);
  if(key==='queue'){queueSource='queue';partialQueue=false;}
  if(linked)setQueueIds(queue.filter(x=>x!==id));
  const changedQueue=queue;
  save();
  function undo(){
    if(key==='all')removed.delete(id);
    else if(key==='likes')fav.add(id);
    else if(item && prefs.lists.includes(item)){
      insertAt(item.songs,id,index);
      if(wasCover && !item.coverId)item.coverId=id;
      storePrefs();
    }
    else if(key==='history')insertAt(recent,id,index);
    if(linked && queue===changedQueue && byId.has(id)){
      insertAt(queue,id,qi);insertAt(order,id,oi);
      queueSource=oldSource;partialQueue=wasPartial;
    }else if(key!=='queue')syncSource(key);
    refresh();
  }
  notice('已从'+(item?'歌单':sourceNameFor(key))+'移除',undo);
  if(reduceMotion.matches){refresh();return;}
  list.classList.add('removing');
  const pitch=row.offsetHeight+(mini?0:1);
  const leaving=row.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateX(-22px) scale(.96)'}],
    {duration:142,easing:rowEase,fill:'forwards'});
  const last=list.scrollHeight-list.clientHeight-list.scrollTop;
  const down=clamp(pitch-last,0,list.scrollTop);
  const closing=[leaving.finished];
  const move=(node,dir,dy)=>{
    if(Math.abs(dy)<.5)return;
    for(let n=0;node && n<Math.ceil(list.clientHeight/pitch)+2;n++,node=node[dir])
      closing.push(node.animate([{transform:'none'},{transform:'translateY('+dy+'px)'}],
        {duration:202,easing:rowEase,fill:'forwards',delay:25}).finished);
  };
  move(row.nextElementSibling,'nextElementSibling',down-pitch);
  move(row.previousElementSibling,'previousElementSibling',down);
  Promise.allSettled(closing).then(()=>{
    if(row.parentElement===list)refresh();
    else list.classList.remove('removing');
  });
}


// During the drag the DOM order stays fixed. The active row follows the
// pointer, and only rows crossing the insertion point receive transforms.
let heldRow=null;
function resetRowGesture(){
  disarm();finishRow(false,false);list.classList.remove('removing');
}
function beginRow(h){
  if(heldRow!==h || h.active || !h.node.isConnected)return;
  // A quick drag in blank space still moves the window. Holding first
  // transfers the gesture to the row, even if pressed on that same space.
  if(pendingMove?.started){finishRow(false);return;}
  const list=h.host;
  clearMove();clearTimeout(h.timer);disarm();hideMenu();
  if(list===peekTracks){clearTimeout(leaveDelay);stopGlide();}
  else hidePeek();
  const box=list.getBoundingClientRect(), rect=h.node.getBoundingClientRect();
  Object.assign(h,{active:true,startScroll:list.scrollTop,startTop:rect.top,
    top:box.top,bottom:box.bottom,height:rect.height,
    pitch:list.children[1].offsetTop-list.children[0].offsetTop,
    clock:performance.now(),scroll:list.scrollTop,dy:0});
  skipMoveClick=true;
  list.setPointerCapture(h.pointer);
  list.classList.add('sorting');h.node.classList.add('lifted');
  paintRow(h,h.clock);
}
function scheduleRow(h){
  if(!h.frame)h.frame=requestAnimationFrame(now=>{h.frame=0;if(h===heldRow)paintRow(h,now);});
}
function paintRow(h,now){
  const list=h.host;
  const dt=clamp(now-h.clock,0,34);h.clock=now;
  const edge=Math.min(60,(h.bottom-h.top)*.19);
  const speed=Math.pow(clamp((h.y-h.bottom+edge)/edge,0,1),2)-
              Math.pow(clamp((h.top+edge-h.y)/edge,0,1),2);
  if(speed && Math.abs(h.y-h.start)>3){
    h.scroll=clamp(h.scroll+speed*dt*(list===peekTracks ? .48 : .89),0,list.scrollHeight-list.clientHeight);
    list.scrollTop=h.scroll;
    if(speed>0?h.scroll<list.scrollHeight-list.clientHeight:h.scroll>0)scheduleRow(h);
  }else h.scroll=list.scrollTop;
  const top=clamp(h.startTop+h.y-h.start,h.top+3,h.bottom-h.height-3);
  h.dy=top-h.startTop+list.scrollTop-h.startScroll;
  h.node.style.transform='translate3d(0,'+h.dy+'px,0)';
  const dest=clamp(h.from+Math.round(h.dy/h.pitch),0,list.children.length-1);
  if(dest===h.to)return;
  for(let i=Math.min(dest,h.to);i<=Math.max(dest,h.to);i++){
    if(i===h.from)continue;
    const shift=i>h.from && i<=dest?-1:i<h.from && i>=dest?1:0;
    list.children[i].style.transform=shift?'translate3d(0,'+(shift*h.pitch)+'px,0)':'';
  }
  h.to=dest;
}
function finishRow(commit,animate=true){
  const h=heldRow;if(!h)return;
  clearTimeout(h.timer);
  if(h.active && commit)paintRow(h,performance.now());
  heldRow=null;cancelAnimationFrame(h.frame);
  if(!h.active)return;
  const list=h.host;
  if(list.hasPointerCapture(h.pointer))list.releasePointerCapture(h.pointer);
  const deltas=new Map(), start=Math.min(h.from,h.to),end=Math.max(h.from,h.to);
  const smooth=animate && !reduceMotion.matches;
  if(smooth){
    const lo=Math.max(start,Math.floor(list.scrollTop/h.pitch)-2);
    const hi=Math.min(end,Math.ceil((list.scrollTop+list.clientHeight)/h.pitch)+1);
    for(let i=lo;i<=hi;i++){
      const n=list.children[i];if(n===h.node)continue;
      const style=getComputedStyle(n).transform;
      const matrix=new DOMMatrixReadOnly(style==='none'?undefined:style);
      deltas.set(n,matrix.m42-(commit?Math.sign(h.from-h.to)*h.pitch:0));
    }
    deltas.set(h.node,h.dy-(commit?(h.to-h.from)*h.pitch:0));
  }
  list.classList.remove('sorting');h.node.classList.remove('lifted');
  for(let i=start;i<=end;i++)list.children[i].style.transform='';
  if(commit && h.from!==h.to){
    const before=list.children[h.to+Number(h.to>h.from)] || null;
    list.insertBefore(h.node,before);
    if(list===peekTracks)commitPreview(h.from,h.to);
    else commitOrder(h.from,h.to);
  }
  if(list===peekTracks && !peek.matches(':hover'))leavePeek();
  for(const [node,y] of deltas){
    if(Math.abs(y)<.2 && node!==h.node)continue;
    node.animate([{transform:'translateY('+y+'px)'},{transform:'translateY(0px)'}],{duration:182,easing:rowEase});
  }
}
function bindRows(host){
  const mini=host!==list;
  host.addEventListener('contextmenu',armRemoval);
  host.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0 || e.target.closest('button') || host.children.length<2 ||
       heldRow || host.classList.contains('removing'))return;
    const node=e.target.closest(mini?'.peekSong':'.track');if(!node)return;
    const from=mini?peekIds.indexOf(node.dataset.id):rows.findIndex(t=>t.id===node.dataset.id);
    if(from<0)return;
    const h=heldRow={host,node,from,to:from,pointer:e.pointerId,y:e.clientY,start:e.clientY,frame:0};
    h.timer=setTimeout(()=>beginRow(h),230);
  });
  host.addEventListener('lostpointercapture',e=>{
    if(e.target===host && heldRow?.pointer===e.pointerId)finishRow(false);
  });
  host.addEventListener('scroll',()=>{
    if(heldRow?.host===host && heldRow.active && Math.abs(heldRow.scroll-host.scrollTop)>1){
      heldRow.scroll=host.scrollTop;scheduleRow(heldRow);
    }
  });
  host.addEventListener('dragstart',e=>e.preventDefault());
}
document.addEventListener('pointermove',e=>{
  const h=heldRow;if(!h || h.pointer!==e.pointerId)return;
  if(!(e.buttons&1)){finishRow(false);return;}
  if(pendingMove?.started){finishRow(false);return;}
  h.y=e.clientY;
  if(h.active)scheduleRow(h);
  else if(e.pointerType==='mouse' && Math.abs(h.y-h.start)>6)beginRow(h);
},true);
document.addEventListener('pointerup',e=>{
  const h=heldRow;if(!h || h.pointer!==e.pointerId)return;
  h.y=e.clientY;finishRow(true);
},true);
document.addEventListener('pointercancel',e=>{if(heldRow?.pointer===e.pointerId)finishRow(false);},true);
// The popover owns its browsing state; the main tab, search and player are independent.
const peek=make('section'), peekHeader=make('div','peekHeader'), peekTracks=make('div','peekTracks');
const peekTabs=make('div','peekTabs'), peekUnderline=make('i','peekUnderline');
const peekViews=[['queue','队列'],['all','全部音乐'],['likes','我喜欢'],['history','最近播放'],['lists','歌单']];
let peekKey='queue', peekRendered=null, peekIds=[], peekLibrary=null;
const peekScroll=new Map();
peek.id='queuePeek';peek.setAttribute('aria-label','播放列表');peek.inert=true;
peekTabs.setAttribute('role','group');peekTabs.setAttribute('aria-label','切换列表');
peekTracks.id='peekTracks';peekTracks.setAttribute('aria-live','off');
for(const [key,label] of peekViews){
  const tabButton=make('button','peekTab',label);
  tabButton.type='button';tabButton.dataset.peekView=key;
  tabButton.setAttribute('aria-controls','peekTracks');
  tabButton.setAttribute('aria-label',key==='queue'?'播放队列':key==='lists'?'我的歌单':label);
  peekTabs.append(tabButton);
}
peekTabs.append(peekUnderline);
peek.append(peekTabs,peekHeader,peekTracks);document.body.append(peek);
bindRows(list);bindRows(peekTracks);
function commitPreview(from,to){
  const base=peekIds.slice();
  peekIds.splice(to,0,peekIds.splice(from,1)[0]);
  applyRowOrder(peekKey,base,peekIds);
  if(viewKey()===peekKey || tab==='queue' || (tab==='lists' && peekKey.startsWith('custom:'))){
    const before=new Map();
    if(!reduceMotion.matches){
      const view=list.getBoundingClientRect();
      for(const row of list.children){
        const b=row.getBoundingClientRect();
        if(b.bottom>=view.top && b.top<=view.bottom)before.set(row.dataset.id,b.top);
      }
    }
    render();
    for(const row of list.children){
      const y=before.get(row.dataset.id);
      if(y===undefined)continue;
      const delta=y-row.getBoundingClientRect().top;
      if(delta)row.animate([{transform:'translateY('+delta+'px)'},{transform:'none'}],{duration:195,easing:rowEase});
    }
  }else refreshPeek();
}
let peekAnchor=null, leaveDelay=0, peekFrame=0, glideTarget=0, glideTime=0;
function stopGlide(){cancelAnimationFrame(peekFrame);peekFrame=0;}
function hidePeek(){
  if(armedRow?.matches('.peekSong'))disarm();
  if(heldRow?.host===peekTracks)finishRow(false);
  clearTimeout(leaveDelay);stopGlide();
  peekAnchor?.setAttribute('aria-expanded','false');peekAnchor=null;
  peek.inert=true;peek.classList.remove('shown');root.classList.remove('queuePeeking');
}
function leavePeek(){
  clearTimeout(leaveDelay);
  if(heldRow?.host!==peekTracks)leaveDelay=setTimeout(hidePeek,285);
}
function showPeek(anchor){
  if(!tracks.length || $('#dialog').open || heldRow ||
     root.matches('.draggingSplit,.changingMode,.settlingSplit') || document.hidden)return;
  const b=anchor.getBoundingClientRect();
  if(!b.width || !b.height)return;
  clearTimeout(leaveDelay);
  if(anchor===peekAnchor)return;
  // Re-anchor a visible preview without restarting the fade between buttons.
  if(peekAnchor){
    peekAnchor.setAttribute('aria-expanded','false');
    if(armedRow?.matches('.peekSong'))disarm();
    stopGlide();
  }
  peekAnchor=anchor;anchor.setAttribute('aria-expanded','true');
  peekScroll.clear();peekKey='queue';
  refreshPeek();
  focusPeekTrack();
  peek.inert=false;root.classList.add('queuePeeking');peek.classList.add('shown');
}
function fitPeek(){
  const b=peekAnchor.getBoundingClientRect();
  const headHeight=peekTabs.offsetHeight+peekHeader.offsetHeight+9;
  const gap=14,spaceAbove=b.top-gap-9, spaceBelow=innerHeight-b.bottom-gap-9;
  const above=spaceAbove>=spaceBelow, room=above?spaceAbove:spaceBelow;
  // Keep the tabs and the path back to the hover trigger fixed, even for empty lists.
  const count=clamp(Math.floor((room-headHeight)/50),1,compactView.matches && innerHeight<500?3:5);
  peek.dataset.side=above?'above':'below';
  peekTracks.style.height=Math.max(46,Math.min(room-headHeight,count*50))+'px';
  const w=peek.offsetWidth,h=peek.offsetHeight;
  const center=b.left+b.width/2,x=clamp(center-w/2,9,innerWidth-w-9);
  peek.style.left=Math.round(x)+'px';peek.style.top=Math.round(above?b.top-h-gap:b.bottom+gap)+'px';
  peek.style.transformOrigin=(center-x)+'px '+(above?'bottom':'top');
  peek.style.setProperty('--peek-y',above?'6px':'-6px');
}
function focusPeekTrack(){
  const now=peekTracks.querySelector('.peekSong[aria-current]');
  peekTracks.scrollTop=now?now.offsetTop-(peekTracks.clientHeight-now.offsetHeight)/2:peekKey==='queue'?nextGap*50:0;
}
function peekSection(key){return key.startsWith('custom:')?'lists':key;}
function peekViewIndex(key){return key.startsWith('custom:')?peekViews.length:peekViews.findIndex(v=>v[0]===key);}
function switchPeek(key){
  if(!peekAnchor || heldRow || peekTracks.classList.contains('removing') || key===peekKey)return;
  if(key.startsWith('custom:') && !playlistFor(key))return;
  disarm();stopGlide();clearTimeout(leaveDelay);
  peekScroll.set(peekKey,peekTracks.scrollTop);
  const direction=Math.sign(peekViewIndex(key)-peekViewIndex(peekKey));
  peekKey=key;refreshPeek();
  if(peekScroll.has(key))peekTracks.scrollTop=peekScroll.get(key);
  else focusPeekTrack();
  animatePage(peekTracks,direction);
}
function peekSummary(amount){
  const section=peekSection(peekKey), item=playlistFor(peekKey);
  for(const button of peekTabs.querySelectorAll('button')){
    const selected=section===button.dataset.peekView;
    button.setAttribute('aria-pressed',String(selected));
    if(selected)peekUnderline.style.transform='translateX('+Math.round(button.offsetLeft+(button.offsetWidth-peekUnderline.offsetWidth)/2)+'px)';
  }
  const title=item?.name || (section==='lists'?'我的歌单':sourceNameFor(peekKey));
  peekTracks.setAttribute('aria-label',title);
  const count=make('span','peekCount',amount+(peekKey==='lists'?' 个':' 首'));
  peekHeader.replaceChildren();
  if(item){
    const back=btn('',()=>switchPeek('lists'),'peekBack','back');
    back.setAttribute('aria-label','返回我的歌单 · '+item.name);
    back.append(make('strong','',item.name));
    peekHeader.append(back);
  }else if(peekKey==='queue' || peekKey==='lists'){
    const desc=peekKey==='queue' && queueSource!=='queue'?title+' · '+sourceNameFor(queueSource):title;
    peekHeader.innerHTML=icon(peekKey==='lists'?'note':shuffle?'shuffle':'queue');
    peekHeader.append(make('strong','',desc));
  }else{
    const action=btn('播放全部',()=>playPeek(peekIds[0]),'peekPlayAll','play');
    action.disabled=!amount;
    peekHeader.append(action);
  }
  peekHeader.append(count);
}
function peekPlaylist(item){
  const songs=members(item), cover=coverOf(item,songs);
  const card=make('button','peekPlaylist');card.type='button';card.dataset.playlist=item.id;
  const meta=make('span','peekMeta');
  meta.append(make('strong','',item.name),make('small','',songs.length+' 首'));
  const thumb=make('span','peekCover');
  if(cover)thumb.append(playlistImage(cover));else thumb.innerHTML=icon('note');
  card.append(thumb,meta);
  card.insertAdjacentHTML('beforeend',icon('back'));
  if(queueSource==='custom:'+item.id)card.classList.add('fromHere');
  return card;
}
function peekSong(t){
  const entry=make('div','peekSong'), meta=make('span','peekMeta');
  entry.dataset.id=t.id;entry.tabIndex=0;entry.setAttribute('role','button');
  meta.append(make('strong','',t.title),make('small','',t.artist));
  entry.append(playlistImage(t),meta,make('span','peekTime',t.seconds?fmt(t.seconds):''));
  return entry;
}
function refreshPeek(){
  if(!peekAnchor)return;
  if(peekKey.startsWith('custom:') && !playlistFor(peekKey))peekKey='lists';
  const shelf=peekKey==='lists',item=playlistFor(peekKey);
  const ids=peekKey==='queue'?order:(item?members(item):sorted(peekKey)).map(t=>t.id);
  const amount=shelf?prefs.lists.length:ids.length;
  peekSummary(amount);
  const changed=peekRendered!==peekKey;
  if(changed || shelf || peekLibrary!==byId || peekIds.length!==ids.length || peekIds.some((id,i)=>id!==ids[i])){
    if(armedRow?.matches('.peekSong'))disarm();
    stopGlide();peekTracks.classList.remove('removing');
    const top=peekTracks.scrollTop, fragment=document.createDocumentFragment();
    const keep=new Map();
    if(peekLibrary===byId)for(const node of peekTracks.querySelectorAll('.peekSong')){
      for(const anim of node.getAnimations())anim.cancel();
      keep.set(node.dataset.id,node);
    }
    if(!amount){
      const hint={lists:'还没有自建歌单',likes:'还没有喜欢的歌曲',history:'暂无播放记录',queue:'播放队列为空',all:'暂无音乐'};
      const empty=make('div','peekEmpty',hint[peekKey] || '这个歌单还没有歌曲');
      fragment.append(empty);
    }else if(shelf){
      for(const playlist of prefs.lists)fragment.append(peekPlaylist(playlist));
    }else for(const id of ids){
      const t=byId.get(id);if(t)fragment.append(keep.get(id)||peekSong(t));
    }
    peekTracks.replaceChildren(fragment);peekIds=ids.slice();peekLibrary=byId;peekRendered=peekKey;
    peekTracks.scrollTop=changed?0:top;
  }
  fitPeek();
  const old=peekTracks.querySelector('.peekSong[aria-current]'),now=peekTracks.children[peekIds.indexOf(current?.id)] || null;
  if(old===now)return;
  if(old){
    const seconds=byId.get(old.dataset.id)?.seconds;
    old.removeAttribute('aria-current');
    old.lastElementChild.replaceWith(make('span','peekTime',seconds?fmt(seconds):''));
  }
  if(now){
    now.setAttribute('aria-current','true');
    const signal=make('span','equal');signal.innerHTML='<i></i><i></i><i></i>';
    now.lastElementChild.replaceWith(signal);
  }
}
function playPeek(id){
  if(!id || !byId.has(id) || !peekIds.includes(id) || peekTracks.classList.contains('removing'))return;
  if(peekKey!=='queue'){
    queueSource=peekKey;partialQueue=false;nextGap=0;
    queue=peekIds.slice();newOrder(id);
  }
  hidePeek();
  if(current?.id===id){
    if(audio.paused)play();
    if(tab==='queue')render();
    updatePlaylistPlayback();save();return;
  }
  load(id,true);locate('nearest');
}
function glide(now){
  const dt=clamp(now-glideTime,1,45);glideTime=now;
  const delta=glideTarget-peekTracks.scrollTop;
  if(Math.abs(delta)<1.6){peekTracks.scrollTop=glideTarget;peekFrame=0;return;}
  const move=Math.max(1,Math.abs(delta)*(1-Math.exp(-dt/54)));
  peekTracks.scrollTop+=Math.sign(delta)*Math.min(move,Math.abs(delta));
  peekFrame=requestAnimationFrame(glide);
}
function scrollPeek(e){
  if(!peekAnchor || e.ctrlKey || !e.deltaY)return;
  e.preventDefault();e.stopPropagation();
  if(heldRow?.active || peekTracks.classList.contains('removing'))return;
  const delta=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?peekTracks.clientHeight:1);
  if(!peekFrame)glideTarget=peekTracks.scrollTop;
  glideTarget=clamp(glideTarget+delta,0,peekTracks.scrollHeight-peekTracks.clientHeight);
  if(reduceMotion.matches){stopGlide();peekTracks.scrollTop=glideTarget;}
  else if(!peekFrame){glideTime=performance.now();peekFrame=requestAnimationFrame(glide);}
}
for(const trigger of all('#prev,#next,#listPrev,#listNext')){
  trigger.setAttribute('aria-controls',peek.id);trigger.setAttribute('aria-expanded','false');
  trigger.addEventListener('pointerenter',e=>{
    if(e.buttons || e.pointerType==='touch')return;
    showPeek(trigger);
  });
  trigger.addEventListener('pointerleave',leavePeek);
  trigger.addEventListener('wheel',scrollPeek,{passive:false});
}
peek.addEventListener('wheel',scrollPeek,{passive:false});
peek.onpointerenter=()=>clearTimeout(leaveDelay);
peek.onpointerleave=leavePeek;
peek.onclick=e=>{
  const dest=e.target.closest('.peekTab');
  if(dest){switchPeek(dest.dataset.peekView);return;}
  const card=e.target.closest('.peekPlaylist');
  if(card){switchPeek('custom:'+card.dataset.playlist);return;}
  const entry=e.target.closest('.peekSong');if(!entry || peekTracks.classList.contains('removing'))return;
  if(e.target.closest('.trash')){removeRow(entry);return;}
  playPeek(entry.dataset.id);
};
document.addEventListener('pointerdown',e=>{
  if(!peek.contains(e.target))hidePeek();else stopGlide();
},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && (heldRow || armedRow || peekAnchor)){
    e.preventDefault();e.stopImmediatePropagation();
    if(heldRow)finishRow(false);
    else if(armedRow)disarm();
    else if(peekKey.startsWith('custom:'))switchPeek('lists');
    else hidePeek();
    return;
  }
  if(!peekAnchor)return;
  if(e.key===' ' && !peek.contains(e.target)){hidePeek();return;}
  if(e.key==='Tab' && peek.contains(e.target)){e.stopImmediatePropagation();return;}
  if(['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();e.stopImmediatePropagation();
    const idx=peekViewIndex(peekSection(peekKey)),n=peekViews.length;
    switchPeek(peekViews[(idx+(e.key==='ArrowRight'?1:n-1))%n][0]);
    peekTabs.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});return;
  }
  if(['ArrowUp','ArrowDown','Enter',' '].includes(e.key)){
    e.preventDefault();e.stopImmediatePropagation();stopGlide();
    const active=peekTracks.querySelector('.peekSong:focus,.peekPlaylist:focus') ||
      peekTracks.querySelector('[aria-current]') || peekTracks.querySelector('.peekSong,.peekPlaylist');
    if(e.key==='Enter' || e.key===' '){
      if(!e.repeat)(peek.contains(e.target) && e.target.closest('button') || active)?.click();return;
    }
    const dest=(e.key==='ArrowUp'?active?.previousElementSibling:active?.nextElementSibling) || active;
    dest?.focus({preventScroll:true});dest?.scrollIntoView({block:'nearest',behavior:reduceMotion.matches?'instant':'smooth'});
  }else hidePeek();
},true);
for(const event of ['resize','blur','pagehide'])
  window.addEventListener(event,()=>{hidePeek();finishRow(false);disarm();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){hidePeek();finishRow(false);disarm();}});
