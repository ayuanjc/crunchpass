import { useEffect, useMemo, useRef, useState } from 'react';
import type { TabProps } from '../Course';
import type { Course, KnowledgePoint, MockPaper, QType, Question } from '../../lib/types';
import { genPaperComment, genQuestions, verifyQuestions } from '../../lib/ai';
import { demoPaper } from '../../lib/mock';
import { DEFAULT_PAPER, addWrong, appendLog, applyResults, markPlanDone, pickPoints, type PaperConfig } from '../../lib/engine';
import PageHint from '../../components/PageHint';
import { gradeAll } from '../../lib/grading';
import { getSettings, updateCourse } from '../../lib/store';
import { QTYPE_NAME, errMsg, uid } from '../../lib/util';
import QuestionView from '../../components/QuestionView';
import Markdown from '../../components/Markdown';

const ORDER: QType[] = ['single', 'multi', 'judge', 'fill', 'short'];
const CN = ['一', '二', '三', '四', '五'];

export async function buildPaper(points: KnowledgePoint[], cfg: PaperConfig, chunks: TabProps['chunks'], courseName: string, n: number, style?: Question[]): Promise<MockPaper> {
  // 演示模式：用内置精编题 pool 出卷（题量/分值/考点对齐，五段齐全）；配置超出内置题量时回退到普通流程
  if (getSettings().provider === 'demo') {
    const fixed = demoPaper(points, cfg, courseName, n);
    if (fixed) return fixed;
  }
  const sections = await Promise.all(
    ORDER.filter((t) => cfg.counts[t] > 0).map(async (t) => {
      const picks = pickPoints(points, cfg.counts[t], cfg.focus);
      const counts = new Map<string, { point: KnowledgePoint; count: number }>();
      for (const p of picks) counts.set(p.id, { point: p, count: (counts.get(p.id)?.count || 0) + 1 });
      const qs = await genQuestions(
        getSettings(),
        Array.from(counts.values()).map((x) => ({ ...x, types: [t], level: 'exam' as const })),
        chunks,
        `期末模拟卷的「${QTYPE_NAME[t]}」部分，难度与真实期末考试一致，${t === 'short' ? '包含计算/分析/算法设计类大题，' : ''}题目之间不要重复`,
        style
      );
      // 答案自校验：独立盲解 + 选项真值互斥；不通过的题重出一次，仍不通过则保留并标「答案存疑」
      let checked = await verifyQuestions(getSettings(), qs);
      const bad = checked.filter((q) => q.flagged);
      if (bad.length) {
        try {
          const redo = await genQuestions(
            getSettings(),
            bad.map((q) => ({ point: points.find((p) => p.id === q.pointId) || points[0], count: 1, types: [t], level: 'exam' as const })),
            chunks,
            `期末模拟卷「${QTYPE_NAME[t]}」的替换题：答案必须唯一且无争议`,
            style
          );
          const redoChecked = (await verifyQuestions(getSettings(), redo)).filter((q) => !q.flagged);
          const keep = checked.filter((q) => !q.flagged);
          // 能换几道换几道：替换题可能比坏题少（甚至 0 道），换不掉的继续保留并标「答案存疑」
          const replaced = Math.min(bad.length, redoChecked.length);
          checked = [...keep, ...redoChecked.slice(0, replaced), ...bad.slice(replaced)];
        } catch { /* 重出失败就保留原题和存疑标记 */ }
      }
      return checked.filter((q) => q.type === t || (t === 'multi' && q.type === 'single')).slice(0, cfg.counts[t]).map((q) => ({ ...q, score: cfg.scores[t] }));
    })
  );
  return {
    id: uid('paper_'),
    title: `${courseName} 模拟卷（${n}）`,
    createdAt: Date.now(),
    durationMin: cfg.durationMin,
    questions: sections.flat(),
  };
}

