function nativeControlBridge(){try{return window.rsvControl||(parent!==window?parent.rsvControl:null);}catch{return null;}}
async function playerCommand(input){
 const bridge=nativeControlBridge();let result;
 if(bridge)result=await bridge.command(input);
 else{const response=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});result={ok:response.ok,data:await response.json()};}
 if(!result.ok)throw Error(result.data?.error||'Command failed');return result.data;
}
// SharedWorker prevents persistent SSE connections from starving command/media requests.
class PlayerEvents {
 constructor(){
  const slim=window.HTML_PLAYER_SLIM===true,bridge=!slim&&nativeControlBridge();
  if(bridge){this.unsubscribe=bridge.subscribe(data=>this.onmessage?.({data}));this.unsubscribeMeter=bridge.onMeter(data=>this.onmeter?.({data}));addEventListener('pagehide',()=>this.close(),{once:true});return;}
  if(typeof SharedWorker==='undefined'){this.source=new EventSource('/api/events'+(slim?'?slim=1':''));this.source.onmessage=e=>this.onmessage?.(e);this.source.addEventListener('audio-meter',e=>this.onmeter?.(e));this.source.onerror=e=>this.onerror?.(e);return;}
  this.worker=new SharedWorker('/events-worker.js?v=4','html-player-state-v4'+(slim?'-slim':''));
  this.worker.port.onmessage=e=>{if(e.data.type==='message')this.onmessage?.({data:e.data.data});else if(e.data.type==='meter')this.onmeter?.({data:e.data.data});else this.onerror?.(e);};
  this.worker.port.start();
  addEventListener('pagehide',()=>this.close(),{once:true});
 }
 close(){this.unsubscribe?.();this.unsubscribeMeter?.();this.source?.close();if(this.worker){this.worker.port.postMessage('close');this.worker.port.close();this.worker=null;}}
}
