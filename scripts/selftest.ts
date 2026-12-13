// 探针：验证 BKT 后验数值与 36 个考点是否都能从内置题库出题（不落 genericQ）
import { OUTLINE, mockRespond } from '../src/lib/mock';
import { bktPosterior } from '../src/lib/engine';
import { groupOfChapter, lessonFor, visualFor } from '../src/lib/mockContent';
import { toMermaid, compareHtml, flowHtml, parseSpec, stepsHtml } from '../src/lib/diagram';
import { specLines } from '../src/lib/specLine';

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
  // 直接用 ai 侧的真实拼法，避免自检与实现各写一份格式（曾因此漏掉一次出题全空）
  const user = specLines([{ point: { id: 'p1', chapter: '第1章', title, summary: '摘要' } as never, count: 2, types: ['single', 'judge', 'fill'] }]);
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
  const user = specLines([{ point: { id: 'p' + i, chapter: '第X章', title, summary: '摘要' } as never, count: k, types: ['single', 'judge', 'fill'] }]);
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

// 5) 演示讲义按章节分组：四套必须互不相同，且六小节齐全
const groups = ['第1章 绪论', '第3章 栈和队列', '第5章 树和二叉树', '第7章 查找'].map(groupOfChapter);
chk('讲义分组', groups.join('/') === 'basic/linear/tree/search', groups.join('/'));
const l1 = lessonFor('第1章 绪论', '时间复杂度');
const l2 = lessonFor('第3章 栈和队列', '循环队列');
const l3 = lessonFor('第5章 树和二叉树', '二叉树的遍历');
const l4 = lessonFor('第7章 查找', '散列表');
const uniqLesson = new Set([l1, l2, l3, l4]);
chk('四套讲义互不相同', uniqLesson.size === 4, '不同讲义 ' + uniqLesson.size + ' 套');
const secs = ['一句话抓住它', '核心内容', '图解', '典型例题', '易错点', '考前速记'];
const badSec = [l1, l2, l3, l4].filter((x) => !secs.every((s) => x.includes(s))).length;
chk('讲义六小节齐全', badSec === 0, badSec ? badSec + ' 套缺小节' : '四套都含 ' + secs.length + ' 个小节');
chk('讲义带入考点名', l2.includes('循环队列') && l3.includes('二叉树的遍历'), l2.includes('循环队列') ? '标题已替换' : '标题未替换');

// 6) 图解按主题分流，且每个 diagram 块都是合法 JSON
const vs = [
  visualFor('Dijkstra 最短路径怎么算'),
  visualFor('散列表冲突怎么处理'),
  visualFor('快速排序的划分过程'),
  visualFor('栈和队列有什么区别'),
  visualFor('二叉树先序遍历'),
  visualFor('时间复杂度怎么算'),
];
chk('图解主题分流', new Set(vs).size === 6, '六个主题 → ' + new Set(vs).size + ' 种输出');
const fallback = visualFor('完全无关的话题');
chk('图解兜底卡', fallback.includes('演示模式只内置了这几个图解主题'), fallback.length + ' 字的兜底说明');
const badJson: string[] = [];
let blocks = 0;
for (const txt of [...vs, fallback, l1, l2, l3, l4]) {
  const re = /```diagram\n([\s\S]*?)\n```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(txt))) {
    blocks += 1;
    try { JSON.parse(m[1]); } catch { badJson.push(m[1].slice(0, 40)); }
  }
}
chk('图解 JSON 可解析', badJson.length === 0, badJson.length ? badJson.join(' | ') : blocks + ' 个图解块全部合法');
// 光是 JSON 合法不够：字段名写错时 toMermaid 会返回 null，界面上就是一片空白
const badRender: string[] = [];
for (const txt of [...vs, fallback, l1, l2, l3, l4]) {
  const re = /```diagram\n([\s\S]*?)\n```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(txt))) {
    try {
      const spec = parseSpec(m[1]);
      const out =
        spec.type === 'compare' ? compareHtml(spec) : spec.type === 'steps' ? stepsHtml(spec) : spec.type === 'flow' ? flowHtml(spec) : toMermaid(spec);
      if (!out) badRender.push(spec.type + ' 渲染为空');
    } catch (e) {
      badRender.push(String(e).slice(0, 40));
    }
  }
}
chk('图解可渲染', badRender.length === 0, badRender.length ? badRender.join(' | ') : blocks + ' 个图解块都能出图');
// 讲义的图不能全组共用：36 个考点各生成一次，取「## 图解」后第一张图，要求两两不同
{
  const seen = new Map<string, string>();
  const dup: string[] = [];
  for (const row of OUTLINE) {
    const txt = lessonFor(String(row[0]), String(row[1]), String(row[2]));
    const mm = txt.match(/## 图解\n```diagram\n([\s\S]*?)\n```/);
    const key = mm ? mm[1] : '(无图解)';
    if (seen.has(key)) dup.push(`${row[1]} 与 ${seen.get(key)} 相同`);
    else seen.set(key, String(row[1]));
  }
  chk('讲义图解随考点变', dup.length === 0, dup.length ? dup.slice(0, 2).join(' | ') : `${seen.size} 个考点各有各的图`);
}

// flow 图走 HTML 卡片：Mermaid 会把 6 个长中文节点缩到七成并裁字，这里断言每个节点文本都完整出现
{
  const samples: string[] = [];
  for (const row of OUTLINE) samples.push(lessonFor(String(row[0]), String(row[1]), String(row[2])));
  samples.push(l1, l2, l3, l4);
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  let checked = 0;
  const bad: string[] = [];
  for (const txt of samples) {
    const re = /```diagram\n([\s\S]*?)\n```/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(txt))) {
      const spec = parseSpec(m[1]);
      if (spec.type !== 'flow') continue;
      const html = flowHtml(spec);
      checked += 1;
      if (!html.startsWith('<ol class="dflow">')) bad.push('结构不是卡片列表');
      for (const n of spec.nodes || []) {
        const label = String(n.label ?? '');
        if (label && !html.includes(esc(label))) bad.push(label.slice(0, 14) + ' 漏字');
      }
    }
  }
  chk('flow 图不漏字', bad.length === 0 && checked > 0, bad.length ? bad.slice(0, 3).join(' | ') : checked + ' 张流程图节点文字全部输出');
}

// 演示判分：按参考答案的要点重合度
{
  const g = (ref: string, ans: string) =>
    JSON.parse(mockRespond('grade', [{ role: 'user', content: `#0\n题目：x\n参考答案：${ref}\n学生作答：${ans || '（空）'}` } as never])).results[0].score as number;
  const ref = '根为 A；左子树根 B，左 D 右 E；右子树根 C，左孩子 F。后序序列：DEBFCA。';
  const s = { empty: g(ref, ''), exact: g('30', '30'), result: g(ref, 'DEBFCA'), off: g('栈是后进先出的线性表，队列是先进先出的线性表', '我不会') };
  chk('演示判分', s.empty === 0 && s.exact === 1 && s.result >= 0.6 && s.off < 0.2, `空答 ${s.empty} / 全对 ${s.exact} / 只写结果 ${s.result} / 答非所问 ${s.off}`);
}

console.log(rows.join('\n'));
console.log(`\n结果：${fail === 0 ? '全部通过' : fail + ' 项失败'}`);