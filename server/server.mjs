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
// 默认只监听本机：它是「本地网页版」而不是公共网关，要对外请显式 HOST=0.0.0.0
const HOST = process.env.HOST || '127.0.0.1';
const BODY_LIMIT = Number(process.env.BODY_LIMIT || 512 * 1024);
const MAX_INFLIGHT = Number(process.env.MAX_INFLIGHT || 16);
const LLM_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 180000);
let inflight = 0;

// 常驻服务不能因为一条坏请求就退出：兜住所有未捕获异常，保留进程继续服务
process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));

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

function readBody(req, limit = BODY_LIMIT) {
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
  if (res.headersSent) return res.destroy();
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
  res.end(text);
};

const json = (res, status, obj) => send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8');

async function handle(req, res) {
  const url = new URL(req.url || '/', 'http://x');
  if (url.pathname === '/api/health') return send(res, 200, 'crunchpass ok');

  if (url.pathname === '/api/llm') {
    if (req.method !== 'POST') return json(res, 405, { error: { message: '只支持 POST' } });
    // 只接受 fetch 的 JSON 请求：挡住「简单请求」形式的跨站滥用（text/plain 不触发预检）
    if (!/^application\/json/i.test(req.headers['content-type'] || '')) return json(res, 415, { error: { message: '需要 Content-Type: application/json' } });
    if (inflight >= MAX_INFLIGHT) return json(res, 429, { error: { message: '转发并发已满，请稍后再试' } });
    inflight += 1;
    try {
      const { url: target, headers = {}, body } = JSON.parse(await readBody(req));
      const t = new URL(String(target || ''));
      if (t.protocol !== 'https:' || !ALLOWED.has(t.hostname)) {
        return json(res, 403, { error: { message: `服务器未允许转发到 ${t.hostname}，请在 ALLOWED_HOSTS 中添加` } });
      }
      const h = {};
      for (const k of ['Content-Type', 'Authorization']) if (headers[k]) h[k] = String(headers[k]);
      const r = await fetch(t, {
        method: 'POST',
        headers: h,
        body: typeof body === 'string' ? body : JSON.stringify(body ?? {}),
        redirect: 'manual', // 白名单只校验首跳，跟随重定向等于把内网探测权交给上游
        signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
      });
      if (r.status >= 300 && r.status < 400) return json(res, 502, { error: { message: '上游返回重定向，已拒绝跟随' } });
      return send(res, r.status, await r.text(), 'application/json; charset=utf-8');
    } catch (e) {
      return json(res, 502, { error: { message: '转发失败：' + e.message } });
    } finally {
      inflight -= 1;
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');

  // 静态文件
  let p;
  try {
    p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  } catch {
    return send(res, 400, 'bad request'); // 畸形百分号编码：以前会抛 URIError 打死进程
  }
  let file = path.join(root, p || 'index.html');
  const rel = path.relative(root, file);
  // 用相对路径判断越界，而不是 startsWith(root)：否则 ../distX 这类兄弟目录能读到
  if (rel.startsWith('..') || path.isAbsolute(rel)) return send(res, 403, 'forbidden');
  try {
    if (!fs.statSync(file).isFile()) file = path.join(root, 'index.html');
  } catch {
    file = path.join(root, 'index.html');
  }
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  const stream = fs.createReadStream(file);
  stream.on('error', () => (res.headersSent ? res.destroy() : send(res, 404, 'not found')));
  stream.pipe(res);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error('[request]', req.method, req.url, e);
    if (!res.headersSent) send(res, 500, 'internal error');
    else res.destroy();
  });
});

server.listen(PORT, HOST, () => console.log(`知舍 AI 已启动：http://localhost:${PORT}`));
