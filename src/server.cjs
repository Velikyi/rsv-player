const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {MediaLibrary}=require('./media/library.cjs');
const {mediaRoute}=require('./media/server.cjs');
const sponsor=require('./sponsor.cjs');
const { initial, command, restore, persisted } = require('./state.cjs');
function createServer({ storage, hardware, mediaRoot } = {}) {
  const library=new MediaLibrary(mediaRoot);
  let state = initial(); const clients = new Set(), root = path.resolve(__dirname, '../public');
  if (storage && fs.existsSync(storage)) {
    const saved = JSON.parse(fs.readFileSync(storage, 'utf8'));
    // Keep the pre-migration file once, before the first save rewrites it as schema v3.
    if (saved.schemaVersion === undefined) {
      const backup = storage + '.pre-v3.bak';
      if (!fs.existsSync(backup)) fs.copyFileSync(storage, backup);
    }
    state = restore(saved);
  }
  const unsubscribeMeter=hardware?.onMeter?.(meter=>{const packet=`event: audio-meter\ndata: ${JSON.stringify(meter)}\n\n`;for(const client of clients)client.write(packet);});
  const broadcast = () => { for (const client of clients) client.write(`data: ${JSON.stringify(state)}\n\n`); };
  const timers = new Map();
  function prepareMedia(trial){
    const pending=trial.mediaSession;if(!pending)return;if(!pending.pending){if(pending.manualTake){sponsor.take(pending,pending.manualTake,library.assets);delete pending.manualTake;}return;}
    const project=trial.projects.find(p=>p.id===pending.projectId),cue=project.rundowns.flatMap(r=>[...r.cues,...(r.sponsorCues||[])]).find(c=>c.id===pending.cueId);
    if(pending.kind==='sponsor')trial.mediaSession=sponsor.createSession({...cue,projectId:project.id},project.sponsor,library.assets,Date.now(),pending.previous);
    else if(pending.kind==='image'){
      if(library.assets[cue.assetId]?.status!=='ready')throw Error('Import a ready image first');
      if(cue.useBackground&&library.assets[project.sponsor?.background]?.status!=='ready')throw Error('Import the project background loop first');
      trial.mediaSession={...pending,pending:false,mode:'image',config:project.sponsor,assetId:cue.assetId,useBackground:Boolean(cue.useBackground),backgroundStartedAt:pending.previous?.backgroundStartedAt||Date.now(),fadeMs:project.sponsor?.crossfadeMs??1000,stepAt:Date.now()};delete trial.mediaSession.previous;
    }else trial.mediaSession={id:pending.id,cueId:pending.cueId,mode:'empty',kind:'empty',fadeMs:1500,audioFadeMs:6000,stepAt:Date.now()};
    const s=trial.mediaSession;if(pending.manualTake)sponsor.take(s,pending.manualTake,library.assets);s.fadeMs=cue.longFade?(project.sponsor?.longFadeMs??6000):s.fadeMs;
    s.media=Object.fromEntries(Object.values(library.assets).filter(a=>a.status==='ready').map(a=>[a.id,{id:a.id,url:a.url,duration:a.duration,kind:a.kind,hasAudio:a.hasAudio,name:a.name}]));
  }
  const reconcileTimers = () => {
    for (const [key, timer] of timers) { clearTimeout(timer); timers.delete(key); }
    const session=state.mediaSession,entry=session&&sponsor.currentEntry(session);
    if(entry?.durationMs&&session.mode!=='logo'){
      const token=session.id;
      timers.set('media',setTimeout(()=>{if(state.mediaSession?.id!==token)return;sponsor.advance(session);broadcast();reconcileTimers();},Math.max(0,session.stepAt+entry.durationMs-Date.now())));
    }
    for (const [key, layer] of Object.entries(state.layers)) if (layer.stopAt) {
      const instance = layer.instance;
      timers.set(key, setTimeout(() => {
        if (state.layers[key]?.instance === instance) { command(state, { action: 'stop', id: state.layers[key].id }); if (storage) fs.writeFileSync(storage, JSON.stringify(persisted(state), null, 2)); broadcast(); }
        timers.delete(key);
      }, Math.max(0, layer.stopAt - Date.now())));
    }
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if(await mediaRoute(req,res,url,library,json))return;
    if(url.pathname==='/api/sponsor-plan'){const config=state.projects.find(p=>p.id===state.projectId).sponsor;return json(200,config?sponsor.plan(config,library.assets):null);}
    if (url.pathname === '/api/state') return json(200, state);
    if(url.pathname==='/api/audio-devices')return json(200,hardware?await hardware.audioDevices():{devices:[],error:'Start the native host for local audio monitoring'});
    if (url.pathname === '/api/hardware') return json(200, hardware ? { ...await hardware.discover(), outputs: hardware.status } : { nativeHost: false, driverAvailable: false, devices: [], error: 'Start Desktop.command runs the native Desktop Video host. The browser-only server cannot output SDI.' });
    if (url.pathname === '/api/templates') {
      const scan = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? scan(path.join(dir, e.name)) : e.name.endsWith('.html') ? ['/templates/' + path.relative(path.join(root, 'templates'), path.join(dir, e.name))] : []);
      return json(200, scan(path.join(root, 'templates')));
    }
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      clients.add(res); res.write(`data: ${JSON.stringify(state)}\n\n`);if(hardware?.lastMeter)res.write(`event: audio-meter\ndata: ${JSON.stringify(hardware.lastMeter)}\n\n`);
      req.on('close', () => clients.delete(res)); return;
    }
    const controls = { next: 'select-next', previous: 'select-previous', trigger: 'trigger-selected', take: 'take-selected', stop: 'stop-selected', clear: 'clear' };
    const control = controls[url.pathname.replace('/api/control/', '')];
    if ((url.pathname === '/api/command' || (url.pathname.startsWith('/api/control/') && control)) && req.method === 'POST') {
      // Only local same-origin control is enabled in this first milestone.
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return json(403, { error: 'Origin rejected' });
      try {
        let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 65536) throw new Error('Request too large'); }
        const input = control && url.pathname.startsWith('/api/control/') ? { action: control } : JSON.parse(body);
        if(input.action==='project-logo'&&input.assetId!==null){const asset=library.assets[input.assetId];if(asset?.status!=='ready'||asset.kind!=='image')throw Error('Project logo must be a ready image');}
        if (input.action === 'configure') {
          const trial = structuredClone(state); command(trial, input);
          if (input.channels.some(c => c.driver === 'blackmagic') && !hardware) throw new Error('Start the native desktop host to use Desktop Video output');
          if (hardware) await hardware.configure(trial.channels, `http://127.0.0.1:${server.address().port}`);
        }
        const next=structuredClone(state);command(next,input);prepareMedia(next);state=next;
        if(input.action==='monitor-volume')hardware?.setMonitorVolume(input.volume);
        reconcileTimers();
        if (storage) { fs.mkdirSync(path.dirname(storage), { recursive: true }); fs.writeFileSync(storage + '.tmp', JSON.stringify(persisted(state), null, 2)); fs.renameSync(storage + '.tmp', storage); }
        broadcast(); return json(200, state);
      } catch (error) { return json(400, { error: error.message }); }
    }
    let file;
    try { file = path.resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)); }
    catch { res.writeHead(400); return res.end(); }
    if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (error, content) => {
      if (error) { res.writeHead(404); return res.end('Not found'); }
      const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' };
      const extension = path.extname(file);
      const headers = { 'Content-Type': mime[extension] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' };
      // Sandboxed template frames have an opaque origin; fonts need explicit CORS.
      if (['.ttf', '.otf', '.woff', '.woff2'].includes(extension)) headers['Access-Control-Allow-Origin'] = '*';
      res.writeHead(200, headers); res.end(content);
    });
  });
  server.on('close', () => { unsubscribeMeter?.(); for (const client of clients) client.end(); for (const timer of timers.values()) clearTimeout(timer); });
  Object.defineProperty(server,'playoutState',{get:()=>state});
  server.mediaLibrary=library;
  return server;
}
if (require.main === module) createServer({ storage: path.resolve('.local/project.json') }).listen(3100, '127.0.0.1', () => console.log('HTML Player: http://127.0.0.1:3100'));
module.exports = { createServer };
