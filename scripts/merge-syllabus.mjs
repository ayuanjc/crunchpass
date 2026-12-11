// 把 data/gen 下各子代理产出的考点骨架合并成 src/data/syllabus.json
// 用法: node scripts/merge-syllabus.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const GEN = path.join(ROOT, 'data', 'gen');
const OUT = path.join(ROOT, 'src', 'data', 'syllabus.json');
const CHECK_ONLY = process.argv.includes('--check');

const catalogText = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'catalog.ts'), 'utf8');
const collegeNames = new Set();
for (const m of catalogText.matchAll(/college: "([^"]+)"/g)) collegeNames.add(m[1]);

// 专业 -> 官方核心课名集合（来自 scripts/extract-catalog.mjs 的产物）
const CATALOG_JSON = path.join(ROOT, 'data', 'catalog.json');
const coreMap = new Map();
const allCore = new Set();
if (fs.existsSync(CATALOG_JSON)) {
  const cat = JSON.parse(fs.readFileSync(CATALOG_JSON, 'utf8'));
  const majorsArr = Array.isArray(cat) ? cat : (cat.majors || []);
  for (const mj of majorsArr) {
    const k = mj.college + '/' + mj.major;
    const set = new Set(mj.core || []);
    coreMap.set(k, set);
    for (const n of set) allCore.add(k + '/' + n);
  }
}
const covered = new Set();

const errors = [];
const warn = [];
const courses = [];
const seenCourse = new Set();

function isInt(n) { return typeof n === 'number' && Number.isFinite(n) && Math.round(n) === n; }

if (!fs.existsSync(GEN)) {
  console.error('没有 data/gen 目录');
  process.exit(1);
}
const files = fs.readdirSync(GEN).filter((f) => f.endsWith('.json')).sort();

for (const f of files) {
  const full = path.join(GEN, f);
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (e) {
    errors.push(f + ': JSON 解析失败 ' + e.message);
    continue;
  }
  const college = String(doc.college || '').trim();
  const major = String(doc.major || '').trim();
  if (!college || !major) { errors.push(f + ': 缺 college/major'); continue; }
  if (!collegeNames.has(college)) warn.push(f + ': 学院名不在 catalog 里 -> ' + college);
  if (!catalogText.includes('name: "' + major + '"')) warn.push(f + ': 专业名不在 catalog 里 -> ' + major);
  const list = Array.isArray(doc.courses) ? doc.courses : [];
  if (!list.length) { errors.push(f + ': courses 为空'); continue; }
  for (const c of list) {
    const name = String(c.name || '').trim();
    if (!name) { errors.push(f + ': 有课程缺 name'); continue; }
    const key = college + '/' + major + '/' + name;
    if (seenCourse.has(key)) { warn.push('重复课程，后者被忽略: ' + key); continue; }
    const coreSet = coreMap.get(college + '/' + major);
    if (coreSet && !coreSet.has(name)) {
      warn.push('课程名不在 catalog 核心课里（用户点官方课名时匹配不到）: ' + key);
    } else if (coreSet) {
      covered.add(key);
    }
    const pts = Array.isArray(c.points) ? c.points : [];
    if (pts.length < 8) { errors.push(key + ': 考点只有 ' + pts.length + ' 个（要求 >= 8）'); continue; }
    const titles = new Set();
    const clean = [];
    let sumW = 0;
    pts.forEach((p, i) => {
      const title = String(p.title || '').trim();
      const chapter = String(p.chapter || '').trim();
      if (!title) { errors.push(key + ' #' + i + ': 缺 title'); return; }
      if (titles.has(title)) { warn.push(key + ': 重复考点 title -> ' + title); return; }
      titles.add(title);
      const importance = isInt(p.importance) && p.importance >= 1 && p.importance <= 3 ? p.importance : 2;
      const difficulty = isInt(p.difficulty) && p.difficulty >= 1 && p.difficulty <= 3 ? p.difficulty : 2;
      let weight = Number(p.weight);
      if (!Number.isFinite(weight) || weight <= 0) {
        warn.push(key + ' / ' + title + ': weight 非法，按 1 处理');
        weight = 1;
      }
      let minutes = Number(p.minutes);
      if (!Number.isFinite(minutes) || minutes < 20) minutes = 30 + difficulty * 15;
      sumW += weight;
      clean.push({
        chapter: chapter || ('第 ' + (Math.floor(i / 6) + 1) + ' 章'),
        title: title,
        summary: String(p.summary || '').slice(0, 160),
        importance: importance,
        difficulty: difficulty,
        weight: weight,
        minutes: Math.round(minutes),
        prereqs: Array.isArray(p.prereqs) ? p.prereqs.map((x) => String(x).trim()).filter(Boolean) : [],
      });
    });
    // weight 归一到 100，便于计划页展示
    if (sumW > 0) {
      const k = 100 / sumW;
      for (const p of clean) p.weight = Math.round(p.weight * k * 10) / 10;
    }
    // prereqs 必须是本课内的 title 且不自指
    const titleSet = new Set(clean.map((p) => p.title));
    for (const p of clean) {
      const bad = p.prereqs.filter((x) => !titleSet.has(x));
      if (bad.length) {
        warn.push(key + ' / ' + p.title + ': 丢弃无效前置 ' + bad.join(','));
        p.prereqs = p.prereqs.filter((x) => titleSet.has(x) && x !== p.title);
      }
      if (p.prereqs.includes(p.title)) p.prereqs = p.prereqs.filter((x) => x !== p.title);
    }
    seenCourse.add(key);
    courses.push({ college: college, major: major, name: name, built: true, points: clean });
  }
}

const totalPoints = courses.reduce((n, c) => n + c.points.length, 0);
const majors = new Set(courses.map((c) => c.college + '/' + c.major));
console.log('文件 ' + files.length + ' 个');
console.log('专业 ' + majors.size + ' 个，课程 ' + courses.length + ' 门，考点 ' + totalPoints + ' 条');
if (allCore.size) {
  const missingMajors = new Set();
  for (const k of allCore) if (!covered.has(k)) missingMajors.add(k.split('/').slice(0, 2).join('/'));
  console.log('官方核心课覆盖 ' + covered.size + '/' + allCore.size + '（缺 ' + (allCore.size - covered.size) + ' 门，涉及 ' + missingMajors.size + ' 个专业）');
  const mv = [...missingMajors];
  if (mv.length) console.log('  未覆盖专业: ' + mv.slice(0, 20).join(' | ') + (mv.length > 20 ? ' …' : ''));
}
if (errors.length) {
  console.log('\n[错误 ' + errors.length + ' 条，这些课程不会入库]');
  for (const e of errors.slice(0, 60)) console.log('  - ' + e);
}
if (warn.length) {
  console.log('\n[警告 ' + warn.length + ' 条]');
  for (const w of warn.slice(0, 30)) console.log('  - ' + w);
}
if (!CHECK_ONLY) {
  const byCollege = {};
  for (const c of courses) byCollege[c.college] = (byCollege[c.college] || 0) + 1;
  const out = { version: 1, generatedAt: new Date().toISOString().slice(0, 10), stats: { majors: majors.size, courses: courses.length, points: totalPoints }, byCollege: byCollege, courses: courses };
  fs.writeFileSync(OUT, JSON.stringify(out), 'utf8');
  console.log('\n已写入 ' + OUT + ' (' + fs.statSync(OUT).size + ' 字节)');
}