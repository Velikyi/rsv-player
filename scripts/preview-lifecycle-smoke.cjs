const{app,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),{createServer}=require('../src/server.cjs');
app.commandLine.appendSwitch('force-device-scale-factor','1');
app.whenReady().then(async()=>{const server=createServer();let win;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
 win=new BrowserWindow({show:false,width:1920,height:1080,useContentSize:true,transparent:true,backgroundColor:'#00000000',webPreferences:{offscreen:true,backgroundThrottling:false,sandbox:true}});await win.loadURL(base+'/edit-preview.html');
 const send=message=>win.webContents.executeJavaScript(`postMessage(${JSON.stringify(message)},location.origin)`),wait=ms=>new Promise(r=>setTimeout(r,ms));
 const alpha=async()=>{const b=(await win.webContents.capturePage()).toBitmap();let max=0;for(let i=3;i<b.length;i+=4)max=Math.max(max,b[i]);return max;};
 await send({type:'html-player-edit-preview',cue:{name:'Preview test',template:'/templates/super.html',data:{text:'Off air preview'}}});await wait(600);assert.ok(await alpha()>0);
 await send({type:'html-player-preview-control',method:'stop'});await wait(500);assert.equal(await alpha(),0,'preview Stop must animate to transparent');
 await send({type:'html-player-preview-control',method:'play'});await wait(600);assert.ok(await alpha()>0,'preview Play must animate in again');
 await send({type:'html-player-preview-control',method:'stop'});await wait(500);assert.equal(await alpha(),0);
 assert.equal(server.playoutState.revision,0,'preview transport must not issue playout commands');assert.deepEqual(server.playoutState.layers,{});
 console.log(JSON.stringify({result:'PASS',previewPlayStop:true,playoutRevision:server.playoutState.revision}));
 }catch(e){console.error(e);process.exitCode=1;}finally{win?.destroy();server.closeAllConnections();server.close(()=>app.quit());}});
