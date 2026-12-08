const modeStorageKey=controllerPane?'html-player-mode-'+controllerPane:'html-player-mode';
let state,mode=localStorage.getItem(modeStorageKey)||(controllerPane==='sponsor'?'run':localStorage.getItem('html-player-mode')||'run'),createAction='project-add',timingDirty=false;
let deleteConfirmation=null,dragCue=null,cueColours=[],insertBeforeId=null;
fetch('/cue-colors.json').then(r=>r.json()).then(colours=>{cueColours=colours;if(state&&!dragCue&&!document.activeElement?.isContentEditable)render();});
function cancelDeleteConfirmation(){
 deleteConfirmation=null;
 for(const button of document.querySelectorAll('.cue-delete.confirm')){
  button.classList.remove('confirm');button.setAttribute('aria-label',`Remove ${button.dataset.cueName}`);button.title='Remove cue';
 }
}
function preserveDeleteTarget(event){return event.target instanceof Element&&event.target.closest('.cue-delete.confirm');}
for(const type of ['pointerdown','click','focusin'])document.addEventListener(type,event=>{if(!preserveDeleteTarget(event))cancelDeleteConfirmation();},true);
document.addEventListener('keydown',event=>{if(!preserveDeleteTarget(event)||!['Enter',' '].includes(event.key))cancelDeleteConfirmation();},true);
document.addEventListener('wheel',cancelDeleteConfirmation,{capture:true,passive:true});
document.addEventListener('dragstart',cancelDeleteConfirmation,true);
addEventListener('blur',cancelDeleteConfirmation);
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const rundownScroll=new RundownScroll({surface:integratedController?$('controllerLayout'):document.scrollingElement,list:$('cues'),transport:document.querySelector('.transport'),button:$('followCue'),storage:localStorage,key:'rsv-follow-cue-'+(controllerPane||'main'),integrated:integratedController});
async function send(input){if(controllerPane)input={...input,rundownId:controllerRundownId,lane:controllerPane};cancelDeleteConfirmation();try{const d=await playerCommand(input);$('message').textContent='';state=controllerState(d);if(!dragCue&&!document.activeElement?.isContentEditable)render();return state;}catch(e){$('message').textContent=e.message;return null;}}
function options(select,items,value){select.replaceChildren(...items.map(i=>{const o=el('option',i.name);o.value=i.id;return o;}));select.value=value;}
function render(){
 if(document.activeElement?.closest('.lyric-layout-controls'))return;
 const scrollPosition=rundownScroll.capture();
 renderControllerPicker();
 $('hint').textContent=mode==='edit'?'Edit: click a cue name or template text to edit inline. Enter or click away to save.':'Run: click a card or press Space to play / stop. Auto-follow advances after stop.';
 refreshMonitorVolume();
 const project=state.projects.find(p=>p.id===state.projectId),rundown=project.rundowns.find(r=>r.id===state.rundownId);
 if(lastSongSelection&&lastSongSelection!==state.selectedId)expandedSongs.delete(lastSongSelection);

 refreshPreview();
 document.body.dataset.mode=mode;
 if(integratedController)parent.postMessage({type:'html-player-controller-mode',mode},location.origin);
 $('edit').classList.toggle('active',mode==='edit');$('run').classList.toggle('active',mode==='run');
 $('projectName').textContent=project.name;$('rundownName').textContent=rundown.name;$('rundownName').href=`projects.html?project=${encodeURIComponent(project.id)}`;$('count').textContent=`${state.rundown.length} CUES`;
 if(!timingDirty){$('timingMode').value=state.timing.mode;$('autoFollow').checked=Boolean(state.timing.autoFollow);$('duration').value=$('unit').value==='seconds'?state.timing.durationMs/1000:state.timing.durationMs;}
 for(const key of ['superSize','line1Size','line2Size'])if(!timingDirty){$(key).value=$(key+'Value').value=state.timing[key]??100;}
 if(!timingDirty){$('superBackdropEnabled').checked=Boolean(state.timing.superBackdropEnabled);$('superBackdropOpacity').value=$('superBackdropOpacityValue').value=state.timing.superBackdropOpacity??25;}
 refreshTimingControls();
 const selected=state.rundown.find(c=>c.id===state.selectedId);
 const slideLabel=index=>`${selected.name} · slide ${index+1}`;
 $('cursor').textContent=selected?.kind==='lyrics'?slideLabel(selected.slideIndex||0):selected?.name||'No cue';
 $('nextCursor').textContent=selected?.kind==='lyrics'&&selected.slideIndex<selected.slides.length-1?slideLabel(selected.slideIndex+1):state.rundown.find(c=>c.id===state.nextId)?.name||'End of rundown';
 $('takeSelected').textContent=selected?.kind==='lyrics'?'Take / next slide':(Object.values(state.layers).some(l=>l.id===state.selectedId)||(state.mediaSession?.cueId===state.selectedId&&state.mediaSession.mode!=='empty'))?'Stop selected':'Play selected';
 if(integratedController&&controllerPane==='graphics'&&mode==='edit'){const blocked=selected?.kind==='image'&&state.mediaSession&&state.mediaSession.mode!=='empty';$('takeSelected').textContent='Preview play';$('takeSelected').disabled=Boolean(blocked);$('stopSelected').textContent='Preview stop';$('stopSelected').disabled=Boolean(blocked);}else{$('takeSelected').disabled=false;$('stopSelected').disabled=false;$('stopSelected').textContent='Stop';}
 $('previousCue').disabled=!state.previousId&&!(selected?.kind==='lyrics'&&selected.slideIndex>0);$('nextCue').disabled=!state.nextId&&!(selected?.kind==='lyrics'&&selected.slideIndex<selected.slides.length-1);
 $('add').disabled=false;
 $('insertCue').hidden=true;
 $('cues').replaceChildren();
 let groupId=null,cueNumber=0;
 state.rundown.forEach((cue,index)=>{
  if(cue.kind==='group'){groupId=cue.id;renderGroupHeading(cue,index);return;}
  cueNumber++;
  const template=state.templates.find(t=>t.id===cue.templateId),active=Object.values(state.layers).find(l=>l.id===cue.id)||(state.mediaSession?.cueId===cue.id&&state.mediaSession.mode!=='empty'?state.mediaSession:null);
  const card=el('article',undefined,`cue-card ${active?'live':''} ${state.selectedId===cue.id?'selected':''}`);card.tabIndex=0;
  if(cue.kind!=='lyrics'&&!mediaKinds.includes(cue.kind))card.classList.add('cue-super');
  if(cue.floated)card.classList.add('floated');
  if(cue.colour){card.style.setProperty('--cue-colour',cue.colour);card.classList.add('colour-coded');}
  const top=el('div',undefined,'cue-top'),number=el('span',String(cueNumber).padStart(2,'0'),'cue-number');
  const name=el('span',cue.name,'cue-name');editable(name,()=>send({action:'edit',id:cue.id,name:name.textContent}));name.onfocus=()=>focusCue(cue);
  const templateName=el('small',mediaKinds.includes(cue.kind)?({sponsor:'Sponsor media',empty:'Clean alpha',image:'Image',video:'VB video'})[cue.kind]:template?.name||'Missing template','template-name');
  card.setAttribute('aria-label',`${cue.name}${active?' — on air':''}`);
  const colour=cueColourButton(cue,card);
  top.append(number,colour,name);if(cue.floated)top.append(el('span','FLOATED','cue-floated-label'));if(template?.file==='/templates/jul-super-pair.html'){const swap=el('button','⇄ Swap sides','cue-swap');swap.type='button';swap.disabled=Boolean(active);swap.title=active?'Stop the cue before swapping':'Swap left and right names';swap.onclick=e=>{e.stopPropagation();send({action:'update',id:cue.id,data:{leftText:cue.data.rightText,rightText:cue.data.leftText},updateLive:false});};top.append(swap);}if(mode==='edit'&&!mediaKinds.includes(cue.kind)){const chooser=el('select',undefined,'cue-template-select');chooser.setAttribute('aria-label',`Template for ${cue.name}`);options(chooser,state.templates.filter(t=>(t.kind==='lyrics'||t.file==='/templates/lyrics.html')===(cue.kind==='lyrics')),cue.templateId);chooser.onclick=e=>e.stopPropagation();chooser.onchange=()=>send({action:'cue-template',id:cue.id,templateId:chooser.value});top.append(chooser);}else if(cue.name!==template?.name)top.append(templateName);card.append(top);
  const fields=el('div',undefined,'cue-fields');
  for(const[key,value]of Object.entries((cue.kind==='lyrics'||mediaKinds.includes(cue.kind))?{}:{...template?.fields,...cue.data})){
   const field=el('div',undefined,'cue-field'),label=el('span',`${({line1:'Line 1',line2:'Line 2',leftText:'Left text',rightText:'Right text'})[key]||key}: `,'field-label'),content=el('span',typeof value==='object'?JSON.stringify(value):String(value),'field-value');
   content.dataset.key=key;content.dataset.valueType=typeof value;
   content.onfocus=()=>focusCue(cue);content.oninput=()=>previewDraft(cue,card);
   editable(content,()=>{let v=content.textContent;try{if(typeof value==='number')v=Number(v);else if(typeof value==='object')v=JSON.parse(v);send({action:'update',id:cue.id,data:{[key]:v},updateLive:mode!=='edit'});}catch(e){$('message').textContent=e.message;}});
   field.append(label,content);fields.append(field);
  }card.append(fields);if(cue.kind==='lyrics')renderSong(cue,card,active);if(mediaKinds.includes(cue.kind))renderSpecial(cue,card);
  card.onclick=e=>{if(e.target.closest('button'))return;if(mode==='run'&&cue.floated&&!active)return;if(cue.kind==='lyrics'){expandedSongs.add(cue.id);send({action:'select',id:cue.id});}else if(mode==='run')send({action:'trigger',id:cue.id});else if(e.target.contentEditable!=='true')send({action:'select',id:cue.id});};
  card.onkeydown=e=>{if(mode==='run'&&(!cue.floated||active)&&e.target===card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();if(!e.repeat){if(cue.kind==='lyrics')expandedSongs.add(cue.id);send({action:cue.kind==='lyrics'?'select':'trigger',id:cue.id});}}};
  const shell=el('div',undefined,'cue-shell'),rail=el('div',undefined,'cue-rail');
  const remove=el('button',undefined,'cue-delete'+(deleteConfirmation===cue.id?' confirm':''));
  remove.dataset.cueName=cue.name;
  remove.type='button';remove.disabled=mode!=='edit';remove.setAttribute('aria-label',deleteConfirmation===cue.id?`Confirm delete ${cue.name}`:`Remove ${cue.name}`);remove.title=deleteConfirmation===cue.id?'Click X to confirm deletion':'Remove cue';
  remove.onclick=e=>{e.stopPropagation();if(deleteConfirmation===cue.id){deleteConfirmation=null;send({action:'delete',id:cue.id});}else{deleteConfirmation=cue.id;for(const other of document.querySelectorAll('.cue-delete.confirm'))other.classList.remove('confirm');remove.classList.add('confirm');remove.setAttribute('aria-label',`Confirm delete ${cue.name}`);remove.title='Click X to confirm deletion';}};
  const grip=el('button',undefined,'cue-grip');grip.type='button';grip.disabled=mode!=='edit';grip.draggable=mode==='edit';grip.title='Drag to reorder · Up/Down moves one position';grip.setAttribute('aria-label',`Reorder ${cue.name}`);
  grip.onkeydown=e=>{if(mode==='edit'&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();e.stopPropagation();send({action:'move',id:cue.id,offset:e.key==='ArrowUp'?-1:1});}};
  if(cue.kind==='lyrics')shell.classList.add('cue-song-shell');
  shell.dataset.cueId=cue.id;if(groupId)shell.classList.add('cue-group-child');
  makeCueSortable(grip,shell,{id:cue.id,onStart:()=>{cancelDeleteConfirmation();dragCue=cue.id;},onFinish:()=>{dragCue=null;},onDrop:target=>send({action:'move',id:cue.id,...target})});
  rail.append(remove,grip,cueReviewButton(cue,card),cueFloatButton(cue));shell.append(rail,card);$('cues').append(shell);
 });
 lastSongSelection=state.selectedId;
 const scrollCue=state.rundown.find(c=>c.id===state.selectedId);rundownScroll.restore(scrollPosition,`${state.rundownId}/${state.selectedId}/${scrollCue?.slideIndex??''}`);
}
function editable(node,save){node.contentEditable=mode==='edit'?'true':'false';node.spellcheck=false;node.onblur=save;node.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();node.blur();}};}
const events=new PlayerEvents();events.onmessage=e=>{state=controllerState(JSON.parse(e.data));$('connection').textContent='● SERVER ONLINE';if(!dragCue&&!document.activeElement?.isContentEditable)render();};events.onerror=()=>{$('connection').textContent='● RECONNECTING';};
for(const m of ['edit','run'])$(m).onclick=()=>{mode=m;deleteConfirmation=null;localStorage.setItem(modeStorageKey,m);$('edit').classList.toggle('active',m==='edit');$('run').classList.toggle('active',m==='run');$('hint').textContent=m==='edit'?'Edit: click a cue name or template text to edit inline. Enter or click away to save.':'Run: click a card or press Space to play / stop. Auto-follow advances after stop.';render();};
$('clear').textContent=controllerPane==='sponsor'?'Clear sponsor output':'Clear graphics';$('clear').onclick=()=>send({action:'clear'});
function refreshTimingControls(){for(const id of ['superBackdropOpacity','superBackdropOpacityValue'])$(id).disabled=!$('superBackdropEnabled').checked;$('duration').step=$('unit').value==='seconds'?'0.5':'500';$('duration').min=$('duration').step;const manual=$('timingMode').value==='manual';$('duration').disabled=manual;$('unit').disabled=manual;}
let timingSaveTimer,timingEditVersion=0;
function scheduleTimingSave(){timingDirty=true;++timingEditVersion;refreshTimingControls();clearTimeout(timingSaveTimer);timingSaveTimer=setTimeout(saveTiming,250);}
async function saveTiming(){
 clearTimeout(timingSaveTimer);const version=timingEditVersion,value=Number($('duration').value),durationMs=Math.round(value*($('unit').value==='seconds'?1000:1));
 if(!Number.isFinite(durationMs)||durationMs<1||durationMs>86400000)return;
 if(await send({action:'timing',mode:$('timingMode').value,durationMs,autoFollow:$('autoFollow').checked,superBackdropEnabled:$('superBackdropEnabled').checked,superBackdropOpacity:Number($('superBackdropOpacity').value),...Object.fromEntries(['superSize','line1Size','line2Size'].map(key=>[key,Number($(key).value)]))})){if(version===timingEditVersion){timingDirty=false;render();}}
}
for(const id of ['timingMode','duration','autoFollow'])$(id).oninput=scheduleTimingSave;
$('unit').onchange=()=>{const n=Number($('duration').value);$('duration').value=$('unit').value==='seconds'?n/1000:n*1000;scheduleTimingSave();};
for(const key of ['superSize','line1Size','line2Size'])for(const id of [key,key+'Value'])$(id).oninput=()=>{const value=Number($(id).value);if(value<25||value>200)return;$(key).value=$(key+'Value').value=value;scheduleTimingSave();};
$('superBackdropEnabled').oninput=scheduleTimingSave;
for(const id of ['superBackdropOpacity','superBackdropOpacityValue'])$(id).oninput=()=>{const value=Number($(id).value);if(value<0||value>100)return;$('superBackdropOpacity').value=$('superBackdropOpacityValue').value=value;scheduleTimingSave();};
$('saveTiming').onclick=saveTiming;

