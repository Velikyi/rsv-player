const sponsorOpen=new Set();let mediaAssets={},mediaPoll;
const mediaKinds=['sponsor','empty','image','video'];
function durationLabel(seconds){return Number.isFinite(seconds)?`${Math.floor(seconds/60)}:${String(Math.round(seconds%60)).padStart(2,'0')}`:'';}
async function readMedia(){try{mediaAssets=await(await fetch('/api/media')).json();}catch{}}
readMedia().then(()=>{if(typeof state!=='undefined'&&state&&!document.activeElement?.isContentEditable)render();});
 function assetRow(label,assetId,kind,assign,extra){
  const row=el('div',undefined,'media-element'),asset=mediaAssets[assetId];
  const text=el('div',undefined,'media-element-name');text.append(el('strong',label),el('small',asset?`${asset.name} · ${asset.status}${asset.duration?' · '+durationLabel(asset.duration):''}${asset.loudness?.verified?' · −23 LUFS':''}${asset.error?' · '+asset.error:''}`:'Drop a file or choose media'));
  if(asset?.kind==='image'&&asset.status==='ready'){const thumb=el('img');thumb.src=asset.url;thumb.alt='';row.append(thumb);}
  row.append(text);
  if(mode==='edit'){
   const choose=el('select');choose.setAttribute('aria-label',`Media for ${label}`);choose.append(new Option('Select media…',''));for(const a of Object.values(mediaAssets).filter(a=>a.kind===kind||a.status!=='ready'))choose.append(new Option(a.name+(a.status==='ready'?'':` (${a.status})`),a.id));choose.value=assetId||'';choose.onchange=()=>assign(choose.value||null);row.append(choose);
   const input=el('input');input.type='file';input.accept=kind==='image'?'image/png,image/jpeg,image/webp':kind==='audio'?'audio/*':'video/*';input.hidden=true;
   const upload=el('button','Replace');upload.type='button';upload.onclick=()=>input.click();row.append(upload,input);
   async function put(file){if(!file)return;row.classList.add('processing');text.querySelector('small').textContent='Uploading…';try{const r=await fetch(`/api/media/upload?name=${encodeURIComponent(file.name)}${label==='Background loop'?'&background=1':''}`,{method:'POST',body:file});const asset=await r.json();if(!r.ok)throw Error(asset.error);mediaAssets[asset.id]=asset;await assign(asset.id);}catch(error){$('message').textContent=error.message;}finally{row.classList.remove('processing');}}
   input.onchange=()=>put(input.files[0]);row.ondragover=e=>{e.preventDefault();e.stopPropagation();row.classList.add('drop-hover');};row.ondragleave=()=>row.classList.remove('drop-hover');row.ondrop=e=>{e.preventDefault();e.stopPropagation();row.classList.remove('drop-hover');put(e.dataTransfer.files[0]);};
  }
  if(extra)extra(row);return row;
 }

