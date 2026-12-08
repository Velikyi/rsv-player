const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),{createServer}=require('../src/server.cjs');
app.whenReady().then(async()=>{const server=createServer();let win;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const post=async input=>{const r=await fetch(base+'/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});assert(r.ok,await r.text());};
 win=new BrowserWindow({show:false,width:1920,height:1080,transparent:true,backgroundColor:'#00000000',webPreferences:{offscreen:true,backgroundThrottling:false}});win.webContents.setFrameRate(50);
 await win.loadURL(base+'/output.html?view=graphics');
 const waitFor=async expression=>{for(let i=0;i<150;i++){if(await win.webContents.executeJavaScript(expression))return;await new Promise(r=>setTimeout(r,20));}throw Error('Timed out: '+expression);};
 await waitFor('Boolean(preload?.prepared)');assert.equal(await win.webContents.executeJavaScript('preload.frame.style.visibility'),'hidden');
 await new Promise(r=>setTimeout(r,1500));const start=Date.now();await post({action:'play',id:'super'});await waitFor('[...frames.values()].some(item=>item.played)');const takeMs=Date.now()-start;assert(takeMs>=120&&takeMs<1500,String(takeMs));
 await new Promise(r=>setTimeout(r,500));const bitmap=(await win.webContents.capturePage()).toBitmap();let visible=0;for(let i=3;i<bitmap.length;i+=4)if(bitmap[i])visible++;assert(visible>100);
 await post({action:'stop',id:'super'});await waitFor('frames.size===0');await waitFor('Boolean(preload?.prepared)');assert.equal(await win.webContents.executeJavaScript('preload.frame.style.visibility'),'hidden');
 console.log(JSON.stringify({result:'PASS',preloadedBeforeTake:true,takeMs,visiblePixels:visible,rearmedAfterStop:true}));
 }catch(e){console.error(e);process.exitCode=1;}finally{win?.destroy();server.closeAllConnections();server.close();app.exit(process.exitCode||0);}});
