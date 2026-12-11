// Electron 主进程：加载打包好的网页，代替渲染进程发起大模型请求（绕开浏览器跨域限制），
// 并用系统加密（safeStorage）保存 API Key。
const { app, BrowserWindow, ipcMain, safeStorage, shell, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const secretFile = () => path.join(app.getPath('userData'), 'secrets.json');

function readSecrets() {
  try {
    return JSON.parse(fs.readFileSync(secretFile(), 'utf8'));
  } catch {
    return {};
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: '知舍 AI · 考前突击复习助手',
    backgroundColor: '#f5f6f8',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // 外部链接用系统浏览器打开
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (/^https?:\/\//.test(url)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
  const devUrl = process.env.CRAMPILOT_DEV_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

// 只允许 http(s) POST 到用户配置的模型接口
ipcMain.handle('http:request', async (_e, req) => {
  const { url, method, headers, body } = req || {};
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) throw new Error('非法的接口地址');
  if (method !== 'POST') throw new Error('只支持 POST');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 180000);
  try {
    const r = await fetch(url, { method, headers, body, signal: ctrl.signal });
    return { status: r.status, text: await r.text() };
  } finally {
    clearTimeout(timer);
  }
});

ipcMain.handle('secret:get', (_e, key) => {
  const s = readSecrets()[key];
  if (!s) return null;
  try {
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(s, 'base64')) : Buffer.from(s, 'base64').toString('utf8');
  } catch {
    return null;
  }
});

ipcMain.handle('secret:set', (_e, key, value) => {
  const all = readSecrets();
  const buf = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(String(value || '')) : Buffer.from(String(value || ''), 'utf8');
  all[key] = buf.toString('base64');
  fs.mkdirSync(path.dirname(secretFile()), { recursive: true });
  fs.writeFileSync(secretFile(), JSON.stringify(all));
});

const single = app.requestSingleInstanceLock();
if (!single) app.quit();
else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });
  app.whenReady().then(() => {
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    createWindow();
    app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
  });
  app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());
}
