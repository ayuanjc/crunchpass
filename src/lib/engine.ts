// 不依赖大模型的确定性逻辑：判分、掌握度、复习计划、组卷
import type { AbandonItem, AnswerRecord, Course, KnowledgePoint, LogEntry, Plan, PlanDay, PlanTask, QType, Question } from './types';
import { addDays, clamp, daysBetween, todayStr } from './util';

// ---------- 判分 ----------
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\s.,;:!?'"`，。；：！？、“”‘’（）()【】\[\]{}<>《》$\\]/g, '');

/** 客观题判分；返回 null 表示需要交给大模型判（填空题不完全匹配、简答题） */
export function gradeObjective(q: Question, given: string): AnswerRecord | null {
  const g = (given || '').trim();
  const rec = (gained: number): AnswerRecord => ({ questionId: q.id, given: g, correct: gained >= 0.999, gained });
  switch (q.type) {
    case 'single':
    case 'judge':
      return rec(g === q.answer ? 1 : 0);
    case 'multi': {
      const gs = new Set(g.split(''));
      const as = new Set(q.answer.split(''));
      if (!gs.size) return rec(0);
      if ([...gs].some((c) => !as.has(c))) return rec(0);
      return rec(gs.size === as.size ? 1 : 0.5);
    }
    case 'fill': {
      if (!g) return rec(0);
      if (norm(g) === norm(q.answer)) return rec(1);
      const split = (s: string) => s.split(/[;；|、\n]/).map(norm).filter(Boolean);
      const A = split(q.answer), G = split(g);
      if (A.length > 1 && A.length === G.length && A.every((a, i) => a === G[i])) return rec(1);
      return null;
    }
    default:
      return g ? null : rec(0);
  }
}

// ---------- 掌握度：知识追踪（BKT 后验 + 难度偏移） ----------
// 把每次作答当成一次带噪观测：会做也可能错（失误 slip），不会也可能蒙对（猜测 guess）。
// 用贝叶斯把观测折算成后验掌握度，比按预测概率线性修正更稳：连对不会直接跳到 1.0，
// 答错一道简单题也会明显回落。gained 落在 [0,1]，主观题与多选的部分得分同样适用。
const GUESS = 0.25; // 四选一及以上，蒙对概率 25%
const SLIP_BASE = 0.1; // 基础失误率
/** 题目难度 d（1 易 / 2 中 / 3 难）到难度参数 d_q，取值 -1 / 0 / 1 */
export const diffParam = (d: unknown): number => difficultyOf(d) - 2;
/** 难题更容易失误：slip = 0.10 + 0.05·d_q，落在 [0.05, 0.15] */
const slipOf = (d: unknown) => Math.min(0.4, Math.max(0.02, SLIP_BASE + 0.05 * diffParam(d)));

/** 单次观测后的后验掌握度，输入输出都在 [0,1] */
export function bktPosterior(m: number, difficulty: unknown, gained: number): number {
  const g = clamp(Number.isFinite(gained) ? gained : 0, 0, 1);
  const s = slipOf(difficulty);
  const p = clamp(m, 0.001, 0.999);
  const likeRight = p * (1 - s) + (1 - p) * GUESS; // 答对的边际概率
  const likeWrong = p * s + (1 - p) * (1 - GUESS); // 答错的边际概率
  const joint = p * ((1 - s) * g + s * (1 - g)); // 观测与真会的联合概率
  const marg = likeRight * g + likeWrong * (1 - g);
  return marg > 1e-9 ? joint / marg : p;
}

export function applyResults(points: KnowledgePoint[], qs: Question[], recs: AnswerRecord[], scale = 1): KnowledgePoint[] {
  const map = new Map(points.map((p) => [p.id, { ...p }]));
  const w = clamp(Number.isFinite(scale) ? scale : 1, 0, 1); // 证据强度：诊断与练习可给不同权重
  for (const r of recs) {
    const q = qs.find((x) => x.id === r.questionId);
    if (!q || q.flagged) continue; // 答案存疑的题不计入掌握度
    const p = map.get(q.pointId);
    if (!p) continue;
    const m0 = masteryOf(p) ?? 0.5;
    const post = bktPosterior(m0, q.difficulty ?? p.difficulty, r.gained);
    p.mastery = Math.round(clamp(m0 + (post - m0) * w, 0.02, 0.98) * 100) / 100;
    p.attempts = (p.attempts || 0) + 1;
  }
  return points.map((p) => map.get(p.id)!);
}