function openAddGraphic(beforeId=null){insertBeforeId=beforeId;const graphics=state.templates.filter(t=>t.kind!=='lyrics'&&t.file!=='/templates/lyrics.html');options($('templateList'),graphics,graphics[0]?.id);$('cueType').value=controllerPane==='sponsor'?'sponsor':'graphic';refreshAddCueFields();$('newCue').showModal();}
$('add').onclick=()=>openAddGraphic();$('insertCue').onclick=()=>openAddGraphic(insertBeforeId);$('cancel').onclick=()=>$('newCue').close();
let videoAssetsLoaded=false;
async function loadVideoAssets(){try{const assets=await(await fetch('/api/media')).json();const videos=Object.values(assets).filter(a=>a.kind==='video');options($('videoAssetList'),videos.map(a=>[a.id,a.name+(a.status==='ready'?'':` (${a.status})`)]),videos[0]?.id||'');videoAssetsLoaded=true;}catch{}}
function refreshAddCueFields(){
 const type=$('cueType').value,graphic=type==='graphic',video=type==='video';$('cueTemplateField').hidden=!graphic;$('templateList').disabled=!graphic;$('videoAssetField').hidden=!video;if(video)loadVideoAssets();
 $('addCueTitle').textContent=controllerPane==='sponsor'?'Add sponsor cue':'Add cue';$('addCueHint').hidden=!type.startsWith('sponsor');
 $('newCueName').placeholder=graphic?'Uses template name when blank':'Optional cue name';
}
$('cueType').onchange=refreshAddCueFields;
$('newForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);if($('cueType').value==='group'){if(await send({action:'group-add',name:f.get('name'),beforeId:insertBeforeId}))$('newCue').close();return;}if(['sponsor','sponsor-slides','sponsor-logo','image','empty','video'].includes($('cueType').value)){const type=$('cueType').value;const result=await send({action:'special-add',kind:type.startsWith('sponsor')?'sponsor':type,sponsorMode:type==='sponsor-slides'?'slides':type==='sponsor-logo'?'logo':'full',name:f.get('name'),assetId:type==='video'?($('videoAssetList').value||null):undefined,beforeId:insertBeforeId});if(result)$('newCue').close();return;}if($('cueType').value==='lyrics'){const oldIds=new Set(state.rundown.map(c=>c.id));const result=await send({action:'song-add',name:f.get('name'),beforeId:insertBeforeId,slides:[{text:''}]});if(result){$('newCue').close();const song=result.rundown.find(c=>!oldIds.has(c.id))||result.rundown.find(c=>c.kind==='lyrics'&&c.name===(f.get('name')||'New song'));if(song){expandedSongs.add(song.id);render();}}return;}if(await send({action:'add',templateId:f.get('templateId'),name:f.get('name'),beforeId:insertBeforeId}))$('newCue').close();};
function paintVbTimer(){const s=state?.mediaSession,node=$('vbTimer');if(!node)return;if(s?.mode==='video'&&s.durationMs){node.hidden=false;const left=s.playing?Math.max(0,s.durationMs-(Date.now()-(s.startedAt||Date.now()))):s.durationMs;const total=Math.ceil(left/1000);node.textContent=(s.playing?'VB ':'CUE ')+Math.floor(total/60)+':'+String(total%60).padStart(2,'0');}else node.hidden=true;}
setInterval(paintVbTimer,100);
new ResizeObserver(entries=>{$('preview').style.transform=`scale(${entries[0].contentRect.width/1920})`;}).observe(document.querySelector('.preview'));
async function refreshStatus(){try{const info=await(await fetch('/api/hardware')).json();$('hardwareStatus').textContent=info.nativeHost?(info.driverAvailable?`Desktop Video ready · ${info.devices.length} device(s)`:info.error):'Preview-only host. Start Server.command enables native Desktop Video.';for(const s of Object.values(info.outputs||{}))$('hardwareStatus').textContent+=` · ${s.status}${s.late?` · late ${s.late}`:''}${s.dropped?` · dropped ${s.dropped}`:''}${s.error?' — '+s.error:''}`;}catch{}}
refreshStatus();setInterval(refreshStatus,5000);

$('previousCue').onclick=()=>send({action:'select-previous'});$('nextCue').onclick=()=>send({action:'select-next'});function previewTransport(method){parent.postMessage({type:'html-player-preview-control',method},location.origin);}
$('takeSelected').onclick=()=>integratedController&&controllerPane==='graphics'&&mode==='edit'?previewTransport('play'):send({action:'trigger-selected'});$('stopSelected').onclick=()=>integratedController&&controllerPane==='graphics'&&mode==='edit'?previewTransport('stop'):send({action:'stop-selected'});
function triggerRundown(){const cue=state?.rundown.find(c=>c.id===state.selectedId);if(cue&&!cue.floated&&cue.kind!=='group'&&(!mediaKinds.includes(cue.kind)||cue.kind==='image'||cue.kind==='empty'||cue.kind==='video'))send({action:'trigger-selected'});}
// Capture Space before focused buttons, checkboxes or cards can consume it.
addEventListener('keydown',e=>{
 if(mode!=='run'||document.querySelector('dialog[open]')||!(e.code==='Space'||e.key===' '))return;
 e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)triggerRundown();
},true);
addEventListener('keyup',e=>{if(mode==='run'&&(e.code==='Space'||e.key===' ')){e.preventDefault();e.stopImmediatePropagation();}},true);
addEventListener('message',e=>{if(mode==='run'&&e.source===$('preview').contentWindow&&e.origin===location.origin&&e.data?.type==='html-player-rundown-space')triggerRundown();});
addEventListener('keydown',e=>{if(e.repeat||mode!=='run'||e.target.closest('input,select,textarea,[contenteditable=true]')||document.querySelector('dialog[open]'))return;const action={ArrowUp:'select-previous',ArrowDown:'select-next',Escape:'stop-selected'}[e.key];if(action){e.preventDefault();send({action});}});

