#!/usr/bin/env node
// 共享资料服务：按课程指纹分目录，一条资料一个 JSON 文件。无数据库、无第三方依赖。
// 接口：
//   GET  /api/health                      存活检查
//   GET  /api/share?key=XXXXXXXX          列出某门课下共享的资料（不含正文）
//   GET  /api/share/item?key=&id=         取一条资料的完整内容（含检索片段）
//   POST /api/share                       发布一条资料（body: {key,owner,material,chunks}）
// 环境变量：
//   PORT(8792) HOST(127.0.0.1) DATA_DIR(./data/share)
//   SHARE_TOKEN(写入口令；HOST 不是回环时必须设置，否则拒绝启动)
//   LIMIT_PER_MIN(120) TRUST_PROXY(1=信任 X-Forwarded-For / X-Real-IP)
//   CORS_ORIGIN(*，或填具体来源如 https://www.example.com)
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile, readdir, rename, unlink } from 'node:fs/promises';
import { join, resolve, relative, sep } from 'node:path';
import { randomUUID, timingSafeEqual } from 'node:crypto';

const PORT = Number(process.env.PORT || 8792);
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = resolve(process.env.DATA_DIR || './data/share');
const TOKEN = process.env.SHARE_TOKEN || '';
const LIMIT = Math.max(1, Number(process.env.LIMIT_PER_MIN || 120));
const TRUST_PROXY = /^(1|true|yes)$/i.test(String(process.env.TRUST_PROXY || ''));
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
const MAX_BODY = 2 * 1024 * 1024;
const MAX_CHUNKS = 500;
const MAX_CHUNK_CHARS = 4000;
const MAX_INFLIGHT = 64;
const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

// 非回环地址又不设口令 = 谁都能往盘里写，直接拒绝启动
if (!TOKEN && !LOOPBACK.has(HOST)) {
  console.error('[share] HOST=' + HOST + ' 对外监听时必须设置 SHARE_TOKEN，否则任何人都能写入');
  process.exit(1);
}

// 限流：键含来源 IP，60 秒窗口；每分钟扫一次过期项，避免 Map 无限增长
const hits = new Map();
let lastSweep = 0;
function clientIp(req) {
  if (TRUST_PROXY) {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff;
    const real = String(req.headers['x-real-ip'] || '').trim();
    if (real) return real;
  }
  return req.socket.remoteAddress || 'unknown';
}
function rateLimited(id) {
  const now = Date.now();
  if (now - lastSweep > 60000) {
    lastSweep = now;
    for (const [k, v] of hits) if (now - v.t > 60000) hits.delete(k);
  }
  const rec = hits.get(id) || { n: 0, t: now };
  if (now - rec.t > 60000) { rec.n = 0; rec.t = now; }
  rec.n += 1;
  hits.set(id, rec);
  return rec.n > LIMIT;
}

// 发行版是 file:// 打开，Origin 为字符串 null；预检必须放行，否则共享功能在桌面版里完全不可用
function corsOf(req) {
  const origin = String(req.headers.origin || '');
  const allow = CORS_ORIGIN === '*' ? '*' : (origin && origin === CORS_ORIGIN ? origin : CORS_ORIGIN);
  return {
    'Access-Control-Allow-Origin': allow,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, authorization',
    'Access-Control-Max-Age': '600',
  };
}
function send(req, res, code, data, extra) {
  const body = JSON.stringify(data);
  const headers = Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  }, corsOf(req), extra || {});
  if (res.headersSent) { res.end(); return; }
  res.writeHead(code, headers);
  res.end(body);
}

const KEY_RE = /^[0-9a-f]{8}$/;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function dirOf(key) {
  const d = resolve(ROOT, key);
  const rel = relative(ROOT, d);
  if (!rel || rel.startsWith('..') || rel.includes('..' + sep)) throw new Error('bad key');
  return d;
}

