import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'catalog.json'), 'utf8'));
const arr = Array.isArray(cat) ? cat : (cat.majors || []);
const genDir = path.join(ROOT, 'data', 'gen');
const have = new Map();
for (const f of fs.readdirSync(genDir).filter((f) => f.endsWith('.json'))) {
  let d;
  try { d = JSON.parse(fs.readFileSync(path.join(genDir, f), 'utf8')); } catch { continue; }
  const k = String(d.college || '') + '/' + String(d.major || '');
  if (!have.has(k)) have.set(k, new Set());
  for (const c of d.courses || []) have.get(k).add(String(c.name || '').trim());
}
const rows = [];
let total = 0, covered = 0;
for (const mj of arr) {
  const k = mj.college + '/' + mj.major;
  const core = mj.core || [];
  const got = have.get(k) || new Set();
  total += core.length;
  const miss = core.filter((n) => !got.has(n));
  covered += core.length - miss.length;
  if (miss.length) rows.push({ k, core: core.length, got: got.size, miss });
}
rows.sort((a, b) => b.miss.length - a.miss.length);
console.log('总覆盖 ' + covered + '/' + total + '，有缺口专业 ' + rows.length + ' 个');
for (const r of rows) console.log(r.k + '  core=' + r.core + '  已生成课程=' + r.got + '  缺=' + r.miss.length + '  -> ' + r.miss.slice(0, 6).join(' | ') + (r.miss.length > 6 ? ' …' : ''));