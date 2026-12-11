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
  /** 超过上限被丢弃的数量：整包不失败，但必须告诉用户丢了什么 */
  truncated?: { pages: number; chunks: number };
}

// 兼容常见课堂平台的题型编号：1 单选 / 2 多选 / 3 投票(跳过) / 4 填空 / 5 主观 / 6 判断
const NUM_TYPE: Record<number, QType | null> = { 1: 'single', 2: 'multi', 3: null, 4: 'fill', 5: 'short', 6: 'judge' };

const PACK_MAX_CHARS = 40 * 1024 * 1024; // 40MB 文本上限
const MAX_MATERIALS = 200;
const MAX_PAGES = 2000;
const MAX_QUESTIONS = 5000;
const MAX_POINTS = 1000;
// 生成的检索块上限：6000 块约等于 20 份讲义，再多只会把浏览器内存压垮
const MAX_CHUNKS = 6000;

interface RawPack {
  format?: string;
  course?: { name?: string; description?: string; examDate?: string; progress?: string };
  materials?: { name?: string; pages?: { page?: number; text?: string }[]; text?: string }[];
  points?: { chapter?: string; title?: string; summary?: string; importance?: number; difficulty?: number; weight?: number; minutes?: number; prereqs?: string[] }[];
  questions?: { type?: string | number; problemType?: number; stem?: string; options?: (string | { key?: string; value?: string; text?: string })[]; answer?: string | string[]; explanation?: string; source?: string }[];
}

export async function parsePack(text: string): Promise<PackResult> {
  if (text.length > PACK_MAX_CHARS) throw new Error('课程包超过 40MB，请拆分后再导入');
  let j: RawPack;
  try {
    j = JSON.parse(text) as RawPack;
  } catch {
    throw new Error('课程包不是有效的 JSON');
  }
  if (!j || typeof j !== 'object') throw new Error('课程包内容为空');
  if (!['crunchpass-pack', 'crampilot-pack'].includes(j.format || '')) throw new Error('不是知舍 AI 课程包（缺少 "format": "crunchpass-pack"）');
  const name = String(j.course?.name || '').trim();
  if (!name) throw new Error('课程包缺少课程名称 course.name');
  if ((j.materials?.length || 0) > MAX_MATERIALS) throw new Error(`课件数量超过 ${MAX_MATERIALS} 份，请拆分后再导入`);
  if ((j.questions?.length || 0) > MAX_QUESTIONS) throw new Error(`题目数量超过 ${MAX_QUESTIONS} 道，请拆分后再导入`);
  if ((j.points?.length || 0) > MAX_POINTS) throw new Error(`考点数量超过 ${MAX_POINTS} 个，请拆分后再导入`);

  const materials: Material[] = [];
  const chunks: Chunk[] = [];
  let built = 0;
  let dropped = 0;
  let pageDropped = 0;
  for (const m of j.materials || []) {
    const id = uid('m_');
    const mname = String(m.name || '课件');
    const total = m.pages?.length || 0;
    if (total > MAX_PAGES) pageDropped += total - MAX_PAGES;
    const pages = total ? m.pages!.slice(0, MAX_PAGES) : [{ text: m.text || '' }];
    let chars = 0;
    let idx = 0;
    for (const p of pages) {
      const t = String(p.text || '');
      chars += t.length;
      const page = typeof p.page === 'number' && Number.isFinite(p.page) ? p.page : undefined;
      // index 在每份资料内从 0 开始，与 materials.ts 保持一致
      for (const piece of chunkText(t)) {
        if (chunks.length >= MAX_CHUNKS) { dropped += 1; continue; }
        chunks.push({ id: uid('c_'), materialId: id, materialName: mname, index: idx++, page, text: piece });
        // 每 200 块让出一次主线程，否则几千块会把界面卡成「未响应」
        if (++built % 200 === 0) await new Promise((r) => setTimeout(r, 0));
      }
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
    const dupTitle: string[] = [];
    const seenTitle = new Set<string>();
    for (const p of raw) {
      const t = String(p.title);
      if (seenTitle.has(t)) dupTitle.push(t);
      seenTitle.add(t);
    }
    if (dupTitle.length) throw new Error('课程包里考点名重复：' + Array.from(new Set(dupTitle)).slice(0, 5).join('、'));
    const ids = raw.map(() => uid('p_'));
    const byTitle = new Map(raw.map((p, i) => [String(p.title), ids[i]]));
    const sum = raw.reduce((s, p) => s + (Number(p.weight) || 0), 0);
    const l = (x: unknown): 1 | 2 | 3 => ([1, 2, 3].includes(Number(x)) ? (Number(x) as 1 | 2 | 3) : 2);
    const lost: string[] = [];
    points = raw.map((p, i) => ({
      id: ids[i],
      chapter: String(p.chapter || '未分章'),
      title: String(p.title),
      summary: String(p.summary || ''),
      importance: l(p.importance),
      difficulty: l(p.difficulty),
      weight: sum ? Math.round(((Number(p.weight) || 0) / sum) * 1000) / 10 : Math.round(1000 / raw.length) / 10,
      cost: Number(p.minutes) > 0 ? Math.round(Number(p.minutes)) : undefined,
      prereqs: (p.prereqs || [])
        .map((t) => {
          const id = byTitle.get(String(t));
          if (!id) lost.push(`${String(p.title)} → ${String(t)}`);
          return id;
        })
        .filter((x): x is string => !!x),
      mastery: null,
      attempts: 0,
    }));
    // 依赖丢失会让排期把进阶排到入门前面，必须报出来
    if (lost.length) throw new Error('课程包里这些前置考点找不到（名称要完全一致）：' + lost.slice(0, 5).join('；'));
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
    truncated: dropped || pageDropped ? { pages: pageDropped, chunks: dropped } : undefined,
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
