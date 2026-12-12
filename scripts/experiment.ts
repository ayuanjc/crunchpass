// 实验一：排期算法仿真对比（确定性仿真，不涉及真实用户数据）
// 运行：npm run experiment  → 结果写入 docs/实验一_排期仿真结果.md
// 说明：比较「本系统运筹排期」与两种常见做法在同一时间预算下的期望提分。LLM 直排的对比需要真实调用大模型，另行记录。
import fs from 'node:fs';
import { buildPlan, learnMinutes } from '../src/lib/engine';
import { OUTLINE, MINUTES } from '../src/lib/mock';
import type { Course, KnowledgePoint } from '../src/lib/types';

const TARGET = 0.75;
const basePoints: KnowledgePoint[] = OUTLINE.map(([chapter, title, summary, importance, difficulty, weight], i) => ({
  id: 'p' + i, chapter, title, summary, importance: importance as 1 | 2 | 3, difficulty: difficulty as 1 | 2 | 3,
  weight, prereqs: [], cost: MINUTES[title], mastery: null, attempts: 0,
}));
OUTLINE.forEach((row, i) => (basePoints[i].prereqs = row[6].map((j) => 'p' + j)));
const sumW = basePoints.reduce((s, p) => s + p.weight, 0);
basePoints.forEach((p) => (p.weight = Math.round((p.weight / sumW) * 1000) / 10));

// 伪随机，保证结果可复现
let seed = 20261212;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);

const profiles: Record<string, (p: KnowledgePoint, i: number) => number> = {
  零基础型: () => 0.15,
  // 与对照组提问词一致：线性表、栈和队列（含第 1 章绪论）已掌握，树、图、查找、排序薄弱
  偏科型: (p) => (/^第[123]章/.test(p.chapter) ? 0.7 : 0.15),
  中等型: () => 0.35 + rnd() * 0.3,
};
const scenarios = [
  { name: '极限救命 3天×2h', days: 3, mins: 120 },
  { name: '常规突击 5天×2.5h', days: 5, mins: 150 },
  { name: '充裕复习 10天×2h', days: 10, mins: 120 },
];

