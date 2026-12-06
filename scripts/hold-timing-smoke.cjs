const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict');
const {createServer}=require('../src/server.cjs');
app.whenReady().then(async()=>{
 const server=createServer();let win;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  const post=async body=>(await fetch(base+'/api/command',{method:'POST',body:JSON.stringify(body)})).json();
  win=new BrowserWindow({show:false,webPreferences:{offscreen:true,backgroundThrottling:false,sandbox:true}});
  await win.loadURL(base+'/output.html');
  await post({action:'timing',mode:'auto',durationMs:150});
  const started=Date.now();await post({action:'play',id:'super'});
  await new Promise(r=>setTimeout(r,200));
  assert.equal(server.playoutState.layers['1:20'].stopAt,null,'intro must not consume hold time');
  const deadline=Date.now()+4000;let armed;
  while(Date.now()<deadline){
   const layer=server.playoutState.layers['1:20'];
   if(layer?.stopAt)armed=layer.stopAt;
   if(!layer)break;
   await new Promise(r=>setTimeout(r,25));
  }
  assert.ok(armed,'renderer must signal hold');
  assert.ok(armed-started>=500,'400ms intro plus 150ms hold');
  assert.equal(server.playoutState.layers['1:20'],undefined);
  console.log(JSON.stringify({result:'PASS',holdDeadlineAfterTakeMs:armed-started}));
 }catch(error){console.error(error);process.exitCode=1;}
 finally{win?.destroy();server.closeAllConnections();await new Promise(r=>server.close(r));app.quit();}
});