let previewMode;
function previewPayload(cue,data){if(cue&&mediaKinds.includes(cue.kind))return{name:cue.name,kind:cue.kind,template:`/media-player/preview.html?cue=${encodeURIComponent(cue.id)}`,data:{}};const template=state.templates.find(t=>t.id===cue?.templateId);return cue&&template?{name:cue.name,template:template.file,data:{...template.fields,...cue.data,...(cue.kind!=='lyrics'?{_superSizing:state.timing}:{}),...(cue.kind==='lyrics'?{text:cue.slides[cue.slideIndex||0]?.text||''}:{}),...data}}:null;}
function publishPreview(cue,data){if(controllerPane==='sponsor')return;if(integratedController){parent.postMessage({type:'html-player-cue-preview',cue:previewPayload(cue,data)},location.origin);return;}$('preview').contentWindow.postMessage({type:'html-player-edit-preview',cue:previewPayload(cue,data)},location.origin);}
function refreshPreview(){
 const editing=mode==='edit'&&controllerPane!=='sponsor',key=editing?'edit':'program';
 if(integratedController){if(controllerPane==='graphics')parent.postMessage({type:'html-player-preview-mode',editing,cue:editing?previewPayload(state.rundown.find(c=>c.id===state.selectedId)):null},location.origin);return;}
 const src=editing?'edit-preview.html':controllerPane?`output.html?view=${controllerPane==='sponsor'?'media':'graphics'}&preview=1`:'output.html?preview=1';
 if(previewMode!==key){previewMode=key;$('preview').src=src;}
 $('previewTitle').textContent=editing?'Template preview':'Program preview';
 $('previewCaption').textContent=editing?'Selected template · static hold point · updates as you type':'Transparent background · same graphics state as native output';
 if(editing)publishPreview(state.rundown.find(c=>c.id===state.selectedId));
}

