#!/usr/bin/env node
// Import a data archive produced by scripts/data-export.cjs.
// Existing state is renamed to a timestamped backup, never deleted.
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const {
  FORMAT, FORMAT_VERSION, defaultStorage, defaultMediaDir, normalizeStorage,
} = require('./data-export.cjs');

function parse(argv) {
  const options = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { options._.push(arg); continue; }
    const key = arg.slice(2);
    if (['help', 'force', 'dry-run'].includes(key)) { options[key] = true; continue; }
    const value = argv[++i];
    if (value === undefined) throw new Error(`Missing value for --${key}`);
    options[key] = value;
  }
  return options;
}

function isSafeEntry(entry) {
  if (!entry || entry.includes('\0')) return false;
  const name = entry.replace(/^\.\//, '').replace(/\/$/, '');
  if (!name) return true;
  const normalized = path.posix.normalize(name);
  return !path.posix.isAbsolute(normalized)
    && normalized !== '..'
    && !normalized.startsWith('../')
    && !normalized.includes('/../');
}

function portInUse(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', error => resolve(error.code === 'EADDRINUSE'));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(false)));
  });
}

function backup(target, stamp) {
  if (!fs.existsSync(target)) return null;
  let candidate = `${target}.bak-${stamp}`;
  let index = 2;
  while (fs.existsSync(candidate)) candidate = `${target}.bak-${stamp}-${index++}`;
  fs.renameSync(target, candidate);
  return candidate;
}

function move(from, to) {
  try {
    fs.renameSync(from, to);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    fs.cpSync(from, to, { recursive: true });
    fs.rmSync(from, { recursive: true, force: true });
  }
}

function importData({ file, storage, media, force = false, dryRun = false } = {}) {
  if (!file) throw new Error('Choose an archive with --file');
  file = path.resolve(file);
  if (!fs.existsSync(file)) throw new Error(`Archive not found: ${file}`);
  storage = normalizeStorage(storage || defaultStorage());
  media = path.resolve(media || defaultMediaDir());

  const listing = spawnSync('tar', ['-tf', file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (listing.status !== 0) throw new Error(`Cannot read archive: ${listing.stderr || 'tar failed'}`);
  const entries = listing.stdout.split('\n').filter(Boolean);
  const unsafe = entries.filter(entry => !isSafeEntry(entry));
  if (unsafe.length) throw new Error(`Refusing unsafe archive paths: ${unsafe.slice(0, 3).join(', ')}`);

  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'rsv-import-'));
  try {
    const extracted = spawnSync('tar', ['-xf', file, '-C', staging], { stdio: 'inherit' });
    if (extracted.status !== 0) throw new Error('tar extraction failed');

    const manifestFile = path.join(staging, 'manifest.json');
    if (!fs.existsSync(manifestFile)) throw new Error('Archive has no manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    if (manifest.format !== FORMAT) throw new Error(`Unexpected archive format: ${manifest.format}`);
    if (Number(manifest.formatVersion) > FORMAT_VERSION) throw new Error('Archive was made by a newer version');

    const projectFile = path.join(staging, 'project.json');
    if (!fs.existsSync(projectFile)) throw new Error('Archive has no project.json');
    const project = JSON.parse(fs.readFileSync(projectFile, 'utf8'));

    const stagedMedia = path.join(staging, 'media');
    if (fs.existsSync(stagedMedia)) {
      const libraryFile = path.join(stagedMedia, 'library.json');
      if (fs.existsSync(libraryFile)) JSON.parse(fs.readFileSync(libraryFile, 'utf8'));
    }

    const plan = {
      file,
      storage,
      media: fs.existsSync(stagedMedia) ? media : null,
      schemaVersion: project.schemaVersion ?? manifest.schemaVersion ?? null,
      assets: manifest.media?.assets ?? null,
    };
    if (dryRun) return { ...plan, dryRun: true };

    fs.mkdirSync(path.dirname(storage), { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const projectBackup = backup(storage, stamp);
    const mediaBackup = plan.media ? backup(media, stamp) : null;

    const temporary = storage + '.tmp';
    fs.copyFileSync(projectFile, temporary);
    fs.renameSync(temporary, storage);
    if (plan.media) move(stagedMedia, media);

    return { ...plan, projectBackup, mediaBackup };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

async function main() {
  const options = parse(process.argv.slice(2));
  if (options.help) {
    console.log(`Usage: node scripts/data-import.cjs --file archive.tar [--storage dir|file] [--media dir] [--force] [--dry-run]

Stops safely if the app is running on port 3100 (use --force only when sure).
Existing project.json and media/ are renamed to *.bak-<timestamp> first.
`);
    return;
  }
  if (!options.force && await portInUse(3100)) {
    throw new Error('App appears to be running on port 3100. Quit it first, or pass --force.');
  }
  const result = importData({
    file: options.file,
    storage: options.storage,
    media: options.media,
    force: Boolean(options.force),
    dryRun: Boolean(options['dry-run']),
  });
  if (result.dryRun) {
    console.log(`Would import into:\n  state: ${result.storage}\n  media: ${result.media || '(none in archive)'}`);
    return;
  }
  console.log(`Imported ${result.file}`);
  console.log(`  state: ${result.storage}${result.projectBackup ? ` (backup: ${result.projectBackup})` : ''}`);
  if (result.media) console.log(`  media: ${result.media}${result.mediaBackup ? ` (backup: ${result.mediaBackup})` : ''}`);
}

if (require.main === module) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}

module.exports = { importData, isSafeEntry, portInUse, parse };