// ---------- 取舍核心：价值密度 = 占分 × 可提升的掌握度 ÷ 需要的分钟 ----------
// 目标掌握度：稳过保底档 0.75 / 高分冲刺档 0.88
export const STABLE = 0.75;
export const DEFAULT_TARGET = 0.75;
export const targetOf = (c: Pick<Course, 'goal'>) => (c.goal === 'high' ? 0.88 : 0.75);
/** 未测（null / undefined / NaN）按 25% 估，作为「还没摸底」的先验 */
export const masteryOf = (p: KnowledgePoint): number | null =>
  typeof p.mastery === 'number' && Number.isFinite(p.mastery) ? p.mastery : null;
export const assumedMastery = (p: KnowledgePoint) => masteryOf(p) ?? 0.25;
/** 难度缺省按「中等」算：旧数据或手工导入缺 difficulty 时不能算出 NaN 分钟数 */
const difficultyOf = (d: unknown): 1 | 2 | 3 => (d === 1 || d === 2 || d === 3 ? d : 2);

/** 学到目标掌握度需要的分钟数：c̃ = c·max(0,(P*−P)/P*)，零基础的标准耗时按难度取 */
export function learnMinutes(p: KnowledgePoint, target = DEFAULT_TARGET): number {
  const base = p.cost && p.cost > 0 ? p.cost : [0, 30, 50, 75][difficultyOf(p.difficulty)];
  const gap = target - assumedMastery(p);
  if (!(gap > 0.02)) return 0; // 已达标（含数据异常）不需要再排时间
  const m = Math.round((base * gap) / target);
  return Number.isFinite(m) ? Math.max(8, m) : 30;
}

export function gainOf(p: KnowledgePoint, target = DEFAULT_TARGET) {
  return (p.weight || 0) * Math.max(0, target - assumedMastery(p));
}

export function priority(p: KnowledgePoint, target = DEFAULT_TARGET): number {
  const c = learnMinutes(p, target);
  return c ? gainOf(p, target) / c : 0;
}

export function nextToLearn(points: KnowledgePoint[], plan?: Plan): KnowledgePoint | undefined {
  // 前置考点还没掌握，就先补前置（计划路径和兜底路径都要过这一关）
  const firstPrereq = (p: KnowledgePoint, seen = new Set<string>()): KnowledgePoint => {
    seen.add(p.id);
    for (const id of p.prereqs || []) {
      const q = points.find((x) => x.id === id);
      if (q && !seen.has(q.id) && (masteryOf(q) ?? 0) < 0.6) return firstPrereq(q, seen);
    }
    return p;
  };
  // 有计划时按计划顺序找第一个没过关的学习任务
  if (plan) {
    const today = todayStr();
    for (const d of plan.days) {
      if (d.date < today) continue;
      for (const t of d.tasks) {
        if (t.kind !== 'learn' || t.done) continue;
        const p = points.find((x) => x.id === t.pointIds[0]);
        if (p && (masteryOf(p) ?? 0) < STABLE) return firstPrereq(p);
      }
    }
  }
  const best = [...points].filter((p) => (masteryOf(p) ?? 0) < STABLE).sort((a, b) => priority(b) - priority(a))[0];
  return best && firstPrereq(best);
}

export function courseStats(c: Course) {
  const tested = c.points.filter((p) => masteryOf(p) !== null);
  const totalW = c.points.reduce((s, p) => s + (p.weight || 0), 0) || 1;
  const readiness = c.points.reduce((s, p) => s + (p.weight || 0) * (masteryOf(p) ?? 0), 0) / totalW;
  return {
    total: c.points.length,
    tested: tested.length,
    weak: c.points.filter((p) => (masteryOf(p) ?? 1) < 0.5).length,
    mastered: c.points.filter((p) => (masteryOf(p) ?? 0) >= STABLE).length,
    readiness: Math.round(readiness * 100),
    // 已稳固（掌握度 ≥ 75%）的考点覆盖的卷面分值
    stablePct: Math.round(c.points.filter((p) => (masteryOf(p) ?? 0) >= STABLE).reduce((s, p) => s + (p.weight || 0), 0)),
    daysLeft: daysBetween(todayStr(), c.examDate),
  };
}