// 非负数归一：手写的数字字段一律过一遍，避免 object / Infinity / 负数落盘
function intOf(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

async function listOf(key) {
  const dir = dirOf(key);
  let names = [];
  try { names = await readdir(dir); } catch { return []; }
  const out = [];
  for (const n of names) {
    if (!n.endsWith('.json')) continue;
    try {
      const raw = await readFile(join(dir, n), 'utf8');
      const o = JSON.parse(raw);
      if (!o || !o.material) continue;
      out.push({ id: o.id, key: o.key, name: o.material.name, owner: o.owner, chars: o.material.chars, chunks: Array.isArray(o.chunks) ? o.chunks.length : 0, createdAt: o.createdAt });
    } catch { /* 坏文件跳过，不影响列表 */ }
  }
  out.sort((a, b) => b.createdAt - a.createdAt);
  return out;
}

// 超限时不能 destroy：那会把同一个 socket 拆掉，413 永远发不出去（客户端只看到 ECONNRESET）。
// 正确做法是停止收集、把剩余体排空丢弃，让上层正常回 413 + Connection: close。
function readBody(req) {
  return new Promise((ok, bad) => {
    let size = 0;
    let done = false;
    const parts = [];
    const fail = (code, msg) => {
      if (done) return;
      done = true;
      bad(Object.assign(new Error(msg), { code }));
    };
    const onData = (c) => {
      if (done) return;
      size += c.length;
      if (size > MAX_BODY) {
        req.removeListener('data', onData);
        fail(413, '资料太大');
        req.resume();
        return;
      }
      parts.push(c);
    };
    req.on('data', onData);
    req.on('end', () => { if (!done) { done = true; ok(Buffer.concat(parts).toString('utf8')); } });
    req.on('error', (e) => fail(400, e && e.message ? e.message : '读取失败'));
  });
}

function authOk(req) {
  if (!TOKEN) return true;
  const raw = String(req.headers.authorization || '');
  const m = raw.match(/^Bearer (.+)$/i);
  if (!m) return false;
  const given = Buffer.from(m[1]);
  const want = Buffer.from(TOKEN);
  if (given.length !== want.length) return false;
  return timingSafeEqual(given, want);
}

async function handle(req, res) {
  const method = String(req.method || 'GET').toUpperCase();
  const url = new URL(req.url || '/', 'http://x');
  const p = url.pathname.replace(/\/+$/, '') || '/';

  // 预检：不带任何业务逻辑，直接 204
  if (method === 'OPTIONS') {
    res.writeHead(204, corsOf(req));
    res.end();
    return;
  }

  if (rateLimited(clientIp(req))) return send(req, res, 429, { error: '请求太频繁，稍后再试' });

  if (p === '/api/health') {
    if (method !== 'GET' && method !== 'HEAD') return send(req, res, 405, { error: '只支持 GET' });
    return send(req, res, 200, { ok: true, service: 'share' });
  }

  if (method === 'GET' && p === '/api/share') {
    const key = String(url.searchParams.get('key') || '');
    if (!KEY_RE.test(key)) return send(req, res, 400, { error: 'key 不合法' });
    return send(req, res, 200, { items: await listOf(key) });
  }

  if (method === 'GET' && p === '/api/share/item') {
    const key = String(url.searchParams.get('key') || '');
    const id = String(url.searchParams.get('id') || '');
    if (!KEY_RE.test(key) || !ID_RE.test(id)) return send(req, res, 400, { error: '参数不合法' });
    let raw = '';
    try {
      raw = await readFile(join(dirOf(key), id + '.json'), 'utf8');
    } catch {
      return send(req, res, 404, { error: '没有这条资料' });
    }
    // 半截文件（写入时被杀）不能当成功返回：解析 + 校验归属，坏就 500
    try {
      const o = JSON.parse(raw);
      if (!o || o.id !== id || o.key !== key || !o.material || !Array.isArray(o.chunks)) throw new Error('形不符');
    } catch (e) {
      console.error('[share] 坏记录 ' + key + '/' + id + ': ' + (e && e.message));
      return send(req, res, 500, { error: '这条资料已损坏' });
    }
    if (res.headersSent) return;
    res.writeHead(200, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, corsOf(req)));
    return res.end(raw);
  }

  if (method === 'POST' && p === '/api/share') {
    if (!authOk(req)) return send(req, res, 401, { error: '口令不对' });
    const ctype = String(req.headers['content-type'] || '').toLowerCase();
    if (!ctype.startsWith('application/json')) return send(req, res, 415, { error: '请求体必须是 application/json' });
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch (e) {
      const code = e && e.code === 413 ? 413 : 400;
      const msg = code === 413 ? '资料太大，超过 2MB 上限' : '请求体不是合法 JSON';
      return send(req, res, code, { error: msg }, code === 413 ? { Connection: 'close' } : undefined);
    }
    if (!body || typeof body !== 'object') return send(req, res, 400, { error: '请求体不是对象' });
    const key = String(body.key || '');
    if (!KEY_RE.test(key)) return send(req, res, 400, { error: 'key 不合法' });
    const material = body.material && typeof body.material === 'object' ? body.material : {};
    const rawChunks = Array.isArray(body.chunks) ? body.chunks : [];
    const clean = rawChunks.filter((c) => c && typeof c === 'object');
    if (!material.name || !clean.length) return send(req, res, 400, { error: '资料名或内容为空' });
    const id = randomUUID();
    const now = Date.now();
    const materialId = 'shared_' + id.slice(0, 8);
    const name = String(material.name).slice(0, 200);
    const stored = clean.slice(0, MAX_CHUNKS);
    const chunks = stored.map((c, i) => {
      const text = String(c.text == null ? '' : c.text).slice(0, MAX_CHUNK_CHARS);
      const page = Number.isFinite(Number(c.page)) ? Math.trunc(Number(c.page)) : undefined;
      return { id: 'sc_' + i, materialId, materialName: name, index: Number.isInteger(c.index) ? intOf(c.index, 0, 1000000, i) : i, page, text };
    });
    // chars 按落盘后的正文重算，不采信客户端数字
    const chars = chunks.reduce((n, c) => n + c.text.length, 0);
    const record = {
      id, key, createdAt: now,
      owner: String(body.owner || '匿名同学').slice(0, 40),
      material: { id: materialId, name, chars, size: intOf(material.size, 0, 1e12, 0), addedAt: now },
      chunks,
    };
    const dir = dirOf(key);
    try {
      await mkdir(dir, { recursive: true });
    } catch (e) {
      const code = e && (e.code === 'EEXIST' || e.code === 'ENOTDIR') ? 409 : 500;
      console.error('[share] 建目录失败 ' + dir + ': ' + (e && e.message));
      return send(req, res, code, { error: code === 409 ? '该课程的存储路径被占用，请换一个数据目录' : '服务端存储不可写' });
    }
    // 先写临时文件再改名：进程被杀也不会留下半截 JSON 被当成合法记录读出去
    const target = join(dir, id + '.json');
    const tmp = target + '.' + randomUUID().slice(0, 8) + '.tmp';
    try {
      await writeFile(tmp, JSON.stringify(record), 'utf8');
      await rename(tmp, target);
    } catch (e) {
      await unlink(tmp).catch(() => {});
      throw e;
    }
    return send(req, res, 200, { id, chars, chunks: chunks.length, truncated: chunks.length < clean.length || stored.some((c) => String(c.text || '').length > MAX_CHUNK_CHARS) });
  }

  if (method !== 'GET' && method !== 'POST' && method !== 'HEAD') return send(req, res, 405, { error: '只支持 GET / POST' });
  return send(req, res, 404, { error: '没有这个接口' });
}

