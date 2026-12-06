const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict');
const {createServer}=require('../src/server.cjs');
app.whenReady().then(async()=>{
 const server=createServer(),wins=[];let streams=0;
 server.on('request',req=>{if(req.url==='/api/events')streams++;});
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
  for(let i=0;i<2;i++){const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,backgroundThrottling:false}});wins.push(win);await win.loadURL(base+'/rundown.html');}
  await new Promise(r=>setTimeout(r,800));
  const result=await wins[0].webContents.executeJavaScript(`Promise.race([fetch('/api/state').then(r=>r.ok),new Promise(r=>setTimeout(()=>r(false),1500))])`);
  assert.equal(result,true,'commands must have available browser connections');
  assert.equal(streams,1,'all ten state subscribers share one connection');
  console.log(JSON.stringify({result:'PASS',rundownWindows:2,stateConnections:streams}));
 }catch(e){console.error(e);process.exitCode=1;}
 finally{wins.forEach(w=>w.destroy());server.closeAllConnections();server.close(()=>app.quit());}
});