function renderSpecialSettings(cue,card){
 const button=el('button',sponsorOpen.has(cue.id)?'▾':'▸','song-toggle');button.type='button';button.setAttribute('aria-label',`Media elements for ${cue.name}`);button.onclick=e=>{e.stopPropagation();sponsorOpen.has(cue.id)?sponsorOpen.delete(cue.id):sponsorOpen.add(cue.id);render();};card.querySelector('.cue-top').prepend(button);
 if(!sponsorOpen.has(cue.id))return;
 const wrap=el('div',undefined,'sponsor-editor');wrap.onclick=e=>e.stopPropagation();wrap.onkeydown=e=>e.stopPropagation();card.append(wrap);
 const config=state.projects.find(p=>p.id===state.projectId).sponsor;
 async function save(next){await send({action:'sponsor-save',config:next});}
 function changeList(key,id,patch){const c=structuredClone(config);Object.assign(c[key].find(x=>x.id===id),patch);return save(c);}
 if(cue.kind==='empty'){
  const row=el('div',undefined,'sponsor-controls'),targetLabel=el('label','Channel '),target=el('select'),overrideLabel=el('label','Disable sponsor lock '),override=el('input');
  target.append(new Option('GFX','graphics'),new Option('VB / STK','media'));target.value=cue.outputScope||'media';override.type='checkbox';override.checked=Boolean(cue.disableLock);
  const saveClear=()=>send({action:'empty-save',id:cue.id,outputScope:target.value,disableLock:override.checked});target.onchange=saveClear;override.onchange=saveClear;targetLabel.append(target);overrideLabel.append(override);row.append(targetLabel,overrideLabel);wrap.append(row);return;
 }
 if(cue.kind==='image'){wrap.append(assetRow('Full-screen image',cue.assetId,'image',assetId=>send({action:'image-save',id:cue.id,assetId})));return;}
 if(!config){wrap.append(el('small','Add a sponsor configuration first.'));return;}
 const modeRow=el('div',undefined,'sponsor-controls'),select=el('select');for(const [value,name]of [['full','Slides + videos'],['slides','Slides only'],['logo','Logo hold']])select.append(new Option(name,value));select.value=cue.sponsorMode;select.disabled=mode!=='edit';select.onchange=()=>send({action:'sponsor-cue-save',id:cue.id,sponsorMode:select.value,longFade:cue.longFade});modeRow.append(select);
 const fade=el('label','Long music fade '),check=el('input');check.type='checkbox';check.checked=cue.longFade;check.disabled=mode!=='edit';check.onchange=()=>send({action:'sponsor-cue-save',id:cue.id,sponsorMode:cue.sponsorMode,longFade:check.checked});fade.append(check);modeRow.append(fade);if(cue.sponsorMode==='logo'){const label=el('label','Final logo · release sponsor lock '),unlock=el('input');unlock.type='checkbox';unlock.checked=Boolean(cue.sponsorFinal);unlock.disabled=mode!=='edit';unlock.onchange=()=>send({action:'sponsor-cue-save',id:cue.id,sponsorMode:cue.sponsorMode,longFade:cue.longFade,sponsorFinal:unlock.checked});label.append(unlock);modeRow.append(label);}wrap.append(modeRow,el('small','Shared project media · changes apply on the next take','hint'));
 const settings=el('div',undefined,'sponsor-controls');
 for(const [key,label,type]of [['targetPlays','Plays per video','number'],['startTime','Planned start','time'],['deadline','Video deadline','time'],['safetyMs','Safety (seconds)','number']]){const l=el('label',label),input=el('input');input.type=type;input.value=key==='safetyMs'?config[key]/1000:config[key]||(key==='startTime'?'18:00':'');input.disabled=mode!=='edit';if(type==='number'){input.min=key==='safetyMs'?0:1;input.max=key==='targetPlays'?30:60;}input.onchange=()=>save({...config,[key]:type==='number'?Number(input.value)*(key==='safetyMs'?1000:1):input.value});l.append(input);settings.append(l);}wrap.append(settings);
 for(const [key,name,kind]of [['background','Background loop','video'],['logo','Concert logo','image'],['heading','Sponsor heading · full HD overlay','image']])wrap.append(assetRow(name,config[key],kind,assetId=>save({...config,[key]:assetId})));
 const heading=mediaAssets[config.heading];if(heading&&heading.status==='ready'&&(heading.width!==1920||heading.height!==1080))wrap.append(el('p',`Heading is ${heading.width}×${heading.height}; replace with the full-HD overlay before playing slides.`,'media-warning'));
 for(const [key,title,kind]of [['slides','Slides · shown twice per block','image'],['videos','Sponsor videos · A then B','video'],['music','Music playlist · preferred order','audio']]){
  wrap.append(el('h4',title));const list=el('div',undefined,'media-list');wrap.append(list);
  config[key].forEach((item,index)=>{
   const shell=el('div',undefined,'media-shell');shell.dataset.cueId=item.id;
   const grip=el('button','☰','media-grip');grip.type='button';grip.disabled=mode!=='edit';grip.setAttribute('aria-label',`Reorder ${item.name}`);shell.append(grip);
   const row=assetRow(item.name,item.assetId,kind,assetId=>changeList(key,item.id,{assetId}),row=>{
    if(key==='videos'){const group=el('select');group.append(new Option('Group A','A'),new Option('Group B','B'));group.value=item.group;group.disabled=mode!=='edit';group.onchange=()=>changeList(key,item.id,{group:group.value});row.append(group);}
    if(key==='slides'){const label=el('label','Heading '),check=el('input');check.type='checkbox';check.checked=item.header;check.disabled=mode!=='edit';check.onchange=()=>changeList(key,item.id,{header:check.checked});label.append(check);row.append(label);}
    if(mode==='edit'){const name=el('input');name.value=item.name;name.setAttribute('aria-label',`Name for ${item.name}`);name.onchange=()=>changeList(key,item.id,{name:name.value});row.append(name);const remove=el('button','−');remove.type='button';remove.setAttribute('aria-label',`Remove ${item.name}`);remove.onclick=()=>{const c=structuredClone(config);c[key]=c[key].filter(v=>v.id!==item.id);save(c);};row.append(remove);}
   });shell.append(row);list.append(shell);
   makeCueSortable(grip,shell,{id:item.id,onStart:()=>dragCue=cue.id,onFinish:()=>dragCue=null,onDrop:target=>{const c=structuredClone(config),items=c[key],old=items.findIndex(x=>x.id===item.id),[value]=items.splice(old,1);const anchor=items.findIndex(x=>x.id===(target.beforeId||target.afterId));items.splice(anchor+(target.afterId?1:0),0,value);save(c);}});
  });
  if(mode==='edit'){const plus=el('button','+','cue-add');plus.type='button';plus.setAttribute('aria-label',`Add ${title}`);plus.onclick=()=>{const c=structuredClone(config);c[key].push({id:crypto.randomUUID(),name:`${key==='music'?'Track':key==='videos'?'Video':'Slide'} ${c[key].length+1}`,assetId:null,...(key==='videos'?{group:'B'}:key==='slides'?{header:true}:{})});save(c);};wrap.append(plus);}
 }
 const info=el('p','Calculating timing…','hint');wrap.append(info);fetch('/api/sponsor-plan').then(r=>r.json()).then(p=>{if(p)info.textContent=`${p.plays}/${p.requestedPlays} complete video runs · ${p.slideCount} slides per block · ${(p.holdMs/1000).toFixed(2)} s hold + 1 s crossfade${p.missingCount?' · media still missing':''} · after the video deadline: slides loop indefinitely`;}).catch(()=>{});
}
mediaPoll=setInterval(async()=>{const before=JSON.stringify(mediaAssets);await readMedia();if(state&&JSON.stringify(mediaAssets)!==before&&(sponsorOpen.size||state.rundown.some(c=>c.kind==='image'||c.kind==='video'))&&!dragCue&&!document.activeElement?.matches('input,select,[contenteditable=true]'))render();},2000);


