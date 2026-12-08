const { execFile, spawn } = require('node:child_process');
const path = require('node:path');
const { BrowserWindow, nativeImage, ipcMain } = require('electron');
const{outputURL}=require('./outputs.cjs');
const { bitmapForOutput } = require('./frame.cjs');
const helper = path.resolve(__dirname, '../native/bin/html-player-decklink');
class Hardware {
  constructor() {
    this.outputs=new Map();this.status={};this.meterListeners=new Set();this.lastMeter=null;
    this.discoveryCache=null;this.discoveryAt=0;this.discoveryPromise=null;
    this.audioCache=null;this.audioAt=0;
    ipcMain.on('html-player-audio',(event,buffer)=>{
      if(!(buffer instanceof ArrayBuffer)||buffer.byteLength>65536)return;
      const item=[...this.outputs.values()].find(item=>item.window.webContents.id===event.sender.id);
      const pipe=item?.child?.stdio[3];
      if(!pipe?.writable)return;
      const status=this.status[2]||(this.status[2]={});
      const audio=status.audio||(status.audio={written:0,dropped:0,bytes:0,lastAt:null,lastDropAt:null});
      if(pipe.writableLength<65536){pipe.write(Buffer.from(buffer));audio.written++;audio.bytes+=buffer.byteLength;audio.lastAt=Date.now();}
      else{audio.dropped++;audio.lastDropAt=Date.now();}
    });
    ipcMain.on('html-player-meter',(event,peak)=>{
      if(!this.ownsAudioRenderer(event.sender.id)||!Array.isArray(peak)||peak.length!==2||peak.some(p=>typeof p!=='number'||!Number.isFinite(p)||p<0))return;
      const at=Date.now();if(this.lastMeter&&at-this.lastMeter.at<40)return;
      this.lastMeter={peak:peak.map(p=>Math.min(p,16)),at};for(const listener of this.meterListeners)listener(this.lastMeter);
    });
    ipcMain.handle('html-player-monitor-config',async event=>{
      if(!this.ownsAudioRenderer(event.sender.id))throw Error('Unknown audio renderer');
      const c=this.channels?.find(c=>c.id===2),devices=await this.audioDevices();
      return{device:c?.monitorDevice||'off',name:devices.devices?.find(d=>d.id===c?.monitorDevice)?.name||c?.monitorDeviceName||'',volume:c?.monitorVolume??1};
    });
    ipcMain.on('html-player-monitor-status',(event,status)=>{if(this.ownsAudioRenderer(event.sender.id)&&status&&typeof status==='object')this.status[2]={...this.status[2],monitorStatus:status.error?'error':status.active?'monitoring':'off',monitorError:status.error||undefined};});
  }
  onMeter(listener){this.meterListeners.add(listener);return()=>this.meterListeners.delete(listener);}
  ownsAudioRenderer(id){return this.outputs.get(2)?.window.webContents.id===id||this.monitorHost?.window.webContents.id===id;}
  setMonitorVolume(volume){
    const channel=this.channels?.find(c=>c.id===2);if(channel)channel.monitorVolume=volume;
    const window=this.outputs.get(2)?.window||this.monitorHost?.window;
    if(window&&!window.isDestroyed())window.webContents.send('html-player-monitor-volume',volume);
  }
  audioDevices(){
    if(this.audioCache&&Date.now()-this.audioAt<30000)return Promise.resolve(this.audioCache);
    return new Promise(resolve=>execFile(helper,['--audio-devices'],{timeout:5000},(error,stdout)=>{
      let result;try{result=JSON.parse(stdout);}catch{result={devices:[],error:error?.message||'Cannot enumerate audio devices'};}
      this.audioCache=result;this.audioAt=Date.now();resolve(result);
    }));
  }
  discover({maxAge=10000,force=false}={}) {
    if(!force&&this.discoveryCache&&Date.now()-this.discoveryAt<maxAge)return Promise.resolve(this.discoveryCache);
    if(this.discoveryPromise)return this.discoveryPromise;
    this.discoveryPromise=new Promise(resolve => execFile(helper, ['--list'], { timeout: 10000 }, (error, stdout) => {
      let result;
      try { result = { ...JSON.parse(stdout), nativeHost: true }; }
      catch { result = { nativeHost: true, driverAvailable: false, devices: [], error: error?.message || 'Invalid device discovery response' }; }
      this.discoveryCache=result;this.discoveryAt=Date.now();this.discoveryPromise=null;resolve(result);
    }));
    return this.discoveryPromise;
  }
  async configure(channels, base) {
    const discovery = await this.discover({ force: true });
    const used = new Set();
    for (const channel of channels.filter(c => c.driver === 'blackmagic')) {
      const device = discovery.devices.find(d => d.id === channel.device);
      if (!device) continue; // Keep the saved identity and reopen when it returns.
      if (channel.outputMode === 'key-fill' && !device.externalKeying) throw new Error(`${device.name} does not support external key/fill`);
      if (used.has(device.id)) throw new Error('A hardware output can only be assigned to one channel');
      used.add(device.id);
    }
    const previous=this.channels||[];
    for(const old of previous)if(!channels.some(c=>c.id===old.id&&JSON.stringify(c)===JSON.stringify(old)))await this.stopOutput(old.id);
    this.channels=structuredClone(channels);this.base=base;
    const media=channels.find(c=>c.id===2);if(media?.driver==='browser'&&!this.monitorHost)this.startMonitorHost(media);
    await this.reconnect(discovery);
  }
  async reconnect(discovery) {
    if (this.checking) return;
    this.checking = true;
    try {
      discovery ||= await this.discover();
      for (const channel of (this.channels || []).filter(c => c.driver === 'blackmagic')) {
        const device = discovery.devices.find(d => d.id === channel.device);
        if (!device) {
          const existing = this.outputs.get(channel.id);
          if (existing) { existing.child.stdin.end(); if (!existing.window.isDestroyed()) existing.window.destroy(); }
          this.status[channel.id] = { status: 'missing', error: `MISSING: ${channel.deviceName || channel.device}` };
          if(channel.id===2&&!this.monitorHost)this.startMonitorHost(channel);
        } else if (!this.outputs.has(channel.id)) {
          if(channel.id===2)await this.stopMonitorHost();
          if (channel.outputMode !== 'key-fill' || device.externalKeying) this.start({...channel,outputMode:channel.outputMode==='fill-only'?'fill-only':device.externalKeying?'key-fill':'fill-only'}, this.base);
          else this.status[channel.id] = { status: 'error', error: 'Selected device does not support external key/fill' };
        }
      }
    } finally { this.checking = false; }
  }
  start(channel, base) {
    const width = channel.mode === '720p50' ? 1280 : 1920;
    const height = channel.mode === '720p50' ? 720 : 1080;
    const fps = channel.mode === '1080p25' ? 25 : channel.mode === '1080p5994' ? 60 : 50;
    const child = spawn(helper, ['--output', channel.device, channel.mode, channel.alpha || 'straight', channel.outputMode || 'key-fill', channel.id===2?'--audio':'--no-audio'], { stdio: ['pipe', 'pipe', 'pipe', 'pipe'] });
    this.status[channel.id] = { status: 'starting', device: channel.device, mode: channel.mode };
    const opaque = channel.id === 2 && (channel.outputMode || 'key-fill') === 'fill-only';
    const window = new BrowserWindow({ show: false, useContentSize: true, width, height, transparent: !opaque, backgroundColor: opaque ? '#000000' : '#00000000', webPreferences: { preload:path.join(__dirname,'playout-preload.cjs'),additionalArguments:[channel.id===2?'--native-audio':'--mute-audio'],offscreen: true, backgroundThrottling: false, nodeIntegration: false, contextIsolation: true, sandbox: true } });
    child.stdio[3].on('error',error=>{console.error('Native audio pipe:',error.message);});
    let blocked = false, pending, outputText = '';
    let painted=0,sent=0,superseded=0,conversionMs=0,restarting=false,lastPaintAt=performance.now(),idleRefreshes=0;
    const metrics=()=>({painted,sent,superseded,idleRefreshes,bitmapMs:sent?Number((conversionMs/sent).toFixed(2)):0});
    const write = image => {
      if (child.stdin.destroyed||image.isEmpty()) return;
      const started=performance.now();let bitmap;
      try { bitmap=bitmapForOutput(image,width,height,nativeImage); }
      catch(error){this.status[channel.id]={status:'error',error:error.message};return;}
      conversionMs+=performance.now()-started;
      if(bitmap.length!==width*height*4){this.status[channel.id]={status:'error',error:'Renderer frame dimensions mismatch'};return;}
      if(this.status[channel.id]?.error==='Renderer frame dimensions mismatch')delete this.status[channel.id].error;
      sent++;blocked=!child.stdin.write(bitmap);
    };
    child.stdin.on('drain', () => { blocked = false; if (pending) { const image = pending; pending = undefined; write(image); } });
    child.stdin.on('error', error => { this.status[channel.id] = { status: 'error', error: error.message }; });
    child.stdout.on('data', chunk => {
      outputText += chunk;
      const lines = outputText.split('\n'); outputText = lines.pop();
      for (const line of lines) { try { this.status[channel.id] = { ...this.status[channel.id],device: channel.device, mode: channel.mode, ...JSON.parse(line),renderer:metrics() }; } catch {} }
    });
    child.stderr.on('data', chunk => console.error(`[Desktop Video channel ${channel.id}] ${chunk}`));
    child.on('error', error => { this.status[channel.id] = { status: 'error', error: error.message }; window.destroy(); });
    child.on('exit', code => {
      if (this.outputs.get(channel.id)?.child === child) this.outputs.delete(channel.id);
      if (this.status[channel.id]?.status === 'missing') return;
      if (this.status[channel.id]?.status !== 'error') this.status[channel.id] = { status: code === 0 ? 'stopped' : 'error', error: code ? `Native output exited (${code})` : undefined };
      if (!window.isDestroyed()) window.destroy();
    });
    window.webContents.setFrameRate(fps);
    window.webContents.on('paint', (_event, _dirty, image) => {
      painted++;lastPaintAt=performance.now();
      // Keep only the newest image while the pipe is busy. Avoid converting frames
      // that would be replaced before they could reach the device.
      if(blocked){if(pending)superseded++;pending=image;}else write(image);
    });
    // A transparent, unchanged GFX scene otherwise stops painting entirely.
    // Refresh at most twice a second during idle; SDI keeps its hardware clock.
    const idleRefresh=channel.id===1?setInterval(()=>{
      if(!window.isDestroyed()&&!child.stdin.destroyed&&!blocked&&performance.now()-lastPaintAt>=500){idleRefreshes++;window.webContents.invalidate();}
    },500):null;
    window.once('closed',()=>clearInterval(idleRefresh));
    window.loadURL(outputURL(base,channel));
    window.webContents.on('render-process-gone', () => {
      if (restarting || this.outputs.get(channel.id)?.window !== window) return;
      restarting = true;
      this.status[channel.id] = { status: 'error', error: 'Output renderer crashed; restarting' };
      this.stopOutput(channel.id).then(() => this.reconnect()).catch(error => { this.status[channel.id] = { status: 'error', error: error.message }; });
    });
    this.outputs.set(channel.id, { child, window });
  }
  startMonitorHost(channel){
    // This renderer owns playback when no hardware renderer exists. Chromium
    // sends its mix straight to the listening device; there is no PCM helper.
    const window=new BrowserWindow({show:false,width:1920,height:1080,webPreferences:{preload:path.join(__dirname,'playout-preload.cjs'),additionalArguments:['--system-audio'],backgroundThrottling:false,nodeIntegration:false,contextIsolation:true,sandbox:true}});
    this.monitorHost={window};window.loadURL(outputURL(this.base,channel));
  }
  async stopMonitorHost(){const host=this.monitorHost;if(!host)return;this.monitorHost=null;if(!host.window.isDestroyed())host.window.destroy();}
  async stopOutput(id){
    if(id===2)await this.stopMonitorHost();const item=this.outputs.get(id);
    if(item){if(!item.window.isDestroyed())item.window.destroy();item.child.stdio[3]?.end();item.child.stdin.end();await new Promise(resolve=>{if(item.child.exitCode!==null)return resolve();const timeout=setTimeout(()=>{item.child.kill();resolve();},3000);item.child.once('exit',()=>{clearTimeout(timeout);resolve();});});this.outputs.delete(id);}
    delete this.status[id];
  }
  async stop(){for(const id of new Set([...this.outputs.keys(),2]))await this.stopOutput(id);this.status={};}
}
module.exports = { Hardware };
