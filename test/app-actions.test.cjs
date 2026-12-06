const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server.cjs');

async function listen(server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

test('app update and restart endpoints call the Electron hooks', async () => {
  let installs = 0, restarts = 0;
  const server = createServer({ actions: { installUpdate: () => installs++, restart: () => restarts++ } });
  try {
    const base = await listen(server);
    const update = await fetch(`${base}/api/app/update`, { method: 'POST' });
    const restart = await fetch(`${base}/api/app/restart`, { method: 'POST' });
    assert.equal(update.status, 200);
    assert.equal(restart.status, 200);
    assert.equal(installs, 1);
    assert.equal(restarts, 1);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('app actions report unavailable on the browser-only server', async () => {
  const server = createServer();
  try {
    const base = await listen(server);
    const update = await fetch(`${base}/api/app/update`, { method: 'POST' });
    const restart = await fetch(`${base}/api/app/restart`, { method: 'POST' });
    assert.equal(update.status, 501);
    assert.equal(restart.status, 501);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
