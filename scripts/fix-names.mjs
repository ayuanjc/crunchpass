// 把 data/gen 里子代理写错的课程名对齐到 catalog 官方课名
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const GEN = path.join(ROOT, 'data', 'gen');
const MAP = {
  '员工关系管理。专业对': '员工关系管理',
  '汽车维修工程等': '汽车维修工程',
  '西方文明史。培养方向课程：跨境电商实务': '西方文明史',
  '跨境电商实务（培养方向）': '跨境电商实务',
  '跨境电商': '跨境电商实务',
  '球类（篮球': '篮球',
  '匹克球）': '匹克球',
  '球类（篮球、排球、足球）': '篮球',
};
let renamed = 0, dropped = 0;
for (const f of fs.readdirSync(GEN).filter((x) => x.endsWith('.json'))) {
  const full = path.join(GEN, f);
  let d;
  try { d = JSON.parse(fs.readFileSync(full, 'utf8')); } catch { continue; }
  if (!Array.isArray(d.courses)) continue;
  const seen = new Set();
  const kept = [];
  let touched = false;
  for (const c of d.courses) {
    let n = String(c.name || '').trim();
    if (MAP[n]) { n = MAP[n]; touched = true; renamed++; }
    if (seen.has(n)) { dropped++; touched = true; continue; }
    seen.add(n);
    c.name = n;
    kept.push(c);
  }
  if (touched) { d.courses = kept; fs.writeFileSync(full, JSON.stringify(d, null, 1), 'utf8'); console.log('patched ' + f); }
}
console.log('改名 ' + renamed + ' 条，去重丢弃 ' + dropped + ' 条');