function focusCue(cue){if(mode!=='edit')return;publishPreview(cue);if(state.selectedId!==cue.id)send({action:'select',id:cue.id});}
function previewDraft(cue,card){if(mode!=='edit')return;const data={};for(const node of card.querySelectorAll('.field-value')){let v=node.textContent;if(node.dataset.valueType==='number')v=Number(v);else if(node.dataset.valueType==='object'){try{v=JSON.parse(v);}catch{continue;}}data[node.dataset.key]=v;}publishPreview(cue,data);}
addEventListener('message',e=>{if(e.source===$('preview').contentWindow&&e.origin===location.origin&&e.data?.type==='html-player-edit-preview-ready'&&state&&mode==='edit')publishPreview(state.rundown.find(c=>c.id===state.selectedId));});

document.addEventListener('click',e=>{if(!e.target.closest('.cue-palette,.cue-colour-button'))document.querySelectorAll('.cue-palette').forEach(n=>n.remove());},true);

$('cueListWrap').addEventListener('pointermove',event=>{
 if(dragCue||event.target.closest('.song-slides-wrap')){$('insertCue').hidden=true;return;}
 if(event.target.closest('#insertCue'))return;
 const shells=[...$('cues').children];let anchor;
 for(let i=1;i<shells.length;i++){const prior=shells[i-1].getBoundingClientRect(),next=shells[i].getBoundingClientRect();if(event.clientY>=prior.bottom&&event.clientY<=next.top){anchor=shells[i];break;}}
 if(!anchor){$('insertCue').hidden=true;return;}
 insertBeforeId=anchor.dataset.cueId;
 const rect=anchor.getBoundingClientRect(),wrap=$('cueListWrap').getBoundingClientRect();
 $('insertCue').style.top=`${rect.top-wrap.top-4}px`;$('insertCue').hidden=false;
});
$('cueListWrap').addEventListener('pointerleave',()=>{$('insertCue').hidden=true;});

