import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const text = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'catalog.ts'), 'utf8');
const i0 = text.indexOf('export const CATALOG');
const body = text.slice(text.indexOf('[', i0));
const chunks = body.split(/\n  \{ college: /).slice(1);
function arr(chunk, key) {
  const m = chunk.match(new RegExp(key + ': \\[([\\s\\S]*?)\\]'));
  if (!m) return [];
  try { return JSON.parse('[' + m[1] + ']'); } catch { return []; }
}
// 清洗：源表格里的说明文字会被误当成课程名，这里按标点切分并过滤描述片段
const DESC_HEAD = /^(聚焦|融合|实务|设置|覆盖|包括|以及|主要|旨在|突出|强调)/;
const DESC_WORD = /核心方向|人文内容|商贸理论|等核心|等方向|等课程/;
function cleanNames(list) {
  const out = [];
  const push = (x) => { const n = String(x || '').trim().replace(/等$/, '').trim(); if (n.length >= 2 && n.length <= 20 && !DESC_HEAD.test(n) && !DESC_WORD.test(n) && !out.includes(n)) out.push(n); };
  for (const raw of list) {
    for (const sent of String(raw || '').split(/[。；;]/)) {
      const s = sent.trim();
      if (!s) continue;
      const colon = s.search(/[：:]/);
      if (colon >= 0) { for (const x of s.slice(colon + 1).split(/[、，,]/)) push(x); continue; }
      for (const x of s.split(/[、，,]/)) push(x);
    }
  }
  return out;
}
const out = [];
for (const c of chunks) {
  const col = c.match(/^"([^"]+)"/);
  const nm = c.match(/name: "([^"]+)"/);
  if (!col || !nm) continue;
  out.push({ college: col[1], major: nm[1], core: cleanNames(arr(c, 'core')), elective: cleanNames(arr(c, 'elective')), practice: cleanNames(arr(c, 'practice')) });
}
fs.writeFileSync(path.join(ROOT, 'data', 'catalog.json'), JSON.stringify(out, null, 1), 'utf8');
const cc = {};
for (const m of out) { cc[m.college] = (cc[m.college] || 0) + 1; }
let ncore = 0; for (const m of out) ncore += m.core.length;
console.log('专业 ' + out.length + ' 个 / 学院 ' + Object.keys(cc).length + ' 个 / 核心课 ' + ncore + ' 门');
console.log(JSON.stringify(cc, null, 0));
const empty = out.filter((m) => m.core.length < 4);
if (empty.length) console.log('核心课过少: ' + empty.map((m) => m.college + '/' + m.major + '(' + m.core.length + ')').join(', '));