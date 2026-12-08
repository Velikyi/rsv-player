const {app,BrowserWindow,ipcMain}=require('electron'),path=require('node:path'),assert=require('node:assert/strict'),{createServer}=require('../src/server.cjs'),{installControlBridge}=require('../src/control-bridge.cjs');
app.whenReady().then(async()=>{const server=createServer();let win,bridge;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const post=async input=>{const r=await fetch(base+'/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});assert(r.ok,await r.text());};
 for(let i=0;i<35;i++)await post({action:'add',templateId:'super-template',name:'Cue '+i});
 const s=server.playoutState;s.mediaSession={id:'test',kind:'sponsor',mode:'logo',cueId:'test-sponsor',config:{},entries:[],loop:[],stepAt:Date.now()};s.sponsorLock={locked:true,cueId:'test-sponsor'};
 bridge=installControlBridge({ipcMain,server,hardware:{onMeter:()=>()=>{}},getBase:()=>base,getWindows:()=>[win]});
 win=new BrowserWindow({show:false,width:1440,height:850,webPreferences:{preload:path.resolve('src/control-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});await win.loadURL(base+'/rundown.html');
 const waitFor=async code=>{for(let i=0;i<100;i++){if(await win.webContents.executeJavaScript(code))return;await new Promise(r=>setTimeout(r,20));}throw Error('Timed out: '+code);};await waitFor('Boolean(lastState?.sponsorLock)');
 // The native lock command must work even when browser HTTP requests cannot.
 await win.webContents.executeJavaScript(`window.fetch=()=>Promise.reject(Error('Simulated browser request congestion'));document.getElementById('sponsorLock').click()`);
 await waitFor(`lastState?.sponsorLock?.locked===false&&!document.getElementById('sponsorLock').classList.contains('locked')`);assert.equal(server.playoutState.sponsorLock.locked,false);
 await waitFor(`document.getElementById('graphicsController').contentDocument.querySelectorAll('.cue-card').length>30`);
 await win.webContents.executeJavaScript(`(()=>{const d=document.getElementById('graphicsController').contentDocument,b=d.getElementById('followCue');if(b.getAttribute('aria-pressed')==='true')b.click();d.getElementById('controllerLayout').scrollTop=600;})()`);
 const before=await win.webContents.executeJavaScript(`document.getElementById('graphicsController').contentDocument.getElementById('controllerLayout').scrollTop`);
 await post({action:'select',id:s.rundown.at(-1).id});await new Promise(r=>setTimeout(r,150));const off=await win.webContents.executeJavaScript(`document.getElementById('graphicsController').contentDocument.getElementById('controllerLayout').scrollTop`);assert.ok(Math.abs(off-before)<2,JSON.stringify({before,off}));
 await win.webContents.executeJavaScript(`document.getElementById('graphicsController').contentDocument.getElementById('followCue').click()`);
 const on=await win.webContents.executeJavaScript(`document.getElementById('graphicsController').contentDocument.getElementById('controllerLayout').scrollTop`);assert(on>off);
 console.log(JSON.stringify({result:'PASS',nativeUnlockWithBrowserFetchBlocked:true,scrollOff:{before,after:off},scrollOn:on}));
 }catch(e){console.error(e);process.exitCode=1;}finally{win?.destroy();bridge?.close();server.closeAllConnections();server.close();app.exit(process.exitCode||0);}});
