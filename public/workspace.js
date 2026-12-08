const workspace=document.getElementById('workspace'),divider=document.getElementById('sidebarDivider');
let width=Number(localStorage.getItem('html-player-rundown-percent'))||62;

function apply(){workspace.classList.remove('sponsor-hidden');workspace.style.setProperty('--rundown-width',`${width}%`);divider.setAttribute('aria-valuenow',String(Math.round(width)));}
function resize(value){width=Math.max(35,Math.min(78,value));apply();localStorage.setItem('html-player-rundown-percent',width);}
let dragging=false;divider.onpointerdown=e=>{if(e.button!==0)return;dragging=true;divider.setPointerCapture(e.pointerId);document.body.classList.add('resizing-sidebar');};divider.onpointermove=e=>{if(dragging)resize((e.clientX-workspace.getBoundingClientRect().left)/workspace.clientWidth*100);};function finish(){dragging=false;document.body.classList.remove('resizing-sidebar');}divider.onpointerup=finish;divider.onpointercancel=finish;divider.onlostpointercapture=finish;divider.ondblclick=()=>resize(62);divider.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();resize(width+(e.key==='ArrowLeft'?-2:2));}};apply();
const monitor=document.getElementById('monitorVolume'),monitorLevel=document.getElementById('monitorLevel');let monitorTimer,lastState;
monitor.oninput=()=>{monitorLevel.textContent=monitor.value+'%';clearTimeout(monitorTimer);monitorTimer=setTimeout(async()=>{monitorTimer=null;try{const r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'monitor-volume',volume:Number(monitor.value)/100})});if(!r.ok)throw Error((await r.json()).error);}catch(error){document.getElementById('workspaceMessage').textContent=error.message;}},60);};
const showName=document.getElementById('workspaceRundowns');let showNameEdit=null;
showName.tabIndex=0;showName.title='Click to rename show';showName.setAttribute('role','button');showName.setAttribute('aria-label','Rename show');
function editShowName(){if(showNameEdit||!lastState)return;showNameEdit={id:lastState.rundownId,projectId:lastState.projectId,name:showName.textContent};showName.contentEditable='plaintext-only';showName.setAttribute('role','textbox');showName.focus();const range=document.createRange();range.selectNodeContents(showName);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);}
showName.onclick=editShowName;
showName.onkeydown=e=>{if(!showNameEdit){if(e.key==='Enter'||e.key===' '){e.preventDefault();editShowName();}return;}e.stopPropagation();if(e.key==='Enter'){e.preventDefault();showName.blur();}else if(e.key==='Escape'){e.preventDefault();showName.textContent=showNameEdit.name;showNameEdit=null;showName.contentEditable='false';showName.setAttribute('role','button');showName.blur();}};
showName.onblur=async()=>{if(!showNameEdit)return;const edit=showNameEdit,name=showName.textContent.trim();showNameEdit=null;showName.contentEditable='false';showName.setAttribute('role','button');if(!name||name===edit.name){showName.textContent=edit.name;return;}showName.textContent=name;try{const response=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'rundown-rename',id:edit.id,projectId:edit.projectId,name})});if(!response.ok)throw Error((await response.json()).error);}catch(error){showName.textContent=edit.name;document.getElementById('workspaceMessage').textContent=error.message;}};
function vbTime(ms){const total=Math.ceil(Math.max(0,ms)/1000);return `${Math.floor(total/60)}:${String(total%60).padStart(2,'0')}`;}
function paintVb(){
 const timer=document.getElementById('vbPanelTimer'),timeline=document.getElementById('vbTimeline'),fill=document.getElementById('vbTimelineFill'),elapsedNode=document.getElementById('vbElapsed'),durationNode=document.getElementById('vbDuration'),s=lastState?.mediaSession;
 if(s?.mode==='video'&&s.durationMs){const duration=s.durationMs,elapsed=s.playing?Math.min(duration,Math.max(0,Date.now()-(s.startedAt||Date.now()))):0,remaining=Math.max(0,duration-elapsed);timer.hidden=false;timeline.hidden=false;timer.textContent=s.fading?'FADE '+vbTime(Math.max(0,2000-(Date.now()-(s.fadeStartedAt||Date.now())))):(s.playing?'':'CUE ')+vbTime(remaining);fill.style.width=(duration?elapsed/duration*100:0).toFixed(2)+'%';elapsedNode.textContent=vbTime(elapsed);durationNode.textContent=vbTime(duration);}else{timer.hidden=true;timeline.hidden=true;timer.textContent='';fill.style.width='0%';}
}
const workspaceEvents=new PlayerEvents();
workspaceEvents.onmessage=e=>applyWorkspaceState(JSON.parse(e.data));
function applyWorkspaceState(s){
 lastState=s;paintVb();const p=s.projects.find(p=>p.id===s.projectId),r=p?.rundowns.find(r=>r.id===s.rundownId);
 updateProjectLogo(p);
 paintOutputDevices();
 document.getElementById('workspaceProjectName').textContent=p?.name||'Project';document.getElementById('workspaceProjectLink').href=`projects.html?project=${encodeURIComponent(p?.id||'')}`;document.getElementById('workspaceProjectLink').setAttribute('aria-label',`Open project ${p?.name||''}`);if(!showNameEdit)showName.textContent=r?.name||'Show';
 const channel=s.channels.find(c=>c.id===2);if(document.activeElement!==monitor&&!monitorTimer)monitor.value=Math.round((channel?.monitorVolume??1)*100);monitorLevel.textContent=monitor.value+'%';monitor.disabled=!channel?.monitorDevice||channel.monitorDevice==='off';monitor.title=monitor.disabled?'Select a monitoring device in Settings':'Audio monitoring volume';
 const sponsorActive=s.mediaSession?.kind==='sponsor'&&s.mediaSession.mode!=='empty',locked=sponsorActive&&Boolean(s.sponsorLock?.locked),lock=document.getElementById('sponsorLock');
 lock.hidden=!sponsorActive;lock.classList.toggle('locked',locked);lock.textContent=locked?'🔒':'🔓';lock.setAttribute('aria-pressed',String(locked));lock.title=locked?'Sponsorvegg locked — click to override':'Sponsorvegg unlocked — click to lock';
 const clear=document.getElementById('clearVB');clear.disabled=locked;clear.title=locked?'Unlock Sponsorvegg to clear VB / STK':'';

 if(selectedCue?.kind==='image')previewCue(selectedCue);
};
for(const box of document.querySelectorAll('.program-previews .preview')){
 const iframe=box.querySelector('iframe');if(!iframe)continue;
 const renderWidth=Number(iframe.dataset.renderWidth)||1920;
 new ResizeObserver(entries=>{iframe.style.transform=`scale(${entries[0].contentRect.width/renderWidth})`;}).observe(box);
}
let selectedCue=null;
const selectedFrame=document.getElementById('selectedPreview'),selectedPanel=document.getElementById('selectedPreviewPanel');
let previewKey;
function stkPreviewBlocked(){return selectedCue?.kind==='image'&&lastState?.mediaSession&&lastState.mediaSession.mode!=='empty';}
function previewCue(cue){
 selectedCue=cue;selectedPanel.hidden=!cue;if(!cue){previewKey=null;selectedFrame.src='about:blank';return;}const blocked=Boolean(stkPreviewBlocked()),key=JSON.stringify({cue,blocked});
 document.getElementById('selectedPreviewLabel').textContent=cue.name+' · off air';document.getElementById('selectedPreviewNotice').hidden=!blocked;document.getElementById('selectedPreviewBox').hidden=blocked;
 document.getElementById('previewPlay').disabled=blocked;document.getElementById('previewStop').disabled=blocked;
 if(key===previewKey)return;previewKey=key;
 if(blocked){selectedFrame.src='about:blank';return;}
 if(!selectedFrame.src.endsWith('/edit-preview.html'))selectedFrame.src='edit-preview.html';else selectedFrame.contentWindow.postMessage({type:'html-player-edit-preview',cue},location.origin);
}
selectedFrame.onload=()=>{if(selectedCue&&!stkPreviewBlocked())selectedFrame.contentWindow.postMessage({type:'html-player-edit-preview',cue:selectedCue},location.origin);};
function controlPreview(method){if(!selectedCue||stkPreviewBlocked())return;selectedFrame.contentWindow.postMessage({type:'html-player-preview-control',method},location.origin);}
document.getElementById('previewPlay').onclick=()=>controlPreview('play');document.getElementById('previewStop').onclick=()=>controlPreview('stop');
for(const [id,lane]of [['clearGFX','graphics'],['clearVB','sponsor']])document.getElementById(id).onclick=async()=>{
 try{const response=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'clear',lane,rundownId:lastState?.rundownId})});if(!response.ok)throw Error((await response.json()).error);}catch(error){document.getElementById('workspaceMessage').textContent=error.message;}
};

