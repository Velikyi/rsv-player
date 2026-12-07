#!/usr/bin/env node
// Dev-only: give the project-local Electron a real RSV Player identity.
// A packaged .app carries this in its own bundle instead.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function patch() {
  if (process.platform !== 'darwin') return false;
  const dist = path.join(root, 'node_modules', 'electron', 'dist');
  const original = path.join(dist, 'Electron.app');
  const appPath = path.join(dist, 'RSV Player.app');
  if (!fs.existsSync(appPath)) {
    if (!fs.existsSync(original)) return false;
    // APFS clone keeps this fast and space-efficient; fall back to a normal copy.
    const cloned = spawnSync('/bin/cp', ['-cR', original, appPath], { stdio: 'ignore' });
    if (cloned.status !== 0) fs.cpSync(original, appPath, { recursive: true });
  }

  const plist = path.join(appPath, 'Contents', 'Info.plist');
  const resources = path.join(appPath, 'Contents', 'Resources');
  const macos = path.join(appPath, 'Contents', 'MacOS');
  const icon = path.join(root, 'assets', 'app-icon.icns');
  if (!fs.existsSync(plist) || !fs.existsSync(icon)) return false;

  const executable = path.join(macos, 'Electron');
  const brandedExecutable = path.join(macos, 'RSV Player');
  if (fs.existsSync(executable) && !fs.existsSync(brandedExecutable)) fs.renameSync(executable, brandedExecutable);

  const installedIcon = path.join(resources, 'app-icon.icns');
  fs.copyFileSync(icon, installedIcon);

  const pathFile = path.join(root, 'node_modules', 'electron', 'path.txt');
  fs.writeFileSync(pathFile, 'RSV Player.app/Contents/MacOS/RSV Player');

  const set = (key, value) => {
    let result = spawnSync('plutil', ['-replace', key, '-string', value, plist], { stdio: 'ignore' });
    if (result.status !== 0) result = spawnSync('plutil', ['-insert', key, '-string', value, plist], { stdio: 'ignore' });
    if (result.status !== 0) throw new Error(`Could not set ${key}`);
  };
  set('CFBundleName', 'RSV Player');
  set('CFBundleDisplayName', 'RSV Player');
  set('CFBundleExecutable', 'RSV Player');
  set('CFBundleIconFile', 'app-icon.icns');
  set('CFBundleIdentifier', 'no.rongsv.rsvplayer');

  spawnSync('codesign', ['--force', '--sign', '-', appPath], { stdio: 'ignore' });
  const lsregister = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
  if (fs.existsSync(lsregister)) spawnSync(lsregister, ['-f', appPath], { stdio: 'ignore' });
  console.log('Prepared RSV Player.app for the Dock');
  return true;
}

if (require.main === module) {
  try { patch(); } catch (error) { console.error(error.message); process.exit(1); }
}

module.exports = { patch };
