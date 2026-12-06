const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),{createServer}=require('../src/server.cjs');
app.whenReady().then(async()=>{const server=createServer();let win;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port,post=async data=>{const r=await fetch(base+'/api/command',{method:'POST',body:JSON.stringify(data)});assert.ok(r.ok);return r.json();};
 let s=await post({action:'template-save',template:{name:'Christmas',file:'/templates/jul-super-name.html',channel:1,layer:20,fields:{name:'Jakob Hellesund'}}});s=await post({action:'add',templateId:s.templates.at(-1).id});const cue=s.rundown.at(-1);
 s=await post({action:'special-add',kind:'empty',name:'VB clear'});s=await post({action:'play',id:s.rundown.at(-1).id});assert.equal(s.mediaSession.mode,'empty');
 await post({action:'timing',mode:'auto',durationMs:150,autoFollow:true});win=new BrowserWindow({show:false,webPreferences:{offscreen:true,backgroundThrottling:false}});await win.loadURL(base+'/output.html?view=graphics');await post({action:'play',id:cue.id});
 const deadline=Date.now()+6500;let seen=false;while(Date.now()<deadline){if(server.playoutState.layers['1:20'])seen=true;else if(seen)break;await new Promise(r=>setTimeout(r,20));}
 assert.ok(seen);assert.equal(server.playoutState.layers['1:20'],undefined);await new Promise(r=>setTimeout(r,100));
 const exit=await win.webContents.executeJavaScript(`(()=>{const item=[...pendingStops.values()][0];return {pending:pendingStops.size,opacity:item?.frame.style.opacity,transition:item?.frame.style.transition}})()`);assert.equal(exit.pending,1);assert.equal(exit.opacity,'');assert.equal(exit.transition,'');
 const frame=win.webContents.mainFrame.frames.find(f=>f.url.includes('jul-super-name.html'));assert.ok(frame);const stop=await frame.executeJavaScript(`({dust:document.querySelectorAll('.stop-dust').length,mask:document.getElementById('graphic').style.maskImage})`);assert.equal(stop.dust,1);assert.ok(stop.mask.includes('--erase'));
 await new Promise(r=>setTimeout(r,1550));assert.equal(await win.webContents.executeJavaScript('pendingStops.size'),1,'Template exit must survive past the old 1.5s fade');await new Promise(r=>setTimeout(r,900));assert.equal(await win.webContents.executeJavaScript('pendingStops.size'),0);
 console.log(JSON.stringify({result:'PASS',exit,templateStop:true}));
 }catch(e){console.error(e);process.exitCode=1;}finally{win?.destroy();server.closeAllConnections();server.close();app.exit(process.exitCode||0);}});
