// Electron 主进程：加载打包好的网页，代替渲染进程发起大模型请求（绕开浏览器跨域限制），
// 并用系统加密（safeStorage）保存 API Key。
const { app, BrowserWindow, ipcMain, safeStorage, shell, Menu, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

// 免安装（electron-builder portable）运行时由启动器注入 PORTABLE_EXECUTABLE_DIR。
// 把数据目录放到 exe 同级，课程与 Key 跟着包走，不在演示机的 AppData 里留东西。
// 目录不可写（例如放在只读 U 盘或 Program Files）时静默回落到默认 userData。
if (process.env.PORTABLE_EXECUTABLE_DIR) {
  try {
    app.setPath('userData', path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'ZhisheAI-data'));
  } catch { /* 回落默认 */ }
}

// 旧名 CRAMPILOT_DEV_URL 保留兼容，新名优先
const DEV_URL = process.env.CRUNCHPASS_DEV_URL || process.env.CRAMPILOT_DEV_URL || '';
const LLM_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 180000);
const MAX_RESPONSE_CHARS = 8 * 1024 * 1024;

const secretFile = () => path.join(app.getPath('userData'), 'secrets.json');

function readSecrets() {
  const f = secretFile();
  try {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    return j && typeof j === 'object' ? j : {};
  } catch {
    // 文件损坏时先把现场改名留档，避免下一次 secret:set 以空对象为基底把别的 Key 一起覆盖掉
    try {
      if (fs.existsSync(f)) fs.renameSync(f, f + '.corrupt-' + Date.now());
    } catch { /* 留档失败就算了，不能让写入路径整条挂掉 */ }
    return {};
  }
}

function writeSecrets(all) {
  const f = secretFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  // 原子替换 + 仅本人可读：断电/被杀不会留下截断的 JSON，也不会让同机其他用户直接读明文
  fs.writeFileSync(tmp, JSON.stringify(all), { mode: 0o600 });
  fs.renameSync(tmp, f);
}

/** 只接受本应用自己的页面（打包后的 file:// 或本机 dev server）调用，并拒绝 iframe */
function assertTrusted(e) {
  const frame = e.senderFrame;
  if (!frame || frame.parent) throw new Error('非法调用来源');
  const u = frame.url || '';
  if (u.startsWith('file://')) return;
  if (DEV_URL && u.startsWith(DEV_URL)) return;
  if (/^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):/.test(u)) return;
  throw new Error('非法调用来源');
}

const failLoad = (err) => {
  dialog.showErrorBox(
    '无法加载界面',
    '没有找到 dist/index.html，请先在项目目录执行 npm run build。\n\n' + (err && err.message ? err.message : String(err || ''))
  );
};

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
  // 只放行「写剪贴板」（复制按钮要用），其余权限一律拒绝
  win.webContents.session.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'clipboard-sanitized-write'));
  // 外部链接用系统浏览器打开
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // 只允许停留在当前文档：file:/data:/about: 一律拦截，否则点一条 file:// 链接就会白屏并丢掉做题状态
  win.webContents.on('will-navigate', (e, url) => {
    if (url === win.webContents.getURL()) return;
    e.preventDefault();
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
  });
  const load = DEV_URL
    ? win.loadURL(DEV_URL)
    : win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  load.catch(failLoad);
}

ipcMain.handle('http:request', async (e, req) => {
  assertTrusted(e);
  const { url, method, headers, body } = req || {};
  let target;
  try {
    target = new URL(String(url || ''));
  } catch {
    throw new Error('非法的接口地址');
  }
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(target.hostname);
  // 只允许 https；本机模型（Ollama / LM Studio）才可以用 http
  if (target.protocol !== 'https:' && !(target.protocol === 'http:' && isLocal)) {
    throw new Error('只允许 https 接口，本机地址可以用 http');
  }
  if (method !== 'POST') throw new Error('只支持 POST');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LLM_TIMEOUT_MS);
  try {
    // 不自动跟随重定向：否则一个开放重定向就能把请求带到内网地址，绕过上面的协议/主机校验
    const r = await fetch(target, { method, headers, body, redirect: 'manual', signal: ctrl.signal });
    if (r.status >= 300 && r.status < 400) {
      throw new Error(`接口地址返回了重定向（${r.status}），请直接填写最终的 Base URL`);
    }
    const text = await r.text();
    return { status: r.status, text: text.length > MAX_RESPONSE_CHARS ? text.slice(0, MAX_RESPONSE_CHARS) : text };
  } finally {
    clearTimeout(timer);
  }
});

ipcMain.handle('secret:get', (e, key) => {
  assertTrusted(e);
  const s = readSecrets()[key];
  if (!s) return null;
  try {
    return safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(Buffer.from(s, 'base64'))
      : Buffer.from(s, 'base64').toString('utf8');
  } catch {
    return null;
  }
});

ipcMain.handle('secret:set', (e, key, value) => {
  assertTrusted(e);
  const all = readSecrets();
  const buf = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(String(value || ''))
    : Buffer.from(String(value || ''), 'utf8');
  all[key] = buf.toString('base64');
  writeSecrets(all);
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
