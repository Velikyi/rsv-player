// SharedWorker prevents persistent SSE connections from starving command/media requests.
class PlayerEvents {
 constructor(){
  if(typeof SharedWorker==='undefined'){this.source=new EventSource('/api/events');this.source.onmessage=e=>this.onmessage?.(e);this.source.addEventListener('audio-meter',e=>this.onmeter?.(e));this.source.onerror=e=>this.onerror?.(e);return;}
  this.worker=new SharedWorker('/events-worker.js?v=2','html-player-state-v2');
  this.worker.port.onmessage=e=>{if(e.data.type==='message')this.onmessage?.({data:e.data.data});else if(e.data.type==='meter')this.onmeter?.({data:e.data.data});else this.onerror?.(e);};
  this.worker.port.start();
  addEventListener('pagehide',()=>this.close(),{once:true});
 }
 close(){this.source?.close();if(this.worker){this.worker.port.postMessage('close');this.worker.port.close();this.worker=null;}}
}