// ---------- 复习计划：带预算约束的取舍 + 间隔复习 ----------
const isWeekend = (date: string) => [0, 6].includes(new Date(date + 'T00:00:00').getDay());

export function buildPlan(c: Course, from = todayStr()): Plan {
  const target = targetOf(c);
  const days = daysBetween(from, c.examDate);
  const capOf = (date: string) => Math.max(30, isWeekend(date) ? c.weekendMinutes ?? c.dailyMinutes : c.dailyMinutes);
  const empty = { abandon: [], coverPct: 0, budgetMin: 0, needMin: 0 };

  if (days <= 0) {
    const core = c.points.filter((p) => p.importance === 3).map((p) => p.id);
    return {
      ...empty,
      createdAt: Date.now(),
      days: [{ date: from, tasks: [{ kind: 'review', pointIds: core, title: '考前速览：只看必考点的「考前速记」和错题本', minutes: Math.min(capOf(from), 60), done: false }] }],
      note: days === 0 ? '今天就考试：不要学新东西，只过一遍必考点速记和错题。' : '考试日期已过，请在课程设置里更新考试日期。',
    };
  }

  const plan: PlanDay[] = Array.from({ length: days }, (_, i) => ({ date: addDays(from, i), tasks: [] }));
  const cap = plan.map((d) => capOf(d.date));
  const used = new Array(days).fill(0);
  const push = (d: number, t: PlanTask) => {
    plan[d].tasks.push(t);
    used[d] += t.minutes;
  };

  // 1. 固定任务：摸底、模拟卷、最后一天回顾
  if (!c.diagnosed) push(0, { kind: 'quiz', pointIds: [], title: '摸底诊断测试（先测出薄弱点）', minutes: 20, done: false });
  // 时间越紧，固定任务越轻：≥5 天做整套模拟卷；3～4 天做限时小卷；≤2 天不做卷子，时间全给学习
  const short = days <= 4;
  const mockDays: number[] = [];
  if (days >= 3) mockDays.push(days - 2);
  if (days >= 7) mockDays.push(Math.floor(days * 0.55));
  for (const d of mockDays)
    push(d, short
      ? { kind: 'mock', pointIds: [], title: '限时小卷（只考已学的高分考点）+ 订正', minutes: Math.min(40, Math.round(cap[d] * 0.35)), done: false }
      : { kind: 'mock', pointIds: [], title: '整套模拟卷 + 订正错题', minutes: Math.min(Math.round(cap[d] * 0.7), 100), done: false });
  const lastDay = days - 1;
  const core = [...c.points].sort((a, b) => (b.weight || 0) - (a.weight || 0)).slice(0, 10).map((p) => p.id);
  push(lastDay, { kind: 'review', pointIds: core, title: '冲刺回顾：高分值考点速记 + 错题本', minutes: Math.min(cap[lastDay], short ? 25 : 60), done: false });

  // 2. 学新内容的预算：每天只排可用时间的 80%，留 20% 缓冲；时间宽裕时最后一天不学新内容
  const learnDays = short ? days : days - 1;
  const budget = plan.map((_, d) => (d < learnDays ? Math.max(0, Math.floor(cap[d] * 0.8) - used[d]) : 0));
  const totalBudget = budget.reduce((a, b) => a + b, 0);

  // 3. 贪心取舍（背包）：按价值密度选，选某考点时先带上未掌握的前置考点
  const byId = new Map(c.points.map((p) => [p.id, p]));
  const minutes = (p: KnowledgePoint) => learnMinutes(p, target);
  const todo = c.points.filter((p) => minutes(p) > 0);
  const mastered = c.points.filter((p) => minutes(p) === 0);
  const needMin = todo.reduce((s, p) => s + minutes(p), 0);
  const selected = new Set<string>();
  let spent = 0;
  const withPrereqs = (p: KnowledgePoint, seen = new Set<string>()): KnowledgePoint[] => {
    if (seen.has(p.id)) return [];
    seen.add(p.id);
    const pre = (p.prereqs || []).map((id) => byId.get(id)).filter((x): x is KnowledgePoint => !!x && minutes(x) > 0 && !selected.has(x.id));
    return [...pre.flatMap((x) => withPrereqs(x, seen)), p];
  };
  const forced = new Set(c.forced || []);
  const greedyOrder = [...todo].sort((a, b) => Number(forced.has(b.id)) - Number(forced.has(a.id)) || priority(b, target) - priority(a, target));
  for (const p of greedyOrder) {
    if (selected.has(p.id)) continue;
    const bundle = withPrereqs(p).filter((x) => !selected.has(x.id));
    const cost = bundle.reduce((s, x) => s + minutes(x), 0);
    if (spent + cost > totalBudget) continue;
    bundle.forEach((x) => selected.add(x.id));
    spent += cost;
  }

  // 4. 排进每一天：先保证前置在前，再按价值密度
  const order: KnowledgePoint[] = [];
  const placed = new Set<string>();
  const visit = (p: KnowledgePoint) => {
    if (placed.has(p.id) || !selected.has(p.id)) return;
    placed.add(p.id);
    (p.prereqs || []).forEach((id) => byId.get(id) && visit(byId.get(id)!));
    order.push(p);
  };
  [...todo].filter((p) => selected.has(p.id)).sort((a, b) => Number(forced.has(b.id)) - Number(forced.has(a.id)) || priority(b, target) - priority(a, target)).forEach(visit);

  const reviews: { day: number; id: string }[] = [];
  const unplaced: KnowledgePoint[] = [];
  let d = 0;
  for (const p of order) {
    // 一个考点当天放不下时拆成几段，跨天学完（每段至少 10 分钟）
    let need = minutes(p);
    const parts: { day: number; minutes: number }[] = [];
    let dd = d;
    while (need > 0 && dd < learnDays) {
      if (budget[dd] < 10) {
        dd++;
        continue;
      }
      let take = Math.min(need, budget[dd]);
      if (need - take > 0 && need - take < 8) take = need; // 尾巴太短就并进当天，允许略超预算
      parts.push({ day: dd, minutes: take });
      budget[dd] -= take;
      need -= take;
    }
    if (need > 0) {
      parts.forEach((x) => (budget[x.day] += x.minutes)); // 放不下：退回预算
      unplaced.push(p);
      continue;
    }
    parts.forEach((x, i) =>
      push(x.day, { kind: 'learn', pointIds: [p.id], title: parts.length > 1 ? `学习：${p.title}（${i + 1}/${parts.length}）` : `学习：${p.title}`, minutes: x.minutes, done: false })
    );
    const last = parts[parts.length - 1].day;
    for (const gap of [1, 3, 7]) reviews.push({ day: last + gap, id: p.id });
    d = parts[0].day;
  }
  unplaced.forEach((p) => selected.delete(p.id));

  // 5. 间隔复习（第 1、3、7 天回访），已掌握的考点安排一次巩固
  const mid = Math.min(lastDay, Math.max(0, Math.floor(days / 2)));
  mastered.forEach((p) => reviews.push({ day: mid, id: p.id }));
  const byDay = new Map<number, string[]>();
  for (const r of reviews) if (r.day < lastDay || (days === 1 && r.day === 0)) byDay.set(r.day, [...(byDay.get(r.day) || []), r.id]);
  for (const [day, ids] of byDay) {
    const uniq = Array.from(new Set(ids));
    const room = Math.floor(cap[day] * 0.95) - used[day];
    const n = Math.min(uniq.length, Math.floor(room / 4));
    if (n > 0) push(day, { kind: 'review', pointIds: uniq.slice(0, n), title: `间隔复习 ${n} 个考点（每个做 1 题自测）`, minutes: Math.min(30, 4 * n), done: false });
  }

  for (const day of plan) {
    const rank = { quiz: 0, review: 1, learn: 2, mock: 3, rest: 4 } as const;
    day.tasks.sort((a, b) => rank[a.kind] - rank[b.kind]);
    if (!day.tasks.length) day.tasks.push({ kind: 'rest', pointIds: [], title: '机动时间：错题本 / 自由练习', minutes: 30, done: false });
  }

  // 6. 放弃清单与覆盖率
  const abandon: AbandonItem[] = todo
    .filter((p) => !selected.has(p.id))
    .map((p) => ({ pointId: p.id, weightPct: p.weight || 0, minutes: minutes(p), timePct: needMin ? Math.round((minutes(p) / needMin) * 1000) / 10 : 0 }))
    .sort((a, b) => a.weightPct / a.minutes - b.weightPct / b.minutes);
  const coverPct = Math.round(c.points.filter((p) => selected.has(p.id) || mastered.includes(p)).reduce((s, p) => s + (p.weight || 0), 0));

  const notes: string[] = [];
  notes.push(`目标档位：${c.goal === 'high' ? '高分冲刺（每个考点学到掌握度 88%）' : '稳过保底（每个考点学到掌握度 75%）'}。`);
  notes.push(`距离考试 ${days} 天。可用于学新内容约 ${totalBudget} 分钟（每天预留 20% 缓冲），把所有未掌握的考点学到位需要约 ${needMin} 分钟。`);
  if (abandon.length) {
    const aw = Math.round(abandon.reduce((s, x) => s + x.weightPct, 0) * 10) / 10;
    const at = Math.round(abandon.reduce((s, x) => s + x.timePct, 0));
    notes.push(`时间不够全学完。按「占分 ÷ 耗时」取舍后，计划覆盖约 ${coverPct}% 的卷面分；放弃清单里 ${abandon.length} 个考点合计只占约 ${aw}% 的分，却要花掉 ${at}% 的学习时间。`);
  } else notes.push(`时间够用：所有考点都排进了计划，覆盖约 ${coverPct}% 的卷面分，学完后会在第 1、3、7 天安排回访复习。`);
  if (!c.diagnosed) notes.push('还没做摸底测试，现在的取舍是按默认掌握度估的。做完摸底再重新生成会准很多。');
  if (forced.size) notes.push(`你手动加入了 ${forced.size} 个放弃项，它们会优先排进计划。`);
  const result = { createdAt: Date.now(), days: plan, note: notes.join('\n'), abandon, coverPct, budgetMin: totalBudget, needMin };
  return result;
}

