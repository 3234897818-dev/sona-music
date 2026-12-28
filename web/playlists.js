'use strict';
// The shelf and its detail share the library's tabs, scroll host and search box.
const shelfPosition={query:'',top:0};
function rememberShelf(){
  shelfPosition.query=search.value;
  if(list.clientHeight)shelfPosition.top=list.scrollTop;
}
function activeList(){return prefs.lists.find(item=>item.id===selectedList);}
function openList(item){selectedList=item.id;switchTab('custom');}
function members(item){return item.songs.map(id=>byId.get(id)).filter(Boolean);}
function coverOf(item,songs){
  // Missing media may come back after a rescan. Fall back without losing the pin.
  return songs.find(t=>t.id===item.coverId) || songs[0];
}
function playlistImage(song){
  const img=new Image();
  img.alt='';img.draggable=false;img.loading='lazy';img.decoding='async';
  img.dataset.artId=song.id;
  img.onerror=()=>{if(song.fallback && img.getAttribute('src')!==song.fallback)img.src=song.fallback;};
  img.src=song.art;
  return img;
}
function updatePlaylistImages(song){
  for(const img of all('img[data-art-id]'))if(img.dataset.artId===song.id)img.src=song.art;
}
function refreshPlaylistHeading(){
  const item=activeList();if(!item)return;
  const songs=members(item), cover=coverOf(item,songs), thumb=$('#playlistArt');
  thumb.disabled=!cover;
  thumb.replaceChildren();
  if(cover)thumb.append(playlistImage(cover));
  thumb.insertAdjacentHTML('beforeend',icon(cover?'cover':'note'));
  $('.playlistHeading strong').textContent=item.name;
  $('.playlistHeading').dataset.tip=item.name;
  $('.playlistHeading small').textContent=songs.length+' 首';
}
function isPlayingFrom(id){
  return queueSource==='custom:'+id && !partialQueue && queue.includes(current?.id);
}
function playPlaylist(item){
  const ids=item.songs.filter(id=>byId.has(id));
  if(!ids.length){editSongs(item);return;}
  if(isPlayingFrom(item.id)){toggle();return;}
  queueSource='custom:'+item.id;partialQueue=false;
  queue=ids;newOrder(ids[0]);load(ids[0],true);
}
function updatePlaylistPlayback(){
  if(tab!=='lists')return;
  for(const card of list.querySelectorAll('.playlistCard')){
    const action=card.querySelector('.playPlaylist');
    if(!action)continue;
    const playing=isPlayingFrom(card.dataset.playlist) && !audio.paused;
    const name=playing?'pause':'play';
    if(action.dataset.icon!==name)setIcon(action,name,playing?'暂停':'播放歌单');
  }
}
function playlistCard(item,songs){
  const card=make('article','playlistCard'),cover=coverOf(item,songs);
  card.dataset.playlist=item.id;card.setAttribute('role','listitem');
  const open=btn('',()=>openList(item),'openPlaylist');
  const caption=make('span','playlistCaption');
  caption.append(make('strong','',item.name),make('small','',songs.length+' 首'));
  if(cover)open.append(playlistImage(cover));
  else {
    const record=make('span','blankRecord');
    record.innerHTML=icon('note');open.append(record);
  }
  open.append(caption);card.append(open);
  if(cover){
    const change=iconButton('cover','更换歌单封面',()=>choosePlaylistCover(item));
    change.className='changeCover';
    const play=iconButton('play','播放歌单',()=>playPlaylist(item));
    play.className='playPlaylist';
    card.append(change,play);
  }else{
    const add=iconButton('add','添加歌曲',()=>editSongs(item));
    add.className='fillPlaylist';card.append(add);
  }
  card.oncontextmenu=e=>{e.preventDefault();managePlaylist(item);};
  return card;
}
function playlistKey(value){
  return value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
}
function renderPlaylists(query,reset){
  const fragment=document.createDocumentFragment(), top=list.scrollTop;
  const focus=document.activeElement, key=focus?.closest('.playlistCard')?.dataset.playlist;
  let restoreFocus;
  for(const item of prefs.lists){
    const songs=members(item);
    if(query && !playlistKey(item.name).includes(query) && !songs.some(t=>t.key.includes(query)))continue;
    const card=playlistCard(item,songs);fragment.append(card);
    if(key===item.id)restoreFocus=Array.from(card.children).find(b=>b.className===focus.className);
  }
  if(!fragment.childElementCount){
    const empty=make('div','emptyShelf playlistEmpty');
    empty.innerHTML=icon(query?'search':'list');
    empty.append(make('p','',query?'没有匹配的歌单':'还没有歌单'),
      query?btn('清除搜索',()=>$('#clear').click(),'primary'):btn('新建歌单',()=>nameList(),'primary','add'));
    fragment.append(empty);
  }
  list.hidden=false;$('#empty').hidden=true;list.replaceChildren(fragment);
  list.scrollTop=reset?0:top;restoreFocus?.focus({preventScroll:true});
  updatePlaylistPlayback();
}
$('#newPlaylist').onclick=()=>nameList();
$('#playlistBack').onclick=()=>switchTab('lists');
$('#playlistArt').onclick=()=>choosePlaylistCover(activeList());
$('#addSongs').onclick=()=>editSongs();
$('#manageList').onclick=()=>managePlaylist(activeList());

