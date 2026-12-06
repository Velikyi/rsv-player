const electron=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module'),http=require('node:http');
const{app,BrowserWindow}=electron;app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'html-player-menu-test-')));
let tray,menu,icon,server;
const originalLoad=Module._load;Module._load=function(name,parent,...args){if(name==='electron')return{...electron,Tray:class extends electron.Tray{constructor(image){super(image);tray=this;icon=image;const set=this.setContextMenu.bind(this);this.setContextMenu=value=>{menu=value;set(value);};}}};return originalLoad.call(this,name,parent,...args);};
const listen=http.Server.prototype.listen;http.Server.prototype.listen=function(port,...args){server=this;return listen.call(this,port===3100?0:port,...args);};
require('../src/main.cjs');
app.whenReady().then(async()=>{try{
 const deadline=Date.now()+5000;while(!menu&&Date.now()<deadline)await new Promise(r=>setTimeout(r,50));assert.ok(tray&&!tray.isDestroyed());assert.ok(!icon.isEmpty());assert.equal(icon.isTemplateImage(),true);
 assert.equal(BrowserWindow.getAllWindows().filter(w=>w.isVisible()).length,0,'startup must not show a controller or program window');
 if(process.platform==='darwin')assert.equal(app.dock.isVisible(),false,'menu-bar mode must hide the Dock icon');
 assert.ok(menu.items.some(i=>i.label==='Show app'));assert.ok(menu.items.some(i=>i.label==='Open in browser'));assert.ok(menu.items.some(i=>i.label==='Quit RSV Player'));
 const response=await fetch(`http://127.0.0.1:${server.address().port}/api/state`);assert.equal(response.status,200);
 console.log(JSON.stringify({result:'PASS',visibleStartupWindows:0,menu:menu.items.map(i=>i.label).filter(Boolean),serverResponding:true}));
 }catch(e){console.error(e);process.exitCode=1;}finally{tray?.destroy();app.quit();}});
