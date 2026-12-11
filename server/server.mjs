// 网页版部署用的小服务器：托管 dist/ 静态文件，并提供 /api/llm 转发（解决浏览器跨域）。
// 不保存、不记录用户的 API Key，只把请求原样转发给白名单内的模型服务商。
// 用法：npm run build && PORT=8080 node server/server.mjs
// 自定义白名单：ALLOWED_HOSTS="api.example.com,my-llm.internal" node server/server.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';

const DEFAULT_HOSTS = [
  'api.deepseek.com',
  'dashscope.aliyuncs.com',
  'open.bigmodel.cn',
  'api.moonshot.cn',
  'api.siliconflow.cn',
  'api.openai.com',
  'openrouter.ai',
  'ark.cn-beijing.volces.com',
  'qianfan.baidubce.com',
  'api.hunyuan.cloud.tencent.com',
];
const ALLOWED = new Set([...DEFAULT_HOSTS, ...(process.env.ALLOWED_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean)]);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('请求过大'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const send = (res, status, text, type = 'text/plain; charset=utf-8') => {
  res.writeHead(status, { 'Content-Type': type });
  res.end(text);
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/health') return send(res, 200, 'crunchpass ok');

  if (url.pathname === '/api/llm' && req.method === 'POST') {
    try {
      const { url: target, headers = {}, body } = JSON.parse(await readBody(req));
      const t = new URL(target);
      if (t.protocol !== 'https:' || !ALLOWED.has(t.hostname)) return send(res, 403, JSON.stringify({ error: { message: `服务器未允许转发到 ${t.hostname}，请在 ALLOWED_HOSTS 中添加` } }), 'application/json');
      const h = {};
      for (const k of ['Content-Type', 'Authorization']) if (headers[k]) h[k] = headers[k];
      const r = await fetch(t, { method: 'POST', headers: h, body, signal: AbortSignal.timeout(180000) });
      return send(res, r.status, await r.text(), 'application/json; charset=utf-8');
    } catch (e) {
      return send(res, 502, JSON.stringify({ error: { message: '转发失败：' + e.message } }), 'application/json');
    }
  }

  // 静态文件
  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  let file = path.join(root, p || 'index.html');
  if (!file.startsWith(root)) return send(res, 403, 'forbidden');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, HOST, () => console.log(`知舍 AI 已启动：http://localhost:${PORT}`));
