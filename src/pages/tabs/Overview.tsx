import { nextStep, type TabProps } from '../Course';
import { chapterStats, nextToLearn, priority } from '../../lib/engine';
import { masteryLabel, todayStr } from '../../lib/util';
import { updateCourse } from '../../lib/store';
import PageHint from '../../components/PageHint';

export default function Overview({ course, go }: TabProps) {
  const lessonsPassed = Object.values(course.lessons).filter((l) => l.passed).length;
  const mocksDone = course.papers.filter((p) => p.result).length;
  const steps = [
    { k: 'map', t: '梳理考点', d: `${course.points.length} 个考点`, done: course.points.length > 0, cta: '查看考点地图' },
    { k: 'test', t: '摸底诊断', d: course.diagnosed ? '已完成' : '约 10 分钟，测出薄弱点', done: course.diagnosed, cta: '开始摸底测试' },
    { k: 'plan', t: '复习计划', d: course.plan ? `${course.plan.days.length} 天计划` : '按考试日期自动排', done: !!course.plan, cta: '生成复习计划' },
    { k: 'learn', t: '引导学习', d: `已过关 ${lessonsPassed}/${course.points.length}`, done: lessonsPassed >= Math.ceil(course.points.length * 0.6), cta: '继续学习' },
    { k: 'mock', t: '模拟考试', d: mocksDone ? `已做 ${mocksDone} 套` : '考前做 1～2 套', done: mocksDone > 0, cta: '生成模拟卷' },
  ];
  const cur = steps.findIndex((s) => !s.done);
  const today = course.plan?.days.find((d) => d.date === todayStr());
  const next = nextToLearn(course.points, course.plan);
  const weak = [...course.points].filter((p) => p.mastery !== null).sort((a, b) => (a.mastery! - b.mastery!)).slice(0, 5);
  const chapters = chapterStats(course.points);

  const toggleTask = (i: number) =>
    updateCourse(course.id, (c) => ({
      ...c,
      plan: c.plan && {
        ...c.plan,
        days: c.plan.days.map((d) => (d.date === todayStr() ? { ...d, tasks: d.tasks.map((t, j) => (j === i ? { ...t, done: !t.done } : t)) } : d)),
      },
    }));

  return (
    <div className="overview">
      <PageHint id="overview">
        这是课程首页。上面的 <b>1～5</b> 是复习的五个步骤，按顺序走就行；不知道该干什么时，看「下一步」提示条。任何地方看不懂，点右下角「问 AI」。
      </PageHint>
      <section className="card">
        <h2>突击流程</h2>
        <ol className="stepper">
          {steps.map((s, i) => (
            <li key={s.k} className={s.done ? 'done' : i === cur ? 'cur' : ''} onClick={() => go(s.k)}>
              <span className="dot">{s.done ? '✓' : i + 1}</span>
              <b>{s.t}</b>
              <small>{s.d}</small>
            </li>
          ))}
        </ol>
        {(() => {
          const n = nextStep(course);
          if (!n) return null;
          const [t, ...rest] = n.tab.split(':');
          return (
            <div className="next-bar big">
              <span className="next-tag">下一步</span>
              <span className="grow">{n.text}</span>
              <button className="btn primary" onClick={() => go(t, rest.join(':') || undefined)}>{n.cta} →</button>
            </div>
          );
        })()}
      </section>

      {course.plan && (
        <section className="card tradeoff">
          <b>取舍结果：</b>计划覆盖约 <b>{course.plan.coverPct}%</b> 的卷面分
          {course.plan.abandon.length > 0 ? (
            <>
              ，建议放弃 <b>{course.plan.abandon.length}</b> 个低性价比考点（占分 {Math.round(course.plan.abandon.reduce((s, a) => s + a.weightPct, 0))}%，却要花 {Math.round(course.plan.abandon.reduce((s, a) => s + a.timePct, 0))}% 的时间）。
              <button className="link" onClick={() => go('plan')}>看放弃清单 →</button>
            </>
          ) : '，时间够把所有考点学到位。'}
        </section>
      )}

      <div className="cols">
        <section className="card">
          <h2>今天的任务</h2>
          {!course.plan && <p className="muted">还没有复习计划。<button className="link" onClick={() => go('plan')}>去生成 →</button></p>}
          {course.plan && !today && <p className="muted">今天不在计划范围内。<button className="link" onClick={() => go('plan')}>重新生成计划 →</button></p>}
          {today && (
            <ul className="tasks">
              {today.tasks.map((t, i) => (
                <li key={i} className={t.done ? 'done' : ''}>
                  <input type="checkbox" checked={t.done} onChange={() => toggleTask(i)} />
                  <span className="grow">{t.title}</span>
                  <span className="muted small">{t.minutes} 分钟</span>
                  {t.kind === 'learn' && <button className="link" onClick={() => go('learn', t.pointIds[0])}>去学</button>}
                  {t.kind === 'quiz' && <button className="link" onClick={() => go('test')}>去测</button>}
                  {t.kind === 'mock' && <button className="link" onClick={() => go('mock')}>去考</button>}
                  {t.kind === 'review' && <button className="link" onClick={() => go('test', 'review:' + t.pointIds.join(','))}>去练</button>}
                </li>
              ))}
            </ul>
          )}
          {next && (
            <div className="next-up" onClick={() => go('learn', next.id)}>
              <small>推荐下一个学习</small>
              <b>{next.title}</b>
              <span className="muted small">{next.chapter} · 占分约 {next.weight}% · 每分钟收益 {priority(next).toFixed(2)}</span>
            </div>
          )}
        </section>

        <section className="card">
          <h2>章节掌握情况</h2>
          {chapters.map((ch) => (
            <div key={ch.chapter} className="bar-row">
              <span className="bar-label">{ch.chapter}</span>
              <div className="bar">
                <div className={masteryLabel(ch.avg).cls} style={{ width: `${Math.round((ch.avg ?? 0) * 100)}%` }} />
              </div>
              <span className="small muted">{ch.avg === null ? '未测' : Math.round(ch.avg * 100) + '%'}</span>
            </div>
          ))}
          {!!weak.length && (
            <>
              <h3>最薄弱的考点</h3>
              <ul className="plain">
                {weak.map((p) => (
                  <li key={p.id}>
                    <button className="link" onClick={() => go('learn', p.id)}>{p.title}</button>
                    <span className={'pill ' + masteryLabel(p.mastery).cls}>{Math.round((p.mastery ?? 0) * 100)}%</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
