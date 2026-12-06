const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../src/server.cjs');
const { DEFAULT_PORT, validPort, readSettings, writeSettings } = require('../src/settings.cjs');

test('port validation and persisted settings', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsv-settings-'));
  try {
    const file = path.join(root, 'nested', 'settings.json');
    assert.equal(validPort(3100), true);
    assert.equal(validPort(1024), true);
    assert.equal(validPort(80), false);
    assert.equal(validPort(65536), false);
    assert.equal(validPort('abc'), false);
    assert.deepEqual(readSettings(file), { port: DEFAULT_PORT });
    writeSettings(file, { port: 3200 });
    assert.deepEqual(readSettings(file), { port: 3200 });
    fs.writeFileSync(file, 'not json');
    assert.deepEqual(readSettings(file), { port: DEFAULT_PORT });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('settings endpoint reads, validates and saves the HTTP port', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsv-settings-api-'));
  const settingsFile = path.join(root, 'settings.json');
  const server = createServer({ settingsFile });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const initial = await (await fetch(`${base}/api/app/settings`)).json();
    assert.equal(initial.port, DEFAULT_PORT);
    assert.equal(initial.defaultPort, DEFAULT_PORT);
    assert.equal(initial.restartRequired, true);

    const saved = await fetch(`${base}/api/app/settings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ port: 3200 }),
    });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).port, 3200);
    assert.equal(JSON.parse(fs.readFileSync(settingsFile, 'utf8')).port, 3200);

    const invalid = await fetch(`${base}/api/app/settings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ port: 80 }),
    });
    assert.equal(invalid.status, 400);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
