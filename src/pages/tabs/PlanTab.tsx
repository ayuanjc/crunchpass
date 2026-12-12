import { useEffect } from 'react';
import type { TabProps } from '../Course';
import { buildPlan, simulateForce } from '../../lib/engine';
import { updateCourse } from '../../lib/store';
import { fmtDay, todayStr } from '../../lib/util';
import PageHint from '../../components/PageHint';

const KIND: Record<string, string> = { learn: '学', review: '复', quiz: '测', mock: '考', rest: '机' };

export default function PlanTab({ course, go }: TabProps) {
  const plan = course.plan;
  const today = todayStr();

  const generate = () => updateCourse(course.id, (c) => ({ ...c, plan: buildPlan(c) }));
  // 进计划页还没排过计划：直接排好，省掉一次点击
  useEffect(() => {
    if (!course.plan && course.points.length) void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setGoal = (goal: 'pass' | 'high') => updateCourse(course.id, (c) => ({ ...c, goal, plan: c.plan && buildPlan({ ...c, goal }) }));
  const force = (pointId: string) => {
    const p = course.points.find((x) => x.id === pointId)!;
    const sim = simulateForce(course, pointId);
    const lines = [
      `把「${p.title}」强行加入计划：`,
      sim.fits ? '' : '注意：即使加入，剩余时间也排不下它的完整学习。',
      sim.displaced.length ? `会挤掉：${sim.displaced.map((x) => `「${x.title}」(占分 ${x.weight}%)`).join('、')}` : '不会挤掉其他考点。',
      `计划覆盖的卷面分：${sim.coverBefore}% → ${sim.coverAfter}%`,
      '',
      '确定加入吗？',
    ].filter((x) => x !== '');
    if (!confirm(lines.join('\n'))) return;
    updateCourse(course.id, (c) => {
      const next = { ...c, forced: Array.from(new Set([...(c.forced || []), pointId])) };
      return { ...next, plan: buildPlan(next) };
    });
  };
  const unforce = (pointId: string) =>
    updateCourse(course.id, (c) => {
      const next = { ...c, forced: (c.forced || []).filter((x) => x !== pointId) };
      return { ...next, plan: buildPlan(next) };
    });
  const setField = (k: 'examDate' | 'dailyMinutes' | 'weekendMinutes', v: string | number) =>
    updateCourse(course.id, (c) => {
      const next = { ...c, [k]: v };
      // 改了考试日期/可用时长必须重算，否则倒计时变了、计划还是旧的
      return { ...next, plan: c.plan ? buildPlan(next) : c.plan };
    });
  const toggle = (date: string, i: number) =>
    updateCourse(course.id, (c) => ({
      ...c,
      plan: c.plan && { ...c.plan, days: c.plan.days.map((d) => (d.date === date ? { ...d, tasks: d.tasks.map((t, j) => (j === i ? { ...t, done: !t.done } : t)) } : d)) },
    }));

  const total = plan?.days.reduce((s, d) => s + d.tasks.length, 0) || 0;
  const done = plan?.days.reduce((s, d) => s + d.tasks.filter((t) => t.done).length, 0) || 0;

  const stale = !!plan && (course.masteryAt || 0) > plan.createdAt;
  return (
    <div>
      <PageHint id="plan">
        这是按「离考试几天、每天能学多久、你现在会多少」算出来的计划：每天只排 80% 的时间，留出余量；时间不够时，占分低又费时间的考点会进<b>放弃清单</b>。做完的任务会自动打勾；进度落后了就点「重算剩余计划」。
      </PageHint>
      {stale && (
        <div className="next-bar warn">
          <span className="next-tag">提示</span>
          <span className="grow">你的掌握度有了新变化，按最新情况重算一下，后面几天的安排会更准。</span>
          <button className="btn sm primary" onClick={generate}>重算剩余计划</button>
        </div>
      )}
      <section className="card">
        <div className="row between">
          <b>目标档位</b>
          <div className="seg">
            <button className={course.goal !== 'high' ? 'on' : ''} onClick={() => setGoal('pass')}>稳过保底（掌握度 75%）</button>
            <button className={course.goal === 'high' ? 'on' : ''} onClick={() => setGoal('high')}>高分冲刺（掌握度 88%）</button>
          </div>
        </div>
        <div className="row two">
          <div>
            <label>考试日期</label>
            <input type="date" value={course.examDate} onChange={(e) => setField('examDate', e.target.value)} />
          </div>
          <div>
            <label>工作日每天：{course.dailyMinutes} 分钟</label>
            <input type="range" min={30} max={600} step={15} value={course.dailyMinutes} onChange={(e) => setField('dailyMinutes', Number(e.target.value))} />
            <label>周末每天：{course.weekendMinutes ?? course.dailyMinutes} 分钟</label>
            <input type="range" min={30} max={720} step={15} value={course.weekendMinutes ?? course.dailyMinutes} onChange={(e) => setField('weekendMinutes', Number(e.target.value))} />
          </div>
        </div>
        <details className="adv">
          <summary>这套计划是怎么算出来的</summary>
          <p className="muted small">
            排计划不靠 AI 拍脑袋，而是一道带预算的取舍题：每个考点的价值 = 占分 × 还能提升的掌握度，成本 = 学到位需要的分钟数；在每天只排 80% 时间的预算里，按「价值 ÷ 成本」从高到低选，前置知识先学；学过的考点在第 1、3、7 天回访；考前 2 天做整套模拟卷，最后一天只回顾不学新内容。
          </p>
        </details>
        <div className="row end">
          {!course.diagnosed && <button className="btn ghost" onClick={() => go('test')}>先做摸底测试（推荐）</button>}
          <button className="btn primary" onClick={generate}>{plan ? '重算剩余计划（按最新掌握度）' : '一键运筹排期'}</button>
        </div>
      </section>

      {plan && (
        <>
          <section className="card">
            <div className="row between">
              <h2>复习计划</h2>
              <span className="muted">完成 {done}/{total}</span>
            </div>
            <div className="kpis">
              <div className="kpi"><b>{plan.days.length} 天</b><small>距离考试</small></div>
              <div className="kpi"><b>{Math.round(plan.budgetMin / 60 * 10) / 10} h</b><small>可学新内容（已留 20% 缓冲）</small></div>
              <div className={'kpi ' + (plan.needMin > plan.budgetMin ? 'bad' : '')}><b>{Math.round(plan.needMin / 60 * 10) / 10} h</b><small>全部学到位需要</small></div>
              <div className="kpi"><b>{plan.coverPct}%</b><small>计划覆盖的卷面分</small></div>
            </div>
            <div className="progress"><div style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
            <p className="pre muted">{plan.note}</p>
          </section>
          {plan.abandon.length > 0 && (
            <section className="card">
              <h2>放弃清单（{plan.abandon.length} 个考点）</h2>
              <p className="muted small">这些考点「占分 ÷ 耗时」最低。时间有限时，把它们放掉换来的时间，花在别的考点上能拿到更多分。考前如果还有余力，可以只看一眼讲义里的「考前速记」。</p>
              <table className="abandon">
                <thead>
                  <tr><th>考点</th><th>占卷面</th><th>学到位要花</th><th>占全部学习时间</th><th></th></tr>
                </thead>
                <tbody>
                  {plan.abandon.map((a) => {
                    const p = course.points.find((x) => x.id === a.pointId);
                    if (!p) return null;
                    return (
                      <tr key={a.pointId}>
                        <td><button className="link" onClick={() => go('learn', p.id)}>{p.title}</button><div className="muted small">{p.chapter}</div></td>
                        <td><span className="bar-mini" style={{ width: Math.min(100, a.weightPct) + '%', background: 'var(--good)' }} />{a.weightPct}%</td>
                        <td>{a.minutes} 分钟</td>
                        <td><span className="bar-mini" style={{ width: Math.min(100, a.timePct) + '%', background: 'var(--bad)' }} />{a.timePct}%</td>
                        <td><button className="btn sm ghost" onClick={() => force(a.pointId)}>强行加入计划</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
          {!!course.forced?.length && (
            <section className="card">
              <b>手动加入的考点：</b>
              {course.forced.map((id) => {
                const p = course.points.find((x) => x.id === id);
                return p ? (
                  <span key={id} className="chip">
                    {p.title} <button className="link small" onClick={() => unforce(id)}>撤销</button>
                  </span>
                ) : null;
              })}
            </section>
          )}
          <div className="timeline">
            {plan.days.map((d, di) => {
              const mins = d.tasks.reduce((s, t) => s + t.minutes, 0);
              return (
                <section key={d.date} className={'card day ' + (d.date === today ? 'today' : d.date < today ? 'past' : '')}>
                  <div className="day-head">
                    <b>第 {di + 1} 天</b>
                    <span>{fmtDay(d.date)}</span>
                    {d.date === today && <span className="pill m-mid">今天</span>}
                    <span className="grow" />
                    <span className="muted small">约 {mins} 分钟</span>
                  </div>
                  <ul className="tasks">
                    {d.tasks.map((t, i) => (
                      <li key={i} className={t.done ? 'done' : ''}>
                        <input type="checkbox" checked={t.done} onChange={() => toggle(d.date, i)} />
                        <span className={'kind k-' + t.kind}>{KIND[t.kind]}</span>
                        <span className="grow">{t.title}</span>
                        <span className="muted small">{t.minutes}′</span>
                        {t.kind === 'learn' && <button className="link" onClick={() => go('learn', t.pointIds[0])}>去学</button>}
                        {t.kind === 'review' && t.pointIds.length > 0 && <button className="link" onClick={() => go('test', 'review:' + t.pointIds.join(','))}>去练</button>}
                        {t.kind === 'quiz' && <button className="link" onClick={() => go('test')}>去测</button>}
                        {t.kind === 'mock' && <button className="link" onClick={() => go('mock')}>去考</button>}
                        {t.kind === 'rest' && <button className="link" onClick={() => go('wrong')}>错题本</button>}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
