const http = require('node:http');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {MediaLibrary}=require('./media/library.cjs');
const {mediaRoute}=require('./media/server.cjs');
const sponsor=require('./sponsor.cjs');
const { latestRelease, compareVersions, currentVersion } = require('../scripts/update.cjs');
const { DEFAULT_PORT, defaultSettingsFile, readSettings, writeSettings, validPort } = require('./settings.cjs');
const { initial, command, restore, persisted } = require('./state.cjs');
function createServer({ storage, hardware, mediaRoot, actions, settingsFile } = {}) {
  const library=new MediaLibrary(mediaRoot);
  let state = initial(); const clients = new Set(), root = path.resolve(__dirname, '../public'), appSettingsFile = settingsFile || defaultSettingsFile();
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
  const broadcast = () => {
    const full = JSON.stringify(state);
    const slim = [...clients].some(client => client.slim) ? JSON.stringify(slimState()) : null;
    for (const client of clients) {
      if ((client.writableLength || 0) > 4 * 1024 * 1024) { clients.delete(client); client.destroy(); continue; }
      client.write(`data: ${client.slim ? slim : full}\n\n`);
    }
  };
  // Output windows only need layers/media/timing; controllers still get the full state.
  const slimState = () => {
    const project = state.projects.find(p => p.id === state.projectId);
    const rundown = project?.rundowns.find(r => r.id === state.rundownId);
    const cue = rundown?.cues.find(c => c.id === state.selectedId);
    const template = cue && project.templates.find(t => t.id === cue.templateId);
    return {
      revision: state.revision, channels: state.channels, layers: state.layers,
      mediaSession: state.mediaSession, timing: state.timing,
      selectedCue: cue && cue.kind !== 'group' && !cue.floated ? {
        id: cue.id, kind: cue.kind, template: template?.file || null,
        data: { ...(template?.fields || {}), ...(cue.data || {}), ...(cue.kind === 'lyrics' ? { text: cue.slides?.[cue.slideIndex || 0]?.text || '' } : {}) },
      } : null,
    };
  };
  const outputState = client => JSON.stringify(client.slim ? slimState() : state);
  let persistTimer = null, persistBusy = false, persistAgain = false, closing = false;
  function persistNow() {
    if (!storage) return;
    try {
      fs.mkdirSync(path.dirname(storage), { recursive: true });
      fs.writeFileSync(storage + '.close.tmp', JSON.stringify(persisted(state), null, 2));
      fs.renameSync(storage + '.close.tmp', storage);
    } catch (error) { console.error('Persist failed:', error.message); }
  }
  function schedulePersist() {
    if (!storage || closing || persistTimer) return;
    // Coalesce bursts; the in-memory state is authoritative for every live request.
    persistTimer = setTimeout(async () => {
      persistTimer = null;
      if (persistBusy) { persistAgain = true; return; }
      persistBusy = true;
      try {
        const data = JSON.stringify(persisted(state), null, 2);
        await fs.promises.mkdir(path.dirname(storage), { recursive: true });
        await fs.promises.writeFile(storage + '.tmp', data);
        if (closing) return;
        await fs.promises.rename(storage + '.tmp', storage);
      } catch (error) { console.error('Persist failed:', error.message); }
      finally { persistBusy = false; if (persistAgain) { persistAgain = false; schedulePersist(); } }
    }, 50);
  }
  const timers = new Map();
  let productionBusy = false;
  const runCommand = (file, args, timeout = 180000) => new Promise((resolve, reject) => {
    execFile(file, args, { timeout }, (error, stdout, stderr) => {
      if (error) { error.message = (stderr || stdout || error.message).trim() || error.message; reject(error); }
      else resolve({ stdout, stderr });
    });
  });
  async function productionStatus() {
    let spotlight = true, drive = false;
    try { const { stdout, stderr } = await runCommand('/usr/bin/mdutil', ['-s', '/'], 5000); spotlight = /Indexing enabled/i.test(`${stdout}${stderr}`); } catch {}
    try { const { stdout } = await runCommand('/usr/bin/pgrep', ['-f', '/Google Drive.app/Contents/MacOS/Google Drive'], 5000); drive = Boolean(stdout.trim()); } catch {}
    return { spotlight, drive, busy: productionBusy };
  }
  async function setProduction(enabled) {
    if (productionBusy) throw new Error('Production mode is already changing');
    productionBusy = true;
    try {
      // macOS asks for an administrator password here; the server itself stays unprivileged.
      await runCommand('/usr/bin/osascript', ['-e', `do shell script "mdutil -i ${enabled ? 'off' : 'on'} -a" with administrator privileges`], 300000);
      if (enabled) {
        try { await runCommand('/usr/bin/osascript', ['-e', 'tell application "Google Drive" to quit'], 10000); } catch {}
      } else {
        try { await runCommand('/usr/bin/open', ['-a', 'Google Drive'], 10000); } catch {}
      }
    } finally { productionBusy = false; }
  }
  let updateCache = null, updateAt = 0;
  async function updateStatus(force = false) {
    if (!force && updateCache && Date.now() - updateAt < 5 * 60 * 1000) return updateCache;
    const version = currentVersion();
    try {
      const release = await latestRelease();
      updateCache = {
        version,
        latest: release?.version || null,
        tag: release?.tag || null,
        url: release?.html || null,
        notes: release?.body || '',
        updateAvailable: Boolean(release && compareVersions(release.version, version) > 0),
        checkedAt: new Date().toISOString(),
      };
    } catch (error) {
      updateCache = { version, latest: null, updateAvailable: false, error: error.message, checkedAt: new Date().toISOString() };
    }
    updateAt = Date.now();
    return updateCache;
  }
  let ticker = null;
  const finishVideo = session => {
    if (state.timing.autoFollow) {
      const index = state.rundown.findIndex(c => c.id === session.cueId);
      const next = state.rundown.slice(index + 1).find(c => c.kind !== 'group' && !c.floated);
      state.mediaSession = { ...session, mode: 'empty', kind: 'empty', entries: [], loop: [], stepAt: Date.now(), cued: false, playing: false, fading: false, fadeStartedAt: null, fadeMs: 0, audioFadeMs: 0 };
      if (next) command(state, { action: 'select', id: next.id });
    } else {
      state.mediaSession = { ...session, playing: false, cued: true, fading: false, fadeStartedAt: null, startedAt: null, stepAt: Date.now() };
    }
  };
  const needsTick = () => {
    const session = state.mediaSession, entry = session && sponsor.currentEntry(session), video = session?.mode === 'video' ? session : null;
    return Boolean((video && (video.playing || video.fading)) || (entry?.durationMs && session.mode !== 'logo') || Object.values(state.layers).some(layer => layer.stopAt));
  };
  const tick = () => {
    let changed = false;
    const session = state.mediaSession, entry = session && sponsor.currentEntry(session), video = session?.mode === 'video' ? session : null;
    if (video && video.playing && !video.fading && video.startedAt && video.durationMs && Date.now() >= video.startedAt + video.durationMs - 2000) {
      video.fading = true; video.fadeStartedAt = Date.now(); changed = true;
    }
    if (video && video.fading && video.fadeStartedAt && Date.now() >= video.fadeStartedAt + 2000) {
      finishVideo(video); changed = true;
    }
    if (entry?.durationMs && session.mode !== 'logo' && session.stepAt + entry.durationMs <= Date.now()) {
      sponsor.advance(session); changed = true;
    }
    for (const [key, layer] of Object.entries(state.layers)) {
      if (!layer.stopAt || layer.stopAt > Date.now() || state.layers[key]?.instance !== layer.instance) continue;
      command(state, { action: 'stop', id: state.layers[key].id });
      changed = true;
    }
    if (changed) { schedulePersist(); broadcast(); }
    if (!needsTick()) { clearInterval(ticker); ticker = null; }
  };
  function prepareMedia(trial){
    const pending=trial.mediaSession;if(!pending)return;if(!pending.pending){if(pending.manualTake){sponsor.take(pending,pending.manualTake,library.assets);delete pending.manualTake;}return;}
    const project=trial.projects.find(p=>p.id===pending.projectId),cue=project.rundowns.flatMap(r=>[...r.cues,...(r.sponsorCues||[])]).find(c=>c.id===pending.cueId);
    if(pending.kind==='sponsor')trial.mediaSession=sponsor.createSession({...cue,projectId:project.id},project.sponsor,library.assets,Date.now(),pending.previous);
    else if(pending.kind==='image'){
      if(library.assets[cue.assetId]?.status!=='ready')throw Error('Import a ready image first');
      if(cue.useBackground&&library.assets[project.sponsor?.background]?.status!=='ready')throw Error('Import the project background loop first');
      trial.mediaSession={...pending,pending:false,mode:'image',config:project.sponsor,assetId:cue.assetId,useBackground:Boolean(cue.useBackground),backgroundStartedAt:pending.previous?.backgroundStartedAt||Date.now(),fadeMs:project.sponsor?.crossfadeMs??1000,stepAt:Date.now()};delete trial.mediaSession.previous;
    }else if(pending.kind==='video'){
      const asset=library.assets[cue.assetId];
      if(asset?.status!=='ready'||asset.kind!=='video')throw Error('Import a ready video first');
      trial.mediaSession={...pending,pending:false,mode:'video',kind:'video',assetId:cue.assetId,cued:true,playing:false,durationMs:Math.round((asset.duration||0)*1000),stepAt:Date.now(),fadeMs:2000,audioFadeMs:2000};delete trial.mediaSession.previous;
    }else trial.mediaSession={id:pending.id,cueId:pending.cueId,mode:'empty',kind:'empty',fadeMs:1500,audioFadeMs:6000,stepAt:Date.now()};
    const s=trial.mediaSession;if(pending.manualTake)sponsor.take(s,pending.manualTake,library.assets);s.fadeMs=cue.longFade?(project.sponsor?.longFadeMs??6000):s.fadeMs;
    s.media=Object.fromEntries(Object.values(library.assets).filter(a=>a.status==='ready').map(a=>[a.id,{id:a.id,url:a.url,duration:a.duration,kind:a.kind,hasAudio:a.hasAudio,name:a.name}]));
  }
  const reconcileTimers = () => { if (!ticker && needsTick()) ticker = setInterval(tick, 20); };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if(await mediaRoute(req,res,url,library,json))return;
    if(url.pathname==='/api/sponsor-plan'){const config=state.projects.find(p=>p.id===state.projectId).sponsor;return json(200,config?sponsor.plan(config,library.assets):null);}
    if (url.pathname === '/api/state') return json(200, state);
    if(url.pathname==='/api/audio-devices')return json(200,hardware?await hardware.audioDevices():{devices:[],error:'Start the native host for local audio monitoring'});
    if (url.pathname === '/api/hardware') return json(200, hardware ? { ...await hardware.discover(), outputs: hardware.status } : { nativeHost: false, driverAvailable: false, devices: [], error: 'Start Desktop.command runs the native Desktop Video host. The browser-only server cannot output SDI.' });
    if (url.pathname === '/api/production' && req.method === 'GET') return json(200, await productionStatus());
    if (url.pathname === '/api/production' && req.method === 'POST') {
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return json(403, { error: 'Origin rejected' });
      try {
        let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 4096) throw new Error('Request too large'); }
        const input = JSON.parse(body || '{}');
        if (typeof input.enabled !== 'boolean') throw new Error('enabled must be true or false');
        await setProduction(input.enabled);
        return json(200, await productionStatus());
      } catch (error) { return json(400, { error: error.message }); }
    }
    if (url.pathname === '/api/app/update' && req.method === 'GET') return json(200, await updateStatus(url.searchParams.get('refresh') === '1'));
    if (url.pathname === '/api/app/update' && req.method === 'POST') {
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return json(403, { error: 'Origin rejected' });
      if (!actions?.installUpdate) return json(501, { error: 'Start the Electron app to install updates' });
      try { actions.installUpdate(); return json(200, { started: true }); }
      catch (error) { return json(400, { error: error.message }); }
    }
    if (url.pathname === '/api/app/restart' && req.method === 'POST') {
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return json(403, { error: 'Origin rejected' });
      if (!actions?.restart) return json(501, { error: 'Start the Electron app to restart it' });
      try { actions.restart(); return json(200, { started: true }); }
      catch (error) { return json(400, { error: error.message }); }
    }
    if (url.pathname === '/api/app/settings' && req.method === 'GET') {
      const saved = readSettings(appSettingsFile), currentPort = server.address()?.port || saved.port;
      return json(200, { ...saved, defaultPort: DEFAULT_PORT, currentPort, restartRequired: saved.port !== currentPort });
    }
    if (url.pathname === '/api/app/settings' && req.method === 'POST') {
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return json(403, { error: 'Origin rejected' });
      try {
        let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 4096) throw new Error('Request too large'); }
        const input = JSON.parse(body || '{}');
        if (!validPort(input.port)) throw new Error('Port must be an integer from 1024 to 65535');
        const next = { ...readSettings(appSettingsFile), port: Number(input.port) };
        writeSettings(appSettingsFile, next);
        const currentPort = server.address()?.port || next.port;
        return json(200, { ...next, defaultPort: DEFAULT_PORT, currentPort, restartRequired: next.port !== currentPort });
      } catch (error) { return json(400, { error: error.message }); }
    }
    if (url.pathname === '/api/templates') {
      const scan = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? scan(path.join(dir, e.name)) : e.name.endsWith('.html') ? ['/templates/' + path.relative(path.join(root, 'templates'), path.join(dir, e.name))] : []);
      return json(200, scan(path.join(root, 'templates')));
    }
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      clients.add(res); res.slim = url.searchParams.get('slim') === '1'; res.write(`data: ${outputState(res)}\n\n`);if(hardware?.lastMeter)res.write(`event: audio-meter\ndata: ${JSON.stringify(hardware.lastMeter)}\n\n`);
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
        schedulePersist();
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
      if (['.html', '.js', '.css'].includes(extension)) headers['Cache-Control'] = 'no-cache';
      // Sandboxed template frames have an opaque origin; fonts need explicit CORS.
      if (['.ttf', '.otf', '.woff', '.woff2'].includes(extension)) headers['Access-Control-Allow-Origin'] = '*';
      res.writeHead(200, headers); res.end(content);
    });
  });
  server.on('close', () => { closing = true; if (ticker) clearInterval(ticker); unsubscribeMeter?.(); clearTimeout(persistTimer); if (storage) persistNow(); for (const client of clients) client.end(); });
  Object.defineProperty(server,'playoutState',{get:()=>state});
  server.mediaLibrary=library;
  return server;
}
if (require.main === module) {
  const settingsFile = process.env.RSV_SETTINGS_FILE || defaultSettingsFile();
  const port = readSettings(settingsFile).port;
  createServer({ storage: path.resolve('.local/project.json'), settingsFile }).listen(port, '127.0.0.1', () => console.log(`HTML Player: http://127.0.0.1:${port}`));
}
module.exports = { createServer };
