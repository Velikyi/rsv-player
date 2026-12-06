const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs');
app.whenReady().then(async()=>{let win;try{
 const state=await(await fetch('http://127.0.0.1:3100/api/state')).json(),cue=state.rundown.find(c=>c.kind==='image'&&c.useBackground);assert.ok(cue,'A background-enabled STK cue is required');
 win=new BrowserWindow({show:false,width:1920,height:1080,webPreferences:{offscreen:true,backgroundThrottling:false}});
 await win.loadURL('http://127.0.0.1:3100/media-player/preview.html?cue='+cue.id);
 for(let i=0;i<100;i++){if(await win.webContents.executeJavaScript(`Boolean(player.session&&player.root.style.opacity==='1'&&player.bg.readyState>=2&&player.slots[player.index].image.complete)`))break;await new Promise(r=>setTimeout(r,100));}
 const inspect=()=>win.webContents.executeJavaScript(`({mode:player.session?.mode,background:player.bg.currentTime,playing:!player.bg.paused,muted:player.bg.muted,opaque:player.slots[player.index].opaque,musicPaused:player.music.paused,heading:player.heading.style.opacity,image:player.slots[player.index].image.naturalWidth,error:player.status.textContent})`);
 const first=await inspect();await new Promise(r=>setTimeout(r,350));const held=await inspect();assert.equal(held.mode,'image');assert.equal(held.opaque,false);assert.ok(held.playing&&held.muted&&held.musicPaused);assert.ok(held.background>first.background);assert.ok(held.image>0);assert.equal(held.heading,'0');assert.equal(held.error,'');
 fs.mkdirSync('artifacts/sponsor',{recursive:true});fs.writeFileSync('artifacts/sponsor/stk-all-sponsors.png',(await win.webContents.capturePage()).toPNG());console.log(JSON.stringify({result:'PASS',...held}));
 }catch(e){console.error(e);process.exitCode=1;}finally{win?.destroy();app.exit(process.exitCode||0);}});
