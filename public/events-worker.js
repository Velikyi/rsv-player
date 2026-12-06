// One live HTTP connection for every controller, preview and tab in this browser.
const ports=new Set();
const slim=self.name.endsWith('-slim');
let source,last;
function publish(message){for(const port of ports)port.postMessage(message);}
onconnect=event=>{
 const port=event.ports[0];ports.add(port);
 port.onmessage=e=>{if(e.data==='close'){ports.delete(port);port.close();if(!ports.size){source?.close();source=null;last=null;}}};
 port.start();
 if(last)port.postMessage({type:'message',data:last});
 if(!source){source=new EventSource('/api/events'+(slim?'?slim=1':''));source.onmessage=e=>{last=e.data;publish({type:'message',data:e.data});};source.addEventListener('audio-meter',e=>publish({type:'meter',data:e.data}));source.onerror=()=>publish({type:'error'});}
};
