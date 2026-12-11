// 探针：验证 BKT 后验数值与 36 个考点是否都能从内置题库出题（不落 genericQ）
import { OUTLINE, mockRespond } from '../src/lib/mock';
import { bktPosterior } from '../src/lib/engine';

const near = (a: number, b: number, eps = 0.02) => Math.abs(a - b) <= eps;
const rows: string[] = [];
let fail = 0;
const chk = (name: string, cond: boolean, detail: string) => {
  if (!cond) fail++;
  rows.push(`${cond ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);
};

// 1) BKT 后验
const a1 = bktPosterior(0.5, 3, 1);
chk('答对难题', near(a1, 0.773, 0.01), `0.5 难度3 答对 → ${a1.toFixed(3)}（期望 0.773，难度3 的 slip=0.15）`);
const a2 = bktPosterior(0.5, 1, 0);
chk('答错易题', a2 < 0.12, `0.5 难度1 答错 → ${a2.toFixed(3)}（应 ≤0.12：难度1 的 slip=0.05，比难度2 的 0.118 更低）`);
const a3 = bktPosterior(0.9, 2, 1);
chk('高分答对不再上冲', a3 < 0.99 && a3 > 0.9, `0.9 难度2 答对 → ${a3.toFixed(3)}`);
const a4 = bktPosterior(0.5, 2, 0.5);
chk('部分得分居中间', a4 > 0.3 && a4 < 0.7, `0.5 难度2 得半分 → ${a4.toFixed(3)}`);
const a5 = bktPosterior(0.5, 2, 0);
const a6 = bktPosterior(0.5, 2, 1);
chk('单调性', a5 < a4 && a4 < a6, `错 <${a5.toFixed(3)}> < 半分 <${a4.toFixed(3)}> < 对 <${a6.toFixed(3)}>`);

// 2) 考点数量
chk('考点总数', OUTLINE.length === 36, `${OUTLINE.length} 条`);

// 3) 每个考点都能命中有题库的精标题（而不是 genericQ 的「示例题」）
let generic = 0;
for (const [, title] of OUTLINE) {
  const user = `- pointId=p1｜第1章｜${title}（摘要）：2 题，题型从 [single,judge,fill]`;
  const raw = mockRespond('questions', [{ role: 'user', content: user } as never]);
  const n = (JSON.parse(raw).questions || []).length as number;
  const hasExample = raw.includes('示例题');
  if (n === 0) { fail++; rows.push(`FAIL  ${title} 出题 0 道`); }
  else if (hasExample) { generic++; rows.push(`WARN  ${title} 落到通用占位题`); }
}
chk('题库覆盖', generic === 0, `未命中题库 ${generic} 个考点`);

// 3.5) 真实卷面比例：默认期末卷 12 个考点、20 道题，逐点请求 1-2 道，检查 0 道占位题
const MIX = [2, 2, 1, 2, 2, 1, 2, 2, 2, 1, 2, 2];
let fakeQ = 0;
let realQ = 0;
MIX.forEach((k, i) => {
  const title = OUTLINE[(i * 3) % OUTLINE.length][1];
  const user = '- pointId=p' + i + '｜第X章｜' + title + '（摘要）：' + k + ' 题，题型从 [single,judge,fill]';
  const raw = mockRespond('questions', [{ role: 'user', content: user } as never]);
  const qs = (JSON.parse(raw).questions || []) as any[];
  qs.forEach((q) => { if (String(q.stem).includes('示例题')) fakeQ++; else realQ++; });
});
const asked = MIX.reduce((a, b) => a + b, 0);
chk('真实卷面无占位题', fakeQ === 0, '请求 ' + asked + ' 道，真题 ' + realQ + ' 道，占位 ' + fakeQ + ' 道');

// 4) 前置索引全部指向存在的条目
let badPre: string[] = [];
OUTLINE.forEach(([c, t, , , , , pre], i) => pre.forEach((x) => { if (x < 0 || x >= OUTLINE.length || x === i) badPre.push(`${i}:${t}→${x}`); }));
chk('前置索引合法', badPre.length === 0, badPre.join(', ') || '全部合法且不自指');

console.log(rows.join('\n'));
console.log(`\n结果：${fail === 0 ? '全部通过' : fail + ' 项失败'}`);