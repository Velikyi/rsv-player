const { app, BrowserWindow, Menu, Tray, nativeImage, shell, powerSaveBlocker, dialog } = require('electron');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createServer } = require('./server.cjs');
const { Hardware } = require('./hardware.cjs');
const { readSettings } = require('./settings.cjs');
const playerUserData=path.join(app.getPath('appData'),'html-player');app.setName('RSV Player');app.setPath('userData',playerUserData);process.title='RSV Player';
const settingsFile=path.join(playerUserData,'settings.json');
const hardware = new Hardware();

function compareVersions(a, b) {
  const left = String(a).replace(/^v/, '').split(/[.+-]/).map(Number);
  const right = String(b).replace(/^v/, '').split(/[.+-]/).map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const x = left[i] || 0, y = right[i] || 0;
    if (x !== y) return x - y;
  }
  return 0;
}

async function checkForUpdates() {
  try {
    const response = await fetch('https://api.github.com/repos/rongsv/rsv-player/releases/latest', {
      headers: { 'User-Agent': 'rsv-player', Accept: 'application/vnd.github+json' },
    });
    if (response.status === 404) {
      await dialog.showMessageBox({ type: 'info', message: 'No releases published yet' });
      return;
    }
    if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
    const release = await response.json();
    const latest = String(release.tag_name || '').replace(/^v/, '');
    const current = app.getVersion();
    if (compareVersions(latest, current) <= 0) {
      await dialog.showMessageBox({ type: 'info', message: `You are up to date (${current})` });
      return;
    }
    const { response: choice } = await dialog.showMessageBox({
      type: 'info', buttons: ['Download & install', 'Later'], defaultId: 0, cancelId: 1,
      message: `RSV Player ${latest} is available`,
      detail: `Installed: ${current}\n\n${String(release.body || '').slice(0, 800)}`,
    });
    if (choice === 0) beginInstall();
  } catch (error) {
    dialog.showErrorBox('Update check failed', error.message);
  }
}

function beginInstall() {
  const script = path.join(app.getAppPath(), 'scripts/update.cjs');
  spawn(process.execPath, [script, '--release', '--auto'], {
    cwd: app.getAppPath(), detached: true, stdio: 'ignore',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  }).unref();
  // Give the HTTP response time to flush before the window disappears.
  setTimeout(() => { quitting = true; app.quit(); }, 300);
}

function restartApp() {
  setTimeout(() => {
    app.relaunch({ args: process.argv.slice(1) });
    app.quit();
  }, 300);
}
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
let server, base, tray, quitting = false, hardwarePoll, controllerWindow, monitorWindow, powerBlock;
if (!app.requestSingleInstanceLock()) app.quit();
function controller() {
  if(controllerWindow&&!controllerWindow.isDestroyed()){
    if(controllerWindow.isMinimized())controllerWindow.restore();
    controllerWindow.show();controllerWindow.focus();app.focus({steal:true});return;
  }
  const window=controllerWindow=new BrowserWindow({show:false,width:1440,height:950,backgroundColor:'#101319',title:'RSV Player',webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}});
  window.once('ready-to-show',()=>{if(!quitting){window.show();window.focus();app.focus({steal:true});}});
  window.loadURL(`${base}/rundown.html`);
  window.on('close',event=>{if(!quitting){event.preventDefault();window.hide();}});
  window.on('closed',()=>{if(controllerWindow===window)controllerWindow=null;});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('render-process-gone',()=>{if(!quitting)window.reload();});
}

function confidenceMonitor() {
  if (monitorWindow && !monitorWindow.isDestroyed()) {
    if (monitorWindow.isMinimized()) monitorWindow.restore();
    monitorWindow.show(); monitorWindow.focus(); app.focus({ steal: true }); return monitorWindow;
  }
  const window = monitorWindow = new BrowserWindow({ show: false, width: 1600, height: 900, minWidth: 1000, minHeight: 600, backgroundColor: '#070b11', title: 'RSV Player — Confidence monitor', webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true } });
  window.once('ready-to-show', () => { if (!quitting) { window.show(); window.focus(); } });
  window.loadURL(`${base}/monitor.html`);
  window.on('closed', () => { if (monitorWindow === window) monitorWindow = null; });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('render-process-gone', () => { if (!quitting) window.reload(); });
  return window;
}