const settingsDialog=document.getElementById('sponsorSettings'),settingsFrame=document.getElementById('settingsFrame');
function closeSettings(){settingsDialog.close();settingsFrame.src='about:blank';}
document.getElementById('closeSettings').onclick=closeSettings;
addEventListener('message',e=>{
 if(e.origin!==location.origin)return;
 const pane=e.source===document.getElementById('graphicsController').contentWindow?'graphics':null;
 if([document.getElementById('gfxPreview').contentWindow,document.getElementById('vbPreview').contentWindow].includes(e.source)&&e.data?.type==='html-player-rundown-space'){const target='graphics';document.getElementById(target+'Controller').contentWindow.postMessage({type:'html-player-controller-space'},location.origin);return;}
 if(pane){
  if(e.data?.type==='html-player-controller-mode'&&['edit','run'].includes(e.data.mode)){for(const button of document.querySelectorAll(`.workspace-mode[data-pane=${pane}] button`)){const active=button.dataset.mode===e.data.mode;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));button.disabled=false;}}
  if(e.data?.type==='html-player-main-space')document.getElementById('graphicsController').contentWindow.postMessage({type:'html-player-controller-space'},location.origin);
  if(pane==='graphics'&&e.data?.type==='html-player-preview-control')controlPreview(e.data.method);
  if(pane==='graphics'&&e.data?.type==='html-player-cue-preview')previewCue(e.data.cue);
  if(pane==='graphics'&&e.data?.type==='html-player-preview-mode')previewCue(e.data.editing?e.data.cue:null);
  if(e.data?.type==='html-player-open-settings'&&e.data.url.startsWith('sponsor-settings.html?')){document.getElementById('settingsTitle').textContent=e.data.title+' · Settings';settingsFrame.src=e.data.url;settingsDialog.showModal();}
 }else if(e.source===selectedFrame.contentWindow&&e.data?.type==='html-player-edit-preview-ready'&&selectedCue&&!stkPreviewBlocked())selectedFrame.contentWindow.postMessage({type:'html-player-edit-preview',cue:selectedCue},location.origin);
 else if(e.source===settingsFrame.contentWindow&&e.data?.type==='html-player-close-settings')closeSettings();
});
addEventListener('keydown',e=>{if(settingsDialog.open||e.code!=='Space'||e.repeat||e.target.isContentEditable||e.target.closest('input,select,textarea'))return;e.preventDefault();const pane='graphics';document.getElementById(pane+'Controller').contentWindow.postMessage({type:'html-player-controller-space'},location.origin);},true);