addEventListener('message',e=>{if(e.source===parent&&e.origin===location.origin&&e.data?.type==='html-player-controller-space'&&mode==='run')triggerRundown();});
addEventListener('pointerdown',()=>{if(controllerPane)parent.postMessage({type:'html-player-controller-active',pane:controllerPane},location.origin);},true);

let monitorVolumeTimer;
function refreshMonitorVolume(){
 const channel=state.channels.find(c=>c.id===2),box=$('previewMonitor'),slider=$('previewMonitorVolume');
 box.hidden=controllerPane!=='sponsor';if(box.hidden)return;
 if(document.activeElement!==slider&&!monitorVolumeTimer)slider.value=Math.round((channel.monitorVolume??1)*100);
 $('previewMonitorLevel').textContent=slider.value+'%';slider.disabled=!channel.monitorDevice||channel.monitorDevice==='off';
 $('previewMonitorHint').textContent=slider.disabled?'Monitoring is off · select a listening device in Settings':'Local listening only · SDI level unchanged';
}
$('previewMonitorVolume').oninput=()=>{
 $('previewMonitorLevel').textContent=$('previewMonitorVolume').value+'%';clearTimeout(monitorVolumeTimer);
 monitorVolumeTimer=setTimeout(async()=>{monitorVolumeTimer=null;await send({action:'monitor-volume',volume:Number($('previewMonitorVolume').value)/100});},60);
};

