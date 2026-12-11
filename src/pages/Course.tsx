import { useEffect, useState } from 'react';
import { navigate } from '../App';
import { courseStats } from '../lib/engine';
import { getChunks, useCourses } from '../lib/store';
import type { Chunk, Course } from '../lib/types';
import { fmtDay } from '../lib/util';
import Ring from '../components/Ring';
import Overview from './tabs/Overview';
import MapTab from './tabs/MapTab';
import LearnTab from './tabs/LearnTab';
import TestTab from './tabs/TestTab';
import PlanTab from './tabs/PlanTab';
import MockTab from './tabs/MockTab';
import VisualTab from './tabs/VisualTab';
import AskTab from './tabs/AskTab';
import WrongTab from './tabs/WrongTab';
import ManageTab from './tabs/ManageTab';

export interface TabProps {
  course: Course;
  chunks: Chunk[];
  setChunks: (c: Chunk[]) => void;
  arg?: string;
  go: (tab: string, arg?: string) => void;
}

const TABS: [string, string][] = [
  ['overview', '总览'],
  ['map', '考点地图'],
  ['test', '摸底测试'],
  ['plan', '复习计划'],
  ['learn', '引导学习'],
  ['visual', '图解'],
  ['mock', '模拟卷'],
  ['wrong', '错题本'],
  ['ask', '答疑'],
  ['manage', '资料与设置'],
];

export default function CoursePage({ id, tab, arg }: { id: string; tab: string; arg?: string }) {
  const courses = useCourses();
  const course = courses.find((c) => c.id === id);
  const [chunks, setChunks] = useState<Chunk[]>([]);

  useEffect(() => {
    getChunks(id).then(setChunks);
  }, [id]);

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
  const props: TabProps = { course, chunks, setChunks, arg, go };

  return (
    <div className="course">
      <div className="course-head">
        <Ring value={st.stablePct} label="已稳固分值" size={64} />
        <div className="grow">
          <h1>{course.name}</h1>
          <div className="muted">
            {fmtDay(course.examDate)} 考试 ·{' '}
            <b className={st.daysLeft <= 3 ? 'urgent' : ''}>{st.daysLeft > 0 ? `还剩 ${st.daysLeft} 天` : st.daysLeft === 0 ? '今天考试' : '已考完'}</b>
            {' '}· {course.goal === 'high' ? '高分冲刺档' : '稳过保底档'} · {st.total} 个考点 · 薄弱 {st.weak} · 已稳固 {st.mastered}（覆盖 {st.stablePct}% 卷面分）
          </div>
        </div>
      </div>
      <nav className="tabs">
        {TABS.map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => go(k)}>
            {label}
            {k === 'wrong' && course.wrong.length > 0 && <span className="badge">{course.wrong.length}</span>}
          </button>
        ))}
      </nav>
      <div className="tab-body">
        {tab === 'overview' && <Overview {...props} />}
        {tab === 'map' && <MapTab {...props} />}
        {tab === 'test' && <TestTab {...props} />}
        {tab === 'plan' && <PlanTab {...props} />}
        {tab === 'learn' && <LearnTab {...props} />}
        {tab === 'visual' && <VisualTab {...props} />}
        {tab === 'mock' && <MockTab {...props} />}
        {tab === 'wrong' && <WrongTab {...props} />}
        {tab === 'ask' && <AskTab {...props} />}
        {tab === 'manage' && <ManageTab {...props} />}
      </div>
    </div>
  );
}