let inflight = 0;
const server = createServer((req, res) => {
  if (inflight >= MAX_INFLIGHT) {
    send(req, res, 503, { error: '服务繁忙，请稍后再试' }, { Connection: 'close' });
    return;
  }
  inflight += 1;
  handle(req, res).catch((e) => {
    console.error('[share]', e);
    if (!res.headersSent) {
      try { send(req, res, 500, { error: '服务内部错误' }); } catch { res.end(); }
    } else {
      try { res.end(); } catch { /* 已断开 */ }
    }
  }).finally(() => { inflight -= 1; });
});

// 慢速逐字节上传能占住一条连接几百秒：显式收紧超时
server.requestTimeout = Number(process.env.REQUEST_TIMEOUT_MS || 20000);
server.headersTimeout = Number(process.env.HEADERS_TIMEOUT_MS || 10000);
server.keepAliveTimeout = 15000;
server.maxConnections = 256;

process.on('unhandledRejection', (e) => console.error('[share] unhandledRejection', e));
// 进程带伤继续跑会让后续请求全是 500：记日志后退出，交给 systemd Restart=always
process.on('uncaughtException', (e) => {
  console.error('[share] uncaughtException', e);
  process.exit(1);
});

// 监听失败必须退出：否则 uncaughtException 兜底会把 EADDRINUSE 吞掉，进程活着但不服务
server.on('error', (e) => {
  console.error('[share] 启动失败：' + (e && e.message ? e.message : String(e)));
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  // PORT=0 时由系统分配，日志里必须打真实端口，否则没法测
  const addr = server.address();
  const real = addr && typeof addr === 'object' ? addr.port : PORT;
  if (!TOKEN) console.warn('[share] 未设置 SHARE_TOKEN：只读公开、写入不设口令（仅限本机监听）');
  console.log('[share] listening on http://' + HOST + ':' + real + '  data=' + ROOT + '  cors=' + CORS_ORIGIN);
});