let audioMeter={peak:[0,0],at:0},lastMeterPaint=performance.now();const meterRows=[...document.querySelectorAll('.meter-row')],meterDisplay=[-60,-60],meterHold=[-60,-60],meterHoldUntil=[0,0],meterClipUntil=[0,0];
workspaceEvents.onmeter=e=>{try{const value=JSON.parse(e.data);if(Array.isArray(value.peak)&&value.peak.length===2)audioMeter=value;}catch{}};
setInterval(()=>{
 if(document.hidden)return;const now=Date.now(),time=performance.now(),dt=Math.min(1,(time-lastMeterPaint)/1000);lastMeterPaint=time;
 meterRows.forEach((row,i)=>{
  const sample=now-audioMeter.at<500?audioMeter.peak[i]:0,db=sample>0?Math.max(-60,Math.min(0,20*Math.log10(sample))):-60;
  meterDisplay[i]=Math.max(db,meterDisplay[i]-24*dt);
  if(db>=meterHold[i]){meterHold[i]=db;meterHoldUntil[i]=now+1000;}else if(now>meterHoldUntil[i])meterHold[i]=Math.max(db,meterHold[i]-12*dt);
  if(sample>=1)meterClipUntil[i]=now+2000;
  const track=row.querySelector('.meter-track'),fill=row.querySelector('.meter-fill');fill.style.transform=`scaleX(${(meterDisplay[i]+60)/60})`;fill.style.background=meterDisplay[i]>-1?'#f36b76':meterDisplay[i]>-6?'#e4c566':'#65cba1';row.querySelector('.meter-hold').style.left=((meterHold[i]+60)/60*100)+'%';track.setAttribute('aria-valuenow',String(Math.round(meterDisplay[i])));
  const label=meterDisplay[i]<=-59.9?'−∞':meterDisplay[i].toFixed(1),output=row.querySelector('output');if(output.textContent!==label)output.textContent=label;row.querySelector('.meter-clip').classList.toggle('clipped',now<meterClipUntil[i]);
 });
},50);