const today = '2026-12-14'; // 周一起算，避免周末差异
function addDays(s: string, n: number) {
  const d = new Date(s + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 给定每个考点实际投入的分钟数，算期望提分和达标覆盖的卷面分 */
function evaluate(points: KnowledgePoint[], minutes: Map<string, number>) {
  let gain = 0, cover = 0;
  for (const p of points) {
    const need = learnMinutes(p, TARGET);
    const m0 = p.mastery ?? 0.25;
    if (need === 0) { cover += p.weight; continue; }
    const frac = Math.min(1, (minutes.get(p.id) || 0) / need);
    gain += p.weight * (TARGET - m0) * frac;
    if (frac >= 0.999) cover += p.weight;
  }
  return { gain: Math.round(gain * 10) / 10, cover: Math.min(100, Math.round(cover)) }; // 权重四舍五入后合计可能略超 100
}

function inversions(points: KnowledgePoint[], order: string[]) {
  // 前置倒置：某考点被安排学习时，它的未达标前置考点还没学
  let n = 0;
  const seen = new Set<string>();
  for (const id of order) {
    const p = points.find((x) => x.id === id)!;
    for (const pre of p.prereqs) {
      const q = points.find((x) => x.id === pre)!;
      if ((q.mastery ?? 0) < 0.6 && !seen.has(pre)) n++;
    }
    seen.add(id);
  }
  return n;
}

const rows: string[] = [];
for (const sc of scenarios) {
  for (const [pname, prof] of Object.entries(profiles)) {
    seed = 20261212;
    const points = basePoints.map((p, i) => ({ ...p, mastery: Math.round(prof(p, i) * 100) / 100 }));
    const total = sc.days * sc.mins;
    const course: Course = {
      id: 'x', name: '数据结构', description: '', examDate: addDays(today, sc.days), dailyMinutes: sc.mins, weekendMinutes: sc.mins,
      createdAt: 0, materials: [], points, lessons: {}, papers: [], wrong: [], chat: [], diagnosed: true, goal: 'pass',
    };

    // A. 本系统
    const plan = buildPlan(course, today);
    const a = new Map<string, number>();
    const aOrder: string[] = [];
    let aMin = 0;
    for (const d of plan.days) for (const t of d.tasks) {
      aMin += t.minutes;
      if (t.kind === 'learn') { a.set(t.pointIds[0], (a.get(t.pointIds[0]) || 0) + t.minutes); if (!aOrder.includes(t.pointIds[0])) aOrder.push(t.pointIds[0]); }
    }
    const ea = evaluate(points, a);

    // 对照组与本系统使用完全相同的「学新内容」分钟数，只比较「学哪些、按什么顺序学」
    const learnBudget = Array.from(a.values()).reduce((x, y) => x + y, 0);

    // B. 按章节顺序学
    let left = learnBudget;
    const b = new Map<string, number>();
    const bOrder: string[] = [];
    for (const p of points) {
      if (left <= 0) break;
      const need = learnMinutes(p, TARGET);
      if (!need) continue;
      const take = Math.min(need, left);
      b.set(p.id, take); bOrder.push(p.id); left -= take;
    }
    const eb = evaluate(points, b);

    // C. 平均分配：同样的学习时间平均分给所有未达标考点
    const todo = points.filter((p) => learnMinutes(p, TARGET) > 0);
    const each = learnBudget / (todo.length || 1);
    const c = new Map(todo.map((p) => [p.id, each]));
    const ec = evaluate(points, c);

    rows.push(`| ${sc.name} | ${pname} | ${total} | ${learnBudget}（计划共占 ${Math.round((aMin / total) * 100)}%） | ${ea.gain} / ${ea.cover}% | ${eb.gain} / ${eb.cover}% | ${ec.gain} / ${ec.cover}% | ${eb.gain ? (ea.gain >= eb.gain ? '+' : '') + Math.round(((ea.gain - eb.gain) / eb.gain) * 100) + '%' : '—'} | ${inversions(points, aOrder)} / ${inversions(points, bOrder)} | ${plan.abandon.length} |`);
  }
}

const md = `# 实验一：排期算法仿真对比

> 生成时间：${new Date().toISOString().slice(0, 16).replace('T', ' ')}（由 \`npm run experiment\` 自动生成，可复现）
> 性质：**确定性仿真**，不是真实用户实验。考点、占分权重、学习耗时来自内置《数据结构》${basePoints.length} 个考点的估计值；掌握度分布为设定值。结论只说明「在同样的耗时估计下，哪种排法期望提分更高」。

## 设置
- 目标档位：稳过保底（每个考点学到掌握度 75%）。
- 期望提分 = Σ 占分权重 × (目标掌握度 − 当前掌握度) × 完成比例；「达标覆盖」= 学到目标的考点合计占卷面分。
- 三种排法用**完全相同的学新内容分钟数**（等于本系统计划里学习任务的总时长），只比较「学哪些、先学哪个」：
  - **本系统**：按「占分 × 可提升掌握度 ÷ 耗时」贪心选，前置先学，排不下的进放弃清单；
  - **章节顺序**：从第 1 章往后学，时间用完为止；
  - **平均分配**：把时间平均分给所有未达标考点。
- 本系统每天只排可用时间的 80%（留 20% 缓冲），另含模拟卷、间隔复习和考前回顾；「计划共占」是这些任务合计占总可用时间的比例。

## 结果

| 场景 | 掌握度分布 | 总可用分钟 | 学新内容分钟（三组相同） | 本系统 期望提分/达标覆盖 | 章节顺序 期望提分/达标覆盖 | 平均分配 期望提分/达标覆盖 | 本系统比章节顺序 | 前置倒置（本系统/顺序） | 放弃清单条数 |
|---|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}

## 怎么读
- 「前置倒置」统计的是学某考点时，它未掌握的前置考点还没学的次数。
- LLM 直接排期的对比需要真实调用大模型生成计划，再按同样口径计算，建议团队另做并保留原始记录。
`;
fs.mkdirSync('docs', { recursive: true });
fs.writeFileSync('docs/实验一_排期仿真结果.md', md);

// 对照组（通用大模型）用的考点表：与上面仿真完全同一份数据（占分已归一化、分钟数、前置），直接粘进提问词
{
  const title = (id: string) => basePoints.find((p) => p.id === id)?.title || '';
  const esc = (v: unknown) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = [['考点', '占分%', '学习分钟', '前置考点'], ...basePoints.map((p) => [p.title, p.weight, p.cost ?? '', p.prereqs.map(title).join('、')])];
  fs.writeFileSync('docs/实验一_对照组考点表.csv', '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n'));
  console.log(`对照组考点表：docs/实验一_对照组考点表.csv（${basePoints.length} 条，占分合计 ${basePoints.reduce((a, p) => a + p.weight, 0).toFixed(1)}%）`);
}
console.log(md);