function renderVbCue(cue,card){
 card.classList.add('cue-simple-media','cue-image','cue-video');card.querySelector('.cue-top').append(el('span','VB / STK','cue-route'));
 const asset=mediaAssets[cue.assetId],frame=el('button',undefined,'cue-image-frame');frame.type='button';
 frame.setAttribute('aria-label',mode==='edit'?`Choose video for ${cue.name}`:`Trigger ${cue.name}`);
 if(asset?.kind==='video'&&asset.status==='ready'){const video=el('video');video.src=asset.url;video.muted=true;video.playsInline=true;video.preload='metadata';video.onloadedmetadata=()=>{try{video.currentTime=0.05;}catch{}};frame.append(video);}
 const label=el('span',asset?.status==='ready'?(mode==='edit'?'Replace video':''):asset?.status&&asset.status!=='ready'?asset.status==='error'?'Video failed · choose another':'Preparing video…':'Drop video or click to browse','cue-image-label');
 if(label.textContent)frame.append(label);card.append(frame);
 if(mode!=='edit'){frame.onclick=e=>{e.stopPropagation();send({action:'trigger',id:cue.id});};return;}
 const input=el('input');input.type='file';input.accept='video/mp4,video/quicktime,video/x-m4v';input.hidden=true;input.setAttribute('aria-label',`Video file for ${cue.name}`);card.append(input);
 frame.onclick=e=>{e.stopPropagation();input.click();};input.onclick=e=>e.stopPropagation();input.onchange=()=>put(input.files[0]);
 frame.ondragover=e=>{e.preventDefault();e.stopPropagation();frame.classList.add('drop-hover');};frame.ondragleave=()=>frame.classList.remove('drop-hover');
 frame.ondrop=e=>{e.preventDefault();e.stopPropagation();frame.classList.remove('drop-hover');put(e.dataTransfer.files[0]);};
 async function put(file){
  if(!file)return;if(!/\.(mp4|mov|m4v)$/i.test(file.name)){label.textContent='Choose an MP4, MOV or M4V video';if(!label.isConnected)frame.append(label);return;}
  frame.disabled=true;label.textContent='Uploading…';if(!label.isConnected)frame.append(label);
  try{const response=await fetch('/api/media/upload?name='+encodeURIComponent(file.name),{method:'POST',body:file}),asset=await response.json();if(!response.ok)throw Error(asset.error);mediaAssets[asset.id]=asset;await send({action:'video-save',id:cue.id,assetId:asset.id});render();}
  catch(error){$('message').textContent=error.message;label.textContent='Upload failed · try again';}finally{frame.disabled=false;}
 }
}
function renderSpecial(cue,card){
 const session=state.mediaSession,active=session?.cueId===cue.id&&session.mode!=='empty';
 if(cue.kind==='video'){renderVbCue(cue,card);return;}
 const gear=el('button','⚙','cue-settings');gear.type='button';gear.setAttribute('aria-label',`Configure ${cue.name}`);gear.onclick=e=>{e.stopPropagation();const url=`sponsor-settings.html?project=${encodeURIComponent(state.projectId)}&rundown=${encodeURIComponent(state.rundownId)}&cue=${encodeURIComponent(cue.id)}&lane=${controllerPane||'graphics'}`;if(parent!==window)parent.postMessage({type:'html-player-open-settings',url,title:cue.name},location.origin);else window.open(url,'sponsor-settings','width=1000,height=800');};
 if(cue.kind!=='image')card.querySelector('.cue-top').append(gear);if(cue.kind==='empty'){const route=el('span',cue.outputScope==='graphics'?'GFX':'VB / STK','cue-route');card.querySelector('.cue-top').insertBefore(route,gear);}
 if(cue.kind==='image'){renderImageCue(cue,card);return;}
 if(cue.kind==='empty'||cue.kind==='image'||cue.sponsorMode==='logo'){card.classList.add('cue-simple-media');return;}
 const toggle=el('button',sponsorOpen.has(cue.id)?'▾':'▸','song-toggle');toggle.type='button';toggle.setAttribute('aria-label',`Elements for ${cue.name}`);toggle.setAttribute('aria-expanded',String(sponsorOpen.has(cue.id)));toggle.onclick=e=>{e.stopPropagation();sponsorOpen.has(cue.id)?sponsorOpen.delete(cue.id):sponsorOpen.add(cue.id);render();};card.classList.add('cue-sponsor');card.querySelector('.cue-top').insertBefore(toggle,gear);
 const status=el('div',undefined,'sponsor-live-status');status.dataset.sponsorStatus=cue.id;
 const labels=el('div',undefined,'sponsor-status-labels');labels.append(el('span','Ready','sponsor-current-label'),el('small','','sponsor-next-label'));
 const clock=el('div',undefined,'sponsor-clock'),counter=el('output','—','sponsor-seconds');counter.setAttribute('aria-label','Remaining seconds');
 const track=el('div',undefined,'sponsor-time-track');track.append(el('div',undefined,'sponsor-time-fill'));clock.append(counter,track);status.append(labels,clock);card.querySelector('.cue-top').insertBefore(status,toggle);
 if(!sponsorOpen.has(cue.id)){updateSponsorStatus();return;}
 const config=state.projects.find(p=>p.id===state.projectId).sponsor;if(!config)return;
 const list=el('div',undefined,'sponsor-playlist');list.onclick=e=>e.stopPropagation();card.append(list);
 function row(name,assetId,type,header=false){
  const item=el('button',undefined,'sponsor-play-item');item.type='button';item.dataset.sponsorAsset=assetId||'';item.dataset.sponsorCue=cue.id;item.setAttribute('aria-label',`Take ${name}`);
  item.append(el('span',type==='video'?'▶':'▧','media-type-icon'),el('span',name,'sponsor-item-title'));
  const asset=mediaAssets[assetId];if(type==='video'&&asset)item.append(el('small',durationLabel(asset.duration),'hint'));
  item.disabled=!assetId||asset?.status!=='ready';
  item.onclick=e=>{e.stopPropagation();if(mode==='run')send({action:'sponsor-take',id:cue.id,assetId});else{const payload={name,template:`/media-player/preview.html?cue=${encodeURIComponent(cue.id)}&asset=${encodeURIComponent(assetId)}&header=${header?'1':'0'}`,data:{}};$('preview').contentWindow.postMessage({type:'html-player-edit-preview',cue:payload},location.origin);}};
  list.append(item);
 }
 row('Logo',config.logo,'slide');
 if(cue.sponsorMode!=='logo'){
  for(const slide of config.slides)row(slide.name,slide.assetId,'slide',slide.header);
  if(cue.sponsorMode==='full')for(const group of ['A','B']){list.append(el('div',`Video group ${group}`,'sponsor-group-label'));for(const video of config.videos.filter(v=>v.group===group))row(video.name,video.assetId,'video');}
 }
 updateSponsorStatus();
}
function updateSponsorStatus(){
 if(!state)return;const s=state.mediaSession;
 const entry=s&&(s.looping?s.loop?.[s.loopIndex%s.loop.length]:s.entries?.[s.step]);
 const next=s&&(s.looping?s.loop?.[(s.loopIndex+1)%s.loop.length]:s.entries?.[s.step+1]||s.loop?.[0]);
 for(const status of document.querySelectorAll('[data-sponsor-status]')){
  const label=status.querySelector('.sponsor-current-label'),nextLabel=status.querySelector('.sponsor-next-label'),counter=status.querySelector('.sponsor-seconds'),fill=status.querySelector('.sponsor-time-fill');
  const active=s?.cueId===status.dataset.sponsorStatus&&s.mode!=='empty';
  const remaining=active&&entry?.durationMs?Math.max(0,(s.stepAt+entry.durationMs-Date.now())/1000):null;
  const title=active?entry?.name||'Logo':'Ready',following=active&&next?.name?'Next: '+next.name+(s.looping?' · slides loop':''):'';
  if(label.textContent!==title)label.textContent=title;if(nextLabel.textContent!==following)nextLabel.textContent=following;
  const value=active?(remaining!==null?remaining.toFixed(2).padStart(5,'0')+' s':'HOLD'):'—';if(counter.textContent!==value)counter.textContent=value;
  fill.style.transform=`scaleX(${remaining!==null?Math.max(0,Math.min(1,remaining*1000/entry.durationMs)):0})`;
  status.classList.toggle('is-running',active);
 }
 for(const row of document.querySelectorAll('[data-sponsor-asset]')){const live=s?.cueId===row.dataset.sponsorCue;row.classList.toggle('media-live',live&&row.dataset.sponsorAsset===entry?.assetId);row.classList.toggle('media-next',live&&row.dataset.sponsorAsset===next?.assetId&&next?.assetId!==entry?.assetId);}
}
function sponsorClockFrame(){updateSponsorStatus();requestAnimationFrame(sponsorClockFrame);}requestAnimationFrame(sponsorClockFrame);

