// 课程包（crunchpass-pack）导入：让外部工具（例如从课堂平台导出课件文字和随堂小测）把数据交给 CramPilot。
// App 本身不包含任何第三方平台的协议代码，只认这个公开格式。格式说明见 docs/course-pack.md
import type { Chunk, KnowledgePoint, Material, QType, Question } from './types';
import { chunkText, search } from './retrieval';
import { normalizeQuestion } from './ai';
import { uid } from './util';

export interface PackResult {
  name: string;
  description: string;
  examDate?: string;
  progressNote?: string;
  materials: Material[];
  chunks: Chunk[];
  questions: Question[];
  points?: KnowledgePoint[]; // 课程包自带的精标考点图谱（有则跳过 AI 梳理）
}

// 兼容常见课堂平台的题型编号：1 单选 / 2 多选 / 3 投票(跳过) / 4 填空 / 5 主观 / 6 判断
const NUM_TYPE: Record<number, QType | null> = { 1: 'single', 2: 'multi', 3: null, 4: 'fill', 5: 'short', 6: 'judge' };

interface RawPack {
  format?: string;
  course?: { name?: string; description?: string; examDate?: string; progress?: string };
  materials?: { name?: string; pages?: { page?: number; text?: string }[]; text?: string }[];
  points?: { chapter?: string; title?: string; summary?: string; importance?: number; difficulty?: number; weight?: number; minutes?: number; prereqs?: string[] }[];
  questions?: { type?: string | number; problemType?: number; stem?: string; options?: (string | { key?: string; value?: string; text?: string })[]; answer?: string | string[]; explanation?: string; source?: string }[];
}

export function parsePack(text: string): PackResult {
  const j = JSON.parse(text) as RawPack;
  if (!['crunchpass-pack', 'crampilot-pack'].includes(j.format || '')) throw new Error('不是知舍 AI 课程包（缺少 "format": "crunchpass-pack"）');
  const name = String(j.course?.name || '').trim();
  if (!name) throw new Error('课程包缺少课程名称 course.name');

  const materials: Material[] = [];
  const chunks: Chunk[] = [];
  for (const m of j.materials || []) {
    const id = uid('m_');
    const mname = String(m.name || '课件');
    const pages = m.pages?.length ? m.pages : [{ text: m.text || '' }];
    let chars = 0;
    for (const p of pages) {
      const t = String(p.text || '');
      chars += t.length;
      for (const piece of chunkText(t)) chunks.push({ id: uid('c_'), materialId: id, materialName: mname, index: chunks.length, page: p.page, text: piece });
    }
    if (chars) materials.push({ id, name: mname, size: chars * 3, chars, addedAt: Date.now() });
  }

  const questions: Question[] = [];
  for (const q of j.questions || []) {
    const t = typeof q.type === 'number' ? NUM_TYPE[q.type] : q.problemType ? NUM_TYPE[q.problemType] : (q.type as QType);
    if (!t) continue;
    const options = q.options?.map((o) => (typeof o === 'string' ? o : String(o.value ?? o.text ?? '')));
    const nq = normalizeQuestion({ type: t, stem: q.stem, options, answer: q.answer, explanation: q.explanation }, '', ['single', 'multi', 'judge', 'fill', 'short']);
    if (nq) questions.push({ ...nq, source: q.source || '校本真题' });
  }

  let points: KnowledgePoint[] | undefined;
  if (j.points?.length) {
    const raw = j.points.filter((p) => p.title);
    const ids = raw.map(() => uid('p_'));
    const byTitle = new Map(raw.map((p, i) => [String(p.title), ids[i]]));
    const sum = raw.reduce((s, p) => s + (Number(p.weight) || 0), 0);
    const l = (x: unknown): 1 | 2 | 3 => ([1, 2, 3].includes(Number(x)) ? (Number(x) as 1 | 2 | 3) : 2);
    points = raw.map((p, i) => ({
      id: ids[i],
      chapter: String(p.chapter || '未分章'),
      title: String(p.title),
      summary: String(p.summary || ''),
      importance: l(p.importance),
      difficulty: l(p.difficulty),
      weight: sum ? Math.round(((Number(p.weight) || 0) / sum) * 1000) / 10 : Math.round(1000 / raw.length) / 10,
      cost: Number(p.minutes) > 0 ? Math.round(Number(p.minutes)) : undefined,
      prereqs: (p.prereqs || []).map((t) => byTitle.get(String(t))).filter((x): x is string => !!x),
      mastery: null,
      attempts: 0,
    }));
  }

  return {
    points,
    name,
    description: String(j.course?.description || ''),
    examDate: /^\d{4}-\d{2}-\d{2}$/.test(j.course?.examDate || '') ? j.course!.examDate : undefined,
    progressNote: j.course?.progress,
    materials,
    chunks,
    questions,
  };
}

/** 把校本题挂到最相关的考点上 */
export function attachToPoints(qs: Question[], points: KnowledgePoint[]): Question[] {
  if (!points.length) return qs;
  const pseudo: Chunk[] = points.map((p, i) => ({ id: p.id, materialId: '', materialName: '', index: i, text: `${p.title} ${p.title} ${p.summary} ${p.chapter}` }));
  return qs.map((q) => {
    const hit = search(pseudo, q.stem + ' ' + (q.options || []).join(' '), 1)[0];
    return { ...q, pointId: hit ? hit.chunk.id : q.pointId || points[0].id };
  });
}