const programWindows=new Map();
function output(channel = 1) {
  const existing=programWindows.get(channel);
  const reveal=window=>{if(window.isDestroyed()||quitting)return;if(window.isMinimized())window.restore();window.show();window.focus();app.focus({steal:true});};
  if(existing&&!existing.isDestroyed()){reveal(existing);return existing;}
  const opaque = channel === 2;
  const window = new BrowserWindow({ show:false,width:1920,height:1080,transparent:!opaque,backgroundColor:opaque?'#000000':'#00000000',frame:false,title:`RSV Player — ${channel===2?'VB / STK':'Graphics'} program`,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false} });
  programWindows.set(channel,window);
  window.once('ready-to-show',()=>reveal(window));
  window.on('closed',()=>{if(programWindows.get(channel)===window)programWindows.delete(channel);});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('render-process-gone',()=>{if(!quitting)window.reload();});
  window.loadURL(`${base}/output.html?channel=${channel}&view=${channel===2?'media':'graphics'}`);
  return window;
}

app.whenReady().then(() => {
  if(process.platform==='darwin'){app.setActivationPolicy('regular');app.dock.show();const dockIcon=nativeImage.createFromPath(path.resolve(__dirname,'../assets/app-icon.png'));if(!dockIcon.isEmpty())app.dock.setIcon(dockIcon);}
  powerBlock = powerSaveBlocker.start('prevent-app-suspension');
  const port = readSettings(settingsFile).port;
  server = createServer({ storage: path.join(app.getPath('userData'), 'project.json'), hardware, settingsFile, actions: { installUpdate: beginInstall, restart: restartApp } });
  server.on('error', error => { dialog.showErrorBox('RSV Player', `Cannot use port ${port}: ${error.message}`); if (!quitting) app.quit(); });
  server.listen(port, '127.0.0.1', () => {
    base = `http://127.0.0.1:${server.address().port}`;
    hardware.configure(server.playoutState.channels, base).catch(error => { hardware.status.startup = { status: 'error', error: error.message }; });
    hardwarePoll = setInterval(() => hardware.reconnect().catch(console.error), 5000);
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'RSV Player', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }, { label: 'Output', submenu: [{ label: 'Graphics program', click: () => output(1) },{label:'VB / STK program',click:()=>output(2)},{type:'separator'},{label:'Confidence monitor',accelerator:'CommandOrControl+Shift+M',click:()=>confidenceMonitor()}] }, { label: 'Help', submenu: [{ label: 'Check for updates…', click: () => checkForUpdates() }] }, { role: 'viewMenu' }]));
    const icon=nativeImage.createFromPath(path.resolve(__dirname,'../assets/menu-barTemplate.png'));
    icon.setTemplateImage(true);
    tray=new Tray(icon);tray.setToolTip('RSV Player');
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:'Show app',click:controller},
      {label:'Open in browser',click:()=>shell.openExternal(`${base}/rundown.html`)},
      {label:'Confidence monitor',click:confidenceMonitor},
      {type:'separator'},
      {label:'Graphics program',click:()=>output(1)},
      {label:'VB / STK program',click:()=>output(2)},
      {type:'separator'},
      {label:'Quit RSV Player',click:()=>app.quit()}
    ]));
  });
});
app.on('window-all-closed', () => {});
// Deliberately no activate handler: the controller opens only from the menu bar.
// macOS sends 'activate' during launch, which would otherwise open the window.
app.on('second-instance',()=>{});
app.on('before-quit', () => { quitting = true; if (powerBlock !== undefined) powerSaveBlocker.stop(powerBlock); clearInterval(hardwarePoll); hardware.stop(); server?.close(); });