/** 「强行加入计划」的代价模拟：加入后会挤掉哪些考点、覆盖分值变化多少 */
export function simulateForce(c: Course, pointId: string) {
  const before = buildPlan(c);
  const after = buildPlan({ ...c, forced: [...(c.forced || []), pointId] });
  const learned = (pl: Plan) => new Set(pl.days.flatMap((d) => d.tasks.filter((t) => t.kind === 'learn').flatMap((t) => t.pointIds)));
  const a = learned(before), b = learned(after);
  const displaced = c.points.filter((p) => a.has(p.id) && !b.has(p.id));
  return { displaced, coverBefore: before.coverPct, coverAfter: after.coverPct, fits: b.has(pointId) };
}

// ---------- 组卷 ----------
export interface PaperConfig {
  durationMin: number;
  counts: Record<QType, number>;
  scores: Record<QType, number>;
  focus: 'balanced' | 'weak' | 'core';
}

export const DEFAULT_PAPER: PaperConfig = {
  durationMin: 90,
  counts: { single: 10, multi: 4, judge: 5, fill: 5, short: 4 },
  scores: { single: 2, multi: 3, judge: 2, fill: 3, short: 10 },
  focus: 'balanced',
};

/** 按权重为每道题挑选考点，覆盖尽量多的考点 */
export function pickPoints(points: KnowledgePoint[], n: number, focus: PaperConfig['focus'], seed = Math.random()): KnowledgePoint[] {
  if (!points.length) return [];
  const w = (p: KnowledgePoint) => {
    const m = p.mastery ?? 0.4;
    if (focus === 'weak') return 0.3 + (1 - m) * 3 + p.importance * 0.5;
    if (focus === 'core') return p.importance ** 2;
    return (p.weight || 3) + 0.5;
  };
  let rnd = seed;
  const rand = () => {
    rnd = (rnd * 9301 + 49297) % 233280 / 233280;
    return rnd;
  };
  const counts = new Map<string, number>();
  const out: KnowledgePoint[] = [];
  for (let i = 0; i < n; i++) {
    const scored = points.map((p) => ({ p, s: w(p) / (1 + (counts.get(p.id) || 0) * 2) * (0.6 + rand() * 0.8) }));
    scored.sort((a, b) => b.s - a.s);
    const pick = scored[0].p;
    counts.set(pick.id, (counts.get(pick.id) || 0) + 1);
    out.push(pick);
  }
  return out;
}

