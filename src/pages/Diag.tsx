// 全量测试：用当前设置里的模型，把每个用到 AI 的环节真实跑一遍，记录耗时、结果和原始输出。
// 不改动任何课程数据：用内置考点库在内存里临时造一门课。
import { useState } from 'react';
import { askQuestion, lastVerifyError, genLesson, genOutline, genPaperComment, genQuestions, genVisual, gradeSubjective, verifyQuestions } from '../lib/ai';
import { gradeAll } from '../lib/grading';
import { buildPlan, gradeObjective, DEFAULT_PAPER } from '../lib/engine';
import { chat, llmTrace, setTracing, type LLMTrace } from '../lib/llm';
import { getSettings } from '../lib/store';
import { findSyllabus, syllabusToPoints } from '../lib/syllabus';
import { parseSpec, toMermaid } from '../lib/diagram';
import type { Course, KnowledgePoint, Question } from '../lib/types';
import { errMsg, todayStr, addDays } from '../lib/util';
import { pickDiagnose, genBatched } from './tabs/TestTab';
import { buildPaper } from './tabs/MockTab';

type Step = { name: string; ok: boolean | null; ms: number; detail: string; issues: string[] };

function checkQuestions(qs: Question[]): string[] {
  const out: string[] = [];
  for (const q of qs) {
    const tag = `[${q.type}] ${q.stem.slice(0, 24)}`;
    if (!q.stem.trim()) out.push(tag + '：题干为空');
    if ((q.type === 'single' || q.type === 'multi') && (!q.options || q.options.length < 3)) out.push(tag + '：选项不足');
    if (q.type === 'single' && !/^[A-H]$/.test(q.answer)) out.push(tag + '：单选答案格式不对 ' + q.answer);
    if (q.type === 'multi' && !/^[A-H]{2,}$/.test(q.answer)) out.push(tag + '：多选答案格式不对 ' + q.answer);
    if (q.type === 'judge' && q.answer !== '对' && q.answer !== '错') out.push(tag + '：判断答案不是对/错 ' + q.answer);
    if (q.options?.some((o) => /^[A-H][.、．:：]\s*/.test(o))) out.push(tag + '：选项带了 A. 前缀');
    if (/\f|\t/.test(q.stem + q.explanation + (q.options || []).join(''))) out.push(tag + '：含控制字符（LaTeX 被转义坏了）');
    if (!q.explanation?.trim()) out.push(tag + '：缺解析');
  }
  return out;
}

async function checkDiagrams(md: string): Promise<string[]> {
  const issues: string[] = [];
  const mermaid = (await import('mermaid')).default;
  const blocks = [...md.matchAll(/```(mermaid|diagram)\s*\n([\s\S]*?)```/g)];
  if (!blocks.length) issues.push('没有图');
  for (const [, kind, code] of blocks) {
    try {
      let mm = code;
      if (kind === 'diagram') {
        const spec = parseSpec(code);
        if (spec.type === 'compare' || spec.type === 'flow' || spec.type === 'steps') continue; // 这三种是 HTML 模板，不走 mermaid（与界面一致）
        const m = toMermaid(spec);
        if (m === null) continue;
        if (!m.trim()) { issues.push(`${spec.type} 图参数不全`); continue; }
        mm = m;
      }
      await mermaid.parse(mm);
    } catch (e) {
      issues.push(`${kind} 图解析失败：${errMsg(e).slice(0, 120)}｜${code.slice(0, 120).replace(/\s+/g, ' ')}`);
    }
  }
  return issues;
}

