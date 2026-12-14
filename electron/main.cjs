const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');

const PORT = Number(process.env.PORT || 5188);
let serverProcess = null;
let window = null;

function dataDir() {
  return path.join(app.getPath('userData'), 'data');
}

function waitForPort(timeoutMs = 12000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect(PORT, '127.0.0.1');
      socket.once('connect', () => { socket.destroy(); resolve(); });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - start > timeoutMs) reject(new Error('本地服务启动超时'));
        else setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

function startServer() {
  const entry = path.join(__dirname, '..', 'server', 'index.mjs');
  serverProcess = spawn(process.execPath, [entry], {
    env: { ...process.env, SPEAKLAB_DATA_DIR: dataDir() },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProcess.stdout.on('data', (chunk) => process.stdout.write(`[server] ${chunk}`));
  serverProcess.stderr.on('data', (chunk) => process.stderr.write(`[server] ${chunk}`));
}

function createWindow() {
  window = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 900,
    minHeight: 640,
    title: 'SpeakLab',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window.loadURL(`http://127.0.0.1:${PORT}`);
  window.on('closed', () => { window = null; });
}

ipcMain.handle('get-auto-launch', () => app.getLoginItemSettings().openAtLogin);
ipcMain.handle('set-auto-launch', (_event, enabled) => {
  app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
  return app.getLoginItemSettings().openAtLogin;
});
ipcMain.handle('open-data-dir', () => {
  const fs = require('node:fs');
  fs.mkdirSync(dataDir(), { recursive: true });
  return dialog.showOpenDialog(window, { defaultPath: dataDir(), properties: ['openDirectory'] });
});

app.whenReady().then(async () => {
  try {
    startServer();
    await waitForPort();
    createWindow();
  } catch (error) {
    dialog.showErrorBox('SpeakLab 启动失败', String(error?.message || error));
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (serverProcess) serverProcess.kill();
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (!window) createWindow();
});

app.on('before-quit', () => {
  if (serverProcess) serverProcess.kill();
});
