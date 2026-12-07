#!/usr/bin/env node
// Configure repo-local guardrails after install. Safe to run repeatedly.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const git = path.join(root, '.git');
const hook = path.join(root, '.githooks', 'pre-commit');

try {
  if (fs.existsSync(git) && fs.existsSync(path.join(root, '.githooks'))) {
    execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root, stdio: 'ignore' });
  }
  if (fs.existsSync(hook)) fs.chmodSync(hook, 0o755);
  const patchScript = path.join(root, 'scripts', 'patch-electron-app.cjs');
  if (fs.existsSync(patchScript)) {
    try { execFileSync(process.execPath, [patchScript], { cwd: root, stdio: 'inherit' }); }
    catch (error) { console.warn(`Electron branding skipped: ${error.message}`); }
  }
} catch (error) {
  console.warn(`Repo setup skipped: ${error.message}`);
}
