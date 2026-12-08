const stage=document.getElementById('stage'), frames=new Map();
const pendingStops=new Map();
const mediaKinds=['sponsor','empty','image','video'];
const sponsorPlayer=new SponsorPlayer(stage);
function removeStopped(item,delay){clearTimeout(item.timer);item.timer=setTimeout(()=>{const source=item.frame.contentWindow;item.frame.remove();pendingStops.delete(source);},delay);}
addEventListener('message',event=>{const item=pendingStops.get(event.source);if(item&&event.data?.type==='html-player-template-stopping'&&Number.isFinite(event.data.durationMs))removeStopped(item,Math.min(10000,Math.max(0,event.data.durationMs))+100);});
const channel=Number(new URLSearchParams(location.search).get('channel')||1);
const isOperatorPreview=new URLSearchParams(location.search).get('preview')==='1';
const view=new URLSearchParams(location.search).get('view')||(channel===2?'media':'graphics');
if(view==='media'){document.documentElement.style.background='#000';document.body.style.background='#000';}
function scale(){stage.style.transform=`scale(${Math.min(innerWidth/1920,innerHeight/1080)})`;}
addEventListener('resize',scale);scale();
function invoke(frame,method,data){frame.contentWindow.postMessage({type:'html-player',method,data},'*');}
function relaySpace(){if(parent!==window)parent.postMessage({type:'html-player-rundown-space'},location.origin);}
addEventListener('keydown',e=>{if(parent!==window&&(e.code==='Space'||e.key===' ')){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)relaySpace();}},true);
addEventListener('keyup',e=>{if(parent!==window&&(e.code==='Space'||e.key===' ')){e.preventDefault();e.stopImmediatePropagation();}},true);
addEventListener('message',e=>{if(e.data?.type==='html-player-template-space'&&[...frames.values()].some(item=>item.frame.contentWindow===e.source))relaySpace();});

// Prepare fonts, images and layout before a take. Never run a hidden play timeline.
const TAKE_BUFFER_MS=isOperatorPreview?0:120;
let preload=null,prepareSequence=0;
function cancelItem(item){item.cancelled=true;clearTimeout(item.prepareTimer);clearTimeout(item.takeTimer);}
function dropPreload(){if(preload){cancelItem(preload);preload.frame.remove();preload=null;}}
function ownsItem(item){return !item.cancelled&&[...frames.values()].includes(item);}
function startPrepared(item){
 if(!item.loaded||(!isOperatorPreview&&!item.prepared)||!ownsItem(item)||item.startScheduled)return;
 item.startScheduled=true;
 item.takeTimer=setTimeout(()=>{
  if(!ownsItem(item))return;
  item.frame.style.visibility='visible';
  const play=()=>{if(!ownsItem(item))return;invoke(item.frame,'update',item.cue.data);invoke(item.frame,isOperatorPreview&&item.cue.holdStartedAt!=null?'preview':'play',item.cue.data);item.played=true;};
  if(isOperatorPreview)play();else requestAnimationFrame(()=>requestAnimationFrame(play));
 },item.cue.kind==='lyrics'?0:TAKE_BUFFER_MS);
}
function prepareItem(item){
 if(!item.loaded||item.cancelled)return;
 item.prepared=false;item.requestId=++prepareSequence;clearTimeout(item.prepareTimer);
 item.frame.contentWindow.postMessage({type:'html-player',method:'prepare',data:{...item.cue.data,_operatorPreview:isOperatorPreview},requestId:item.requestId},'*');
 // Older adapters can still play; do not wait indefinitely for their acknowledgement.
 item.prepareTimer=setTimeout(()=>{if(item.cancelled)return;item.prepared=true;startPrepared(item);},1500);
}
function createItem(cue){
 const frame=document.createElement('iframe');frame.sandbox='allow-scripts';frame.style.visibility='hidden';frame.style.zIndex=cue.layer||0;frame.title=cue.name||'Preload';
 const item={frame,cue,loaded:false,prepared:false};
 frame.onload=()=>{item.loaded=true;prepareItem(item);startPrepared(item);};frame.src=cue.template;stage.append(frame);return item;
}
addEventListener('message',event=>{
 if(event.data?.type!=='html-player-template-prepared')return;
 const item=[preload,...frames.values()].find(item=>item?.frame.contentWindow===event.source);
 if(!item||item.cancelled||item.requestId!==event.data.requestId)return;
 clearTimeout(item.prepareTimer);item.prepared=true;startPrepared(item);
});
function preloadSelected(cue){
 if(view!=='graphics'||!cue?.template||mediaKinds.includes(cue.kind)||cue.channel!==undefined&&cue.channel!==channel){dropPreload();return;}
 if([...frames.values()].some(item=>item.cue.id===cue.id)){dropPreload();return;}
 if(preload&&preload.cue.id===cue.id&&preload.cue.template===cue.template){
  const changed=JSON.stringify(preload.cue.data)!==JSON.stringify(cue.data);preload.cue=cue;if(changed)prepareItem(preload);return;
 }
 dropPreload();preload=createItem(cue);
}

let receivedOutputState=false;
new PlayerEvents().onmessage=e=>{
 const state=JSON.parse(e.data),join=!receivedOutputState;receivedOutputState=true;sponsorPlayer.render(view==='graphics'?null:state.mediaSession,{join}).catch(console.error);
 const active=new Map(Object.entries(state.layers).filter(([,cue])=>view!=='media'&&cue.channel===channel));
 for(const [key,item] of frames)if(!active.has(key)||active.get(key).instance!==item.cue.instance){cancelItem(item);if(item.played){pendingStops.set(item.frame.contentWindow,item);removeStopped(item,600);invoke(item.frame,'stop');}else item.frame.remove();frames.delete(key);}
 for(const [key,sourceCue] of active){
  const cue=sourceCue.kind==='lyrics'?sourceCue:{...sourceCue,data:{...sourceCue.data,_superSizing:state.timing}};
  let item=frames.get(key);
  if(!item){
   const use=preload&&preload.cue.id===cue.id&&preload.cue.template===cue.template?preload:null;
   item=use||createItem(cue);if(use)preload=null;
   item.cue=cue;item.frame.style.zIndex=cue.layer;item.frame.title=cue.name;frames.set(key,item);
   if(use)prepareItem(item);
   startPrepared(item);
  }
  else {if(JSON.stringify(item.cue.data)!==JSON.stringify(cue.data))invoke(item.frame,'update',cue.data);if(item.cue.step!==cue.step)invoke(item.frame,'next');item.cue=cue;}
 }
 preloadSelected(state.selectedCue?{...state.selectedCue,data:{...state.selectedCue.data,...(state.selectedCue.kind==='lyrics'?{}:{_superSizing:state.timing})}}:null);
};

addEventListener('message',event=>{
 if(isOperatorPreview||event.data?.type!=='html-player-template-ready')return;
 const item=[...frames.values()].find(item=>item.frame.contentWindow===event.source);
 if(!item||item.cue.kind==='lyrics'||item.cue.holdStartedAt!=null)return;
 fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'play-ready',id:item.cue.id,instance:item.cue.instance})}).catch(console.error);
});