function Config({ onGo }: { onGo: (c: PaperConfig) => void }) {
  const [cfg, setCfg] = useState<PaperConfig>(DEFAULT_PAPER);
  const total = ORDER.reduce((s, t) => s + cfg.counts[t] * cfg.scores[t], 0);
  const set = (k: 'counts' | 'scores', t: QType, v: number) => setCfg({ ...cfg, [k]: { ...cfg[k], [t]: Math.max(0, v) } });
  return (
    <section className="card">
      <h2>生成一套模拟卷</h2>
      <div className="preset-grid">
        <button className="preset" onClick={() => onGo({ ...DEFAULT_PAPER, durationMin: 15, counts: { single: 8, multi: 0, judge: 4, fill: 2, short: 0 } })}>
          <b>考前速刷</b>
          <small>15 分钟 · 14 题 · 只挑必考点，睡前 20 分钟能做完</small>
          <em>现在开始出卷 →</em>
        </button>
        <button className="preset" onClick={() => onGo(DEFAULT_PAPER)}>
          <b>完整期末卷</b>
          <small>按考试比例覆盖全章 · 五种题型 · 与真实卷结构一致</small>
          <em>现在开始出卷 →</em>
        </button>
      </div>
      <p className="muted small">点上面任意一张卡片直接出卷，大约 1 分钟。要改题型和分值，展开下面。</p>
      <details className="adv">
      <summary>自定义题型与分值</summary>
      <table className="cfg">
        <thead>
          <tr><th>题型</th><th>题数</th><th>每题分值</th><th>小计</th></tr>
        </thead>
        <tbody>
          {ORDER.map((t) => (
            <tr key={t}>
              <td>{QTYPE_NAME[t]}</td>
              <td><input type="number" min={0} max={30} value={cfg.counts[t]} onChange={(e) => set('counts', t, Number(e.target.value))} /></td>
              <td><input type="number" min={0} max={30} value={cfg.scores[t]} onChange={(e) => set('scores', t, Number(e.target.value))} /></td>
              <td>{cfg.counts[t] * cfg.scores[t]}</td>
            </tr>
          ))}
          <tr><td colSpan={3}><b>总分</b></td><td><b>{total}</b></td></tr>
        </tbody>
      </table>
      <div className="row two">
        <div>
          <label>考试时长（分钟）</label>
          <input type="number" min={10} max={240} value={cfg.durationMin} onChange={(e) => setCfg({ ...cfg, durationMin: Number(e.target.value) })} />
        </div>
        <div>
          <label>出题侧重</label>
          <select value={cfg.focus} onChange={(e) => setCfg({ ...cfg, focus: e.target.value as PaperConfig['focus'] })}>
            <option value="balanced">按考试比例（覆盖全面）</option>
            <option value="core">只考必考点</option>
            <option value="weak">专攻我的薄弱点</option>
          </select>
        </div>
      </div>
      <div className="row end">
        <button className="btn sm ghost" onClick={() => setCfg(DEFAULT_PAPER)}>恢复默认期末卷</button>
        <button className="btn primary" onClick={() => onGo(cfg)}>按这个配置生成</button>
      </div>
      </details>
    </section>
  );
}

function Timer({ minutes, startedAt }: { minutes: number; startedAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, minutes * 60 - Math.floor((now - startedAt) / 1000));
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return <span className={'timer ' + (left < 300 ? 'urgent' : '')}>{left ? `剩余 ${mm}:${ss}` : '时间到'}</span>;
}

