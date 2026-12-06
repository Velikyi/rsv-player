const { app, BrowserWindow, nativeImage } = require('electron');
const { bitmapForOutput } = require('../src/frame.cjs');
const { createServer } = require('../src/server.cjs');
const { command } = require('../src/state.cjs');
const assert = require('node:assert/strict');
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.whenReady().then(async () => {
 const server=createServer();let window;
 try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  command(server.playoutState,{action:'play',id:'super'});
  window=new BrowserWindow({show:false,useContentSize:true,width:1920,height:1080,transparent:true,backgroundColor:'#00000000',webPreferences:{offscreen:true,backgroundThrottling:false,nodeIntegration:false,contextIsolation:true,sandbox:true}});
  window.webContents.setFrameRate(50);
  let painted=0;window.webContents.on('paint',()=>painted++);
  await window.loadURL(`http://127.0.0.1:${server.address().port}/output.html`);
  await new Promise(resolve=>setTimeout(resolve,1200));
  const image=await window.webContents.capturePage();const bytes=bitmapForOutput(image,1920,1080,nativeImage);
  assert.equal(bytes.length,1920*1080*4);assert.equal(bytes[3],0,'Transparent background alpha');
  const offset=(900*1920+200)*4;assert.ok(bytes[offset+3]>200,'Lower third visible');
  assert.ok(painted>1,'Offscreen paint events delivered');
  console.log(JSON.stringify({result:'PASS',width:1920,height:1080,painted,backgroundAlpha:bytes[3],lowerThirdBGRA:[...bytes.subarray(offset,offset+4)]}));
 }catch(error){console.error(error);process.exitCode=1;}
 finally { if(window&&!window.isDestroyed())window.destroy();server.closeAllConnections();server.close();app.exit(process.exitCode||0); }
});
