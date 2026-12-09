#!/usr/bin/env node
// Publish the current commit as a GitHub source release.
// The archive is what the in-app updater downloads; project data is never included.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed`);
  return result;
}

function ghBinary() {
  for (const candidate of ['/opt/homebrew/bin/gh', '/usr/local/bin/gh', 'gh']) {
    const probe = spawnSync(candidate, ['--version'], { stdio: 'ignore' });
    if (probe.status === 0) return candidate;
  }
  throw new Error('GitHub CLI (gh) is required to publish a release');
}

function main() {
  const dryRun = process.argv.includes('--dry-run');
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const tag = `v${version}`;
  const outDir = path.join(root, 'tmp', 'release');
  const asset = path.join(outDir, `rsv-player-${version}.tar.gz`);
  const checksum = `${asset}.sha256`;
  const appAsset=path.join(root,'dist',`rsv-player-${version}-mac-arm64.zip`);
  if(!dryRun&&!fs.existsSync(appAsset))throw Error('Run npm run build:app before publishing a release');
  const appAssets=fs.existsSync(appAsset)?[appAsset,appAsset+'.sha256']:[];
  if(appAssets.length&&!fs.existsSync(appAsset+'.sha256'))throw Error('The app asset needs its checksum');

  const status = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
  if (status.stdout.trim()) throw new Error('Commit or stash changes before publishing a release');

  fs.mkdirSync(outDir, { recursive: true });
  fs.rmSync(asset, { force: true });
  fs.rmSync(checksum, { force: true });
  run('git', ['archive', '--format=tar.gz', `--prefix=rsv-player-${version}/`, '-o', asset, 'HEAD']);

  const digest = crypto.createHash('sha256').update(fs.readFileSync(asset)).digest('hex');
  fs.writeFileSync(checksum, `${digest}  ${path.basename(asset)}\n`);

  const size = (fs.statSync(asset).size / 1024 ** 2).toFixed(2);
  console.log(`${dryRun ? 'Would publish' : 'Publishing'} ${tag}`);
  console.log(`  ${path.relative(root, asset)} (${size} MB)`);
  console.log(`  sha256 ${digest}`);
  if (dryRun) return;

  const gh = ghBinary();
  const existing = spawnSync(gh, ['release', 'view', tag], { cwd: root, stdio: 'ignore' });
  if (existing.status === 0) throw new Error(`Release ${tag} already exists; bump the version first`);
  run(gh, ['release', 'create', tag, asset, checksum,...appAssets, '--title', tag, '--generate-notes']);
  console.log(`Released https://github.com/rongsv/rsv-player/releases/tag/${tag}`);
}

try { main(); } catch (error) { console.error(error.message); process.exit(1); }