// ---------- 错题本 ----------
export function addWrong(c: Course, qs: Question[], recs: AnswerRecord[], source: string): Course {
  const wrong = [...c.wrong];
  for (const r of recs) {
    if (r.correct) continue;
    const q = qs.find((x) => x.id === r.questionId);
    if (!q || q.flagged || wrong.some((w) => w.question.stem === q.stem)) continue;
    wrong.unshift({ question: q, given: r.given, addedAt: Date.now(), source, reviewed: 0 });
  }
  return { ...c, wrong: wrong.slice(0, 500) };
}

/** 追加作答行为日志。只记录事实，不参与掌握度计算；老课程没有 log 字段也能正常追加 */
export function appendLog(c: Course, source: string, qs: Question[], recs: AnswerRecord[], now = Date.now()): Course {
  const byId = new Map(qs.map((q) => [q.id, q]));
  const add: LogEntry[] = [];
  for (const r of recs) {
    const q = byId.get(r.questionId);
    if (!q) continue;
    add.push({
      at: now,
      source,
      pointId: q.pointId,
      qid: q.id,
      type: q.type,
      correct: !!r.correct,
      gained: r.gained,
      ungraded: !!r.ungraded,
      flagged: !!q.flagged,
    });
  }
  if (!add.length) return c;
  return { ...c, log: [...(c.log || []), ...add].slice(-5000) };
}