function cueColourButton(cue,card){
  const colour=el('button',undefined,'cue-colour-button');colour.type='button';colour.disabled=mode!=='edit';colour.style.setProperty('--swatch',cue.colour||'#46526b');colour.setAttribute('aria-label',`Cue colour for ${cue.name}`);colour.title='Cue colour';
  colour.onclick=e=>{e.stopPropagation();const existing=card.querySelector('.cue-palette');document.querySelectorAll('.cue-palette').forEach(n=>n.remove());if(existing)return;const palette=el('div',undefined,'cue-palette');palette.setAttribute('role','group');palette.setAttribute('aria-label','OnTime cue colours');for(const swatch of cueColours){const button=el('button',swatch.value?'':'∅','cue-swatch');button.style.background=swatch.value||'#252c39';button.title=swatch.name;button.setAttribute('aria-label',swatch.name);button.setAttribute('aria-pressed',String((cue.colour||'')===swatch.value));button.onclick=event=>{event.stopPropagation();send({action:'cue-colour',id:cue.id,colour:swatch.value});};palette.append(button);}card.append(palette);};
 return colour;
}

addEventListener('message',e=>{if(integratedController&&e.source===parent&&e.origin===location.origin&&e.data?.type==='html-player-set-mode'&&['edit','run'].includes(e.data.mode))$(e.data.mode).click();});

