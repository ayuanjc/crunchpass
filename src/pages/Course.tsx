import { useEffect, useState } from 'react';
import { navigate } from '../App';
import { courseStats } from '../lib/engine';
import { getChunks, useCourses } from '../lib/store';
import type { Chunk, Course } from '../lib/types';
import { fmtDay, todayStr } from '../lib/util';
import { setContext } from '../lib/ui';
import Ring from '../components/Ring';
import ChatDrawer, { AskButton } from '../components/ChatDrawer';
import Overview from './tabs/Overview';
import MapTab from './tabs/MapTab';
import LearnTab from './tabs/LearnTab';
import TestTab from './tabs/TestTab';
import PlanTab from './tabs/PlanTab';
import MockTab from './tabs/MockTab';
import VisualTab from './tabs/VisualTab';
import WrongTab from './tabs/WrongTab';
import ManageTab from './tabs/ManageTab';

export interface TabProps {
  course: Course;
  chunks: Chunk[];
  setChunks: (c: Chunk[]) => void;
  /** 资料片段是否已从库里读完：没读完时禁止增删资料，否则会用空数组覆盖已存的片段 */
  chunksReady: boolean;
  arg?: string;
  go: (tab: string, arg?: string) => void;
}

// 带序号的是主流程，按顺序走；其余是工具
const FLOW_TABS = [
  { k: 'map', label: '考点' },
  { k: 'test', label: '诊断' },
  { k: 'plan', label: '计划' },
  { k: 'learn', label: '学习' },
  { k: 'mock', label: '模拟卷' },
];
const TOOL_TABS = [
  { k: 'visual', label: '图解' },
  { k: 'wrong', label: '错题本' },
  { k: 'manage', label: '资料与设置' },
];

/** 主流程某一步是否已完成（导航上打勾用） */
function stepDone(c: Course, k: string) {
  if (k === 'map') return c.points.length > 0;
  if (k === 'test') return c.diagnosed;
  if (k === 'plan') return !!c.plan;
  if (k === 'learn') {
    const learn = c.plan?.days.flatMap((d) => d.tasks).filter((t) => t.kind === 'learn') || [];
    return learn.length > 0 && learn.every((t) => t.done);
  }
  if (k === 'mock') return c.papers.some((p) => p.result);
  return false;
}

/** 当前最该做的一步（给「下一步」提示条用） */
export function nextStep(c: Course): { tab: string; text: string; cta: string } | null {
  if (!c.points.length) return { tab: 'manage', text: '还没有考点，先导入资料或重新梳理考点', cta: '去梳理' };
  if (!c.diagnosed) return { tab: 'test', text: '先做 10 道诊断题，测出你哪里薄弱（3～5 分钟）', cta: '开始诊断' };
  if (!c.plan) return { tab: 'plan', text: '诊断做完了，生成你的复习计划和放弃清单', cta: '生成计划' };
  const today = c.plan.days.find((d) => d.date === todayStr());
  const todo = today?.tasks.find((t) => !t.done && t.kind !== 'rest');
  if (todo) {
    const tab = todo.kind === 'learn' ? 'learn' : todo.kind === 'mock' ? 'mock' : 'test';
    return { tab: tab + (todo.kind === 'learn' ? ':' + todo.pointIds[0] : todo.kind === 'review' ? ':review:' + todo.pointIds.join(',') : ''), text: `今天的任务：${todo.title}（约 ${todo.minutes} 分钟）`, cta: '去完成' };
  }
  if (today) return { tab: 'wrong', text: '今天的计划都完成了！有空可以刷刷错题本', cta: '去错题本' };
  return { tab: 'plan', text: '今天不在计划范围内，按现在的情况重算一下计划', cta: '去计划' };
}

const CONTEXT: Record<string, string> = {
  overview: '课程总览',
  map: '考点地图',
  test: '诊断与练习',
  plan: '复习计划',
  mock: '模拟卷',
  visual: '图解',
  wrong: '错题本',
  manage: '资料与设置',
};