export default function Diag() {
  const [steps, setSteps] = useState<Step[]>([]);
  const [running, setRunning] = useState(false);
  const [trace, setTrace] = useState<LLMTrace[]>([]);
  const [copied, setCopied] = useState('');

  const run = async () => {
    setRunning(true);
    setSteps([]);
    setTracing(true);
    const s = getSettings();
    const list: Step[] = [];
    const push = (st: Step) => { list.push(st); setSteps([...list]); };
    const step = async (name: string, fn: () => Promise<{ detail: string; issues?: string[] }>) => {
      const t0 = performance.now();
      try {
        const r = await fn();
        push({ name, ok: !(r.issues || []).length, ms: Math.round(performance.now() - t0), detail: r.detail, issues: r.issues || [] });
      } catch (e) {
        push({ name, ok: false, ms: Math.round(performance.now() - t0), detail: '', issues: ['抛出错误：' + errMsg(e)] });
      }
    };

    // 临时课程（不保存）
    const syl = await findSyllabus('计算机学院', '', '数据结构与算法') || await findSyllabus('', '', '数据结构');
    let points: KnowledgePoint[] = syl ? syllabusToPoints(syl) : [];
    const course: Course = {
      id: 'diag', name: syl?.name || '数据结构', description: '期末闭卷，题型有单选、多选、判断、填空和简答。', examDate: addDays(todayStr(), 10),
      dailyMinutes: 120, createdAt: Date.now(), materials: [], points, lessons: {}, papers: [], wrong: [], chat: [], diagnosed: false,
    };

    await step('1 连接与 Key', async () => {
      const out = await chat(s, [{ role: 'user', content: '只回复两个字：收到' }], { task: 'ping', maxTokens: 20 });
      return { detail: `模型 ${s.model}，回复「${out.slice(0, 20)}」` };
    });

    await step('2 AI 梳理考点（操作系统，无资料）', async () => {
      const pts = await genOutline(s, { name: '操作系统', description: '' }, []);
      const issues: string[] = [];
      if (pts.length < 12) issues.push(`考点太少：${pts.length}`);
      const ids = new Set(pts.map((p) => p.id));
      const badPre = pts.flatMap((p) => (p.prereqs || []).filter((x) => !ids.has(x)));
      if (badPre.length) issues.push(`前置依赖指向不存在的考点 ${badPre.length} 个`);
      const w = pts.reduce((a, p) => a + (p.weight || 0), 0);
      if (Math.abs(w - 100) > 15) issues.push(`占分合计 ${w.toFixed(1)}%，偏离 100%`);
      if (pts.some((p) => !p.title || !p.chapter)) issues.push('有考点缺标题或章节');
      if (!points.length) points = course.points = pts;
      return { detail: `${pts.length} 个考点，${new Set(pts.map((p) => p.chapter)).size} 章，占分合计 ${w.toFixed(1)}%`, issues };
    });

    let diagQs: Question[] = [];
    await step('3 摸底诊断出题（10 考点，并发 2 批）', async () => {
      const pts = pickDiagnose(points);
      diagQs = await genBatched(pts, 1, ['single', 'judge', 'fill'], [], '考前锚定诊断：用一道题判断学生对该考点的掌握程度，难度按要求分层', undefined, true);
      const issues = checkQuestions(diagQs);
      if (diagQs.length < 8) issues.unshift(`只出了 ${diagQs.length} 题（应 10 题）`);
      const miss = pts.filter((p) => !diagQs.some((q) => q.pointId === p.id)).length;
      if (miss) issues.push(`${miss} 个考点没出到题`);
      return { detail: `${diagQs.length} 题：` + diagQs.map((q) => q.type).join(','), issues };
    });

    await step('4 客观题判分（用参考答案作答应全对）', async () => {
      const issues: string[] = [];
      let n = 0;
      for (const q of diagQs) {
        const r = gradeObjective(q, q.answer);
        if (r === null) continue;
        n++;
        if (!r.correct) issues.push(`照抄参考答案也判错：[${q.type}] ${q.answer}`);
      }
      return { detail: `本地判了 ${n} 题`, issues };
    });

    await step('5 答案自校验（独立重解）', async () => {
      const checked = await verifyQuestions(s, diagQs);
      const f = checked.filter((q) => q.flagged);
      const issues = f.length > diagQs.length / 3 ? [`存疑比例过高：${f.length}/${diagQs.length}`] : [];
      if (lastVerifyError) issues.push('自校验调用失败（被静默跳过）：' + lastVerifyError.slice(0, 200));
      return { detail: `标记存疑 ${f.length}/${diagQs.length} 题` + (f.length ? '：' + f.map((q) => q.stem.slice(0, 18)).join('｜') : ''), issues };
    });

    let pracQs: Question[] = [];
    await step('6 专项练习出题（5 种题型含简答）', async () => {
      const pts = points.slice(0, 3);
      pracQs = await genBatched(pts, 2, ['single', 'multi', 'judge', 'fill', 'short'], [], '专项练习');
      const issues = checkQuestions(pracQs);
      if (pracQs.length < 5) issues.unshift(`只出了 ${pracQs.length} 题（应 6 题）`);
      return { detail: `${pracQs.length} 题：` + pracQs.map((q) => q.type).join(','), issues };
    });

    await step('7 主观题批改（空答应 0 分，照抄答案应高分）', async () => {
      const subj = pracQs.filter((q) => q.type === 'short' || q.type === 'fill').slice(0, 3);
      if (!subj.length) return { detail: '没有主观题可批', issues: ['专项练习没出主观题'] };
      const items = subj.flatMap((q) => [{ q, given: q.answer }, { q, given: '' }, { q, given: '不知道' }]);
      const res = await gradeSubjective(s, items);
      const issues: string[] = [];
      res.forEach((r, i) => {
        const kind = i % 3;
        if (kind === 0 && r.gained < 0.7) issues.push(`照抄参考答案只给 ${r.gained}`);
        if (kind === 1 && r.gained > 0) issues.push(`空答给了 ${r.gained}`);
        if (kind === 2 && r.gained > 0.3) issues.push(`答「不知道」给了 ${r.gained}`);
      });
      return { detail: res.map((r) => r.gained.toFixed(2)).join(' / '), issues };
    });

    await step('8 复习计划（本地算法）', async () => {
      const c = { ...course, points: course.points.map((p, i) => ({ ...p, mastery: i % 3 === 0 ? 0.2 : i % 3 === 1 ? 0.5 : null })), diagnosed: true };
      const plan = buildPlan(c);
      const tasks = plan.days.flatMap((d) => d.tasks);
      const issues = !tasks.length ? ['计划为空'] : [];
      return { detail: `${plan.days.length} 天，${tasks.length} 个任务`, issues };
    });

    await step('9 讲义（含图解）', async () => {
      const p = points.find((x) => x.importance === 3) || points[0];
      const md = await genLesson(s, course, p, []);
      const issues: string[] = [];
      for (const h of ['一句话', '核心内容', '图解', '典型例题', '易错点', '考前速记']) if (!md.includes(h)) issues.push('缺小节：' + h);
      if (md.length < 600) issues.push(`讲义太短：${md.length} 字`);
      issues.push(...(await checkDiagrams(md)));
      return { detail: `「${p.title}」${md.length} 字`, issues };
    });

    await step('10 图解（Dijkstra 自动选图）', async () => {
      const md = await genVisual(s, course, '最短路径 Dijkstra 算法', '自动选择最合适的图', []);
      return { detail: `${md.length} 字`, issues: await checkDiagrams(md) };
    });

    await step('11 图解（二叉树的遍历）', async () => {
      const md = await genVisual(s, course, '二叉树的先序、中序、后序遍历', '自动选择最合适的图', []);
      return { detail: `${md.length} 字`, issues: await checkDiagrams(md) };
    });

    await step('12 问 AI', async () => {
      const out = await askQuestion(s, course, [], '时间复杂度 O(nlogn) 是什么意思？用大白话讲', [], '考点「时间复杂度分析」');
      const text = out.answer;
      const di = /```(mermaid|diagram)/.test(text) ? await checkDiagrams(text) : [];
      if (text.length < 50) di.push('回答太短');
      return { detail: text.slice(0, 60).replace(/\s+/g, ' ') + '…', issues: di };
    });

    let paperQs: Question[] = [];
    await step('13 模拟卷出卷（5 种题型，含自校验和重出）', async () => {
      const cfg = { ...DEFAULT_PAPER, counts: { single: 4, multi: 2, judge: 2, fill: 2, short: 2 } };
      const paper = await buildPaper(points, cfg, [], course.name, 1);
      paperQs = paper.questions;
      const issues = checkQuestions(paperQs);
      const want = 12;
      if (paperQs.length < want - 2) issues.unshift(`只出了 ${paperQs.length}/${want} 题`);
      return { detail: `${paperQs.length} 题，存疑 ${paperQs.filter((q) => q.flagged).length}`, issues };
    });

    await step('14 模拟卷交卷批改（一半照抄答案、一半空着）', async () => {
      const ans: Record<string, string> = {};
      paperQs.forEach((q, i) => { if (i % 2 === 0) ans[q.id] = q.answer; });
      const { records, warning } = await gradeAll(s, paperQs, ans);
      const issues: string[] = warning ? [warning] : [];
      records.forEach((r) => {
        const i = paperQs.findIndex((q) => q.id === r.questionId);
        if (i % 2 === 0 && r.gained < 0.7) issues.push(`照抄答案得分低：[${paperQs[i].type}] ${r.gained}`);
        if (i % 2 === 1 && r.gained > 0) issues.push(`空答得分：[${paperQs[i].type}] ${r.gained}`);
      });
      return { detail: `${records.length} 条记录`, issues };
    });

    await step('15 卷面点评', async () => {
      const out = await genPaperComment(s, course, '总分 52/100；单选 8/8，多选 3/6，判断 4/4，填空 3/6，简答 8/20。薄弱：图的遍历、快速排序。');
      return { detail: out.slice(0, 60).replace(/\s+/g, ' ') + '…', issues: out.length < 40 ? ['点评太短'] : [] };
    });

    setTrace([...llmTrace]);
    setTracing(false);
    setRunning(false);
  };

  const report = () =>
    JSON.stringify(
      {
        at: new Date().toISOString(),
        model: getSettings().provider + ' / ' + getSettings().model,
        steps,
        trace: trace.map((t) => ({ ...t, out: t.out && t.out.length > 3000 ? t.out.slice(0, 3000) + '…(截断)' : t.out })),
      },
      null,
      1
    );

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      // 剪贴板 API 被拒时退回老办法
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      setCopied(ok ? what : '复制失败');
    }
  };

  const okN = steps.filter((x) => x.ok).length;
  return (
    <div className="page narrow">
      <h1>全量测试</h1>
      <p className="muted small">用设置里的模型把出题、批改、讲义、图解、模拟卷等每个环节真实跑一遍（约 5～8 分钟，会消耗一些额度）。不会改动你的课程。</p>
      <div className="row">
        <button className="btn primary" onClick={run} disabled={running}>{running ? `测试中…（已完成 ${steps.length}/15）` : '开始全量测试'}</button>
        <button className="btn" onClick={() => copy(report(), '完整报告')} disabled={!steps.length || running}>复制完整报告</button>
        <button className="btn ghost" onClick={() => copy(steps.map((x) => `${x.ok ? '✓' : '✗'} ${x.name}（${(x.ms / 1000).toFixed(1)}s）${x.detail}${x.issues.length ? '\n   - ' + x.issues.join('\n   - ') : ''}`).join('\n'), '摘要')} disabled={!steps.length || running}>复制摘要</button>
        {copied && <span className="muted small">已复制{copied}</span>}
      </div>
      {steps.length > 0 && <p><b>{okN}/{steps.length}</b> 项通过</p>}
      <div className="diag-list">
        {steps.map((x) => (
          <div key={x.name} className={'diag-item ' + (x.ok ? 'pass' : 'fail')}>
            <div className="row between">
              <b>{x.ok ? '✓' : '✗'} {x.name}</b>
              <span className="muted small">{(x.ms / 1000).toFixed(1)} 秒</span>
            </div>
            <div className="small">{x.detail}</div>
            {x.issues.length > 0 && <ul className="small">{x.issues.map((i, k) => <li key={k}>{i}</li>)}</ul>}
          </div>
        ))}
      </div>
    </div>
  );
}