export function chapterStats(points: KnowledgePoint[]) {
  const map = new Map<string, KnowledgePoint[]>();
  for (const p of points) map.set(p.chapter, [...(map.get(p.chapter) || []), p]);
  // 章节名都带「第 N 章」时按章号排；否则保持原顺序（Array.sort 是稳定排序）
  const CN: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  const no = (s: string) => {
    const m = /^\s*第\s*([0-9]+|[一二三四五六七八九十]+)\s*[章篇部分单元讲]/.exec(s);
    if (!m) return null;
    if (/^\d+$/.test(m[1])) return Number(m[1]);
    const t = m[1];
    if (t.length === 1) return CN[t];
    if (t[0] === '十') return 10 + (CN[t[1]] || 0);
    return (CN[t[0]] || 0) * 10 + (t[1] === '十' ? CN[t[2]] || 0 : 0);
  };
  let entries = Array.from(map);
  if (entries.every(([c]) => no(c) !== null)) entries = entries.sort((x, y) => (no(x[0]) as number) - (no(y[0]) as number));
  return entries.map(([chapter, ps]) => {
    const tested = ps.filter((p) => masteryOf(p) !== null);
    const avg = tested.length ? tested.reduce((s, p) => s + (masteryOf(p) as number), 0) / tested.length : null;
    return { chapter, points: ps, avg };
  });
}

// ---------- 完成任务后自动勾掉计划里对应的项 ----------
export function markPlanDone(c: Course, match: (t: PlanTask) => boolean, firstOnly = false): Course {
  if (!c.plan) return c;
  let hit = false;
  const days = c.plan.days.map((d) => ({
    ...d,
    tasks: d.tasks.map((t) => {
      if (t.done || (firstOnly && hit) || !match(t)) return t;
      hit = true;
      return { ...t, done: true };
    }),
  }));
  return { ...c, plan: { ...c.plan, days } };
}
