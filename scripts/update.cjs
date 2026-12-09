#!/usr/bin/env node
// Update RSV Player from git (default) or from a GitHub source release.
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync, spawn } = require('node:child_process');
const { isSafeEntry } = require('./data-import.cjs');
const { readSettings, defaultSettingsFile } = require('../src/settings.cjs');

const root = path.resolve(__dirname, '..');
const DEFAULT_REPO = 'rongsv/rsv-player';

function parse(argv) {
  const options = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { options._.push(arg); continue; }
    const key = arg.slice(2);
    if (['check', 'release', 'auto', 'force', 'help'].includes(key)) { options[key] = true; continue; }
    const value = argv[++i];
    if (value === undefined) throw new Error(`Missing value for --${key}`);
    options[key] = value;
  }
  return options;
}

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

function portInUse(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', error => resolve(error.code === 'EADDRINUSE'));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(false)));
  });
}

function npmBinary() {
  // Electron 42 needs Node 20+ for its install script. Prefer the Homebrew toolchain
  // when it exists; otherwise use whatever npm PATH resolves.
  const homebrewNode = '/opt/homebrew/bin/node';
  const homebrewNpm = '/opt/homebrew/bin/npm';
  if (fs.existsSync(homebrewNode) && fs.existsSync(homebrewNpm)) {
    const version = spawnSync(homebrewNode, ['-v'], { encoding: 'utf8' }).stdout.trim();
    if (Number(version.replace(/^v/, '').split('.')[0]) >= 20) return homebrewNpm;
  }
  const probe = spawnSync('npm', ['--version'], { stdio: 'ignore', env: process.env });
  if (probe.status === 0) return 'npm';
  return 'npm';
}

function npmEnv(npm) {
  return path.isAbsolute(npm) ? { ...process.env, PATH: `${path.dirname(npm)}:${process.env.PATH}` } : process.env;
}

function ensureElectron() {
  if (fs.existsSync(path.join(root, 'node_modules/electron/path.txt'))) return;
  const npm = npmBinary(), env = npmEnv(npm);
  const node = path.isAbsolute(npm) ? path.join(path.dirname(npm), 'node') : 'node';
  console.log('\nInstalling the Electron binary…');
  const result = spawnSync(node, ['node_modules/electron/install.js'], { cwd: root, stdio: 'inherit', env });
  if (result.status !== 0) throw new Error('Electron binary installation failed');
}

