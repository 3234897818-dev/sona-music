'use strict';
// Local audio transport. Keep the existing UI event contract so the record,
// lyric clock, queue and overlay all observe the same media position.
class SonaTransport extends EventTarget {
  constructor(fallback,bridge) {
    super();
    this.element=fallback;
    this.bridge=bridge;
    this.native=true;
    this.token=0;this.id='';this._src='';this._volume=1;this._muted=false;
    this.clock=0;this.last=0;this.ticking=false;this._duration=NaN;
    this._paused=true;this._seeking=false;this._error=null;this.ended=false;
    this.playbackRate=1;this.levels=null;this.meter=false;this.lastEq='';
    bridge.addEventListener('message',({data})=>this.receive(data));
    for(const event of ['loadstart','emptied','loadedmetadata','timeupdate','pause','playing','play','waiting','seeking','seeked','ended','error']){
      fallback.addEventListener(event,()=>{if(!this.native)this.emit(event);});
    }
  }
  emit(name){
    const e=new Event(name);
    this['on'+name]?.call(this,e);
    this.dispatchEvent(e);
  }
  send(op,value,eq){
    this.bridge.postMessage('pcm:'+JSON.stringify({op,id:this.id,token:this.token,value,eq}));
  }
  get duration(){return this.native?this._duration:this.element.duration;}
  get paused(){return this.native?this._paused:this.element.paused;}
  get seeking(){return this.native?this._seeking:this.element.seeking;}
  get error(){return this.native?this._error:this.element.error;}
  get muted(){return this._muted;}
  set muted(v){this._muted=!!v;this.applyVolume();}
  get volume(){return this._volume;}
  set volume(v){this._volume=Math.min(1,Math.max(0,Number(v)||0));this.applyVolume();}
  applyVolume(){
    this.element.volume=this._volume;this.element.muted=this._muted;
    this.send('volume',this._muted?0:this._volume);
  }
  equalize(eq){
    const serialized=JSON.stringify(eq);
    if(this.lastEq===serialized)return;
    this.lastEq=serialized;this.send('eq',undefined,eq);
  }
  spectrum(active){
    if(this.meter!==active){this.meter=active;this.send('meter',active?1:0);}
  }
  get src(){return this._src;}
  set src(value){
    if(!this.native){
      this.native=true;this.element.pause();this.element.removeAttribute('src');this.element.load();
    }
    this.token++;this.id=value.slice(6);this._src=value;
    this._duration=current?.seconds>0?current.seconds:NaN;
    this._paused=true;this._seeking=false;this._error=null;this.ended=false;
    this.levels=null;this.ticking=false;this.clock=0;
    this.send('load');this.emit('emptied');
    const seq=this.id;
    queueMicrotask(()=>{if(this.native && seq===this.id)this.emit('loadedmetadata');});
  }
  removeAttribute(name){
    if(name!=='src')return;
    this.native=true;this.element.pause();this.element.removeAttribute('src');this.element.load();
    this._src=this.id='';this.token++;this._duration=NaN;this._error=null;
    this._paused=true;this._seeking=false;this.ticking=false;this.clock=0;this.levels=null;
    this.send('clear');this.emit('emptied');
  }
  load(){if(!this.native)this.element.load();}
  get currentTime(){
    if(!this.native)return this.element.currentTime;
    const seconds=this.clock+(this.ticking?Math.min(.32,(performance.now()-this.last)/1000):0);
    return Math.min(seconds,this._duration||Infinity);
  }
  set currentTime(value){
    if(!Number.isFinite(value))return;
    if(!this.native){this.element.currentTime=value;return;}
    this.token++;this.clock=Math.min(Math.max(0,value),this._duration||Infinity);
    this.ended=false;this.ticking=false;this._seeking=true;this.levels=null;
    this.emit('seeking');this.send(this._paused?'seekPaused':'seek',this.clock);
    if(!this._paused)this.emit('waiting');
  }
  async play(){
    if(!this.native)return this.element.play();
    if(!this.id || !this._paused)return;
    if(this.ended || (this._duration && this.clock>=this._duration))this.currentTime=0;
    this._paused=false;this._error=null;this.token++;
    this.send('play');this.emit('play');this.emit('waiting');
  }
  pause(){
    if(!this.native){this.element.pause();return;}
    if(this._paused)return;
    this.clock=this.currentTime;this.ticking=false;this._paused=true;
    this.token++;this.send('pause');this.emit('pause');
  }
  settle(){
    if(this._seeking){this._seeking=false;this.emit('seeked');}
  }
  useFallback(){
    const at=this.currentTime,playing=!this._paused;
    this.send('clear');this.token++;this.native=false;this.levels=null;
    this.element.src=this._src;
    if(at>0)this.element.currentTime=at;
    if(prefs.eq)prepareSound().catch(()=>{});
    if(playing)this.element.play().catch(()=>{});
  }
  receive(d){
    if(!this.native || !d || d.token!==this.token || d.id!==this.id)return;
    if(d.kind==='spectrum'){
      const bytes=atob(d.values);
      if(bytes.length!==64 || !this.meter)return;
      this.spectrumAt=performance.now();
      if(!this.levels)this.levels=new Float32Array(64);
      for(let i=0;i<this.levels.length;i++)this.levels[i]=bytes.charCodeAt(i)*.5-120;
      this.dispatchEvent(new Event('spectrum'));
      return;
    }
    if(d.kind!=='transport')return;
    this.sampleRate=d.rate;
    if(d.action==='error'){this.useFallback();return;}
    if(d.duration>0 && (!this._duration || Math.abs(this._duration-d.duration)>.005)){
      this._duration=d.duration;this.emit('loadedmetadata');
    }
    const previous=this.ticking;
    this.clock=d.position;this.last=performance.now();
    this.ticking=!this._paused && (d.action==='playing' || d.action==='tick');
    if(d.action==='ended'){
      this._duration=d.position>0?d.position:this._duration;
      this._paused=true;this.ended=true;this.settle();
      this.emit('timeupdate');this.emit('pause');this.emit('ended');return;
    }
    if(d.action==='waiting' && previous)this.emit('waiting');
    this.settle();
    if(this.ticking && !previous)this.emit('playing');
    this.emit('timeupdate');
  }
}
