// One live HTTP connection for every controller, preview and tab in this browser.
const ports=new Set();
const slim=self.name.endsWith('-slim');
let source,last,recoveryTimer,lastEventAt=0,eventSequence=0,recovering=false;
function publish(message){for(const port of ports){try{port.postMessage(message);}catch{ports.delete(port);}}}
function received(data){lastEventAt=Date.now();eventSequence++;last=data;publish({type:'message',data});}
async function recoverState(){
 // Controllers get an authoritative snapshot if their event stream goes quiet.
 // Keep large project snapshots out of the lightweight output/preview worker.
 if(slim||!ports.size||recovering||Date.now()-lastEventAt<4000)return;
 recovering=true;const sequence=eventSequence;
 try{const response=await fetch('/api/state',{cache:'no-store',signal:AbortSignal.timeout(4000)});if(!response.ok)throw Error('State unavailable');const data=await response.text();
  // A live event received during the request is newer than this snapshot.
  if(eventSequence===sequence&&data!==last)received(data);
 }catch{}finally{recovering=false;}
}
onconnect=event=>{
 const port=event.ports[0];ports.add(port);
 port.onmessage=e=>{if(e.data==='close'){ports.delete(port);port.close();if(!ports.size){source?.close();source=null;last=null;clearInterval(recoveryTimer);recoveryTimer=null;}}};
 port.start();
 if(last)port.postMessage({type:'message',data:last});
 if(!source){source=new EventSource('/api/events'+(slim?'?slim=1':''));source.onmessage=e=>received(e.data);source.addEventListener('audio-meter',e=>publish({type:'meter',data:e.data}));source.onerror=()=>publish({type:'error'});}
 if(!slim&&!recoveryTimer)recoveryTimer=setInterval(recoverState,5000);
};