function run(command, args, { allowFail = false } = {}) {
  console.log(`\n$ ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', env: npmEnv(command) });
  if (result.status !== 0 && !allowFail) throw new Error(`${command} ${args.join(' ')} failed`);
  return result.status === 0;
}

function compareVersions(a, b) {
  const left = String(a).replace(/^v/, '').split(/[.+-]/).map(Number);
  const right = String(b).replace(/^v/, '').split(/[.+-]/).map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const x = left[i] || 0, y = right[i] || 0;
    if (x !== y) return x - y;
  }
  return 0;
}

function currentVersion() {
  return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
}

function configuredPort() {
  return readSettings(defaultSettingsFile()).port;
}

function nativeNeedsBuild() {
  const binary = path.join(root, 'native/bin/html-player-decklink');
  if (!fs.existsSync(binary)) return true;
  const built = fs.statSync(binary).mtimeMs;
  return ['native/decklink.cpp', 'native/audio-devices.hpp']
    .some(file => fs.statSync(path.join(root, file)).mtimeMs > built);
}

async function latestRelease(repo = DEFAULT_REPO, tag) {
  const url = tag
    ? `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`
    : `https://api.github.com/repos/${repo}/releases/latest`;
  const response = await fetch(url, { headers: { 'User-Agent': 'rsv-player', Accept: 'application/vnd.github+json' } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub release check failed (${response.status})`);
  const release = await response.json();
  return {
    tag: release.tag_name,
    version: String(release.tag_name || '').replace(/^v/, ''),
    body: release.body || '',
    html: release.html_url,
    assets: release.assets || [],
  };
}

async function download(url, destination) {
  const response = await fetch(url, { headers: { 'User-Agent': 'rsv-player' } });
  if (!response.ok) throw new Error(`Download failed (${response.status})`);
  fs.writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function backupSource() {
  const dir = path.join(root, 'tmp', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `rsv-player-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.tar.gz`);
  const result = spawnSync('/usr/bin/tar', [
    '-czf', file, '-C', root,
    '--exclude', 'node_modules', '--exclude', '.local', '--exclude', './media',
    '--exclude', 'native/bin', '--exclude', 'tmp', '--exclude', '.git', '.',
  ], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('Could not back up the current source');
  return file;
}

function applyArchive(archive) {
  const listing = spawnSync('/usr/bin/tar', ['-tzf', archive], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (listing.status !== 0) throw new Error('Cannot read the release archive');
  const entries = listing.stdout.split('\n').filter(Boolean);
  const unsafe = entries.filter(entry => !isSafeEntry(entry));
  if (unsafe.length) throw new Error(`Refusing unsafe archive paths: ${unsafe.slice(0, 3).join(', ')}`);

  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'rsv-update-'));
  try {
    const extracted = spawnSync('/usr/bin/tar', ['-xzf', archive, '-C', staging], { stdio: 'inherit' });
    if (extracted.status !== 0) throw new Error('Extraction failed');
    const entriesInStaging = fs.readdirSync(staging);
    const source = entriesInStaging.length === 1 && fs.statSync(path.join(staging, entriesInStaging[0])).isDirectory()
      ? path.join(staging, entriesInStaging[0]) : staging;
    const project = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
    if (project.name !== 'html-player') throw new Error('Archive is not an RSV Player release');

    const backup = backupSource();
    const synced = spawnSync('/usr/bin/rsync', [
      '-a',
      '--exclude', '.git', '--exclude', '.local', '--exclude', '/media/', '--exclude', 'artifacts',
      '--exclude', 'tmp', '--exclude', 'node_modules', '--exclude', 'native/bin', '--exclude', '.agents',
      '--exclude', 'public/templates', '--exclude', 'public/assets',
      `${source}/`, `${root}/`,
    ], { stdio: 'inherit' });
    if (synced.status !== 0) throw new Error('Could not copy the release over this checkout');
    return { backup, version: project.version };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

async function installRelease({ repo = DEFAULT_REPO, tag, file, force = false } = {}) {
  let archive = file && path.resolve(file);
  let version = null;
  if (!archive) {
    const release = await latestRelease(repo, tag);
    if (!release) throw new Error('No releases published yet');
    version = release.version;
    if (!force && compareVersions(version, currentVersion()) <= 0) {
      console.log(`Already up to date (${currentVersion()}).`);
      return { upToDate: true };
    }
    const asset = release.assets.find(item => /\.tar\.gz$/.test(item.name));
    const checksum = release.assets.find(item => /\.sha256$/.test(item.name));
    if (!asset) throw new Error('Latest release has no .tar.gz asset');
    if (!checksum) throw new Error('Latest release has no .sha256 checksum');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rsv-release-'));
    archive = path.join(temp, asset.name);
    const checksumFile = path.join(temp, checksum.name);
    console.log(`Downloading ${release.tag}…`);
    await download(asset.browser_download_url, archive);
    await download(checksum.browser_download_url, checksumFile);
    const expected = fs.readFileSync(checksumFile, 'utf8').trim().split(/\s+/)[0];
    const actual = sha256(archive);
    if (expected !== actual) throw new Error('Release checksum mismatch');
  }
  const result = applyArchive(archive);
  run(npmBinary(), ['ci']);
  ensureElectron();
  if (nativeNeedsBuild()) {
    if (!run(npmBinary(), ['run', 'build:native'], { allowFail: true })) {
      console.warn('\nNative helper was not rebuilt (DeckLink SDK headers missing?).');
    }
  }
  run(npmBinary(), ['run', 'doctor'], { allowFail: true });
  return { ...result, version: version || result.version };
}

async function waitForAppToStop(timeoutMs = 120000) {
  const port = configuredPort();
  const deadline = Date.now() + timeoutMs;
  while (await portInUse(port)) {
    if (Date.now() > deadline) throw new Error(`App is still running on port ${port}`);
    await sleep(500);
  }
}

function relaunch() {
  const npm = npmBinary();
  const child = spawn(npm, ['start'], { cwd: root, detached: true, stdio: 'ignore', env: npmEnv(npm) });
  child.unref();
}

async function main() {
  const options = parse(process.argv.slice(2));
  if (options.help) {
    console.log(`Usage: node scripts/update.cjs [--check] [--release] [--file archive.tar.gz] [--auto] [--force]

Default          git pull --ff-only, npm ci, rebuild native if needed, doctor
--check          compare the installed version with the latest GitHub release
--release        download and apply the latest source release
--file PATH      apply a local release archive
--auto           wait for the app to quit, apply, then relaunch
`);
    return;
  }
  if (options.check) {
    const release = await latestRelease(options.repo);
    const current = currentVersion();
    if (!release) console.log(`No releases published yet (installed ${current}).`);
    else console.log(`Installed ${current}; latest ${release.version}.`);
    return;
  }
  if (options.auto) await waitForAppToStop();
  if (options.release || options.auto || options.file) {
    const result = await installRelease({ repo: options.repo, tag: options.tag, file: options.file, force: Boolean(options.force) });
    if (result.upToDate) return;
    console.log(`\nUpdated to ${result.version}. Backup: ${result.backup}`);
    if (options.auto) relaunch();
    else console.log('Start with Start Server.command.');
    return;
  }

  const port = configuredPort();
  if (await portInUse(port)) throw new Error(`RSV Player is running on port ${port}. Quit it from the menu bar, then run Update.command again.`);
  run('git', ['pull', '--ff-only']);
  run(npmBinary(), ['ci']);
  ensureElectron();
  if (nativeNeedsBuild()) {
    if (!run(npmBinary(), ['run', 'build:native'], { allowFail: true })) {
      console.warn('\nNative helper was not rebuilt (DeckLink SDK headers missing?).');
      console.warn('Code updates still applied; fix DECKLINK_SDK_INCLUDE and run npm run build:native.');
    }
  }
  run(npmBinary(), ['run', 'doctor'], { allowFail: true });
  console.log('\nUpdate complete. Start with Start Server.command.');
}

if (require.main === module) {
  main().catch(error => { console.error(`\n${error.message}`); process.exit(1); });
}

module.exports = { compareVersions, applyArchive, installRelease, latestRelease, currentVersion };
