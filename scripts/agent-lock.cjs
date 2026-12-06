#!/usr/bin/env node
// Local, machine-wide work lock shared by Codex and OpenCode.
// State lives in .agents/lock.json (gitignored); it never ships with the repo.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const STALE_MS = 2 * 60 * 60 * 1000;
const lockFile = path.resolve(__dirname, '../.agents/lock.json');

function parse(argv) {
  const options = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { options._.push(arg); continue; }
    const key = arg.slice(2);
    if (key === 'force') { options.force = true; continue; }
    const value = argv[++i];
    if (value === undefined) throw new Error(`Missing value for --${key}`);
    options[key] = value;
  }
  return options;
}

function read() {
  try { return JSON.parse(fs.readFileSync(lockFile, 'utf8')); } catch { return null; }
}

function age(lock) {
  return Math.max(0, Date.now() - Number(lock.since || 0));
}

function human(ms) {
  const minutes = Math.round(ms / 60000);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function agentName(options) {
  return options.agent || process.env.AGENT_NAME || (process.env.CODEX_HOME ? 'codex' : 'opencode');
}

function claim(options) {
  const task = options._.join(' ').trim();
  if (!task) throw new Error('Describe the task: npm run agent:claim -- "what you are doing"');
  const existing = read();
  if (existing && age(existing) < STALE_MS && !options.force) {
    throw new Error(`Active claim: ${existing.agent} — "${existing.task}" (${human(age(existing))} ago). `
      + 'Stop and ask the user, or wait for release.');
  }
  const lock = {
    agent: agentName(options),
    task,
    since: Date.now(),
    pid: process.pid,
    host: os.hostname(),
    files: options.files ? options.files.split(',').map(file => file.trim()).filter(Boolean) : [],
  };
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  fs.writeFileSync(lockFile, JSON.stringify(lock, null, 2) + '\n');
  return lock;
}

function release(options) {
  const existing = read();
  if (!existing) return null;
  if (existing.agent !== agentName(options) && !options.force) {
    throw new Error(`Lock belongs to ${existing.agent}; use --force only with the user's consent.`);
  }
  fs.rmSync(lockFile, { force: true });
  return existing;
}

function status() {
  const existing = read();
  if (!existing) return null;
  return { ...existing, age: age(existing), stale: age(existing) >= STALE_MS };
}

function main() {
  const options = parse(process.argv.slice(2));
  const command = options._.shift() || 'status';
  if (command === 'claim') {
    const lock = claim(options);
    console.log(`claimed by ${lock.agent}: ${lock.task}`);
    if (lock.files.length) console.log(`files: ${lock.files.join(', ')}`);
  } else if (command === 'release') {
    const lock = release(options);
    console.log(lock ? `released ${lock.agent}'s claim: ${lock.task}` : 'no active claim');
  } else if (command === 'status') {
    const lock = status();
    if (!lock) console.log('no active claim');
    else console.log(`${lock.agent} — "${lock.task}" — ${human(lock.age)} ago${lock.stale ? ' (stale, can be claimed)' : ''}`);
  } else {
    throw new Error(`Unknown command: ${command}. Use claim, release or status.`);
  }
}

if (require.main === module) {
  try { main(); } catch (error) { console.error(error.message); process.exit(1); }
}

module.exports = { claim, release, status, lockFile, STALE_MS };
