// One persistent compositor per output; cue changes never recreate the background.
class SponsorPlayer{
 constructor(stage,{silent=false}={}){
  this.stage=stage;this.silent=silent;this.root=document.createElement('div');this.root.className='sponsor-output';stage.prepend(this.root);
  this.bg=this.video(true);this.bg.className='sponsor-background';this.bg.muted=true;this.bg.loop=true;this.root.append(this.bg);
  this.slots=[0,1].map(()=>{const box=document.createElement('div');box.className='sponsor-plane';const image=new Image(),video=this.video(false);box.append(image,video);this.root.append(box);return{box,image,video};});
  this.vb=this.video(false);this.vb.className='sponsor-vb';this.vb.style.display='none';this.root.append(this.vb);
  this.heading=new Image();this.heading.className='sponsor-heading';this.root.append(this.heading);
  this.preload=this.video(false);this.preload.className='sponsor-preload';this.preload.style.display='none';this.root.append(this.preload);this.index=0;this.music=new Audio();this.music.muted=true;this.music.preload='auto';this.musicStandby=new Audio();this.musicStandby.muted=true;this.musicStandby.preload='auto';this.musicNodes=[this.music,this.musicStandby];this.musicIndex=0;this.token=0;this.tracksStarted=0;
  this.audioMode=window.nativeAudio?.mode||'muted';this.status=document.createElement('div');this.status.className='media-error';this.root.append(this.status);
 }
 video(background){const v=document.createElement('video');v.playsInline=true;v.preload='auto';v.muted=true;v.loop=background;return v;}
 async audio(){
  if(this.context||this.silent||this.audioMode==='muted')return;this.context=new AudioContext({sampleRate:48000});this.master=this.context.createGain();this.master.gain.value=this.audioMode==='muted'?0:1;
  this.monitorGain=this.context.createGain();this.monitorGain.gain.value=0;this.master.connect(this.monitorGain);this.monitorGain.connect(this.context.destination);this.gains=new Map();
  for(const node of [...this.musicNodes,...this.slots.map(s=>s.video),this.vb]){const source=this.context.createMediaElementSource(node),gain=this.context.createGain();source.connect(gain);gain.connect(this.master);this.gains.set(node,gain);node.muted=false;}
  if(this.audioMode==='native'){
   await this.context.audioWorklet.addModule('/media-player/audio-capture.js');
   const processor=new AudioWorkletNode(this.context,'playout-capture',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]}),silence=this.context.createGain();silence.gain.value=0;
   this.capture=processor;this.master.connect(processor);processor.connect(silence);silence.connect(this.context.destination);
   processor.port.onmessage=e=>window.nativeAudio.write(e.data);
  }
  if(window.nativeAudio?.meter){
   await this.context.audioWorklet.addModule('/media-player/audio-meter.js');
   this.meter=new AudioWorkletNode(this.context,'playout-meter',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]});
   this.master.connect(this.meter);this.meter.connect(this.context.destination);this.meter.port.onmessage=e=>window.nativeAudio.meter(e.data.peak);
  }
  await this.configureMonitoring();
  window.nativeAudio?.onMonitorVolume?.(volume=>this.setMonitoringVolume(volume));
  await this.context.resume();
 }
 async configureMonitoring(){
  try{
   const config=await window.nativeAudio?.monitor?.()||{device:'off',volume:1};this.monitorConfig=config;
   if(config.device==='off'){this.setMonitoringVolume(0);window.nativeAudio?.monitorStatus?.({active:false});return;}
   let sink='default';
   if(config.device!=='default'){
    const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audiooutput'&&d.deviceId!=='default');
    const normalize=name=>name.replace(/ \((Built-in|Virtual|Aggregate)\)$/,'').trim();
    const matches=devices.filter(d=>d.deviceId===config.device||normalize(d.label)===normalize(config.name));
    if(matches.length!==1)throw Error('Monitoring device is missing or ambiguous: '+config.name);
    sink=matches[0].deviceId;
   }
   await this.context.setSinkId(sink);this.setMonitoringVolume(config.volume);window.nativeAudio?.monitorStatus?.({active:true});
  }catch(error){this.setMonitoringVolume(0);window.nativeAudio?.monitorStatus?.({error:error.message});}
 }
 setMonitoringVolume(volume){if(!this.monitorGain)return;const gain=this.monitorGain.gain;gain.cancelScheduledValues(this.context.currentTime);gain.setTargetAtTime(this.monitorConfig?.device==='off'?0:Math.max(0,Math.min(1,volume)),this.context.currentTime,.02);}
 gain(node,value,ms=0,curved=false){if(this.gains?.has(node)){
  const p=this.gains.get(node).gain,t=this.context.currentTime,start=p.value;p.cancelScheduledValues(t);p.setValueAtTime(start,t);
  if(curved&&ms>0&&value<start){const points=Float32Array.from({length:129},(_,i)=>value+(start-value)*Math.pow(1-i/128,2.5));p.setValueCurveAtTime(points,t,ms/1000);}
  else p.linearRampToValueAtTime(value,t+ms/1000);
 }else node.muted=true;}

 url(id){return this.session?.media?.[id]?.url;}
 async play(node){try{await node.play();}catch(error){if(error.name!=='AbortError')this.status.textContent=`Playback: ${error.message}`;}}
 musicStop(ms=0){
  this.musicGeneration=(this.musicGeneration||0)+1;this.musicFadeEndAt=Date.now()+ms;clearTimeout(this.musicTimer);clearTimeout(this.musicPause);clearTimeout(this.musicCrossfadePause);
  for(const node of this.musicNodes){node.onended=null;node.ontimeupdate=null;this.gain(node,0,ms,true);}
  this.musicPause=setTimeout(()=>this.musicNodes.forEach(node=>node.pause()),ms+30);
 }

 remainingSlides(){const s=this.session;if(s.mode==='slides'||s.looping)return Infinity;let time=Math.max(0,s.stepAt+(s.entries[s.step]?.durationMs||0)-Date.now());for(let i=s.step+1;i<s.entries.length;i++){if(s.entries[i].type==='video')break;time+=s.entries[i].durationMs||0;}return time;}
 musicStart(initial=true,overlapMs=0){
  if(this.silent||this.audioMode==='muted'||!this.session?.config)return;const tracks=this.session.config.music.filter(t=>this.url(t.assetId));if(!tracks.length)return;
  const track=tracks[this.musicIndex%tracks.length],remaining=this.remainingSlides(),duration=this.session.media[track.assetId].duration*1000,fade=6000;
  if(!initial&&remaining<duration+fade)return; // Leave silence rather than start a track that cannot fit.
  this.musicFadeEndAt=0;clearTimeout(this.musicPause);clearTimeout(this.musicCrossfadePause);
  const outgoing=this.music;outgoing.onended=null;outgoing.ontimeupdate=null;
  if(overlapMs>0){this.music=this.musicStandby;this.musicStandby=outgoing;this.gain(this.music,0);}
  else{this.musicNodes.forEach(node=>{node.pause();this.gain(node,0);});this.gain(this.music,1);}

  const generation=this.musicGeneration=(this.musicGeneration||0)+1;if(this.music.getAttribute('src')!==this.url(track.assetId))this.music.src=this.url(track.assetId);this.musicIndex=(this.musicIndex+1)%tracks.length;
  const incoming=this.music;this.play(incoming).then(()=>{if(generation!==this.musicGeneration||incoming.paused)return;
   if(overlapMs>0){this.gain(outgoing,0,overlapMs);this.gain(incoming,1,overlapMs);this.musicCrossfadePause=setTimeout(()=>{outgoing.pause();this.prepareNextMusic();},overlapMs+30);}else this.gain(incoming,1);
   if(this.sceneType==='slide'&&this.session?.mode!=='logo')this.scheduleVideoMusicFade();
   this.prepareNextMusic();
  });
  this.music.onended=()=>{if(this.sceneType==='slide'&&this.session.mode!=='logo')this.musicStart(false);};
  this.music.ontimeupdate=()=>{if(this.music===incoming&&this.sceneType==='slide'&&this.session?.mode!=='logo'&&!Number.isFinite(this.remainingSlides())&&Number.isFinite(incoming.duration)&&incoming.duration-incoming.currentTime<=2&&incoming.duration>2)this.musicStart(false,2000);};
  clearTimeout(this.musicTimer); // Fade only once the incoming video is decoded and starts.
 }
 prepareNextMusic(){
  if(!this.session?.config||Number.isFinite(this.remainingSlides()))return;
  const tracks=this.session.config.music.filter(t=>this.url(t.assetId));if(!tracks.length)return;
  const url=this.url(tracks[this.musicIndex%tracks.length].assetId),standby=this.musicStandby;
  if(standby===this.music||!standby.paused)return;
  this.gain(standby,0);if(standby.getAttribute('src')!==url){standby.src=url;standby.load();}else if(standby.readyState>=1)standby.currentTime=0;
 }
 scheduleVideoMusicFade(){
  clearTimeout(this.musicTimer);const remaining=this.remainingSlides();
  if(!Number.isFinite(remaining)||this.music.paused||this.musicFadeEndAt>Date.now())return;
  const videoAt=Date.now()+remaining;
  this.musicTimer=setTimeout(()=>this.musicStop(6000),Math.max(0,videoAt-Date.now()-4000));
 }
  preloadNext(session){
    if(!session||session.mode==='logo'||session.mode==='empty'||session.mode==='image')return;
    const upcoming=session.looping?session.loop:session.entries;if(!upcoming)return;
    const start=(session.looping?session.loopIndex:session.step)+1;
    const next=upcoming.slice(start,start+4).find(entry=>entry.type==='video'&&this.url(entry.assetId));
    if(!next)return;
    const url=this.url(next.assetId);
    if(this.preload.dataset.url!==url){this.preload.dataset.url=url;this.preload.src=url;this.preload.load();}
  }
 async renderVideo(session,{join=false}={}){
    const key=`${session.id}:${session.playing?1:0}:${session.fading?1:0}:${session.startedAt||0}:${session.fadeStartedAt||0}`;
    if(this.videoKey===key)return;
    this.videoKey=key;this.session=session;
    // A previous EMPTY cue leaves a delayed resetMedia() pending; cancel it so a
    // freshly cued VB frame is not wiped out about a second later.
    clearTimeout(this.clearTimer);this.clearTimer=null;
    this.visualFade?.cancel();this.visualFade=null;
    cancelAnimationFrame(this.videoFadeRaf);this.videoFadeRaf=null;
    const token=++this.token;
    this.root.style.transition='none';this.root.style.opacity='1';
    this.bg.pause();this.bg.style.opacity=0;
    for(const slot of this.slots){slot.video.pause();slot.box.style.opacity=0;}
    const url=this.url(session.assetId);
    if(!url){this.status.textContent='Video unavailable';return;}
    if(this.vb.dataset.url!==url){this.vb.dataset.url=url;this.vb.src=url;this.vb.load();}
    this.vb.style.display='block';this.vb.style.transition='none';this.vb.style.opacity='1';
    if(this.vb.readyState<2)await new Promise((resolve,reject)=>{this.vb.addEventListener('loadeddata',resolve,{once:true});this.vb.addEventListener('error',()=>reject(Error('Video load failed')),{once:true});}).catch(error=>{this.status.textContent=error.message;});
    if(token!==this.token)return;
    if(!session.playing){this.vb.pause();this.vb.currentTime=0;this.gain(this.vb,0);this.status.textContent='';return;}
    await this.audio();if(token!==this.token)return;
    const duration=session.durationMs||Math.round((this.vb.duration||0)*1000);
    const elapsed=Math.max(0,Date.now()-(session.startedAt||Date.now()));
    if(elapsed>=duration){this.vb.pause();this.vb.style.opacity=0;this.gain(this.vb,0);return;}
    this.vb.currentTime=elapsed/1000;this.gain(this.vb,1);await this.play(this.vb);
    if(session.fading){
     const fadeMs=2000,fadeLeft=Math.max(0,fadeMs-(Date.now()-(session.fadeStartedAt||Date.now())));
     this.vb.style.transition='none';this.vb.style.opacity=String(fadeMs?Math.min(1,fadeLeft/fadeMs):0);
     this.fadeVideo(fadeLeft);this.gain(this.vb,0,fadeLeft,true);
    }
  }
  fadeVideo(ms){
    cancelAnimationFrame(this.videoFadeRaf);this.videoFadeRaf=null;
    const el=this.vb,start=performance.now(),from=Number(getComputedStyle(el).opacity)||0;
    if(ms<=0){el.style.opacity='0';return;}
    const step=now=>{const p=Math.min(1,(now-start)/ms);el.style.opacity=String(from*(1-p));if(p<1)this.videoFadeRaf=requestAnimationFrame(step);else this.videoFadeRaf=null;};
    this.videoFadeRaf=requestAnimationFrame(step);
  }
  resetVideo(){
    cancelAnimationFrame(this.videoFadeRaf);this.videoFadeRaf=null;
    clearTimeout(this.videoFadeTimer);clearTimeout(this.videoEndTimer);
    if(!this.vb)return;
    this.vb.pause();this.vb.style.transition='none';this.vb.style.opacity=0;this.vb.style.display='none';this.vb.removeAttribute('src');this.vb.load();delete this.vb.dataset.url;this.videoKey=null;
  }
 async render(session,{join=false}={}){
  if(session?.mode==='video'){return this.renderVideo(session,{join});}
  if(this.vb&&this.vb.style.display!=='none')this.resetVideo();
  if(!session){if(this.session)this.clear(1500,6000);this.session=null;return;}
  const previous=this.session,changed=previous?.id!==session.id;this.session=session;
  if(!changed&&this.renderKey===`${session.step}:${session.loopIndex}:${session.looping}:${session.stepAt}`)return;
  if(this.clearTimer||!previous||previous.mode==='empty'){
   clearTimeout(this.clearTimer);this.clearTimer=null;this.resetMedia();
   this.root.style.transition='none';this.root.style.opacity=0;void this.root.offsetWidth;
  }
  this.renderKey=`${session.step}:${session.loopIndex}:${session.looping}:${session.stepAt}`;const token=++this.token;
  await this.audio();if(token!==this.token)return;
  clearTimeout(this.bgPause);
  const fade=join?0:(session.mode==='image'||session.mode==='empty')?(session.fadeMs??1000):(session.config?.crossfadeMs??1000);this.root.style.transition=`opacity ${fade}ms linear`;this.root.style.opacity=join?'0':'1';this.status.textContent='';
  if(session.mode==='empty'){this.clear(join?0:session.fadeMs||1500,join?0:session.audioFadeMs??session.fadeMs??1500);return;}
  if(session.mode==='image'&&!session.useBackground){
   this.musicStop(fade);this.heading.style.opacity=0;this.bg.style.opacity=0;await this.show({type:'slide',assetId:session.assetId,header:false},fade,token);if(join&&token===this.token)this.root.style.opacity='1';return;
  }
  const bgUrl=this.url(session.config.background);if(this.bg.dataset.url!==bgUrl){this.bg.dataset.url=bgUrl;this.bg.src=bgUrl;this.play(this.bg);}this.bg.style.opacity=1;if(this.bg.paused)this.play(this.bg);
  if(join){
   try{
    if(this.bg.readyState<1)await new Promise((resolve,reject)=>{this.bg.addEventListener('loadedmetadata',resolve,{once:true});this.bg.addEventListener('error',reject,{once:true});});
    if(token!==this.token)return;
    if(Number.isFinite(this.bg.duration)&&this.bg.duration>0){this.bg.currentTime=Math.max(0,(Date.now()-(session.backgroundStartedAt||session.startedAt||session.stepAt))/1000)%this.bg.duration;if(this.bg.seeking)await new Promise(resolve=>this.bg.addEventListener('seeked',resolve,{once:true}));}
   }catch{}
  }
  if(session.mode==='image'){
   this.sceneType='slide';this.musicStop(fade);this.heading.style.opacity=0;await this.show({type:'slide',assetId:session.assetId,header:false},fade,token);if(join&&token===this.token)this.root.style.opacity='1';return;
  }
  let entry=session.looping?session.loop[session.loopIndex%session.loop.length]:session.entries[session.step];if(!entry)return;
  const settling=entry.type==='settle';if(settling)entry={type:'slide',assetId:session.config.logo,header:false};
  const was=this.sceneType;this.sceneType=settling?'settle':entry.type;
  if(session.mode==='logo')this.musicStop(session.fadeMs??session.config.longFadeMs??6000);
  else if(settling)this.musicStop(0);
  else if(entry.type==='video'){/* Keep the outgoing music until video playback starts. */}
  else if(was==='video'||was==='settle'||!previous||previous.mode==='logo'||previous.mode==='empty'||previous.mode==='image'||changed)this.musicStart(true);
  if(entry.type==='slide'&&!settling&&session.mode!=='logo'){
   clearTimeout(this.musicTimer);
   if(!changed&&previous?.manualTakeAt!==session.manualTakeAt&&!this.music.paused){clearTimeout(this.musicPause);this.gain(this.music,1,300);}
   this.scheduleVideoMusicFade();
  }
  const headerUrl=this.url(session.config.heading);if(headerUrl&&this.heading.dataset.url!==headerUrl){this.heading.dataset.url=headerUrl;this.heading.src=headerUrl;}
  this.heading.style.transition=`opacity ${fade}ms linear`;this.heading.style.opacity=entry.header?'1':'0';
  await this.show(entry,fade,token);
  if(join&&token===this.token){this.root.style.transition='none';this.root.style.opacity='1';}
  // Decode upcoming stills in advance; the browser cache keeps swaps cheap.
  const upcoming=session.looping?session.loop:session.entries;
  for(const next of upcoming.slice((session.looping?session.loopIndex:session.step)+1,(session.looping?session.loopIndex:session.step)+3)){if(next.type==='slide'&&this.url(next.assetId)){const image=new Image();image.src=this.url(next.assetId);image.decode().catch(()=>{});}}
  this.preloadNext(session);
 }
 async show(entry,fade,token){
  const url=this.url(entry.assetId);if(!url){this.status.textContent='Media unavailable';return;}
  const old=this.slots[this.index],next=this.slots[1-this.index];clearTimeout(next.cleanup);
  const slideIndex=this.session.config?.slides.findIndex(s=>s.assetId===entry.assetId)??-1;
  const slide=slideIndex>=0?this.session.config.slides[slideIndex]:null;
  const opaque=entry.type==='video'||(this.session.mode==='image'&&!this.session.useBackground)||(slide&&(slide.fullScreen??slideIndex>=4));
  // Retain an identical still plane. Music, automation and heading state have
  // already been updated by render(); a new cue does not require a new picture.
  if(entry.type==='slide'&&old.visualURL===url&&old.opaque===Boolean(opaque)&&old.image.style.display==='block'&&old.box.style.opacity==='1')return;
  next.box.style.transition='none';next.box.style.opacity=0;next.box.style.zIndex=2;old.box.style.zIndex=1;
  next.box.style.background=opaque?'#000':'transparent';if(opaque&&old.opaque){old.box.style.transition='none';old.box.style.opacity=1;}next.video.pause();next.video.style.display='none';next.image.style.display='none';
  if(entry.type==='video'){
   next.video.style.display='block';if(next.video.dataset.url!==url){next.video.dataset.url=url;next.video.src=url;}
   try{await new Promise((resolve,reject)=>{if(next.video.readyState>=2)return resolve();next.video.onloadeddata=resolve;next.video.onerror=()=>reject(Error('Video decode failed'));});}catch(error){if(token===this.token)this.status.textContent=error.message;return;}
   if(token!==this.token)return;
   const elapsed=Math.max(0,(Date.now()-this.session.stepAt)/1000);if(elapsed<next.video.duration){
    next.video.currentTime=elapsed;
    if(next.video.seeking)await new Promise(resolve=>next.video.addEventListener('seeked',resolve,{once:true}));
    if(token!==this.token)return;
   }
   this.gain(next.video,1);await this.play(next.video);
   if(token===this.token){clearTimeout(this.musicTimer);if(!(this.musicFadeEndAt>Date.now()))this.musicStop(6000);}
  }else{next.image.style.display='block';next.image.src=url;try{await next.image.decode();}catch{if(token===this.token)this.status.textContent='Image decode failed';return;}}
  if(token!==this.token)return;
  // Two opaque planes must use an over-dissolve: fading both would expose the
  // moving background (25% at the midpoint). Transparent artwork still fades
  // both ways so its transparent areas return smoothly to the shared background.
  const covered=Boolean(opaque&&old.opaque);
  if(covered){old.box.style.transition='none';old.box.style.opacity=1;}
  void next.box.offsetWidth;
  next.box.style.transition=`opacity ${fade}ms linear`;old.box.style.transition=covered?'none':`opacity ${fade}ms linear`;
  next.box.style.opacity=1;if(!covered)old.box.style.opacity=0;next.opaque=Boolean(opaque);next.visualURL=url;
  this.gain(old.video,0,Math.min(100,fade));old.cleanup=setTimeout(()=>{old.video.pause();old.box.style.transition='none';old.box.style.opacity=0;},fade+20);this.index=1-this.index;
 }
 resetMedia(){
  this.resetVideo();
  this.visualFade?.cancel();this.visualFade=null;
  clearTimeout(this.musicTimer);clearTimeout(this.musicPause);clearTimeout(this.musicCrossfadePause);clearTimeout(this.bgPause);
  for(const slot of this.slots){clearTimeout(slot.cleanup);this.gain(slot.video,0);slot.video.pause();slot.video.removeAttribute('src');slot.video.load();delete slot.video.dataset.url;slot.image.removeAttribute('src');slot.box.style.transition='none';slot.box.style.opacity=0;slot.box.style.background='transparent';slot.opaque=false;slot.visualURL=null;}
  this.bg.pause();this.bg.removeAttribute('src');this.bg.load();delete this.bg.dataset.url;
  this.heading.style.transition='none';this.heading.style.opacity=0;this.heading.removeAttribute('src');delete this.heading.dataset.url;
  this.preload.pause();this.preload.removeAttribute('src');this.preload.load();delete this.preload.dataset.url;
  this.musicGeneration=(this.musicGeneration||0)+1;for(const node of this.musicNodes){node.onended=null;node.ontimeupdate=null;this.gain(node,0);node.pause();node.removeAttribute('src');node.load();}
  this.index=0;this.sceneType=null;this.renderKey=null;
 }
 clear(ms,audioMs=ms){
  const token=++this.token;clearTimeout(this.clearTimer);
  const opacity=Number(getComputedStyle(this.root).opacity);this.visualFade?.cancel();this.visualFade=null;
  this.root.style.transition='none';this.root.style.opacity=0;
  if(ms>0&&opacity>0)this.visualFade=this.root.animate([{opacity},{opacity:0}],{duration:ms,easing:'linear',fill:'forwards'});
  this.musicStop(audioMs);
  for(const slot of this.slots){clearTimeout(slot.cleanup);this.gain(slot.video,0,audioMs,true);}
  this.clearTimer=setTimeout(()=>{if(token!==this.token)return;this.resetMedia();this.clearTimer=null;},Math.max(ms,audioMs)+30);
 }
}
window.SponsorPlayer=SponsorPlayer;
