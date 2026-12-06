#!/usr/bin/env node
// Export RSV Player project data (state + media library) to one archive.
// Project data never belongs in git; move it with this instead.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const FORMAT = 'rsv-project-data';
const FORMAT_VERSION = 1;

function repoRoot() {
  return path.resolve(__dirname, '..');
}

function userDataDir() {
  return path.join(os.homedir(), 'Library', 'Application Support', 'html-player');
}

function firstExisting(candidates) {
  return candidates.find(file => file && fs.existsSync(file)) || candidates.find(Boolean);
}

function defaultStorage() {
  return firstExisting([
    process.env.RSV_PROJECT_FILE,
    path.join(userDataDir(), 'project.json'),
    path.join(repoRoot(), '.local', 'project.json'),
  ]);
}

function defaultMediaDir() {
  return firstExisting([
    process.env.RSV_MEDIA_DIR,
    path.join(repoRoot(), '.local', 'media'),
    path.join(userDataDir(), 'media'),
  ]);
}

function normalizeStorage(value) {
  if (!value) return value;
  const resolved = path.resolve(value);
  return fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()
    ? path.join(resolved, 'project.json')
    : resolved;
}

function parse(argv) {
  const options = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { options._.push(arg); continue; }
    const key = arg.slice(2);
    if (['help', 'gzip', 'playback-only'].includes(key)) { options[key] = true; continue; }
    const value = argv[++i];
    if (value === undefined) throw new Error(`Missing value for --${key}`);
    options[key] = value;
  }
  return options;
}

function copyTree(from, to, { playbackOnly = false } = {}) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name === '.DS_Store' || entry.name.endsWith('.tmp')) continue;
    if (playbackOnly && entry.isFile() && entry.name.startsWith('original.')) continue;
    const source = path.join(from, entry.name);
    const destination = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(source, destination, { playbackOnly });
    else if (entry.isFile()) fs.copyFileSync(source, destination);
  }
}

function dirStats(dir) {
  const stats = { files: 0, bytes: 0 };
  const walk = current => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const file = path.join(current, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile()) { stats.files++; stats.bytes += fs.statSync(file).size; }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return stats;
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

function exportData({ storage, media, out, gzip = false, playbackOnly = false } = {}) {
  storage = normalizeStorage(storage || defaultStorage());
  media = media ? path.resolve(media) : defaultMediaDir();
  if (!storage || !fs.existsSync(storage)) throw new Error(`Project state not found: ${storage || '(no default)'}`);
  const project = JSON.parse(fs.readFileSync(storage, 'utf8'));
  if (!out) out = path.join(repoRoot(), `rsv-data-${stamp()}.tar${gzip ? '.gz' : ''}`);
  out = path.resolve(out);
  if (fs.existsSync(out)) throw new Error(`Refusing to overwrite existing file: ${out}`);

  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'rsv-export-'));
  try {
    fs.copyFileSync(storage, path.join(staging, 'project.json'));
    let mediaStats = { files: 0, bytes: 0, assets: 0 };
    if (media && fs.existsSync(media)) {
      copyTree(media, path.join(staging, 'media'), { playbackOnly });
      mediaStats = dirStats(path.join(staging, 'media'));
      try {
        const library = JSON.parse(fs.readFileSync(path.join(media, 'library.json'), 'utf8'));
        mediaStats.assets = Object.keys(library).length;
      } catch {}
    }
    const manifest = {
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      createdAt: new Date().toISOString(),
      app: { name: 'RSV Player', package: 'html-player', version: require('../package.json').version },
      schemaVersion: project.schemaVersion ?? null,
      playbackOnly,
      project: { bytes: fs.statSync(storage).size },
      media: mediaStats,
    };
    fs.writeFileSync(path.join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    const result = spawnSync('tar', [gzip ? '-czf' : '-cf', out, '-C', staging, '.'], { stdio: 'inherit' });
    if (result.status !== 0) throw new Error('tar failed');
    return { out, manifest, bytes: fs.statSync(out).size };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

function main() {
  const options = parse(process.argv.slice(2));
  if (options.help) {
    console.log(`Usage: node scripts/data-export.cjs [--out file] [--storage dir|file] [--media dir] [--gzip] [--playback-only]

Defaults:
  storage  $RSV_PROJECT_FILE, ~/Library/Application Support/html-player/project.json, .local/project.json
  media    $RSV_MEDIA_DIR, .local/media, ~/Library/Application Support/html-player/media
`);
    return;
  }
  const result = exportData({
    storage: options.storage,
    media: options.media,
    out: options.out,
    gzip: Boolean(options.gzip),
    playbackOnly: Boolean(options['playback-only']),
  });
  const size = (result.bytes / 1024 ** 3).toFixed(2);
  console.log(`\nExported ${result.out}`);
  console.log(`  ${size} GB archived · ${result.manifest.media.assets} asset(s) · schema ${result.manifest.schemaVersion ?? 'legacy'}`);
}

if (require.main === module) {
  try { main(); } catch (error) { console.error(error.message); process.exit(1); }
}

module.exports = {
  FORMAT, FORMAT_VERSION,
  defaultStorage, defaultMediaDir, normalizeStorage,
  exportData, copyTree, dirStats, repoRoot, userDataDir,
};
