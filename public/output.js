const stage=document.getElementById('stage'), frames=new Map();
const pendingStops=new Map();
const mediaKinds=['sponsor','empty','image','video'];
const sponsorPlayer=new SponsorPlayer(stage);
function removeStopped(item,delay){clearTimeout(item.timer);item.timer=setTimeout(()=>{const source=item.frame.contentWindow;item.frame.remove();pendingStops.delete(source);},delay);}
addEventListener('message',event=>{const item=pendingStops.get(event.source);if(item&&event.data?.type==='html-player-template-stopping'&&Number.isFinite(event.data.durationMs))removeStopped(item,Math.min(10000,Math.max(0,event.data.durationMs))+100);});
const channel=Number(new URLSearchParams(location.search).get('channel')||1);
const view=new URLSearchParams(location.search).get('view')||(channel===2?'media':'graphics');
if(view==='media'){document.documentElement.style.background='#000';document.body.style.background='#000';}
function scale(){stage.style.transform=`scale(${Math.min(innerWidth/1920,innerHeight/1080)})`;}
addEventListener('resize',scale);scale();
function invoke(frame,method,data){frame.contentWindow.postMessage({type:'html-player',method,data},'*');}
function relaySpace(){if(parent!==window)parent.postMessage({type:'html-player-rundown-space'},location.origin);}
addEventListener('keydown',e=>{if(parent!==window&&(e.code==='Space'||e.key===' ')){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)relaySpace();}},true);
addEventListener('keyup',e=>{if(parent!==window&&(e.code==='Space'||e.key===' ')){e.preventDefault();e.stopImmediatePropagation();}},true);
addEventListener('message',e=>{if(e.data?.type==='html-player-template-space'&&[...frames.values()].some(item=>item.frame.contentWindow===e.source))relaySpace();});

// Keep one never-played iframe warm for the selected cue, so a take does not pay
// for template load/parse. Stopped cues still use the existing remove lifecycle.
let preload=null;
function dropPreload(){if(preload){preload.frame.remove();preload=null;}}
function preloadSelected(cue){
 if(view!=='graphics'||!cue?.template||mediaKinds.includes(cue.kind)){dropPreload();return;}
 if([...frames.values()].some(item=>item.cue.id===cue.id)){dropPreload();return;}
 if(preload&&preload.cue.id===cue.id&&preload.cue.template===cue.template){preload.cue=cue;if(preload.ready)invoke(preload.frame,'update',cue.data);return;}
 dropPreload();
 const frame=document.createElement('iframe');frame.sandbox='allow-scripts';frame.src=cue.template;frame.style.zIndex=0;frame.style.visibility='hidden';frame.title=cue.name||'Preload';
 const item={frame,cue,ready:false};preload=item;
 frame.onload=()=>{item.ready=true;if(preload===item)invoke(frame,'update',cue.data);};
 stage.append(frame);
}

let receivedOutputState=false;
new PlayerEvents().onmessage=e=>{
 const state=JSON.parse(e.data),join=!receivedOutputState;receivedOutputState=true;sponsorPlayer.render(view==='graphics'?null:state.mediaSession,{join}).catch(console.error);
 const active=new Map(Object.entries(state.layers).filter(([,cue])=>view!=='media'&&cue.channel===channel));
 for(const [key,item] of frames)if(!active.has(key)||active.get(key).instance!==item.cue.instance){pendingStops.set(item.frame.contentWindow,item);removeStopped(item,600);invoke(item.frame,'stop');frames.delete(key);}
 for(const [key,sourceCue] of active){
  const cue=sourceCue.kind==='lyrics'?sourceCue:{...sourceCue,data:{...sourceCue.data,_superSizing:state.timing}};
  let item=frames.get(key);
  if(!item){
   const use=preload&&preload.cue.id===cue.id&&preload.cue.template===cue.template?preload:null;
   if(use){
    preload=null;const frame=use.frame;frame.style.visibility='visible';frame.style.zIndex=cue.layer;frame.title=cue.name;
    item={frame,cue};frames.set(key,item);
    if(use.ready){invoke(frame,'update',cue.data);invoke(frame,'play');}
    else frame.onload=()=>{invoke(frame,'update',cue.data);invoke(frame,'play');};
   }else{
    const frame=document.createElement('iframe');frame.sandbox='allow-scripts';frame.src=cue.template;frame.style.zIndex=cue.layer;frame.title=cue.name;item={frame,cue};frames.set(key,item);
    frame.onload=()=>{invoke(frame,'update',frames.get(key)?.cue.data||cue.data);invoke(frame,'play');};stage.append(frame);
   }
  }
  else {if(JSON.stringify(item.cue.data)!==JSON.stringify(cue.data))invoke(item.frame,'update',cue.data);if(item.cue.step!==cue.step)invoke(item.frame,'next');item.cue=cue;}
 }
 preloadSelected(state.selectedCue);
};

addEventListener('message',event=>{
 if(event.data?.type!=='html-player-template-ready')return;
 const item=[...frames.values()].find(item=>item.frame.contentWindow===event.source);
 if(!item||item.cue.kind==='lyrics'||item.cue.holdStartedAt!=null)return;
 fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'play-ready',id:item.cue.id,instance:item.cue.instance})}).catch(console.error);
});
