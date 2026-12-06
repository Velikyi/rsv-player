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
  const media = path.join(source, 'media');
  fs.mkdirSync(path.join(media, 'asset-1'), { recursive: true });
  fs.writeFileSync(path.join(source, 'project.json'), JSON.stringify({ schemaVersion: 3, projects: [] }));
  fs.writeFileSync(path.join(media, 'library.json'), JSON.stringify({ 'asset-1': { id: 'asset-1', status: 'ready', file: 'playback.png' } }));
  fs.writeFileSync(path.join(media, 'asset-1', 'playback.png'), Buffer.from([1, 2, 3, 4]));
  fs.writeFileSync(path.join(media, 'asset-1', 'original.png'), Buffer.from([9, 9, 9]));
  return { root, source, media };
}

test('export writes manifest, project and media into one archive', () => {
  const { root, source, media } = fixture();
  try {
    const out = path.join(root, 'data.tar');
    const result = exportData({ storage: path.join(source, 'project.json'), media, out });
    assert.equal(result.manifest.format, 'rsv-project-data');
    assert.equal(result.manifest.media.assets, 1);
    assert.ok(fs.statSync(out).size > 0);

    const list = spawnSync('tar', ['-tf', out], { encoding: 'utf8' }).stdout;
    assert.match(list, /project\.json/);
    assert.match(list, /manifest\.json/);
    assert.match(list, /media\/library\.json/);
    assert.match(list, /media\/asset-1\/playback\.png/);
    assert.match(list, /media\/asset-1\/original\.png/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('playback-only export omits originals', () => {
  const { root, source, media } = fixture();
  try {
    const out = path.join(root, 'data.tar');
    exportData({ storage: path.join(source, 'project.json'), media, out, playbackOnly: true });
    const list = spawnSync('tar', ['-tf', out], { encoding: 'utf8' }).stdout;
    assert.match(list, /playback\.png/);
    assert.doesNotMatch(list, /original\.png/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('import restores state and media, then backs up the previous copy', () => {
  const { root, source } = fixture();
  try {
    const out = path.join(root, 'data.tar');
    exportData({ storage: path.join(source, 'project.json'), media: path.join(source, 'media'), out });

    const target = path.join(root, 'target');
    const storage = path.join(target, 'project.json');
    const media = path.join(target, 'media');
    const first = importData({ file: out, storage, media, force: true });
    assert.equal(first.schemaVersion, 3);
    assert.deepEqual(JSON.parse(fs.readFileSync(storage, 'utf8')), { schemaVersion: 3, projects: [] });
    assert.ok(fs.existsSync(path.join(media, 'asset-1', 'playback.png')));

    fs.writeFileSync(path.join(media, 'marker.txt'), 'old');
    const second = importData({ file: out, storage, media, force: true });
    assert.ok(second.projectBackup && fs.existsSync(second.projectBackup));
    assert.ok(second.mediaBackup && fs.existsSync(second.mediaBackup));
    assert.equal(fs.existsSync(path.join(media, 'marker.txt')), false);
    assert.ok(fs.readdirSync(target).some(name => name.startsWith('media.bak-')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('archive entries cannot escape the extraction directory', () => {
  assert.equal(isSafeEntry('../evil'), false);
  assert.equal(isSafeEntry('/etc/passwd'), false);
  assert.equal(isSafeEntry('media/../../evil'), false);
  assert.equal(isSafeEntry('./media/asset-1/playback.png'), true);
  assert.equal(isSafeEntry('manifest.json'), true);
});
