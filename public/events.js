// SharedWorker prevents persistent SSE connections from starving command/media requests.
class PlayerEvents {
 constructor(){
  const slim=window.HTML_PLAYER_SLIM===true;
  if(typeof SharedWorker==='undefined'){this.source=new EventSource('/api/events'+(slim?'?slim=1':''));this.source.onmessage=e=>this.onmessage?.(e);this.source.addEventListener('audio-meter',e=>this.onmeter?.(e));this.source.onerror=e=>this.onerror?.(e);return;}
  this.worker=new SharedWorker('/events-worker.js?v=3','html-player-state-v3'+(slim?'-slim':''));
  this.worker.port.onmessage=e=>{if(e.data.type==='message')this.onmessage?.({data:e.data.data});else if(e.data.type==='meter')this.onmeter?.({data:e.data.data});else this.onerror?.(e);};
  this.worker.port.start();
  addEventListener('pagehide',()=>this.close(),{once:true});
 }
 close(){this.source?.close();if(this.worker){this.worker.port.postMessage('close');this.worker.port.close();this.worker=null;}}
}
