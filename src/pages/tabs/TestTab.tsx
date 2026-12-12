import { useEffect, useRef, useState } from 'react';
import type { TabProps } from '../Course';
import type { AnswerRecord, Course, KnowledgePoint, QType, Question } from '../../lib/types';
import { genQuestions, verifyQuestions } from '../../lib/ai';
import { addWrong, appendLog, applyResults, buildPlan, chapterStats, markPlanDone } from '../../lib/engine';
import PageHint from '../../components/PageHint';
import { getSettings, updateCourse } from '../../lib/store';
import { errMsg, masteryLabel } from '../../lib/util';
import QuizSession from '../../components/QuizSession';

type Mode = 'diagnose' | 'practice' | 'review' | 'bank';

/** 摸底：10 题锚定诊断。优先选「枢纽考点」（被后续考点依赖最多）和高分值考点，尽量覆盖不同章节 */
export function pickDiagnose(points: KnowledgePoint[], limit = 10): KnowledgePoint[] {
  const outDeg = new Map<string, number>();
  for (const p of points) for (const id of p.prereqs || []) outDeg.set(id, (outDeg.get(id) || 0) + 1);
  const score = (p: KnowledgePoint) => (outDeg.get(p.id) || 0) * 3 + (p.weight || 0) + p.importance;
  const ranked = [...points].sort((a, b) => score(b) - score(a));
  const picked: KnowledgePoint[] = [];
  const chs = new Set<string>();
  for (const p of ranked) if (picked.length < limit && !chs.has(p.chapter)) { picked.push(p); chs.add(p.chapter); }
  for (const p of ranked) if (picked.length < limit && !picked.includes(p)) picked.push(p);
  return picked;
}

/** 难度按 3:5:2（基础:中等:拔高）分配 */
const LEVELS: ('basic' | 'exam' | 'hard')[] = ['basic', 'exam', 'exam', 'basic', 'exam', 'hard', 'exam', 'basic', 'exam', 'hard'];

export async function genBatched(points: KnowledgePoint[], perPoint: number, types: QType[], chunks: TabProps['chunks'], purpose: string, style?: Question[], diag = false) {
  const groups: KnowledgePoint[][] = [];
  for (let i = 0; i < points.length; i += 6) groups.push(points.slice(i, i + 6));
  const specOf = (g: KnowledgePoint[], gi: number) => g.map((p, i) => ({ point: p, count: perPoint, types, level: diag ? LEVELS[(gi * 6 + i) % LEVELS.length] : undefined }));
  const res = await Promise.all(groups.map((g, gi) => genQuestions(getSettings(), specOf(g, gi), chunks, purpose, style)));
  // 答案自校验：独立重解对不上的题，按考点重出一次；重出的仍对不上就保留并标「答案存疑」
  let qs = await verifyQuestions(getSettings(), res.flat());
  const bad = qs.filter((q) => q.flagged);
  if (bad.length) {
    try {
      const pts = bad.map((q) => points.find((p) => p.id === q.pointId)).filter((p): p is KnowledgePoint => !!p);
      const redo = (await verifyQuestions(getSettings(), await genQuestions(getSettings(), pts.map((p) => ({ point: p, count: 1, types, level: diag ? ('exam' as const) : undefined })), chunks, purpose + '（替换题：答案必须唯一且无争议，计算题先算准再出）', style))).filter((q) => !q.flagged);
      const used = new Set<string>();
      qs = qs.map((q) => {
        if (!q.flagged) return q;
        const rep = redo.find((x) => x.pointId === q.pointId && !used.has(x.id));
        if (!rep) return q;
        used.add(rep.id);
        return rep;
      });
    } catch { /* 重出失败就保留原题和存疑标记 */ }
  }
  return qs;
}