let projectLogoKey;
async function updateProjectLogo(project){
 const key=project?.id+':'+(project?.logoAssetId||'');if(key===projectLogoKey)return;projectLogoKey=key;
 const slot=document.getElementById('projectLogo'),image=slot.querySelector('img'),fallback=document.getElementById('workspaceProjectName');slot.hidden=true;image.hidden=true;fallback.hidden=false;
 if(!project?.logoAssetId)return;
 try{const assets=await(await fetch('/api/media')).json(),asset=assets[project.logoAssetId];if(projectLogoKey!==key)return;if(asset?.status==='ready'&&asset.kind==='image'){image.src=asset.url;image.alt=project.name+' logo';await image.decode();if(projectLogoKey!==key)return;image.hidden=false;slot.hidden=false;fallback.hidden=true;}}catch{}
}

// Share the available viewport height across previews, preserving 16:9.
function fitProgramPreviews(){
 const column=document.getElementById('programPreviews'),panels=[...column.querySelectorAll('.output-preview')].filter(p=>p.id!=='selectedPreviewPanel'&&!p.hidden);
 const style=getComputedStyle(column),padding=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);
 let overhead=padding;
 for(const panel of panels){const box=panel.querySelector('.preview'),s=getComputedStyle(panel);overhead+=panel.getBoundingClientRect().height-box.getBoundingClientRect().height+parseFloat(s.marginTop)+parseFloat(s.marginBottom);}
 const message=document.getElementById('workspaceMessage');overhead+=message.getBoundingClientRect().height;
 column.style.setProperty('--preview-height',Math.max(40,Math.floor((column.clientHeight-overhead-2)/panels.length))+'px');
}
addEventListener('resize',fitProgramPreviews);addEventListener('load',fitProgramPreviews);if(document.fonts?.ready)document.fonts.ready.then(fitProgramPreviews).catch(()=>{});requestAnimationFrame(fitProgramPreviews);
const previewLayoutObserver=new ResizeObserver(()=>fitProgramPreviews());previewLayoutObserver.observe(document.getElementById('programPreviews'));for(const panel of document.querySelectorAll('.program-previews .output-preview'))if(panel!==selectedPanel)previewLayoutObserver.observe(panel);

for(const button of document.querySelectorAll('.workspace-mode button'))button.onclick=()=>document.getElementById(button.closest('.workspace-mode').dataset.pane+'Controller').contentWindow.postMessage({type:'html-player-set-mode',mode:button.dataset.mode},location.origin);

document.getElementById('sponsorLock').onclick=async()=>{
 const button=document.getElementById('sponsorLock');if(button.disabled)return;button.disabled=true;
 try{applyWorkspaceState(await playerCommand({action:'sponsor-lock',locked:!lastState?.sponsorLock?.locked}));document.getElementById('workspaceMessage').textContent='';}catch(error){document.getElementById('workspaceMessage').textContent=error.message;}finally{button.disabled=false;}
};

let outputHardware=null,outputHardwareUnavailable=false;
function paintOutputDevices(){
 if(!lastState)return;
 for(const [id,nodeId] of [[1,'gfxDeviceStatus'],[2,'vbDeviceStatus']]){
  const node=document.getElementById(nodeId),channel=lastState.channels.find(c=>c.id===id);if(!channel)continue;
  const status=outputHardware?.outputs?.[id],device=outputHardware?.devices?.find(d=>d.id===channel.device),name=device?.name||channel.deviceName||channel.device||'No device selected';
  let label,kind='disconnected';
  if(channel.driver==='browser'){label='Preview only';kind='preview';}
  else if(outputHardwareUnavailable)label='Connection unavailable';
  else if(!outputHardware) {label='Checking';kind='checking';}
  else if(!channel.device)label='No device selected';
  else if(!device||!outputHardware.nativeHost)label='Disconnected';
  else {kind='connected';label='Connected';}
  const detail=kind==='connected'?(status?.status==='running'?'Output running':status?.status==='error'?'Output error':status?.status==='starting'?'Starting output':status?.status==='stopped'?'Output stopped':'Output idle'):'';
  const issues=[];if(status?.late)issues.push(`late ${status.late}`);if(status?.dropped)issues.push(`dropped ${status.dropped}`);if(issues.length)kind='warning';
   const parts=[label,channel.device?name:'',channel.mode,detail,...issues].filter(Boolean);
  node.dataset.connection=kind;node.textContent=parts.join(' · ');
  node.title=[...parts,status?.error,outputHardware?.error].filter(Boolean).join('\n');
 }
}
async function refreshOutputDevices(){
 try{const response=await fetch('/api/hardware',{signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('Hardware status unavailable');outputHardware=await response.json();outputHardwareUnavailable=false;}
 catch{outputHardwareUnavailable=true;}
 paintOutputDevices();setTimeout(refreshOutputDevices,5000);
}
refreshOutputDevices();

setInterval(paintVb,100);
