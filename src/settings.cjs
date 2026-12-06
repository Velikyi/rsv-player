// Small persisted app settings (currently the HTTP port).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_PORT = 3100;

function userDataDir() {
  return path.join(os.homedir(), 'Library', 'Application Support', 'html-player');
}

function defaultSettingsFile() {
  const app = path.join(userDataDir(), 'settings.json');
  if (fs.existsSync(app)) return app;
  return path.resolve('.local', 'settings.json');
}

function validPort(value) {
  const port = Number(value);
  return Number.isInteger(port) && port >= 1024 && port <= 65535;
}

function readSettings(file = defaultSettingsFile()) {
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { ...saved, port: validPort(saved.port) ? Number(saved.port) : DEFAULT_PORT };
  } catch {
    return { port: DEFAULT_PORT };
  }
}

function writeSettings(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(settings, null, 2) + '\n');
  fs.renameSync(temporary, file);
}

module.exports = { DEFAULT_PORT, userDataDir, defaultSettingsFile, validPort, readSettings, writeSettings };