export default function TestTab({ course, chunks, arg, go }: TabProps) {
  const [mode, setMode] = useState<Mode>('diagnose');
  const [selected, setSelected] = useState<string[]>([]);
  const [perPoint, setPerPoint] = useState(2);
  const [qs, setQs] = useState<Question[] | null>(null);
  const [result, setResult] = useState<{ records: AnswerRecord[]; mode: Mode; skipped?: number } | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const start = async (m: Mode, ids?: string[]) => {
    setErr('');
    setResult(null);
    setMode(m);
    try {
      let pts: KnowledgePoint[];
      if (m === 'diagnose') pts = pickDiagnose(course.points);
      else pts = course.points.filter((p) => (ids || selected).includes(p.id));
      if (!pts.length) return setErr('请先选择考点');
      // 诊断题源优先用校本真题（随堂小测），锚定最准；其余考点再由 AI 出题
      let bankQs: Question[] = [];
      if (m === 'diagnose' && course.styleBank?.length) {
        const ids = new Set(pts.map((p) => p.id));
        bankQs = course.styleBank.filter((q) => ids.has(q.pointId) && q.type !== 'short').slice(0, 4).map((q) => ({ ...q, id: q.id + '_d' + Date.now().toString(36) }));
        const covered = new Set(bankQs.map((q) => q.pointId));
        pts = pts.filter((p) => !covered.has(p.id));
      }
      setBusy(`AI 正在出题（${pts.length} 个考点）…`);
      const types: QType[] = m === 'practice' ? ['single', 'multi', 'judge', 'fill', 'short'] : ['single', 'judge', 'fill'];
      const out = pts.length
        ? await genBatched(pts, m === 'practice' ? perPoint : 1, types, chunks, m === 'diagnose' ? '考前锚定诊断：用一道题判断学生对该考点的掌握程度，难度按要求分层' : m === 'review' ? '间隔复习自测' : '专项练习', course.styleBank, m === 'diagnose')
        : [];
      setQs([...bankQs, ...out]);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  // 进到诊断页、还没诊断过：直接开考，省掉一次点击
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || arg || qs || result || busy) return;
    if (course.diagnosed || !course.points.length) return;
    autoStarted.current = true;
    void start('diagnose');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course.diagnosed, course.points.length, qs, result, busy, arg]);

  // 从计划「去练」进入：直接开始复习自测
  useEffect(() => {
    if (arg?.startsWith('review:') && !qs && !busy) {
      const ids = arg.slice(7).split(',').filter(Boolean);
      if (ids.length) void start('review', ids);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arg]);

  const finish = async (records: AnswerRecord[]) => {
    const questions = qs!;
    // 批改失败的题（ungraded）不参与掌握度与错题本，否则等于凭空扣分
    const graded = records.filter((r) => !r.ungraded);
    await updateCourse(course.id, (c) => {
      let next = { ...c, points: applyResults(c.points, questions, graded, mode === 'diagnose' ? 1 : 0.8) };
      next = addWrong(next, questions, graded, mode === 'diagnose' ? '摸底诊断' : mode === 'review' ? '间隔复习' : mode === 'bank' ? '校本真题' : '专项练习');
      next.masteryAt = Date.now();
      if (mode === 'diagnose') {
        next.diagnosed = true;
        next = markPlanDone(next, (t) => t.kind === 'quiz', true);
        // 诊断完自动按新掌握度排计划（还没开始执行计划时）
        const started = next.plan?.days.some((d) => d.tasks.some((t) => t.done && t.kind !== 'quiz'));
        if (!started) next.plan = buildPlan(next);
      }
      if (mode === 'review') {
        const ids = new Set(questions.map((q) => q.pointId));
        next = markPlanDone(next, (t) => t.kind === 'review' && t.pointIds.some((x) => ids.has(x)), true);
      }
      next = appendLog(next, mode === 'diagnose' ? '摸底诊断' : mode === 'review' ? '间隔复习' : mode === 'bank' ? '校本真题' : '专项练习', questions, records);
      return next;
    });
    setResult({ records: graded, mode, skipped: records.length - graded.length });
    setQs(null);
  };

  if (busy) return <div className="working card"><span className="spinner" />{busy}</div>;

  if (qs)
    return (
      <section className="card">
        <h2>{mode === 'diagnose' ? '摸底诊断' : mode === 'review' ? '间隔复习自测' : mode === 'bank' ? '校本真题练习' : '专项练习'}</h2>
        <QuizSession questions={qs} points={course.points} onDone={finish} doneLabel="完成，看诊断结果" />
      </section>
    );

  if (result) {
    const right = result.records.filter((r) => r.correct).length;
    const n = result.records.length;
    if (!n)
      return (
        <section className="card">
          <h2>没有可判分的题</h2>
          <p className="muted">整组题都批改失败了（可能是网络或模型返回异常）。掌握度没有被改动，可以重新来一次。</p>
          <div className="row">
            <button className="btn primary" onClick={() => setResult(null)}>再测一次</button>
            <button className="btn ghost" onClick={() => go('map')}>查看考点掌握度</button>
          </div>
        </section>
      );
    const score = Math.round((result.records.reduce((s, r) => s + r.gained, 0) / n) * 100);
    return (
      <section className="card">
        <h2>测试结果：{score} 分</h2>
        <p>
          共 {n} 题，答对 {right} 题。答错的题已加入错题本，各考点掌握度已更新。
        </p>
        {!!result.skipped && <div className="alert">另有 {result.skipped} 道题批改失败，未计入分数和掌握度。</div>}
        {result.mode === 'diagnose' && <div className="ok">已根据诊断结果为你排好了复习计划和放弃清单。</div>}
        <div className="row">
          {result.mode === 'diagnose' && <button className="btn primary" onClick={() => go('plan')}>查看我的复习计划 →</button>}
          <button className="btn" onClick={() => go('map')}>查看考点掌握度</button>
          <button className="btn ghost" onClick={() => setResult(null)}>再测一次</button>
        </div>
      </section>
    );
  }

  return (
    <>
    <PageHint id="test">
      <b>第一次来先做「10 题诊断」</b>：它会测出每个考点你掌握了多少，然后自动帮你排复习计划。之后想针对某几个考点刷题，用右边的「专项练习」。
    </PageHint>
    <div className="cols">
      <section className="card">
        <h2>摸底诊断</h2>
        <p className="muted">
          10 道题、3～5 分钟：优先考被后续知识依赖最多的「枢纽考点」和高分值考点，难度按 基础:中等:拔高 = 3:5:2 分层。{course.styleBank?.length ? '会优先使用导入的校本真题。' : ''}结果用 BKT（贝叶斯知识追踪）后验换算成每个考点的掌握度，再据此排复习计划。
        </p>
        {course.diagnosed && <p className="note">你已经做过一次摸底。再做一次会在原有掌握度基础上更新。</p>}
        {err && mode === 'diagnose' && <div className="alert">{err}</div>}
        <button className="btn primary lg" onClick={() => start('diagnose')}>{course.diagnosed ? '再测一次（按最新掌握度更新）' : '开始 10 题诊断'}</button>
      </section>

      {!!course.styleBank?.length && (
        <section className="card">
          <h2>校本真题（{course.styleBank.length} 道）</h2>
          <p className="muted">从课程包导入的老师真题（随堂小测、往年题）。AI 出题时也会模仿它们的风格。</p>
          <button className="btn primary" onClick={() => { setMode('bank'); setResult(null); setQs([...course.styleBank!].sort(() => Math.random() - 0.5).slice(0, 10).map((q) => ({ ...q, id: q.id + '_' + Date.now().toString(36) }))); }}>随机练 10 道</button>
        </section>
      )}

      <section className="card">
        <h2>专项练习</h2>
        <p className="muted">选几个考点集中刷题，题型更丰富（含简答）。</p>
        <div className="pick-list">
          {course.points.map((p) => (
            <label key={p.id} className="check">
              <input type="checkbox" checked={selected.includes(p.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, p.id] : selected.filter((x) => x !== p.id))} />
              <span className="grow">{p.title}</span>
              <span className={'pill ' + masteryLabel(p.mastery).cls}>{masteryLabel(p.mastery).text}</span>
            </label>
          ))}
        </div>
        <div className="row">
          <button className="link small" onClick={() => setSelected(course.points.filter((p) => p.mastery !== null && p.mastery < 0.6).map((p) => p.id))}>选中所有薄弱考点</button>
          <span className="grow" />
          <label className="inline">每个考点</label>
          <select value={perPoint} onChange={(e) => setPerPoint(Number(e.target.value))}>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} 题</option>)}
          </select>
        </div>
        {err && mode !== 'diagnose' && <div className="alert">{err}</div>}
        <button className="btn primary" disabled={!selected.length} onClick={() => start('practice')}>开始练习（{selected.length * perPoint} 题）</button>
      </section>
    </div>
    </>
  );
}
