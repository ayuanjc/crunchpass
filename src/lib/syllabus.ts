// 内置考点骨架：把「学院/专业/课程」映射到已标注好的考点列表
// 作用：用户选了专业和课程后，不必等 AI 梳理、也不必准备课程包，就能立刻得到该课的真实考点体系
// 数据来源：data/gen/*.json 由并行标注任务产出，合并进 src/data/syllabus.json
import type { KnowledgePoint } from './types';
import { uid } from './util';

export interface SyllabusPoint {
  chapter: string;
  title: string;
  summary: string;
  importance: 1 | 2 | 3;
  difficulty: 1 | 2 | 3;
  weight: number;
  minutes: number;
  prereqs: string[];
}

export interface SyllabusCourse {
  college: string;
  major: string;
  name: string;
  points: SyllabusPoint[];
}

interface SyllabusFile {
  version: number;
  courses: SyllabusCourse[];
}

let cache: SyllabusFile | null = null
let loading: Promise<SyllabusFile> | null = null

export async function loadSyllabus(): Promise<SyllabusFile> {
  if (cache) return cache
  if (!loading) {
    loading = import('../data/syllabus.json')
      .then((m) => (m.default || m) as unknown as SyllabusFile)
      .then((f) => {
        cache = { version: f.version || 1, courses: Array.isArray(f.courses) ? f.courses : [] }
        return cache
      })
      .catch(() => {
        cache = { version: 1, courses: [] }
        return cache
      })
  }
  return loading
}

/** 宽松归一：去空白、去括号内容、去罗马数字序号、去连接符
 *  用来兜住「机械制图Ⅰ/Ⅱ」「初/中/高级韩国语」这类把两门课写成一条的名字 */
export function looseCourseName(s: string): string {
  return String(s || '')
    .replace(/\s+/g, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[ⅠⅡⅢⅣⅤⅥⅦ]/g, '')
    .replace(/[/／、·・\-—]/g, '')
    .toLowerCase()
}

/** 找这门课的内置考点：同专业同名 > 全校同名 > 宽松同名 > 无 */
export async function findSyllabus(college: string, major: string, courseName: string): Promise<SyllabusCourse | null> {
  const f = await loadSyllabus()
  const n = (s: string) => s.replace(/\s+/g, '').trim()
  const target = n(courseName)
  if (!target) return null
  const hit =
    f.courses.find((c) => n(c.college) === n(college) && n(c.major) === n(major) && n(c.name) === target) ||
    f.courses.find((c) => n(c.major) === n(major) && n(c.name) === target) ||
    f.courses.find((c) => n(c.name) === target)
  if (hit) return hit
  const L = looseCourseName(courseName)
  if (!L) return null
  const looseHit = (list: SyllabusCourse[]) => list.find((c) => looseCourseName(c.name) === L) || null
  return looseHit(f.courses.filter((c) => n(c.major) === n(major))) || looseHit(f.courses)
}

/** 内置考点 → 课程考点（id 与前置关系按 title 重建），weight 归一到 100 */
export function syllabusToPoints(c: SyllabusCourse): KnowledgePoint[] {
  const ids = c.points.map(() => uid('p_'))
  const byTitle = new Map<string, string>()
  c.points.forEach((p, i) => {
    if (!byTitle.has(p.title)) byTitle.set(p.title, ids[i])
  })
  const sum = c.points.reduce((s, p) => s + (Number.isFinite(p.weight) ? p.weight : 0), 0)
  return c.points.map((p, i) => ({
    id: ids[i],
    chapter: p.chapter || '未分章',
    title: p.title,
    summary: p.summary || '',
    importance: (p.importance === 1 || p.importance === 3 ? p.importance : 2) as 1 | 2 | 3,
    difficulty: (p.difficulty === 1 || p.difficulty === 3 ? p.difficulty : 2) as 1 | 2 | 3,
    weight: sum > 0 ? Math.round(((p.weight || 0) / sum) * 1000) / 10 : Math.round((100 / c.points.length) * 10) / 10,
    cost: Number.isFinite(p.minutes) && p.minutes > 0 ? Math.round(p.minutes) : 45,
    prereqs: (p.prereqs || []).map((t) => byTitle.get(t)).filter((x): x is string => !!x && x !== ids[i]),
    mastery: null,
    attempts: 0,
  }))
}

/** 某专业下已内置考点的课程名，用于在新建页标出「已内置」 */
export async function builtCourseNames(college: string, major: string): Promise<Set<string>> {
  const f = await loadSyllabus()
  const n = (s: string) => s.replace(/\s+/g, '').trim()
  const set = new Set<string>()
  f.courses
    .filter((c) => n(c.college) === n(college) && n(c.major) === n(major))
    .forEach((c) => {
      set.add(c.name)
      set.add(looseCourseName(c.name))
    })
  return set
}