// One dialog shell, including transitions from the song menu to the name editor.
function promptBox(title,element,confirm,onAccept,kind='',symbol=''){
  const mark=$('#dialogMark'),ok=dialog.querySelector('[value=ok]');
  dialog.dataset.kind=kind;
  mark.hidden=!symbol;mark.innerHTML=symbol?icon(symbol):'';
  $('#dialogTitle').textContent=title;
  $('#dialogBody').replaceChildren(element);
  ok.textContent=confirm;ok.disabled=false;
  dialog.returnValue='';
  dialog.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    if(e.submitter!==ok){dialog.close('cancel');return;}
    if(ok.disabled)return;
    dialog.close('ok');onAccept();
  };
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
  return ok;
}
function nameList(existing,songId){
  const wrap=make('div','playlistName'), field=make('input','nameField');
  field.maxLength=45;field.placeholder='输入歌单名称';field.autocomplete='off';
  field.setAttribute('aria-label','歌单名称');field.value=existing?.name || '';
  const count=make('span','nameCount'), warning=make('span','nameWarning');
  warning.setAttribute('role','alert');warning.id='nameWarning';
  field.setAttribute('aria-describedby',warning.id);
  wrap.append(field,count,warning);
  const ok=promptBox(existing?'重命名歌单':'新建歌单',wrap,existing?'保存':'创建',()=>{
    const item=existing || {id:crypto.randomUUID(),songs:songId?[songId]:[]};
    item.name=field.value.trim();
    if(!existing)prefs.lists.push(item);
    storePrefs();
    if(songId)notice('已添加到「'+item.name+'」');
    else if(existing)render();
    else {
      search.value='';render(true);
      const card=list.lastElementChild;
      if(card?.dataset.playlist===item.id){
        card.scrollIntoView({block:'nearest'});
        animatePage(card,1);
      }
    }
  },'name','note');
  function validate(){
    const name=field.value.trim(), duplicate=prefs.lists.some(x=>x!==existing && x.name===name);
    warning.textContent=duplicate?'已有同名歌单':'';
    count.textContent=field.value.length+' / '+field.maxLength;
    ok.disabled=!name || duplicate;
    field.setAttribute('aria-invalid',String(duplicate));
  }
  field.oninput=validate;
  field.onkeydown=e=>{
    if(e.key!=='Enter' || e.isComposing || e.keyCode===229)return;
    e.preventDefault();validate();if(!ok.disabled)ok.click();
  };
  validate();field.focus();field.select();
}
function choosePlaylistCover(item){
  if(!item)return;
  const songs=members(item);
  if(!songs.length){editSongs(item);return;}
  let choice=item.coverId || '';
  const box=make('div','coverPicker'), choices=make('div','coverChoices');
  const automatic=btn('',()=>select(''),'autoCover');
  automatic.append(playlistImage(songs[0]),make('span','','自动使用第一首歌'));
  automatic.insertAdjacentHTML('beforeend',icon('check'));
  box.append(automatic);
  const heading=make('div','coverHint','从歌单中选择');
  const field=make('input','nameField');field.placeholder='搜索歌曲、歌手';
  field.setAttribute('aria-label',field.placeholder);field.autocomplete='off';
  field.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
  if(songs.length>12)box.append(field);else box.append(heading);
  box.append(choices);
  const options=new Map([['',automatic]]);
  function select(id){
    choice=id;
    for(const [key,button] of options)button.setAttribute('aria-pressed',String(key===id));
  }
  for(const song of songs){
    const tile=btn('',()=>select(song.id),'coverChoice');
    const thumb=make('span','coverTile');
    thumb.append(playlistImage(song));thumb.insertAdjacentHTML('beforeend',icon('check'));
    tile.append(thumb,make('span','',song.title));
    tile.setAttribute('aria-label',song.title+' · '+song.artist);
    choices.append(tile);options.set(song.id,tile);
  }
  const noMatch=make('p','noMatch','没有匹配的歌曲');noMatch.hidden=true;choices.append(noMatch);
  field.oninput=()=>{
    const query=playlistKey(field.value);
    let matches=0;
    for(const song of songs){
      const hidden=!song.key.includes(query);options.get(song.id).hidden=hidden;
      if(!hidden)matches++;
    }
    noMatch.hidden=!!matches;choices.scrollTop=0;
  };
  select(choice);
  promptBox('更换歌单封面',box,'保存',()=>{
    if(choice && item.songs.includes(choice))item.coverId=choice;else delete item.coverId;
    storePrefs();render();
    if(!reduceMotion.matches){
      const target=tab==='custom'?$('#playlistArt'):all('.playlistCard').find(el=>el.dataset.playlist===item.id);
      target?.querySelector('img')?.animate([{opacity:.5},{opacity:1}],{duration:185,easing:rowEase});
    }
  },'covers','cover');
  if(choice)options.get(choice)?.scrollIntoView({block:'nearest'});
}
function setMembers(item,ids){
  item.songs=ids;
  if(item.coverId && !ids.includes(item.coverId))delete item.coverId;
  storePrefs();syncSource('custom:'+item.id);save();
  if(['custom','queue','lists'].includes(tab))render();
}
function editSongs(item){
  if(!item?.songs)item=activeList();
  if(!item)return;
  if(!tracks.length){send('folder');return;}
  const checked=new Set(item.songs), box=make('div','picker');
  const field=make('input','nameField');field.placeholder='搜索音乐库';
  field.setAttribute('aria-label',field.placeholder);
  const songs=make('div','pickSongs');
  box.append(field,songs);
  function refresh(){
    const query=playlistKey(field.value),fragment=document.createDocumentFragment();
    for(const t of tracks){
      if(!t.key.includes(query))continue;
      const row=make('label','optionRow');
      const input=make('input');input.type='checkbox';input.checked=checked.has(t.id);
      input.onchange=()=>{if(input.checked)checked.add(t.id);else checked.delete(t.id);};
      row.append(input,playlistImage(t),make('span','',t.title+' · '+t.artist));fragment.append(row);
    }
    if(!fragment.childElementCount)fragment.append(make('p','noMatch','没有匹配的歌曲'));
    songs.replaceChildren(fragment);songs.scrollTop=0;
  }
  field.oninput=refresh;refresh();
  field.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
  promptBox('编辑「'+item.name+'」',box,'保存',()=>setMembers(item,[...checked]),'members','list');
  field.focus();
}
function trackMenu(id){
  const box=make('div','pickSongs'), item=byId.get(id);if(!item)return;
  box.append(btn('新建歌单并加入',()=>nameList(null,id),'optionRow','add'));
  for(const playlist of prefs.lists){
    const has=playlist.songs.includes(id);
    box.append(btn(playlist.name,()=>{
      dialog.close();setMembers(playlist,has?playlist.songs.filter(key=>key!==id):[...playlist.songs,id]);
      notice((has?'已移出':'已加入')+'「'+playlist.name+'」');
    },'optionRow',has?'check':'list'));
  }
  promptBox('添加到歌单 · '+item.title,box,'完成',()=>{});
}
function managePlaylist(item){
  if(!item)return;
  const box=make('div');
  box.append(btn('添加或移除歌曲',()=>editSongs(item),'optionRow','list'));
  if(members(item).length)box.append(btn('更换封面',()=>choosePlaylistCover(item),'optionRow','cover'));
  box.append(btn('重命名',()=>nameList(item),'optionRow','note'),
    btn('删除歌单',()=>{
      promptBox('删除「'+item.name+'」？',make('p','','本地音乐文件将保留。'),'删除',()=>{
        prefs.lists=prefs.lists.filter(x=>x!==item);storePrefs();
        if(queueSource==='custom:'+item.id){queueSource='queue';partialQueue=false;save();}
        if(selectedList===item.id)selectedList='';
        if(tab==='custom')switchTab('lists');else render();
      },'delete','trash');
    },'optionRow danger','trash'));
  promptBox(item.name,box,'完成',()=>{});
}
