const{app,BrowserWindow,ipcMain}=require('electron'),assert=require('node:assert/strict'),path=require('node:path');
const{createServer}=require('../src/server.cjs');app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
const meterReports=[];ipcMain.on('html-player-meter',(_event,peak)=>meterReports.push(peak));
let packets=0,nonSilent=0,status,config={device:'default',volume:0};ipcMain.handle('html-player-monitor-config',()=>config);ipcMain.on('html-player-monitor-status',(_e,s)=>status=s);ipcMain.on('html-player-audio',(_e,b)=>{packets++;if(new Int16Array(b).some(x=>x!==0))nonSilent++;});
app.whenReady().then(async()=>{const server=createServer();let win;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
 win=new BrowserWindow({show:false,webPreferences:{preload:path.resolve('src/playout-preload.cjs'),additionalArguments:['--native-audio'],sandbox:true,backgroundThrottling:false}});await win.loadURL(base+'/output.html?view=media');
 await win.webContents.executeJavaScript(`(async()=>{await sponsorPlayer.audio();window.tone=sponsorPlayer.context.createOscillator();tone.connect(sponsorPlayer.master);tone.start();})()`);
 await new Promise(r=>setTimeout(r,600));assert.ok(packets>10);assert.ok(nonSilent>10,'SDI capture must retain samples while monitoring is muted');assert.equal(status.active,true);assert.ok(meterReports.length>=5&&meterReports.length<=20,'meter sends about twenty reports per second');assert.ok(meterReports.some(p=>p[0]>.8&&p[1]>.8),'stereo meter reads output mix while monitoring volume is zero');
 let graph=await win.webContents.executeJavaScript(`({master:sponsorPlayer.master.gain.value,monitor:sponsorPlayer.monitorGain.gain.value,sink:sponsorPlayer.context.sinkId})`);assert.equal(graph.master,1);assert.equal(graph.monitor,0);assert.equal(graph.sink,'default');
 await win.webContents.executeJavaScript('tone.stop()');win.webContents.send('html-player-monitor-volume',.35);await new Promise(r=>setTimeout(r,250));
 graph=await win.webContents.executeJavaScript(`({master:sponsorPlayer.master.gain.value,monitor:sponsorPlayer.monitorGain.gain.value})`);assert.equal(graph.master,1);assert.ok(Math.abs(graph.monitor-.35)<.001);
 // Resolve a named device through Chromium and select it with native monitoring muted.
 const named=await win.webContents.executeJavaScript(`(async()=>{const ds=await navigator.mediaDevices.enumerateDevices();return ds.filter(d=>d.kind==='audiooutput'&&d.deviceId!=='default').map(d=>({id:d.deviceId,name:d.label}));})()`);
 assert.ok(named.length);config={device:'saved-coreaudio-uid',name:named[0].name.replace(/ \((Built-in|Virtual|Aggregate)\)$/,''),volume:0};await win.webContents.executeJavaScript('sponsorPlayer.configureMonitoring()');assert.equal(await win.webContents.executeJavaScript('sponsorPlayer.context.sinkId'),named[0].id);assert.equal(status.active,true);
 console.log(JSON.stringify({result:'PASS',packets,nonSilent,monitorVolume:graph.monitor,masterGain:graph.master,meterReports:meterReports.length,namedDevice:named[0].name}));
 }catch(e){console.error(e);process.exitCode=1;}finally{win?.destroy();server.closeAllConnections();server.close(()=>app.quit());}});
