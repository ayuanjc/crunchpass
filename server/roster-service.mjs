// 最小「我的课表」服务：GET /api/roster?token=xxx → { count, courses: [{name, teacher}] }
// 部署：把 roster.json 和本文件放同一目录，ROSTER_TOKEN=your-token node roster-service.mjs
// 反向代理到 https 域名后，在知舍 AI 的「设置 → 课表服务」里填地址和口令即可。
import { createServer } from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const PORT = Number(process.env.PORT || 8791)
const HOST = process.env.HOST || '127.0.0.1'
const TOKEN = process.env.ROSTER_TOKEN || ''
const DATA = process.env.ROSTER_JSON || path.join(process.cwd(), 'roster.json')
const LIMIT_PER_MIN = Number(process.env.LIMIT_PER_MIN || 30)

function readCourses() {
  const raw = fs.readFileSync(DATA, 'utf8')
  const j = JSON.parse(raw)
  const arr = Array.isArray(j) ? j : j.courses || j.data || []
  const out = []
  const seen = new Set()
  for (const x of arr) {
    const name = typeof x === 'string' ? x : String(x.name || x.course || x.courseName || '').trim()
    const key = name.replace(/\s+/g, '')
    if (!name || seen.has(key)) continue
    seen.add(key)
    out.push({ name, teacher: (x && x.teacher) || undefined })
  }
  return out
}

const hits = new Map()
function rateLimited(ip) {
  const now = Date.now()
  const rec = hits.get(ip) || { t: now, n: 0 }
  if (now - rec.t > 60000) { rec.t = now; rec.n = 0 }
  rec.n += 1
  hits.set(ip, rec)
  return rec.n > LIMIT_PER_MIN
}

function send(res, code, body, type) {
  res.writeHead(code, { 'content-type': (type || 'application/json') + '; charset=utf-8', 'cache-control': 'no-store' })
  res.end(body)
}

const server = createServer((req, res) => {
  const u = new URL(req.url || '/', 'http://localhost')
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('access-control-allow-headers', 'content-type')
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }
  if (req.method !== 'GET') return send(res, 405, JSON.stringify({ error: 'method not allowed' }))
  if (u.pathname === '/api/health') return send(res, 200, 'roster ok', 'text/plain')
  if (u.pathname !== '/api/roster') return send(res, 404, JSON.stringify({ error: 'not found' }))
  const ip = req.socket.remoteAddress || '-'
  if (rateLimited(ip)) return send(res, 429, JSON.stringify({ error: 'too many requests' }))
  if (TOKEN && u.searchParams.get('token') !== TOKEN) return send(res, 401, JSON.stringify({ error: 'bad token' }))
  try {
    const courses = readCourses()
    send(res, 200, JSON.stringify({ count: courses.length, courses }))
  } catch (e) {
    send(res, 500, JSON.stringify({ error: '读取课表失败：' + (e && e.message ? e.message : String(e)) }))
  }
})

server.listen(PORT, HOST, () => {
  console.log('课表服务已启动：http://' + HOST + ':' + PORT + '/api/roster')
  console.log('数据文件：' + DATA + (TOKEN ? '（已启用口令校验）' : '（未设 ROSTER_TOKEN，任何人都能读）'))
})