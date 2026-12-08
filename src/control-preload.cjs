const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('rsvControl',{
 subscribe(callback){let closed=false,received=false;const listener=(_event,data)=>{received=true;if(!closed)callback(data);};ipcRenderer.on('rsv-control-state',listener);ipcRenderer.invoke('rsv-control-subscribe').then(data=>{if(!closed&&!received)callback(data);}).catch(error=>console.error('Controller state:',error.message));return()=>{closed=true;ipcRenderer.removeListener('rsv-control-state',listener);};},
 onMeter(callback){const listener=(_event,data)=>callback(data);ipcRenderer.on('rsv-control-meter',listener);return()=>ipcRenderer.removeListener('rsv-control-meter',listener);},
 command:input=>ipcRenderer.invoke('rsv-control-command',input)
});