export default function CoursePage({ id, tab: tabIn, arg: argIn }: { id: string; tab: string; arg?: string }) {
  const courses = useCourses();
  const course = courses.find((c) => c.id === id);
  // 没指定 tab 时自动落到「下一步」该做的事，省得用户在 9 个 tab 里自己找
  const auto = !tabIn && course ? nextStep(course)?.tab.split(':') : null;
  const autoArg = auto && auto.length > 1 ? auto.slice(1).join(':') : undefined;
  const tab = auto ? auto[0] : tabIn || 'overview';
  const arg = argIn ?? autoArg;
  // 没指定 tab 时把地址固定到落点，否则做完一步后课程状态一变就会自己跳页（诊断结果页一闪而过）
  const hasCourse = !!course;
  useEffect(() => {
    if (tabIn || !auto) return;
    const a = autoArg ? '/' + encodeURIComponent(autoArg) : '';
    location.replace(`#/c/${id}/${auto[0]}${a}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, tabIn, hasCourse]);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [chunksReady, setChunksReady] = useState(false);

  useEffect(() => {
    let alive = true;
    setChunks([]); // 切课时先清空，避免上一门课的片段串到新课程
    setChunksReady(false);
    getChunks(id)
      .then((cs) => {
        if (!alive) return;
        setChunks(cs);
        setChunksReady(true);
      })
      .catch((e) => console.warn('[chunks] 读取资料片段失败，AI 功能将退化为无资料模式', e));
    return () => {
      alive = false;
    };
  }, [id]);

  // 告诉 AI 对话框用户在看什么（学习页由 LearnTab 设置具体考点）
  useEffect(() => {
    if (tab !== 'learn') setContext(CONTEXT[tab] || '');
    return () => setContext('');
  }, [tab]);

  if (!course)
    return (
      <div className="page">
        <div className="empty">
          找不到这门课程。<a href="#/">返回首页</a>
        </div>
      </div>
    );

  const go = (t: string, a?: string) => navigate(`/c/${id}/${t}${a ? '/' + encodeURIComponent(a) : ''}`);
  const st = courseStats(course);
  const props: TabProps = { course, chunks, setChunks, chunksReady, arg, go };
  const next = nextStep(course);
  const goNext = () => {
    if (!next) return;
    const [t, ...rest] = next.tab.split(':');
    go(t, rest.join(':') || undefined);
  };
  const nextIsHere = next && next.tab.split(':')[0] === tab;

  return (
    <div className="course">
      <div className="course-head">
        <Ring value={st.stablePct} label="已稳固分值" size={64} />
        <div className="grow">
          <h1>{course.name}</h1>
          <div className="muted">
            {fmtDay(course.examDate)} 考试 ·{' '}
            <b className={st.daysLeft <= 3 ? 'urgent' : ''}>{st.daysLeft > 0 ? `还剩 ${st.daysLeft} 天` : st.daysLeft === 0 ? '今天考试' : '已考完'}</b>
            {' '}· {course.goal === 'high' ? '高分冲刺档' : '稳过保底档'} · {st.total} 个考点 · 薄弱 {st.weak} · 已稳固 {st.mastered}
          </div>
        </div>
      </div>

      <nav className="course-nav" aria-label="课程导航">
        <button className={'cn-home' + (tab === 'overview' ? ' on' : '')} onClick={() => go('overview')}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 9.5 10 4l7 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-5V17H4a1 1 0 0 1-1-1z" /></svg>
          总览
        </button>
        <ol className="cn-steps">
          {FLOW_TABS.map((t, i) => {
            const done = stepDone(course, t.k);
            const isNext = !done && next?.tab.split(':')[0] === t.k;
            return (
              <li key={t.k} className={(tab === t.k ? 'on ' : '') + (done ? 'done ' : '') + (isNext ? 'next' : '')}>
                {i > 0 && <span className="cn-line" />}
                <button onClick={() => go(t.k)} title={done ? t.label + '（已完成）' : t.label}>
                  <i>{done ? '✓' : i + 1}</i>
                  <span>{t.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="cn-tools">
          {TOOL_TABS.map((t) => (
            <button key={t.k} className={tab === t.k ? 'on' : ''} onClick={() => go(t.k)}>
              {t.label}
              {t.k === 'wrong' && course.wrong.length > 0 && <span className="badge">{course.wrong.length}</span>}
            </button>
          ))}
        </div>
      </nav>

      {next && tab !== 'overview' && !nextIsHere && (
        <div className="next-bar">
          <span className="next-tag">下一步</span>
          <span className="grow">{next.text}</span>
          <button className="btn sm primary" onClick={goNext}>{next.cta} →</button>
        </div>
      )}

      <div className="tab-body" key={tab}>
        {tab === 'overview' && <Overview {...props} />}
        {tab === 'map' && <MapTab {...props} />}
        {tab === 'test' && <TestTab {...props} />}
        {tab === 'plan' && <PlanTab {...props} />}
        {tab === 'learn' && <LearnTab {...props} />}
        {tab === 'visual' && <VisualTab {...props} />}
        {tab === 'mock' && <MockTab {...props} />}
        {tab === 'wrong' && <WrongTab {...props} />}
        {(tab === 'manage' || tab === 'ask') && <ManageTab {...props} />}
      </div>

      <AskButton />
      <ChatDrawer course={course} chunks={chunks} />
    </div>
  );
}
