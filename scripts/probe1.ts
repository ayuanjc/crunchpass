
import { learnMinutes, applyResults, buildPlan, priority, courseStats } from '../src/lib/engine';
import { masteryLabel } from '../src/lib/util';

const P = (o: any): any => ({ id: 'p1', chapter: 'c', title: 't', summary: '', importance: 2, difficulty: 2, weight: 10, prereqs: [], mastery: null, attempts: 0, ...o });

console.log('--- 1) difficulty 缺失时 learnMinutes ---');
const noDiff: any = P({});
delete noDiff.difficulty;
const lm = learnMinutes(noDiff);
console.log('learnMinutes =', lm, '| >0?', lm > 0);

console.log('--- 2) 该考点判分后写回掌握度 ---');
const q: any = { id: 'q1', pointId: 'p1', type: 'judge', stem: 's', answer: '对', explanation: '', difficulty: 2 };
const after = applyResults([noDiff], [q], [{ questionId: 'q1', given: '对', correct: true, gained: 1 }]);
console.log('mastery after =', after[0].mastery, '| isNaN =', Number.isNaN(after[0].mastery as number), '| JSON =', JSON.stringify(after[0].mastery));

console.log('--- 3) mastery 缺失时的 UI 语义 ---');
console.log('masteryLabel(undefined) =', JSON.stringify((masteryLabel as any)(undefined)));
console.log('masteryLabel(null)      =', JSON.stringify(masteryLabel(null)));
const legacy: any = P({});
delete legacy.mastery;
const st = courseStats({ points: [legacy], examDate: '2099-01-01' } as any);
console.log('tested =', st.tested, '(正确应为 0) | readiness =', st.readiness, '| mastered =', st.mastered);

console.log('--- 4) 全局 TARGET 泄漏（高分档课程 buildPlan 之后） ---');
const high: any = { id: 'c1', name: 'x', description: '', examDate: '2099-01-10', dailyMinutes: 120, weekendMinutes: 180, createdAt: 0,
  materials: [], lessons: {}, papers: [], wrong: [], chat: [], diagnosed: true, goal: 'high',
  points: [P({ id: 'a', weight: 20, mastery: 0.3 }), P({ id: 'b', weight: 20, mastery: 0.3 })] };
const plan = buildPlan(high, '2099-01-01');
console.log('plan.coverPct =', plan.coverPct, '| abandon =', plan.abandon.length);
console.log('priority(a) 默认档 =', priority(high.points[0]).toFixed(4), '| @0.88 =', priority(high.points[0], 0.88).toFixed(4));
console.log('learnMinutes(a) 默认档 =', learnMinutes(high.points[0]), '| @0.88 =', learnMinutes(high.points[0], 0.88));
const p88 = buildPlan(high, '2099-01-01');
const planMinutes = p88.days.flatMap((d: any) => d.tasks.filter((t: any) => t.kind === 'learn')).reduce((s: number, t: any) => s + t.minutes, 0);
console.log('计划里学习分钟合计 =', planMinutes, '| 用默认档算出的 needMin 一致性看 needMin =', p88.needMin);
