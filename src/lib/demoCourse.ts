// 内置示例课程《数据结构》：不需要 API Key、不调用大模型，新用户一键体验全流程
import type { Course } from './types';
import { OUTLINE, MINUTES } from './mock';
import { addDays, todayStr, uid } from './util';
import { getCourses, saveCourse, setChunks } from './store';

export async function createDemoCourse(): Promise<Course> {
  // 已经有一门还没开始走的示例课程：直接用它，别在列表里堆一串「示例 2/3/4」
  const idle = getCourses().find((c) => c.name.startsWith('数据结构（示例）') && !c.diagnosed && !c.papers.length);
  if (idle) return idle;
  const ids = OUTLINE.map(() => uid('p_'));
  const sum = OUTLINE.reduce((s, r) => s + r[5], 0);
  // 反复点「体验示例课程」不应该建出一堆同名课程
  const exists = getCourses().filter((c) => c.name.startsWith('数据结构（示例）')).length;
  const course: Course = {
    id: uid('course_'),
    name: exists ? `数据结构（示例）${exists + 1}` : '数据结构（示例）',
    description: '内置示例课程：期末闭卷，题型为单选、填空、判断和算法设计。',
    examDate: addDays(todayStr(), 4),
    dailyMinutes: 120,
    weekendMinutes: 240,
    goal: 'pass',
    createdAt: Date.now(),
    materials: [],
    points: OUTLINE.map(([chapter, title, summary, importance, difficulty, weight, prereqs], i) => ({
      id: ids[i],
      chapter,
      title,
      summary,
      importance: importance as 1 | 2 | 3,
      difficulty: difficulty as 1 | 2 | 3,
      weight: Math.round((weight / sum) * 1000) / 10,
      cost: MINUTES[title],
      prereqs: prereqs.map((j) => ids[j]),
      mastery: null,
      attempts: 0,
    })),
    lessons: {},
    papers: [],
    wrong: [],
    chat: [],
    diagnosed: false,
  };
  await setChunks(course.id, []);
  await saveCourse(course);
  return course;
}
