// Native controller traffic bypasses Chromium's media/SSE connection pool.
function installControlBridge({ipcMain,server,hardware,getBase,getWindows,request=fetch}){
 const subscribers=new Set();
 function authorize(event){const sender=event.sender,base=getBase();let origin;try{origin=new URL(event.senderFrame.url).origin;}catch{}if(!base||origin!==base||!getWindows().some(window=>window&&!window.isDestroyed()&&window.webContents===sender))throw Error('Control connection is not authorized');return sender;}
 function send(topic,data){for(const sender of subscribers){if(sender.isDestroyed()){subscribers.delete(sender);continue;}try{sender.send(topic,data);}catch{subscribers.delete(sender);}}}
 ipcMain.handle('rsv-control-subscribe',event=>{const sender=authorize(event);if(!subscribers.has(sender)){subscribers.add(sender);sender.once('destroyed',()=>subscribers.delete(sender));}return JSON.stringify(server.playoutState);});
 ipcMain.handle('rsv-control-command',async(event,input)=>{authorize(event);if(!input||typeof input!=='object')throw Error('Invalid command');const body=JSON.stringify(input);if(Buffer.byteLength(body)>65536)throw Error('Request too large');const response=await request(`${getBase()}/api/command`,{method:'POST',headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(5000)});return{ok:response.ok,data:await response.json()};});
 const state=data=>send('rsv-control-state',data);server.on('playout-state',state);const stopMeter=hardware.onMeter(meter=>send('rsv-control-meter',JSON.stringify(meter)));
 return{close(){server.removeListener('playout-state',state);stopMeter?.();ipcMain.removeHandler('rsv-control-subscribe');ipcMain.removeHandler('rsv-control-command');subscribers.clear();}};
}
module.exports={installControlBridge};
