const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { exportData } = require('../scripts/data-export.cjs');
const { importData, isSafeEntry } = require('../scripts/data-import.cjs');

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsv-transfer-'));
  const source = path.join(root, 'source');
  const dirs = {
    storage: path.join(source, 'project.json'),
    media: path.join(source, 'media'),
    templates: path.join(source, 'templates'),
    publicAssets: path.join(source, 'public-assets'),
    appAssets: path.join(source, 'app-assets'),
    sourceMedia: path.join(source, 'source-media'),
  };
  fs.mkdirSync(path.join(dirs.media, 'asset-1'), { recursive: true });
  fs.mkdirSync(path.join(dirs.templates, 'fonts'), { recursive: true });
  fs.mkdirSync(dirs.publicAssets, { recursive: true });
  fs.mkdirSync(dirs.appAssets, { recursive: true });
  fs.mkdirSync(dirs.sourceMedia, { recursive: true });
  fs.writeFileSync(dirs.storage, JSON.stringify({ schemaVersion: 3, projects: [] }));
  fs.writeFileSync(path.join(dirs.media, 'library.json'), JSON.stringify({ 'asset-1': { id: 'asset-1', status: 'ready', file: 'playback.png' } }));
  fs.writeFileSync(path.join(dirs.media, 'asset-1', 'playback.png'), Buffer.from([1, 2, 3, 4]));
  fs.writeFileSync(path.join(dirs.media, 'asset-1', 'original.png'), Buffer.from([9, 9, 9]));
  fs.writeFileSync(path.join(dirs.templates, 'custom.html'), '<!doctype html><title>Custom</title>');
  fs.writeFileSync(path.join(dirs.templates, 'fonts', 'test.ttf'), Buffer.from([0, 1, 0, 0]));
  fs.writeFileSync(path.join(dirs.publicAssets, 'logo.png'), Buffer.from([8, 8]));
  fs.writeFileSync(path.join(dirs.appAssets, 'icon.png'), Buffer.from([7, 7]));
  fs.writeFileSync(path.join(dirs.sourceMedia, 'source.mp4'), Buffer.from([6, 6, 6]));
  return { root, source, ...dirs };
}

function options(data, out) {
  return {
    storage: data.storage, media: data.media, templates: data.templates,
    publicAssets: data.publicAssets, appAssets: data.appAssets, sourceMedia: data.sourceMedia, out,
  };
}

test('export writes state, media, templates, assets and source media into one archive', () => {
  const data = fixture();
  try {
    const out = path.join(data.root, 'data.tar');
    const result = exportData(options(data, out));
    assert.equal(result.manifest.format, 'rsv-project-data');
    assert.equal(result.manifest.media.assets, 1);
    assert.equal(result.manifest.assets.templates.files, 2);
    assert.equal(result.manifest.assets.sourceMedia.files, 1);
    assert.ok(fs.statSync(out).size > 0);

    const list = spawnSync('tar', ['-tf', out], { encoding: 'utf8' }).stdout;
    assert.match(list, /project\.json/);
    assert.match(list, /media\/asset-1\/playback\.png/);
    assert.match(list, /templates\/custom\.html/);
    assert.match(list, /templates\/fonts\/test\.ttf/);
    assert.match(list, /public-assets\/logo\.png/);
    assert.match(list, /app-assets\/icon\.png/);
    assert.match(list, /source-media\/source\.mp4/);
  } finally {
    fs.rmSync(data.root, { recursive: true, force: true });
  }
});

test('playback-only omits originals but keeps templates and source media', () => {
  const data = fixture();
  try {
    const out = path.join(data.root, 'data.tar');
    exportData({ ...options(data, out), playbackOnly: true });
    const list = spawnSync('tar', ['-tf', out], { encoding: 'utf8' }).stdout;
    assert.match(list, /playback\.png/);
    assert.doesNotMatch(list, /original\.png/);
    assert.match(list, /templates\/custom\.html/);
    assert.match(list, /source-media\/source\.mp4/);
  } finally {
    fs.rmSync(data.root, { recursive: true, force: true });
  }
});

test('no-source leaves raw source media out', () => {
  const data = fixture();
  try {
    const out = path.join(data.root, 'data.tar');
    exportData({ ...options(data, out), includeSource: false });
    const list = spawnSync('tar', ['-tf', out], { encoding: 'utf8' }).stdout;
    assert.doesNotMatch(list, /source-media/);
    assert.match(list, /templates\/custom\.html/);
  } finally {
    fs.rmSync(data.root, { recursive: true, force: true });
  }
});

test('import restores state, media and asset folders, then backs up the previous copy', () => {
  const data = fixture();
  try {
    const out = path.join(data.root, 'data.tar');
    exportData(options(data, out));

    const target = path.join(data.root, 'target');
    const dirs = {
      storage: path.join(target, 'project.json'),
      media: path.join(target, 'media-library'),
      templates: path.join(target, 'public', 'templates'),
      publicAssets: path.join(target, 'public', 'assets'),
      appAssets: path.join(target, 'app-assets'),
      sourceMedia: path.join(target, 'source-media'),
    };
    const first = importData({ file: out, ...dirs, force: true });
    assert.equal(first.schemaVersion, 3);
    assert.deepEqual(JSON.parse(fs.readFileSync(dirs.storage, 'utf8')), { schemaVersion: 3, projects: [] });
    assert.ok(fs.existsSync(path.join(dirs.media, 'asset-1', 'playback.png')));
    assert.ok(fs.existsSync(path.join(dirs.templates, 'fonts', 'test.ttf')));
    assert.ok(fs.existsSync(path.join(dirs.publicAssets, 'logo.png')));
    assert.ok(fs.existsSync(path.join(dirs.appAssets, 'icon.png')));
    assert.ok(fs.existsSync(path.join(dirs.sourceMedia, 'source.mp4')));

    fs.writeFileSync(path.join(dirs.templates, 'marker.txt'), 'old');
    const second = importData({ file: out, ...dirs, force: true });
    assert.ok(second.projectBackup && fs.existsSync(second.projectBackup));
    assert.ok(second.mediaBackup && fs.existsSync(second.mediaBackup));
    assert.ok(second.backups.templates.previous && fs.existsSync(second.backups.templates.previous));
    assert.equal(fs.existsSync(path.join(dirs.templates, 'marker.txt')), false);
    assert.ok(fs.readdirSync(target).some(name => name.startsWith('media-library.bak-')));
  } finally {
    fs.rmSync(data.root, { recursive: true, force: true });
  }
});

test('archive entries cannot escape the extraction directory', () => {
  assert.equal(isSafeEntry('../evil'), false);
  assert.equal(isSafeEntry('/etc/passwd'), false);
  assert.equal(isSafeEntry('media/../../evil'), false);
  assert.equal(isSafeEntry('./media/asset-1/playback.png'), true);
  assert.equal(isSafeEntry('manifest.json'), true);
});