function renderImageCue(cue,card){
 card.classList.add('cue-simple-media','cue-image');card.querySelector('.cue-top').append(el('span','VB / STK','cue-route'));
 if(mode==='edit'){const label=el('label',undefined,'image-background-option'),input=el('input');input.type='checkbox';input.checked=Boolean(cue.useBackground);input.onchange=()=>send({action:'image-save',id:cue.id,useBackground:input.checked});label.onclick=e=>e.stopPropagation();label.append(input,document.createTextNode('Video background'));card.querySelector('.cue-top').append(label);}
 const asset=mediaAssets[cue.assetId],frame=el('button',undefined,'cue-image-frame');frame.type='button';
 frame.setAttribute('aria-label',mode==='edit'?`Choose image for ${cue.name}`:`Trigger ${cue.name}`);
 if(asset?.kind==='image'&&asset.status==='ready'){const image=el('img');image.src=asset.url;image.alt=cue.name;frame.append(image);}
 const label=el('span',asset?.status==='ready'?(mode==='edit'?'Replace image':''):asset?.status&&asset.status!=='ready'?asset.status==='error'?'Image failed · choose another':'Preparing image…':'Drop image or click to browse','cue-image-label');
 if(label.textContent)frame.append(label);card.append(frame);
 if(mode!=='edit'){frame.onclick=e=>{e.stopPropagation();send({action:'trigger',id:cue.id});};return;}
 const input=el('input');input.type='file';input.accept='image/png,image/jpeg,image/webp';input.hidden=true;input.setAttribute('aria-label',`Image file for ${cue.name}`);card.append(input);
 frame.onclick=e=>{e.stopPropagation();input.click();};input.onclick=e=>e.stopPropagation();input.onchange=()=>put(input.files[0]);
 frame.ondragover=e=>{e.preventDefault();e.stopPropagation();frame.classList.add('drop-hover');};frame.ondragleave=()=>frame.classList.remove('drop-hover');
 frame.ondrop=e=>{e.preventDefault();e.stopPropagation();frame.classList.remove('drop-hover');put(e.dataTransfer.files[0]);};
 async function put(file){
  if(!file)return;if(!/\.(png|jpe?g|webp)$/i.test(file.name)){label.textContent='Choose a PNG, JPEG or WebP image';if(!label.isConnected)frame.append(label);return;}
  frame.disabled=true;label.textContent='Uploading…';if(!label.isConnected)frame.append(label);
  try{const response=await fetch('/api/media/upload?name='+encodeURIComponent(file.name),{method:'POST',body:file}),asset=await response.json();if(!response.ok)throw Error(asset.error);mediaAssets[asset.id]=asset;await send({action:'image-save',id:cue.id,assetId:asset.id});render();}
  catch(error){$('message').textContent=error.message;label.textContent='Upload failed · try again';}finally{frame.disabled=false;}
 }
}
