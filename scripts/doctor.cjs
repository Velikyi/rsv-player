#!/usr/bin/env node
// Read-only environment check. Starts nothing and writes no project files.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { readSettings, defaultSettingsFile } = require('../src/settings.cjs');

const root = path.resolve(__dirname, '..');
const results = [];
const add = (level, area, message) => results.push({ level, area, message });

function findTool(name) {
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of [...dirs, '/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin']) {
    const file = path.join(dir, name);
    try {
      if (fs.existsSync(file) && fs.statSync(file).isFile() && (fs.statSync(file).mode & 0o111)) return file;
    } catch {}
  }
  return null;
}

function toolVersion(file) {
  const result = spawnSync(file, ['-version'], { encoding: 'utf8', timeout: 5000 });
  const line = String(result.stdout || result.stderr || '').split('\n')[0].trim();
  return { ok: result.status === 0, line };
}

function portFree(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', error => resolve({ free: false, code: error.code }));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve({ free: true })));
  });
}

const major = Number(process.versions.node.split('.')[0]);
add(major >= 20 ? 'PASS' : 'WARN', 'node', `${process.versions.node}${major >= 20 ? '' : ' — 20+ required to install Electron'}`);

for (const tool of ['ffmpeg', 'ffprobe']) {
  const file = findTool(tool);
  if (!file) {
    add('WARN', tool, 'not found — media import/transcode will fail');
    continue;
  }
  const version = toolVersion(file);
  add(version.ok ? 'PASS' : 'WARN', tool, version.ok ? `${file} (${version.line.split(' ')[0]})` : `${file} — did not respond`);
}

const electronBin = path.join(root, 'node_modules/.bin/electron');
const electronPath = path.join(root, 'node_modules/electron/path.txt');
let electronReady = false;
if (fs.existsSync(electronPath)) {
  const relative = fs.readFileSync(electronPath, 'utf8').trim();
  electronReady = fs.existsSync(path.join(root, 'node_modules/electron/dist', relative));
}
add(electronReady ? 'PASS' : 'WARN', 'electron', electronReady ? 'installed' : 'binary missing — run npm ci with Node 20+');

const helper = path.join(root, 'native/bin/html-player-decklink');
if (!fs.existsSync(helper)) {
  add('WARN', 'native helper', 'not built — run npm run build:native');
} else {
  add('PASS', 'native helper', 'binary present');
  const listed = spawnSync(helper, ['--list'], { encoding: 'utf8', timeout: 8000 });
  if (listed.error?.code === 'ETIMEDOUT') {
    add('WARN', 'decklink', 'device discovery timed out');
  } else {
    try {
      const device = JSON.parse(listed.stdout);
      const count = Array.isArray(device.devices) ? device.devices.length : 0;
      add(device.driverAvailable ? 'PASS' : 'WARN', 'decklink', device.driverAvailable ? `driver available, ${count} device(s)` : 'driver unavailable (Desktop Video not installed?)');
    } catch {
      add('WARN', 'decklink', `device discovery returned no JSON${listed.error ? ` — ${listed.error.message}` : ''}`);
    }
  }
}

const framework = '/Library/Frameworks/DeckLinkAPI.framework';
add(fs.existsSync(framework) ? 'PASS' : 'WARN', 'framework', fs.existsSync(framework) ? framework : 'DeckLinkAPI.framework not found');

const storage = path.join(root, '.local/project.json');
if (!fs.existsSync(storage)) {
  add('PASS', 'storage', 'no saved project yet (first run creates it)');
} else {
  try {
    const saved = JSON.parse(fs.readFileSync(storage, 'utf8'));
    const backup = storage + '.pre-v3.bak';
    add('PASS', 'storage', saved.schemaVersion === undefined
      ? `legacy schema; ${fs.existsSync(backup) ? 'backup present' : 'backup created on next start'}`
      : `schema v${saved.schemaVersion}`);
  } catch (error) {
    add('FAIL', 'storage', `cannot parse .local/project.json — ${error.message}`);
  }
}

(async () => {
  const configuredPort = readSettings(defaultSettingsFile()).port;
  const port = await portFree(configuredPort);
  add(port.free ? 'PASS' : 'WARN', `port ${configuredPort}`, port.free ? 'free' : `in use (${port.code}) — app is probably already running`);

  let failures = 0;
  for (const { level, area, message } of results) {
    console.log(`[${level}] ${area.padEnd(14)} ${message}`);
    if (level === 'FAIL') failures++;
  }
  const warn = results.filter(result => result.level === 'WARN').length;
  console.log(`\n${results.length - failures - warn} pass, ${warn} warning(s), ${failures} failure(s)`);
  process.exit(failures ? 1 : 0);
})();
