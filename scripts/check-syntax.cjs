#!/usr/bin/env node
// Syntax-check every project script without adding a linter dependency.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const roots = ['src', 'scripts', 'test', 'public'];
const skip = new Set(['node_modules', '.local', '.git', 'media', 'artifacts', 'tmp']);
const files = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(cjs|js|mjs)$/.test(entry.name)) files.push(full);
  }
}

for (const dir of roots) {
  const full = path.join(root, dir);
  if (fs.existsSync(full)) walk(full);
}

const failures = [];
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) failures.push({ file, error: String(result.stderr || result.stdout).trim() });
}

for (const { file, error } of failures) {
  console.error(`FAIL ${path.relative(root, file)}\n${error.split('\n').slice(0, 4).join('\n')}\n`);
}
console.log(`${files.length - failures.length}/${files.length} files parse cleanly`);
process.exit(failures.length ? 1 : 0);