function cueReviewButton(cue,card){
 card.classList.toggle('needs-review',Boolean(cue.needsReview));
 const button=el('button',undefined,'cue-review');button.type='button';button.disabled=mode!=='edit';button.classList.toggle('enabled',Boolean(cue.needsReview));button.setAttribute('aria-pressed',String(Boolean(cue.needsReview)));button.setAttribute('aria-label',`Needs review: ${cue.name}`);button.title=cue.needsReview?'Unfinished / unverified — click to clear':'Mark unfinished / unverified';
 button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10.3 3.2a2 2 0 0 1 3.4 0l9 15.6A2 2 0 0 1 21 22H3a2 2 0 0 1-1.7-3.2Z"/><path stroke="#151515" stroke-width="2.4" stroke-linecap="round" d="M12 8v6m0 3v.1"/></svg>';
 button.onclick=e=>{e.stopPropagation();cancelDeleteConfirmation();send({action:'cue-review',id:cue.id,needsReview:!cue.needsReview});};return button;
}

function cueFloatButton(cue){
 const button=el('button',undefined,'cue-float');button.innerHTML='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.5 5.3A11 11 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3.2 3.8M6.2 6.2A19 19 0 0 0 2 12s4 7 10 7a11 11 0 0 0 5.8-1.8"/></svg>';button.type='button';button.disabled=mode!=='edit';button.classList.toggle('enabled',Boolean(cue.floated));button.setAttribute('aria-pressed',String(Boolean(cue.floated)));button.setAttribute('aria-label',`Float ${cue.name}`);button.title=cue.floated?'Unfloat — include in rundown':'Float — skip this alternative';button.onclick=e=>{e.stopPropagation();if(mode!=='edit')return;send({action:'cue-float',id:cue.id,floated:!cue.floated});};return button;
}
