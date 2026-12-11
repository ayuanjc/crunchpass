#!/usr/bin/env node
// 考点库体检报告生成器：把「哪些课有考点、哪些缺、数据是否自洽」落成一份可交付的 markdown
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT = path.join(ROOT, 'docs', '考点库体检报告.md');

function readJson(rel) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) {
    console.error('缺少 ' + p + '，先跑 npm run catalog 与 npm run merge');
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

const rawCat = readJson(path.join('data', 'catalog.json'));
const majors = Array.isArray(rawCat) ? rawCat : rawCat.majors || [];
const syl = readJson(path.join('src', 'data', 'syllabus.json'));
const courses = Array.isArray(syl.courses) ? syl.courses : [];
if (!majors.length || !courses.length) {
  console.error(`读不到数据：catalog 专业 ${majors.length} 个、考点库课程 ${courses.length} 门。多半是 data/catalog.json 或 src/data/syllabus.json 的结构变了，请先更新本脚本的读取逻辑。`);
  process.exit(1);
}

const K = (c, m, n) => c + '/' + m + '/' + n;
const built = new Map();
for (const c of courses) {
  const k = K(c.college || '', c.major || '', c.name || '');
  if (!built.has(k)) built.set(k, c);
}
const coreKeys = new Set();
for (const m of majors) for (const n of m.core || []) coreKeys.add(K(m.college, m.major, n));

const covered = [...built.keys()].filter((k) => coreKeys.has(k));
const extra = [...built.keys()].filter((k) => !coreKeys.has(k));

const perMajor = [];
let pointTotal = 0;
for (const m of majors) {
  const core = [...new Set(m.core || [])];
  const have = [];
  const miss = [];
  for (const n of core) {
    if (built.has(K(m.college, m.major, n))) have.push(n);
    else miss.push(n);
  }
  let pts = 0;
  for (const n of have) pts += (built.get(K(m.college, m.major, n)).points || []).length;
  pointTotal += pts;
  perMajor.push({ college: m.college, major: m.major, core: core.length, have: have.length, miss, pts });
}

const I = { few: [], wsum: [], chapName: [], chapGap: [], dup: [], summary: [], minutes: [], prereq: [] };
const imp = { 0: 0, 1: 0, 2: 0, 3: 0 };
const dif = { 0: 0, 1: 0, 2: 0, 3: 0 };
for (const c of courses) {
  const pts = Array.isArray(c.points) ? c.points : [];
  const label = c.college + '/' + c.major + '/' + c.name;
  if (pts.length < 8) I.few.push(label + '：' + pts.length + ' 个');
  const sum = pts.reduce((s, p) => s + (Number(p.weight) || 0), 0);
  if (pts.length && Math.abs(sum - 100) > 0.5) I.wsum.push(label + '：' + sum.toFixed(1));
  const titles = new Set();
  const nums = [];
  for (const p of pts) {
    const t = String(p.title || '');
    const mch = String(p.chapter || '').match(/第\s*(\d+)\s*章/);
    if (mch) nums.push(Number(mch[1]));
    else I.chapName.push(label + '：' + (t || '无标题'));
    if (titles.has(t)) I.dup.push(label + '：' + t);
    titles.add(t);
    if (String(p.summary || '').length < 10) I.summary.push(label + '：' + t);
    if (!(Number(p.minutes) > 0)) I.minutes.push(label + '：' + t);
    imp[Number(p.importance) || 0] = (imp[Number(p.importance) || 0] || 0) + 1;
    dif[Number(p.difficulty) || 0] = (dif[Number(p.difficulty) || 0] || 0) + 1;
  }
  const uniq = [...new Set(nums)].sort((a, b) => a - b);
  if (uniq.length && uniq.some((v, i) => v !== i + 1)) I.chapGap.push(label + '：章号 ' + uniq.join('/'));
  const set = new Set(pts.map((p) => String(p.title || '')));
  for (const p of pts) for (const t of p.prereqs || []) if (!set.has(String(t))) I.prereq.push(label + '：' + p.title + ' 指向 ' + t);
}

const pct = coreKeys.size ? ((covered.length / coreKeys.size) * 100).toFixed(1) : '0.0';
const colleges = [...new Set(majors.map((m) => m.college))];
const L = [];
const put = (s) => L.push(s);

put('# 考点库体检报告');
put('');
put('> 本文件由 npm run report 自动生成。改了 data/catalog.json 或 src/data/syllabus.json 之后要重新生成，不要手改。');
put('');
put('- 生成时间：' + new Date().toLocaleString('zh-CN', { hour12: false }));
put('- 数据来源：data/catalog.json（专业目录）、src/data/syllabus.json（内嵌考点库 version=' + (syl.version || 1) + '）');
put('- 考点库生成日：' + (syl.generatedAt || '未知'));
put('');
put('## 1. 总览');
put('');
put('| 指标 | 数值 |');
put('|---|---|');
put('| 学院 | ' + colleges.length + ' |');
put('| 专业 | ' + majors.length + ' |');
put('| 官方核心课 | ' + coreKeys.size + ' |');
put('| 已内置考点的课程 | ' + courses.length + ' |');
put('| 其中命中官方核心课 | ' + covered.length + ' |');
put('| 官方核心课覆盖率 | ' + covered.length + ' / ' + coreKeys.size + '（' + pct + '%） |');
put('| 考点总数 | ' + pointTotal + ' |');
put('| 平均每门课考点数 | ' + (courses.length ? (pointTotal / courses.length).toFixed(1) : '0') + ' |');
put('| 不在核心课清单里的课 | ' + extra.length + ' |');
put('');
if (syl.stats && Number(syl.stats.points) && Number(syl.stats.points) !== pointTotal) {
  put('> 口径差异：syllabus.json 的 stats.points 写的是 ' + syl.stats.points + '，按去重后的课程重算是 ' + pointTotal + '，差额 ' + (syl.stats.points - pointTotal) + ' 来自重复课程被去重时丢弃的考点。本报告一律用重算值。');
  put('');
}
put('## 2. 学院与专业覆盖');
put('');
put('| 学院 | 专业 | 核心课 | 已内置 | 缺失课程 |');
put('|---|---|---|---|---|');
for (const r of perMajor) {
  const miss = r.miss.length
    ? r.miss.slice(0, 6).join('、') + (r.miss.length > 6 ? ' 等 ' + r.miss.length + ' 门' : '')
    : '—';
  put('| ' + r.college + ' | ' + r.major + ' | ' + r.core + ' | ' + r.have + ' | ' + miss + ' |');
}
put('');
put('## 3. 数据质量');
put('');
put('| 检查项 | 结论 | 样例 |');
put('|---|---|---|');
const row = (name, arr, okText) => {
  const verdict = arr.length ? arr.length + ' 处' : '通过';
  const sample = arr.length ? arr.slice(0, 3).join('；') : okText;
  put('| ' + name + ' | ' + verdict + ' | ' + sample + ' |');
};
row('每门课考点数不足 8 个', I.few, '合并脚本要求 ≥8');
row('weight 合计偏离 100', I.wsum, '每门课应归一为 100.0');
row('章节名不含第N章', I.chapName, '影响按章分组的讲义与热力图');
row('章号不连续', I.chapGap, '不影响学习，但讲义分组会跳号');
row('课内考点名重复', I.dup, '重复标题会让前置依赖永远命中第一条');
row('摘要少于 10 字', I.summary, '摘要为空会让检索匹配变差');
row('缺少预计学习时长', I.minutes, '缺时长时排期按 30+difficulty*15 兜底');
row('前置考点指向不存在', I.prereq, '合并时已过滤，通常为 0');
put('');
put('## 4. 字段分布');
put('');
put('| 字段 | 1 | 2 | 3 | 缺失 |');
put('|---|---|---|---|---|');
put('| importance | ' + imp[1] + ' | ' + imp[2] + ' | ' + imp[3] + ' | ' + imp[0] + ' |');
put('| difficulty | ' + dif[1] + ' | ' + dif[2] + ' | ' + dif[3] + ' | ' + dif[0] + ' |');
put('');
put('## 5. 不在核心课清单里的课程');
put('');
if (!extra.length) put('无。');
else for (const k of extra.slice(0, 60)) put('- ' + k + '（' + ((built.get(k).points || []).length) + ' 个考点）');
put('');
put('## 6. 怎么读这份报告');
put('');
put('- 「官方核心课」来自学校公布的培养方案清单，就是用户在新建课程页能点到的课名。');
put('- 覆盖率不到 100% 时，用户点到缺的那门课会退回「AI 现生成考点」：功能不残，但首屏要多等十几秒。');
put('- 章节名与考点划分按公开教学大纲自拟，不绑定任何一本教材的页码与编排。');
put('- 报告只做体检、不改数据。要补课就补 data/gen/ 下的生成件，再跑 npm run merge。');
put('');
put('（报告结束）');

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, L.join('\n') + '\n', 'utf8');
console.log('已写入 ' + OUT);
console.log('课程 ' + courses.length + ' 门 / 考点 ' + pointTotal + ' 个 / 覆盖率 ' + covered.length + '÷' + coreKeys.size + ' = ' + pct + '% / 多余课 ' + extra.length + ' 门');
console.log('问题计数：考点过少 ' + I.few.length + '，权重偏移 ' + I.wsum.length + '，章名异常 ' + I.chapName.length + '，章号跳号 ' + I.chapGap.length + '，重名 ' + I.dup.length + '，摘要过短 ' + I.summary.length + '，缺时长 ' + I.minutes.length + '，断链前置 ' + I.prereq.length);