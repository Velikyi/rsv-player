#!/usr/bin/env node
// Dev-only: brand the project-local Electron.app so the Dock shows "RSV Player"
// and the app icon. A packaged .app would carry this in its own Info.plist.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function patch() {
  if (process.platform !== 'darwin') return false;
  const appPath = path.join(root, 'node_modules', 'electron', 'dist', 'Electron.app');
  const plist = path.join(appPath, 'Contents', 'Info.plist');
  const resources = path.join(appPath, 'Contents', 'Resources');
  const icon = path.join(root, 'assets', 'app-icon.icns');
  if (!fs.existsSync(plist) || !fs.existsSync(icon)) return false;

  const name = spawnSync('plutil', ['-extract', 'CFBundleName', 'raw', '-o', '-', plist], { encoding: 'utf8' }).stdout.trim();
  const installedIcon = path.join(resources, 'app-icon.icns');
  const executable = path.join(appPath, 'Contents', 'MacOS', 'Electron');
  const brandedExecutable = path.join(appPath, 'Contents', 'MacOS', 'RSV Player');
  const pathFile = path.join(root, 'node_modules', 'electron', 'path.txt');
  const pathValue = fs.existsSync(pathFile) ? fs.readFileSync(pathFile, 'utf8') : '';
  if (name === 'RSV Player' && fs.existsSync(installedIcon) && fs.existsSync(brandedExecutable) && pathValue === 'Electron.app/Contents/MacOS/RSV Player') return false;

  fs.copyFileSync(icon, installedIcon);
  if (!fs.existsSync(brandedExecutable)) {
    try { fs.renameSync(executable, brandedExecutable); }
    catch { fs.copyFileSync(executable, brandedExecutable); fs.chmodSync(brandedExecutable, 0o755); }
  } else if (fs.existsSync(executable)) {
    fs.unlinkSync(executable);
  }
  fs.writeFileSync(pathFile, 'Electron.app/Contents/MacOS/RSV Player');
  const set = (key, value) => {
    let result = spawnSync('plutil', ['-replace', key, '-string', value, plist], { stdio: 'ignore' });
    if (result.status !== 0) result = spawnSync('plutil', ['-insert', key, '-string', value, plist], { stdio: 'ignore' });
    if (result.status !== 0) throw new Error(`Could not set ${key}`);
  };
  set('CFBundleName', 'RSV Player');
  set('CFBundleDisplayName', 'RSV Player');
  set('CFBundleIconFile', 'app-icon.icns');
  set('CFBundleExecutable', 'RSV Player');

  // The bundle is ad-hoc signed; re-sign the modified bundle so macOS accepts it.
  spawnSync('codesign', ['--force', '--sign', '-', appPath], { stdio: 'ignore' });
  console.log('Branded Electron.app as RSV Player');
  return true;
}

if (require.main === module) {
  try { patch(); } catch (error) { console.error(error.message); process.exit(1); }
}

module.exports = { patch };
