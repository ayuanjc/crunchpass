import { useEffect, useRef, useState } from 'react';
import type { TabProps } from '../Course';
import type { AnswerRecord, Course, Question } from '../../lib/types';
import { genLesson, genQuestions } from '../../lib/ai';
import { addWrong, appendLog, applyResults, chapterStats, markPlanDone, nextToLearn } from '../../lib/engine';
import { setContext } from '../../lib/ui';
import PageHint from '../../components/PageHint';
import { getSettings, updateCourse } from '../../lib/store';
import { errMsg, masteryLabel } from '../../lib/util';
import Markdown from '../../components/Markdown';
import QuizSession from '../../components/QuizSession';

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

  if (!point) return <div className="empty">还没有考点。</div>;

  const goNext = () => {
    const others = course.points.filter((p) => p.id !== point.id);
    const n = nextToLearn(others);
    if (n) go('learn', n.id);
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
            <Markdown text={lesson.content} />
            <div className="lesson-actions">
              <button className="btn primary lg" onClick={startCheck}>学完了，做 3 道过关题</button>
              <button className="btn" onClick={() => go('visual', point.title)}>换一种图解</button>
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
