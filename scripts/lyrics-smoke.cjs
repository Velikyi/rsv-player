const {app,BrowserWindow}=require('electron');
const {createServer}=require('../src/server.cjs');
const assert=require('node:assert/strict');
app.whenReady().then(async()=>{const server=createServer();let window;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 window=new BrowserWindow({show:false,width:1920,height:1080,transparent:true,webPreferences:{offscreen:true,backgroundThrottling:false,nodeIntegration:false,contextIsolation:true,sandbox:true}});
 window.webContents.setFrameRate(50);
 await window.loadURL(`http://127.0.0.1:${server.address().port}/templates/lyrics.html`);
 const result=await window.webContents.executeJavaScript(`(async()=>{
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),nodes=[...document.querySelectorAll('.lyrics')];
 const snapshot=()=>nodes.map(node=>({text:node.textContent,opacity:Number(getComputedStyle(node).opacity)}));
 await sleep(200);update(JSON.stringify({text:'First line\\nSecond line'}));play();await Promise.all(document.getAnimations().map(a=>a.finished));await sleep(20);
 const initial=snapshot();update(JSON.stringify({text:'Next verse'}));await sleep(120);const during=snapshot();await sleep(450);const settled=snapshot();
 update(JSON.stringify({text:'Interrupted verse'}));await sleep(50);update(JSON.stringify({text:'Latest verse'}));await sleep(550);const latest=snapshot();
 update(JSON.stringify({text:''}));await sleep(550);const blank=snapshot();
 preview(JSON.stringify({text:'Static preview'}));return {initial,during,settled,latest,blank,preview:snapshot()};
 })()`);
 assert.equal(result.initial.filter(n=>n.opacity===1).length,1);assert.ok(result.during.every(n=>n.opacity>0&&n.opacity<1),'Both texts crossfade immediately');
 assert.deepEqual(result.settled.filter(n=>n.opacity>0),[{text:'Next verse',opacity:1}]);assert.deepEqual(result.latest.filter(n=>n.opacity>0),[{text:'Latest verse',opacity:1}]);assert.ok(result.blank.every(n=>n.opacity===0));assert.deepEqual(result.preview.filter(n=>n.opacity>0),[{text:'Static preview',opacity:1}]);
 console.log(JSON.stringify({result:'PASS',...result}));
 }catch(error){console.error(error);process.exitCode=1;}finally{window?.destroy();server.closeAllConnections();server.close();app.exit(process.exitCode||0);}});
