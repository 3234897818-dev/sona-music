'use strict';

// The native range remains the only seek control. This layer only reads the
// player's own local audio and never routes a second signal to the speakers.
const progressMeter=(()=>{
  const area=$('#timeline'),canvas=$('#meter'),pen=canvas.getContext('2d');
  let enabled=false,near=false,held=false,visible=true,frame=0,previous=0,sampled=0;
  let tap=null,ac=null,input=null,analyser=null,track=null,bins=null;
  // Frequency bins stay fixed as the surface grows. This prevents the
  // spectrum from being re-binned and its envelope reset during a drag.
  const count=64,peaks=new Float32Array(count),levels=new Float32Array(count);
  const ringLevels=new Float32Array(count),accents=new Float32Array(count);
  const bounds=new Uint16Array(count+1),gain=new Float32Array(count+1);
  let width=0,height=0,pixel=1,wideBuffer=false;
  let reference=-46, live=false,hadSignal=false;
  let desktop=false,backgroundTick=0,lastPacket=0,lastBars='';
  let splitter=null,other=null,rightBins=null;

  function bindTrack(next){
    if(track===next)return;
    input?.disconnect();
    input=null;track=next;
    if(!track || !ac)return;
    input=ac.createMediaStreamSource(new MediaStream([track]));
    input.connect(splitter);
    configureBands();
  }
  function openTap(){
    if(!(enabled || ringOn || desktop) || !current || !live || audio.paused || ac)return;
    const media=audio.element||audio;
    if(audio.native || !media.captureStream || !window.AudioContext)return;
    try {
      tap=media.captureStream();
      ac=new AudioContext();
      analyser=ac.createAnalyser();
      splitter=ac.createChannelSplitter(2);
      other=ac.createAnalyser();
      analyser.fftSize=other.fftSize=ac.sampleRate>96000?8192:ac.sampleRate>48000?4096:2048;
      analyser.smoothingTimeConstant=other.smoothingTimeConstant=0;
      splitter.connect(analyser,0);splitter.connect(other,1);
      bins=new Float32Array(analyser.frequencyBinCount);
      rightBins=new Float32Array(bins.length);
      tap.onaddtrack=e=>{
        if(e.track.kind!=='audio' || e.currentTarget!==tap)return;
        const older=track;
        bindTrack(e.track);
        if(older && older!==track)tap.removeTrack(older);
      };
      tap.onremovetrack=e=>{if(e.track===track)bindTrack(null);};
      bindTrack(tap.getAudioTracks().at(-1) || null);
      if(ac.state==='suspended')ac.resume().catch(()=>{});
    } catch {
      closeTap();
    }
  }
  function closeTap(){
    if(tap){
      tap.onaddtrack=tap.onremovetrack=null;
      for(const t of tap.getTracks())t.stop();
    }
    input?.disconnect();
    if(ac)ac.close().catch(()=>{});
    tap=ac=input=analyser=track=bins=splitter=other=rightBins=null;
  }
  function configureBands(){
    if(!ac || !analyser)return;
    const step=ac.sampleRate/analyser.fftSize;
    const maxHz=Math.min(15500,ac.sampleRate*.46);
    const scale=Math.log(1+(maxHz-32)/420);
    for(let i=0;i<=count;i++){
      const hz=32+420*Math.expm1(scale*i/count);
      bounds[i]=Math.min(bins.length-1,Math.max(1,Math.round(hz/step)));
      // Compensate for the typical high-frequency roll-off in music.
      if(i)gain[i-1]=Math.min(17,Math.max(-3,Math.log2(hz/190)*3));
    }
  }
  const inMotion=()=>root.matches('.draggingSplit,.settlingSplit,.changingMode');
  function resize(w,h){
    pixel=window.devicePixelRatio || 1;
    width=Math.round(w*pixel);height=Math.round(h*pixel);
    if(width<2 || height<2 || !pen)return;
    // Reuse one high-resolution backing store throughout a split drag.
    // Draw at the current logical size and return to native pixels at rest.
    wideBuffer=inMotion() && enabled;
    const bw=wideBuffer?Math.ceil(Math.min(innerWidth,Math.max(880,innerWidth*.58+128))*pixel):width;
    const bh=wideBuffer?Math.ceil(76*pixel):height;
    if(canvas.width!==bw)canvas.width=bw;
    if(canvas.height!==bh)canvas.height=bh;
    pen.setTransform(bw/width,0,0,bh/height,0,0);
    if(enabled)draw();
  }
  // The mini lyrics sheet replaces the ring but keeps the selected player face.
  const ringInView=()=>ringOn && !root.classList.contains('miniReading');
  let parkedSize=null;
  new ResizeObserver(([entry])=>{
    const rect=entry.contentRect;
    if(ringInView()){parkedSize=rect;return;}
    resize(rect.width,rect.height);
  }).observe(canvas);
  new MutationObserver(()=>{
    if(wideBuffer && !inMotion())resize(width/pixel,height/pixel);
  }).observe(root,{attributes:true,attributeFilter:['class']});
  // One recent-level reference for the whole spectrum. Quiet bands keep their
  // relative strengths and a silent input cannot pump itself up into motion.
  function sample(time){
    let strongest=-120;
    if(audio.native){
      if(!audio.levels || time-audio.spectrumAt>165){peaks.fill(0);return;}
      peaks.set(audio.levels);
    }else{
      if(!analyser || !input || !bins){peaks.fill(0);return;}
      analyser.getFloatFrequencyData(bins);
      other.getFloatFrequencyData(rightBins);
      for(let i=0;i<count;i++){
        let left=-150,right=-150;
        const end=Math.max(bounds[i]+1,bounds[i+1]);
        for(let k=bounds[i];k<end;k++){
          left=Math.max(left,bins[k]);right=Math.max(right,rightBins[k]);
        }
        peaks[i]=20*Math.log10((10**(left/20)+10**(right/20))*.5)+gain[i];
      }
    }
    for(let i=0;i<count;i++)strongest=Math.max(strongest,peaks[i]);
    const dt=sampled?Math.max(1,Math.min(100,time-sampled)):16;
    if(strongest>-86)hadSignal=true;
    reference=Math.max(-60,strongest,reference-dt*.009);
    for(let i=0;i<count;i++){
      const ratio=10**((peaks[i]-reference)/35);
      const gate=Math.min(1,Math.max(0,(peaks[i]+87)/12));
      const v=Math.max(0,Math.min(1,(ratio-.052)/.948))*gate;
      // Lift ordinary hits without clipping loud ones or raising silence.
      peaks[i]=v/(.67+.33*v);
    }
    sampled=time;
  }
  function levelAt(f){
    f=Math.max(0,Math.min(count-1,f));
    const k=Math.min(count-2,Math.floor(f));
    return levels[k]+(levels[k+1]-levels[k])*(f-k);
  }
  const crest={linear:new Float32Array(122),radial:new Float32Array(108),n:0,step:0};
  function draw(){
    if(width<2 || height<2 || !pen)return;
    const total=length(),seconds=seeking?seek.valueAsNumber:audio.currentTime;
    const pos=total?Math.min(1,Math.max(0,seconds/total)):0;
    const gap=Math.max(pixel*6.65,width/116);
    const bar=Math.max(1,Math.round(gap*.39));
    const lift=Math.min(1,Math.max(0,(height/pixel-31)/14));
    const floor=Math.max(2,Math.round(pixel*(hadSignal?2.6:5))),span=Math.max(0,height-floor-2*pixel);
    pen.clearRect(0,0,width,height);
    // One path, split at the exact fraction even when it crosses a bar.
    const ink=pen.createLinearGradient(0,0,width,0);
    ink.addColorStop(pos,'#ffffff');
    ink.addColorStop(pos,'rgba(235,245,248,.37)');
    pen.fillStyle=ink;
    pen.beginPath();
    // Anchor the pitch at the center. Each new pair enters at the ends
    // instead of shifting every bar when the width crosses a multiple.
    const half=Math.floor((width+bar)/(2*gap));
    crest.n=half;crest.step=gap/width;
    for(let i=-half;i<=half;i++){
      const cx=width*.5+i*gap;
      const x=Math.round(cx-bar*.5);
      // Keep bass and treble at the ends, including in a narrow mini player.
      const f=half?(i+half)*(count-1)/(2*half):0;
      const radius=half?(count-1)/(4*half):0;
      let v=levelAt(f);
      for(let j=Math.ceil(f-radius);j<=f+radius && j<count;j++)if(j>=0)v=Math.max(v,levels[j]);
      const h=Math.round(floor+(v+.18*lift*v*(1-v))*span);
      crest.linear[i+half]=h/height;
      pen.roundRect(x,(height-h)/2,bar,h,Math.min(bar/2,pixel*.95));
    }
    pen.fill();
  }
  // Each measured band owns one ray. Shorter decay and local contrast keep
  // separate attacks visible instead of rounding off neighboring peaks.
  const ring=$('#ringBars'),radial=ring.getContext('2d');
  let ringOn=false,ringVisible=true,showBars=false;
  const rays=108,rayX=new Float32Array(rays),rayY=new Float32Array(rays);
  const anchors=new Uint16Array(count+1);
  for(let k=0;k<=count;k++)anchors[k]=Math.round(k*rays/count);
  const side=Math.min(1240,Math.max(640,Math.ceil(620*(window.devicePixelRatio||1))));
  if(radial){
    ring.width=ring.height=side;
    for(let i=0;i<rays;i++){
      const angle=Math.PI*(.75+2*i/rays);
      rayX[i]=Math.cos(angle);rayY[i]=Math.sin(angle);
    }
    radial.setTransform(side,0,0,side,side/2,side/2);
    radial.strokeStyle='#e4edf4';
    radial.lineWidth=.012;
    radial.lineCap='round';
  }
  // Sample the same square crop as the label once per image load. Keep all
  // pixel readback on a tiny scratch surface, never on the animation canvas.
  const swatch=document.createElement('canvas');
  swatch.width=swatch.height=40;
  const sampler=swatch.getContext('2d',{willReadFrequently:true});
  const neutral=[[203,213,222],[243,248,252],[251,252,255],[193,209,223]];
  function tint(hue,s,l){
    const a=s*Math.min(l,1-l);
    return [0,8,4].map(k=>{
      const t=(k+hue/30+12)%12;
      return Math.round(255*(l-a*Math.max(-1,Math.min(t-3,9-t,1))));
    });
  }
  // Match perceived brightness across hues. The same HSL lightness can
  // produce unreadable yellow on white or nearly invisible blue on black.
  function tone(hue,saturation,goal){
    let lo=0,hi=1,rgb;
    const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
    for(let i=0;i<10;i++){
      const mid=(lo+hi)/2;
      rgb=tint(hue,saturation,mid);
      const [r,g,b]=rgb.map(channel=>linear(channel/255));
      if(.2126*r+.7152*g+.0722*b<goal)lo=mid;else hi=mid;
    }
    return rgb;
  }
  function applyAccent(hue,saturation,bright){
    // Only the current cover sets these values, once per image load.
    // A monochrome sleeve gets silver and graphite instead of the last hue.
    const vivid=saturation ? Math.min(.87,.32+saturation*.58) : 0;
    const deep=tone(hue,vivid,.073+.012*bright);
    const light=tone(hue,vivid,.565+.075*bright);
    const fill=tone(hue,vivid,.185+.021*bright);
    for(const [name,rgb] of [['deep',deep],['bright',light],['fill',fill]])
      root.style.setProperty('--accent-'+name,'rgb('+rgb.join(',')+')');
    send('accent:'+light.join(','));
  }
  function coverColors(img){
    const size=img?Math.min(img.naturalWidth,img.naturalHeight):0;
    if(!size || !sampler)return null;
    sampler.clearRect(0,0,40,40);
    sampler.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,40,40);
    const px=sampler.getImageData(0,0,40,40).data;
    const votes=new Float32Array(24);
    let weight=0,brightness=0,chroma=0;
    for(let y=0;y<40;y++)for(let x=0;x<40;x++){
      const i=(y*40+x)*4,alpha=px[i+3]/255;
      if(alpha<.2)continue;
      const r=px[i]/255,g=px[i+1]/255,b=px[i+2]/255;
      const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
      // Prefer colors inside the visible disk to artwork in the corners.
      const w=alpha*((x-19.5)**2+(y-19.5)**2<=400?1:.22);
      weight+=w;
      brightness+=w*(.213*r+.715*g+.072*b);
      chroma+=w*d;
      if(d<.055 || hi<.10)continue;
      const hue=hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d;
      const slot=(hue*4+24)%24,k=Math.floor(slot);
      const vote=w*d*(.2+d)*(.16+hi*hi);
      votes[k]+=vote*(1-(slot-k));
      votes[(k+1)%24]+=vote*(slot-k);
    }
    if(!weight)return null;
    const value=brightness/weight;
    const score=votes.map((n,i)=>n+.55*(votes[(i+23)%24]+votes[(i+1)%24]));
    const main=score.indexOf(Math.max(...score));
    let accent=main,best=score[main]*.105;
    for(let i=0;i<24;i++){
      const distance=Math.min(Math.abs(main-i),24-Math.abs(main-i));
      if(distance<3)continue;
      const merit=score[i]*Math.min(1,distance/5);
      if(merit>best){best=merit;accent=i;}
    }
    const hueAt=i=>15*(i+(votes[(i+1)%24]-votes[(i+23)%24])/(score[i]*2+.001));
    const h=hueAt(main),other=accent===main?h+16:hueAt(accent);
    // Pale covers get a soft wash behind the bars to keep their hues clear.
    // Grayscale art uses a neutral silver gradient.
    const saturation=score[main]<.05 || chroma/weight<.013?0:Math.min(.93,.12+chroma/weight*3.6);
    const bright=Math.max(0,Math.min(1,(value-.34)*2.4));
    ring.parentElement.style.setProperty('--rim-wash',String(.035+.34*bright));
    return {h,saturation,bright,rim:[
      tint(h,saturation,.65+.04*bright),tint(h,saturation,.78+.035*bright),
      tint(other,saturation*.90,.87+.02*bright),tint(other,saturation,.72+.065*bright)
    ]};
  }
  let inkColors=null,tintFrame=0;
  function paintInk(colors){
    inkColors=colors;
    const ink=radial.createLinearGradient(-.30,.30,.30,-.30);
    colors.forEach((rgb,i)=>ink.addColorStop([0,.36,.65,1][i],'rgb('+rgb.join(',')+')'));
    radial.strokeStyle=ink;
  }
  function setCover(img){
    let art;
    try{art=coverColors(img);}catch{ /* Use the neutral palette on read failure. */ }
    if(!art)ring.parentElement.style.removeProperty('--rim-wash');
    applyAccent(art?.h??0,art?.saturation??0,art?.bright??.5);
    const target=art?.rim || neutral;
    for(const node of [$('#tip'),$('#hoverTime'),$('#notice'),$('#queuePeek')]){
      node.style.setProperty('--tip-a','rgb('+target[0].join(',')+')');
      node.style.setProperty('--tip-b','rgb('+target[3].join(',')+')');
    }
    if(!radial)return;
    cancelAnimationFrame(tintFrame);
    const from=inkColors,start=performance.now();
    function blend(now){
      const t=from && ringInView() && ringVisible && !document.hidden && !reduceMotion.matches?
        Math.min(1,Math.max(0,(now-start)/360)):1;
      const p=t*t*(3-2*t);
      paintInk(t===1?target:from.map((rgb,i)=>rgb.map((a,j)=>Math.round(a+(target[i][j]-a)*p))));
      if(!frame && ringInView() && ringVisible && !document.hidden)drawRing();
      tintFrame=t<1?requestAnimationFrame(blend):0;
    }
    blend(start);
  }
  function drawRing(){
    if(!radial)return;
    radial.clearRect(-.5,-.5,1,1);
    radial.beginPath();
    for(let k=0;k<count;k++){
      const v=ringLevels[k];
      const near=ringLevels[Math.max(0,k-1)]+ringLevels[Math.min(count-1,k+1)];
      const far=ringLevels[Math.max(0,k-2)]+ringLevels[Math.min(count-1,k+2)];
      const contrast=v-.35*near-.15*far;
      accents[k]=contrast>0?v+(1-v)*(1-Math.exp(-1.9*contrast)):v*Math.max(.42,1+1.8*contrast);
    }
    for(let i=0,k=0;i<rays;i++){
      if(i===anchors[k+1])k++;
      let a=accents[k];
      // In-between rays hug the quieter neighbor. A peak stays narrow even
      // when the screen has more rays than the analyzer has frequency bands.
      if(i!==anchors[k]){
        const b=accents[(k+1)%count];
        a=Math.min(a,b)+.18*Math.abs(a-b);
      }
      const inner=.389-.089*a,outer=.390+.100*a;
      crest.radial[i]=a;
      radial.moveTo(rayX[i]*inner,rayY[i]*inner);
      radial.lineTo(rayX[i]*outer,rayY[i]*outer);
    }
    radial.stroke();
    if(window.sonaRingLighting){
      radial.save();radial.fillStyle='#fff3ba';radial.shadowColor='#ffe5a4';radial.shadowBlur=6;
      for(let i=0;i<rays;i+=6){
        const a=accents[Math.round(i*count/rays)%count]||0;
        const r=.392+.10*a;
        radial.beginPath();radial.arc(rayX[i]*r,rayY[i]*r,.0048+.005*a,0,Math.PI*2);
        radial.globalAlpha=.64+.36*a;radial.fill();
      }
      radial.restore();
    }
  }
  // A compact block of 64 printable amplitude samples, no audio data.
  function publishBars(time){
    let packet='bars:';
    for(let i=0;i<count;i++)packet+=String.fromCharCode(33+Math.round(levels[i]*90));
    if(packet!==lastBars){send(packet);lastBars=packet;}
    lastPacket=time;
  }
  function advance(time){
    const dt=previous?Math.max(0,Math.min(75,time-previous)):16;
    previous=time;
    if(time-sampled>=6 || !sampled)sample(time);
    // Durations are in milliseconds, independent of refresh rate.
    const up=1-Math.exp(-dt/7),down=1-Math.exp(-dt/48);
    const ringUp=1-Math.exp(-dt/5),ringDown=1-Math.exp(-dt/30);
    for(let i=0;i<count;i++){
      const delta=peaks[i]-levels[i],pulse=peaks[i]-ringLevels[i];
      levels[i]+=delta*(delta>0?up:down);
      ringLevels[i]+=pulse*(pulse>0?ringUp:ringDown);
    }
    if(desktop && time-lastPacket>=7)publishBars(time);
  }
  function animate(time){
    frame=0;
    advance(time);
    if(showBars)draw();
    if(ringInView() && ringVisible)drawRing();
    frame=requestAnimationFrame(animate);
    window.SonaBoat?.syncCrest(time);
  }
  function sync(){
    const onRingPage=ringInView();
    if(!onRingPage && parkedSize){
      resize(parkedSize.width,parkedSize.height);
      parkedSize=null;
    }
    const usable=enabled && !!current && !!pen && !seek.disabled;
    const active=usable && !onRingPage;
    area.classList.toggle('meterWidth',usable);
    area.classList.toggle('meterEnabled',active);
    const playing=live && !!current && !audio.paused && !audio.seeking;
    // The ordinary slider remains usable when the moving spectrum fades out.
    const show=active && playing && !near && !held && !seeking && !seek.matches(':focus-visible');
    area.classList.toggle('showMeter',show);
    showBars=show && visible;
    const showRing=onRingPage && !!current && !!radial && ringVisible;
    const foreground=(showBars || showRing || window.SonaAir?.needsMeter) && !document.hidden;
    const running=playing && (foreground || desktop);
    audio.spectrum?.(!!audio.native && running);
    if(running){
      if(!ac)openTap();
      else if(ac.state==='suspended')ac.resume().catch(()=>{});
      if(!frame && !backgroundTick)previous=sampled=0;
    }
    if(playing && foreground){
      if(!frame)frame=requestAnimationFrame(animate);
    }else if(frame){
      cancelAnimationFrame(frame);frame=0;
    }
    // Minimized and tray WebViews can stop producing display frames.
    // Keep the single capture stream alive only while the desktop needs it.
    if(playing && desktop){
      if(!backgroundTick)backgroundTick=setInterval(()=>{
        const t=performance.now();
        if(!frame || t-previous>45)advance(t);
      },22);
    }else if(backgroundTick){
      clearInterval(backgroundTick);backgroundTick=0;
    }
    if(ac?.state==='running' && !running){
      const pending=ac;
      // Play may have resumed before the asynchronous suspend completes.
      pending.suspend().then(()=>{
        if(ac===pending && (frame || backgroundTick) && live)return pending.resume();
      }).catch(()=>{});
    }
    if(!frame && !document.hidden){
      if(showBars)draw();
      if(showRing)drawRing();
    }
  }
  function setRing(value){
    ringOn=!!value;
    if(!enabled && !ringOn && !desktop)closeTap();
    sync();
    if(ringInView() && ringVisible && frame)drawRing();
  }
  function setDesktop(value){
    desktop=!!value;lastBars='';
    if(!enabled && !ringOn && !desktop)closeTap();
    if(desktop)publishBars(performance.now());
    sync();
  }
  function enable(value){
    enabled=!!value;
    near=area.matches(':hover');
    if(!enabled && !ringOn && !desktop)closeTap();
    sync();
  }
  area.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch'){near=true;sync();}});
  area.addEventListener('pointerleave',()=>{near=false;sync();});
  seek.addEventListener('pointerdown',()=>{held=true;sync();});
  function release(){if(held){held=false;sync();}}
  window.addEventListener('pointerup',release,true);
  window.addEventListener('pointercancel',release,true);
  window.addEventListener('blur',()=>{near=held=false;sync();});
  seek.addEventListener('focus',sync);
  seek.addEventListener('blur',sync);
  seek.addEventListener('keydown',sync);
  seek.addEventListener('change',sync);
  // The host continues sending spectrum packets when WebView frames are
  // throttled in the tray. Never run a second foreground animation clock.
  audio.addEventListener('spectrum',()=>{
    const now=performance.now();
    if(desktop && live && (!frame || now-previous>45))advance(now);
  });
  audio.addEventListener('playing',()=>{live=true;sync();});
  for(const event of ['pause','waiting','ended','error','seeking'])audio.addEventListener(event,()=>{
    live=false;peaks.fill(0);levels.fill(0);ringLevels.fill(0);sampled=previous=0;
    if(desktop)publishBars(performance.now());
    sync();
  });
  audio.addEventListener('emptied',()=>{
    live=false;hadSignal=false;reference=-46;levels.fill(0);ringLevels.fill(0);peaks.fill(0);
    if(desktop)publishBars(performance.now());
    sync();
  });
  audio.addEventListener('loadedmetadata',sync);
  audio.addEventListener('seeked',()=>{if(!audio.paused)live=true;sync();});
  audio.addEventListener('timeupdate',()=>{if(!frame && !backgroundTick && (enabled || ringOn || desktop) && !document.hidden)sync();});
  document.addEventListener('visibilitychange',sync);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}).observe(canvas);
  new IntersectionObserver(([entry])=>{ringVisible=entry.isIntersecting;sync();}).observe($('#stage'));
  return {enable,sync,setRing,setCover,setDesktop,get airBands(){return levels;},get crest(){return crest;}};
})();
