#!/usr/bin/env node
// Pull the latest code and refresh dependencies without touching project data.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function portInUse(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', error => resolve(error.code === 'EADDRINUSE'));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(false)));
  });
}

function run(command, args, { allowFail = false } = {}) {
  console.log(`\n$ ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.status !== 0 && !allowFail) {
    throw new Error(`${command} ${args.join(' ')} failed`);
  }
  return result.status === 0;
}

function nativeNeedsBuild() {
  const binary = path.join(root, 'native/bin/html-player-decklink');
  if (!fs.existsSync(binary)) return true;
  const built = fs.statSync(binary).mtimeMs;
  return ['native/decklink.cpp', 'native/audio-devices.hpp']
    .some(file => fs.statSync(path.join(root, file)).mtimeMs > built);
}

async function main() {
  if (await portInUse(3100)) {
    throw new Error('RSV Player is running. Quit it from the menu bar, then run Update.command again.');
  }
  run('git', ['pull', '--ff-only']);
  run('npm', ['ci']);
  if (nativeNeedsBuild()) {
    if (!run('npm', ['run', 'build:native'], { allowFail: true })) {
      console.warn('\nNative helper was not rebuilt (DeckLink SDK headers missing?).');
      console.warn('Code updates still applied; fix DECKLINK_SDK_INCLUDE and run npm run build:native.');
    }
  }
  run('npm', ['run', 'doctor'], { allowFail: true });
  console.log('\nUpdate complete. Start with Start Server.command.');
}

main().catch(error => { console.error(`\n${error.message}`); process.exit(1); });