function PaperView({ paper, course, go }: { paper: MockPaper; course: TabProps['course']; go: TabProps['go'] }) {
  const [answers, setAnswers] = useState<Record<string, string>>(paper.answers || {});
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const started = useRef(Date.now());
  const title = (id: string) => course.points.find((p) => p.id === id)?.title;
  const result = paper.result;

  // 每 15 秒自动保存草稿
  const ansRef = useRef(answers);
  ansRef.current = answers;
  useEffect(() => {
    if (result) return;
    let last = JSON.stringify(answers);
    const t = setInterval(() => {
      const now = JSON.stringify(ansRef.current);
      if (now === last) return; // 没动过就不写盘，避免每 15 秒无谓落盘
      last = now;
      updateCourse(course.id, (c) => ({ ...c, papers: c.papers.map((p) => (p.id === paper.id ? { ...p, answers: ansRef.current } : p)) })).catch((e) =>
        console.warn('[paper] 草稿保存失败', e)
      );
    }, 15000);
    return () => clearInterval(t);
  }, [course.id, paper.id, result]);

  const submit = async () => {
    const empty = paper.questions.filter((q) => !(answers[q.id] || '').trim()).length;
    if (empty && !confirm(`还有 ${empty} 题没答，确定交卷吗？`)) return;
    setBusy('正在批改（主观题由 AI 按要点给分）…');
    setErr('');
    try {
      const { records, warning } = await gradeAll(getSettings(), paper.questions, answers);
      // 批改失败的题（ungraded）既不计分、也不进掌握度、也不进错题本
      const graded = records.filter((r) => !r.ungraded);
      const failed = records.length - graded.length;
      // 「答案存疑」的题照常算卷面分，但不写掌握度、不进错题本（与题目上的提示一致）
      const trusted = graded.filter((r) => !paper.questions.find((q) => q.id === r.questionId)?.flagged);
      if (warning || failed) setErr([warning, failed ? `有 ${failed} 道题批改失败，已跳过不计分（满分仍按整卷计算）。` : ''].filter(Boolean).join(' '));
      const full = paper.questions.reduce((s, q) => s + (q.score || 0), 0);
      const total = Math.round(graded.reduce((s, r) => s + r.gained * (paper.questions.find((q) => q.id === r.questionId)?.score || 0), 0) * 10) / 10;
      // 各考点得分率，用于点评
      const per = new Map<string, number[]>();
      for (const r of graded) {
        const q = paper.questions.find((x) => x.id === r.questionId)!;
        per.set(q.pointId, [...(per.get(q.pointId) || []), r.gained]);
      }
      const summary = Array.from(per, ([pid, g]) => `${title(pid) || pid}：${Math.round((g.reduce((a, b) => a + b, 0) / g.length) * 100)}%`).join('\n');
      let comment = '';
      setBusy('AI 正在写点评…');
      try {
        comment = await genPaperComment(getSettings(), course, `总分 ${total}/${full}\n${summary}`);
      } catch { /* 点评失败不影响成绩 */ }
      await updateCourse(course.id, (c) => {
        let next: Course = { ...c, points: applyResults(c.points, paper.questions, trusted, 0.8), masteryAt: Date.now() };
        next = appendLog(next, `模拟卷·${paper.title}`, paper.questions, records);
        next = markPlanDone(next, (t) => t.kind === 'mock', true);
        next = addWrong(next, paper.questions, trusted, paper.title);
        next.papers = next.papers.map((p) => (p.id === paper.id ? { ...p, answers, result: { total, full, records, finishedAt: Date.now(), comment } } : p));
        return next;
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  const grouped = useMemo(() => ORDER.map((t) => ({ t, qs: paper.questions.filter((q) => q.type === t) })).filter((g) => g.qs.length), [paper]);
  let idx = 0;

  return (
    <div className="paper">
      <div className="paper-bar no-print">
        <button className="link" onClick={() => go('mock')}>← 返回</button>
        <b className="grow">{paper.title}</b>
        {!result && <Timer minutes={paper.durationMin} startedAt={started.current} />}
        <button className="btn sm ghost" onClick={() => window.print()}>打印 / 存为 PDF</button>
        {!result && <button className="btn sm primary" onClick={submit} disabled={!!busy}>交卷</button>}
      </div>
      {busy && <div className="working card"><span className="spinner" />{busy}</div>}
      {err && <div className="alert">{err}</div>}

      {result && (
        <section className="card score-card">
          <div className="score-big">
            <b>{result.total}</b>
            <span>/ {result.full}</span>
          </div>
          <div className="grow">
            {result.comment ? <Markdown text={result.comment} /> : <p className="muted">错题已加入错题本，考点掌握度已更新。</p>}
            <div className="row">
              <button className="btn primary" onClick={() => go('plan')}>按新成绩调整计划</button>
              <button className="btn" onClick={() => go('wrong')}>去订正错题</button>
            </div>
          </div>
        </section>
      )}

      <section className="card paper-body">
        <h2 className="paper-title">{paper.title}</h2>
        <p className="muted center">
          考试时长 {paper.durationMin} 分钟 · 满分 {paper.questions.reduce((s, q) => s + (q.score || 0), 0)} 分
        </p>
        {grouped.map((g, gi) => (
          <div key={g.t}>
            <h3>
              {CN[gi]}、{QTYPE_NAME[g.t]}（共 {g.qs.length} 题，每题 {g.qs[0].score} 分）
            </h3>
            {g.qs.map((q: Question) => {
              const i = idx++;
              return (
                <QuestionView
                  key={q.id}
                  q={q}
                  index={i}
                  value={answers[q.id] || ''}
                  onChange={result ? undefined : (v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
                  record={result?.records.find((r) => r.questionId === q.id)}
                  pointTitle={result ? title(q.pointId) : undefined}
                  onReport={
                    result
                      ? () =>
                          updateCourse(course.id, (c) => ({
                            ...c,
                            wrong: c.wrong.filter((w) => w.question.id !== q.id),
                            papers: c.papers.map((p) => (p.id === paper.id ? { ...p, questions: p.questions.map((x) => (x.id === q.id ? { ...x, flagged: true } : x)) } : p)),
                          }))
                      : undefined
                  }
                />
              );
            })}
          </div>
        ))}
        {!result && (
          <div className="row end no-print">
            <button className="btn primary lg" onClick={submit} disabled={!!busy}>交卷并批改</button>
          </div>
        )}
      </section>
    </div>
  );
}

export default function MockTab({ course, chunks, arg, go }: TabProps) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const paper = course.papers.find((p) => p.id === arg);
  if (paper) return <PaperView key={paper.id} paper={paper} course={course} go={go} />;

  const create = async (cfg: PaperConfig) => {
    setBusy(true);
    setErr('');
    try {
      const p = await buildPaper(course.points, cfg, chunks, course.name, course.papers.length + 1, course.styleBank);
      if (!p.questions.length) throw new Error('没有生成出题目，请重试');
      await updateCourse(course.id, (c) => ({ ...c, papers: [p, ...c.papers] }));
      go('mock', p.id);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHint id="mock">
        按你们老师卷子的题型和分值配好，生成一整套卷子，限时作答、交卷自动批改和点评。每道题都经过 AI 独立重解校验，对不上的会标「答案存疑」。建议考前 2 天做一套。
      </PageHint>
      {busy ? <div className="working card"><span className="spinner" />AI 正在组卷：各题型并行出题，并独立重解一遍校验答案，大约需要 1～2 分钟…</div> : <Config onGo={create} />}
      {err && <div className="alert">{err}</div>}
      {!!course.papers.length && (
        <section className="card">
          <h2>我的模拟卷</h2>
          <ul className="plain papers">
            {course.papers.map((p) => (
              <li key={p.id}>
                <button className="link strong" onClick={() => go('mock', p.id)}>{p.title}</button>
                <span className="muted small">{new Date(p.createdAt).toLocaleString()} · {p.questions.length} 题</span>
                <span className="grow" />
                {p.result ? <b>{p.result.total} / {p.result.full}</b> : <span className="pill m-mid">未完成</span>}
                <button className="link danger small" onClick={() => confirm('删除这套卷子？') && updateCourse(course.id, (c) => ({ ...c, papers: c.papers.filter((x) => x.id !== p.id) }))}>删除</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
