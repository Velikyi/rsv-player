const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict');
const {createServer}=require('../src/server.cjs');
app.whenReady().then(async()=>{
 const server=createServer();let win;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  win=new BrowserWindow({show:false,width:1920,height:1080,webPreferences:{offscreen:true}});
  for(const file of ['jul-super-name.html','jul-super-classic-name.html']){
   await win.loadURL(`http://127.0.0.1:${server.address().port}/templates/${file}`);
   assert.equal(await win.webContents.executeJavaScript(`(async()=>{await document.fonts.ready;update(JSON.stringify({text:'Jakob Hellesund'}));return document.getElementById('name').textContent})()`),'Jakob Hellesund');
  }
  await win.loadURL(`http://127.0.0.1:${server.address().port}/templates/jul-super-name.html`);
  await win.webContents.executeJavaScript(`(async()=>{await document.fonts.ready;update(JSON.stringify({name:'Jakob Hellesund'}));await play();for(const a of document.getAnimations()){a.pause();a.currentTime=6000;}document.querySelectorAll('#backdrop,#effects,#rule').forEach(n=>n.style.visibility='hidden');})()`);
  await new Promise(r=>setTimeout(r,100));
  const masked=(await win.webContents.capturePage()).toBitmap();
  const rect=await win.webContents.executeJavaScript(`(()=>{const r=document.getElementById('name').getBoundingClientRect();return {x:r.x,y:r.y,height:r.height}})()`);
  await win.webContents.executeJavaScript(`document.getElementById('copy').style.maskImage='none'`);
  await new Promise(r=>setTimeout(r,100));
  const unmasked=(await win.webContents.capturePage()).toBitmap();
  let difference=0,ink=0;
  for(let y=Math.floor(rect.y);y<Math.ceil(rect.y+rect.height);y++)for(let x=Math.floor(rect.x-30);x<rect.x;x++){
   const i=(y*1920+x)*4;for(let c=0;c<3;c++){difference+=Math.abs(masked[i+c]-unmasked[i+c]);ink+=unmasked[i+c];}
  }
  assert.ok(ink>1000,'J must extend beyond its layout box');assert.ok(difference<ink*.01,'Reveal mask must preserve the full J overhang at hold');
  // The outgoing parent mask must preserve glyph overhang as well.
  await win.webContents.executeJavaScript(`(()=>{stop();for(const a of document.getAnimations()){a.pause();if(a.effect?.target===document.getElementById('graphic'))a.currentTime=0;}document.querySelectorAll('.stop-dust').forEach(n=>n.style.visibility='hidden');})()`);
  await new Promise(r=>setTimeout(r,100));
  const stopped=(await win.webContents.capturePage()).toBitmap();
  let stopDifference=0;
  for(let y=Math.floor(rect.y);y<Math.ceil(rect.y+rect.height);y++)for(let x=Math.floor(rect.x-30);x<rect.x;x++){
   const i=(y*1920+x)*4;for(let c=0;c<3;c++)stopDifference+=Math.abs(stopped[i+c]-unmasked[i+c]);
  }
  assert.ok(stopDifference<ink*.01,'Stop mask must preserve the full J when the exit begins');
  console.log(JSON.stringify({result:'PASS',ink,difference,stopDifference,textField:true}));
 }catch(e){console.error(e);process.exitCode=1;}finally{win?.destroy();server.closeAllConnections();server.close();app.exit(process.exitCode||0);}
});
