import { useEffect, useRef, useState } from 'react';
import type { TabProps } from '../Course';
import type { AnswerRecord, Course, Note, Question } from '../../lib/types';
import { genLesson, genQuestions } from '../../lib/ai';
import { addWrong, appendLog, applyResults, chapterStats, markPlanDone, nextToLearn } from '../../lib/engine';
import { setContext } from '../../lib/ui';
import PageHint from '../../components/PageHint';
import { getSettings, updateCourse } from '../../lib/store';
import { errMsg, masteryLabel } from '../../lib/util';
import Markdown from '../../components/Markdown';
import QuizSession from '../../components/QuizSession';
import { agentReady, callAgent } from '../../lib/agent';
import { remeReady, remeRemember } from '../../lib/reme';
import { resolveVideos, type VideoSource } from '../../lib/video';

/** 讲义结构版本：图解排版改成横向、步骤改卡片后升到 2，旧缓存自动重生成 */
const LESSON_VER = 2;

export default function LearnTab({ course, chunks, arg, go }: TabProps) {
  const fallback = nextToLearn(course.points, course.plan) || course.points[0];
  const point = course.points.find((p) => p.id === arg) || fallback;
  const cached = point ? course.lessons[point.id] : undefined;
  const lesson = cached && (cached.ver ?? 1) >= LESSON_VER ? cached : undefined;
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [checks, setChecks] = useState<Question[] | null>(null);
  const [outcome, setOutcome] = useState<{ score: number; passed: boolean } | null>(null);
  const autoTried = useRef<string>('');
  // 每次请求领一个序号：结果回来时若已切到别的考点，只落盘、不覆盖当前页面的 busy/err
  const seq = useRef(0);
  const checksPoint = useRef('');
  const lessonRef = useRef<HTMLDivElement>(null);
  const [selText, setSelText] = useState('');
  const [draft, setDraft] = useState<{ quote?: string; body: string } | null>(null);
  const [noteMsg, setNoteMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [videos, setVideos] = useState<VideoSource[]>([]);
  const [videoErr, setVideoErr] = useState('');
  const [videoTick, setVideoTick] = useState(0);
  const myNotes = (course.notes || []).filter((n) => n.pointId === (point ? point.id : ''));
  const quotes = myNotes.map((n) => n.quote).filter((x): x is string => !!x && x.length >= 2);

  const makeLesson = async () => {
    if (!point) return;
    const my = ++seq.current;
    const pid = point.id;
    const snapshot = point;
    setBusy('AI 正在为你写这个考点的突击讲义…');
    setErr('');
    try {
      const content = await genLesson(getSettings(), course, snapshot, chunks);
      await updateCourse(course.id, (c) => ({
        ...c,
        lessons: { ...c.lessons, [pid]: { pointId: pid, content, checks: [], createdAt: Date.now(), ver: LESSON_VER } },
        points: c.points.map((p) => (p.id === pid ? { ...p, lastStudied: Date.now() } : p)),
      }));
    } catch (e) {
      if (my === seq.current) setErr(errMsg(e));
    } finally {
      if (my === seq.current) setBusy('');
    }
  };

  useEffect(() => {
    if (point) setContext(`考点「${point.title}」（${point.chapter}）`);
  }, [point?.id]);

  // 切换考点时：重置状态；没有讲义就自动生成（"自动带你学"）
  useEffect(() => {
    setChecks(null);
    setOutcome(null);
    setErr('');
    // 换考点要把上一次的半成品清干净，否则「在 A 考点选中的文字」会被存到 B 考点名下
    setDraft(null);
    setSelText('');
    setNoteMsg('');
    window.getSelection()?.removeAllRanges();
    if (point && !lesson && autoTried.current !== point.id) {
      autoTried.current = point.id;
      void makeLesson();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point?.id]);

  const startCheck = async () => {
    if (!point) return;
    const my = ++seq.current;
    const snapshot = point;
    setBusy('正在出检查题…');
    setErr('');
    try {
      const qs = await genQuestions(getSettings(), [{ point: snapshot, count: 3, types: ['single', 'judge', 'fill'], level: 'exam' }], chunks, '学完讲义后的过关检查，覆盖讲义中的核心内容和易错点', course.styleBank);
      if (my !== seq.current) return;
      checksPoint.current = snapshot.id;
      setChecks(qs);
    } catch (e) {
      if (my === seq.current) setErr(errMsg(e));
    } finally {
      if (my === seq.current) setBusy('');
    }
  };

  const finish = async (records: AnswerRecord[]) => {
    const qs = checks!;
    const pid = checksPoint.current || point!.id;
    const graded = records.filter((r) => !r.ungraded);
    const score = graded.length ? graded.reduce((s, r) => s + r.gained, 0) / graded.length : 0;
    const passed = graded.length > 0 && score >= 0.67;
    await updateCourse(course.id, (c) => {
      let next: Course = { ...c, points: applyResults(c.points, qs, graded, 1), masteryAt: Date.now() };
      next = appendLog(next, '学习检查', qs, records);
      next = addWrong(next, qs, graded, '学习检查');
      if (passed) next = markPlanDone(next, (t) => t.kind === 'learn' && t.pointIds[0] === pid);
      const l = next.lessons[pid];
      if (l) next.lessons = { ...next.lessons, [pid]: { ...l, checks: qs, passed: l.passed || passed } };
      return next;
    });
    setChecks(null);
    setOutcome({ score: Math.round(score * 100), passed });
  };

  // 视频：换考点就重新取一次，没接视频源时静默留空
  // （这个 effect 必须排在下面的 early return 之前：考点从无到有时 Hook 数量不能变）
  useEffect(() => {
    if (!point) {
      setVideos([]);
      return;
    }
    let alive = true;
    setVideos([]);
    setVideoErr("");
    resolveVideos(
      { courseName: course.name, point: { id: point.id, chapter: point.chapter, title: point.title, summary: point.summary } },
      getSettings()
    )
      .then((v) => { if (alive) setVideos(v); })
      .catch((e) => { if (alive) setVideoErr(errMsg(e)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point && point.id, course.name, videoTick]);

  if (!point) return <div className="empty">还没有考点。</div>;

  // 只渲染 http(s) 链接：provider 返回 javascript: / data: 时不能变成可点的 a[href]
  const safeVideos = videos.filter((v) => /^https?:\/\//i.test(String(v.url || '')));
  const reloadVideos = () => setVideoTick((n) => n + 1);

  const goNext = () => {
    const others = course.points.filter((p) => p.id !== point.id);
    const n = nextToLearn(others);
    if (n) go('learn', n.id);
  };

  // 选中讲义里的一段话，记下文字，等用户点「加批注」
  const onSelect = () => {
    const s = window.getSelection();
    if (!s || s.isCollapsed) return;
    const txt = s.toString().trim();
    if (txt.length < 3 || txt.length > 300) return;
    const node = s.anchorNode;
    const el = node ? (node.nodeType === 1 ? (node as Element) : node.parentElement) : null;
    if (!el || !lessonRef.current || !lessonRef.current.contains(el)) return;
    setSelText(txt);
  };

  const addNote = async () => {
    if (!point || !draft || saving) return;
    const body = draft.body.trim();
    if (!body && !draft.quote) return;
    setSaving(true);
    const n: Note = {
      id: "n_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      pointId: point.id,
      createdAt: Date.now(),
      quote: draft.quote,
      body,
      color: "yellow",
      source: "self",
    };
    try {
      await updateCourse(course.id, (c) => ({ ...c, notes: [...(c.notes || []), n] }));
      const st = getSettings();
      if (st.remeAutoRemember && remeReady(st)) {
        void remeRemember(st, {
          text: course.name + " · " + point.title + "：" + (draft.quote ? "「" + draft.quote + "」" : "") + " " + body,
          source: "crunchpass:note",
          course: course.name,
          tags: ["复习笔记", point.title],
        });
      }
      setDraft(null);
      setSelText("");
      setNoteMsg("已保存批注。");
      window.getSelection()?.removeAllRanges();
    } catch (e) {
      setNoteMsg("保存失败：" + errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const delNote = async (id: string) => {
    await updateCourse(course.id, (c) => ({ ...c, notes: (c.notes || []).filter((n) => n.id !== id) }));
  };

  // 让个人 Agent 读一遍讲义并写批注（协议见 docs/agent-bridge.md）
  const askAgent = async () => {
    const st = getSettings();
    if (!point || !lesson) return;
    if (!agentReady(st)) return setNoteMsg("先在「设置 → 个人 Agent」里启用并填端点。");
    setNoteMsg("Agent 正在读这段讲义…");
    try {
      const r = await callAgent(st, {
        v: 1,
        task: "annotate",
        course: { name: course.name, examDate: course.examDate },
        point: { id: point.id, chapter: point.chapter, title: point.title, summary: point.summary },
        text: String(lesson.content).slice(0, 6000),
        locale: "zh-CN",
      });
      if (!r.ok) return setNoteMsg("Agent 失败：" + (r.error || "未知错误"));
      // 端点可能返回对象/字符串，这里不信任形状
      const got = (Array.isArray(r.notes) ? r.notes : []).filter((x) => x && typeof x.body === "string" && x.body.trim());
      if (!got.length) return setNoteMsg(r.text ? "Agent 回了话但没给批注：" + r.text.slice(0, 120) : "Agent 没有返回批注。");
      const now = Date.now();
      await updateCourse(course.id, (c) => ({
        ...c,
        notes: [
          ...(c.notes || []),
          ...got.map((x, i) => ({
            id: "n_" + (now + i).toString(36),
            pointId: point!.id,
            createdAt: now + i,
            quote: x.quote,
            body: x.body,
            color: x.color || "blue",
            source: "agent" as const,
          })),
        ],
      }));
      setNoteMsg("Agent 写了 " + got.length + " 条批注。");
    } catch (e) {
      setNoteMsg("Agent 批注写入失败：" + errMsg(e));
    }
  };

  return (
    <>
    <PageHint id="learn">
      跟着学就行：每个考点先看讲义（核心内容、图解、例题、易错点、速记），再做 3 道过关题。<b>过关后计划里对应的任务会自动勾掉</b>，并带你去下一个考点。讲义哪里看不懂，选中那段文字，点右下角「问 AI」。
    </PageHint>
    <div className="learn">
      <aside className="side">
        {chapterStats(course.points).map((ch) => (
          <div key={ch.chapter}>
            <div className="side-ch">{ch.chapter}</div>
            {ch.points.map((p) => {
              const l = course.lessons[p.id];
              const ml = masteryLabel(p.mastery);
              return (
                <button key={p.id} className={'side-item ' + (p.id === point.id ? 'on' : '')} onClick={() => go('learn', p.id)}>
                  <span className={'dot ' + ml.cls} />
                  <span className="grow">{p.title}</span>
                  {l?.passed && <span className="ok-mark">✓</span>}
                </button>
              );
            })}
          </div>
        ))}
      </aside>

      <section className="card lesson">
        <div className="lesson-head">
          <div>
            <div className="muted small">{point.chapter}</div>
            <h2>{point.title}</h2>
            <div className="muted">{point.summary}</div>
          </div>
          <div className="row">
            <span className={'pill ' + masteryLabel(point.mastery).cls}>
              掌握度 {point.mastery === null ? '未测' : Math.round(point.mastery * 100) + '%'}
            </span>
          </div>
        </div>

        {err && <div className="alert">{err} <button className="link" onClick={makeLesson}>重试</button></div>}
        {busy && <div className="working"><span className="spinner" />{busy}</div>}

        {!busy && checks && <QuizSession questions={checks} points={course.points} onDone={finish} doneLabel="完成检查" />}

        {!busy && !checks && outcome && (
          <div className={outcome.passed ? 'ok big' : 'alert big'}>
            {outcome.passed ? `过关！检查题得分 ${outcome.score}。` : `得分 ${outcome.score}，还不太稳。建议回看讲义的「易错点」，或者换个讲法再学一遍。`}
            <div className="row">
              <button className="btn primary" onClick={goNext}>下一个考点 →</button>
              {!outcome.passed && <button className="btn" onClick={makeLesson}>换个讲法再讲一遍</button>}
              <button className="btn ghost" onClick={startCheck}>再做一组</button>
            </div>
          </div>
        )}

        {!busy && !checks && lesson && (
          <>
            {safeVideos.length > 0 && (
              <div className="video-list">
                {safeVideos.map((v) => (
                  <a key={v.id} className="video-card" href={v.url} target="_blank" rel="noreferrer">
                    <b>{v.title}</b>
                    <small>{v.provider}{v.durationMin ? " · 约 " + v.durationMin + " 分钟" : ""}</small>
                  </a>
                ))}
              </div>
            )}
            {!safeVideos.length && videoErr && <div className="note small">视频没取到：{videoErr} <button className="link small" onClick={reloadVideos}>重试</button></div>}
            <div ref={lessonRef} onMouseUp={onSelect}>
              <Markdown text={lesson.content} highlights={quotes} />
            </div>
            {selText && !draft && (
              <div className="next-bar">
                <span className="next-tag">选中</span>
                <span className="grow">「{selText.slice(0, 60)}{selText.length > 60 ? "…" : ""}」</span>
                <button className="btn sm primary" onClick={() => setDraft({ quote: selText, body: "" })}>加批注</button>
              </div>
            )}
            {draft && (
              <div className="card note-editor">
                <b>加批注</b>
                {draft.quote && <blockquote className="quote">{draft.quote}</blockquote>}
                <textarea rows={3} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} placeholder="写下你的理解、老师强调的点，或者「这里不懂」" />
                <div className="row end">
                  <button className="btn ghost" onClick={() => { setDraft(null); setSelText(""); }}>取消</button>
                  <button className="btn primary" onClick={addNote}>保存批注</button>
                </div>
              </div>
            )}
            {(myNotes.length > 0 || noteMsg) && (
              <div className="note-panel">
                <div className="row between">
                  <b>这个考点的笔记（{myNotes.length}）</b>
                  <button className="link small" onClick={askAgent}>让 Agent 读这段并批注</button>
                </div>
                {noteMsg && <div className="muted small">{noteMsg}</div>}
                <ul className="note-list">
                  {myNotes.map((n) => (
                    <li key={n.id} className={"note " + (n.color || "yellow")}>
                      {n.quote && <mark className="hl">{n.quote}</mark>}
                      <Markdown text={n.body} />
                      <button className="link danger small" onClick={() => { if (confirm('删除这条批注？')) void delNote(n.id); }}>删除</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="lesson-actions">
              <button className="btn primary lg" onClick={startCheck}>学完了，做 3 道过关题</button>
              <button className="btn" onClick={() => go('visual', point.title)}>换一种图解</button>
              <button className="btn ghost" onClick={() => setDraft({ body: "" })}>＋ 写笔记</button>
              <button className="btn ghost" onClick={makeLesson}>重新讲解</button>
              <button className="btn ghost" onClick={goNext}>跳过</button>
            </div>
          </>
        )}
        {!busy && !lesson && !err && <button className="btn primary" onClick={makeLesson}>生成讲义</button>}
      </section>
    </div>
    </>
  );
}
