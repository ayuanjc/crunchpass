// 轻量本地检索：BM25 + 中文二元切分，不依赖向量模型，离线可用
import type { Chunk } from './types';

const CJK = /[㐀-鿿豈-﫿]/;

export function tokenize(text: string): string[] {
  const out: string[] = [];
  const lower = text.toLowerCase();
  // 英文/数字词
  for (const w of lower.match(/[a-z0-9_]+/g) || []) if (w.length > 1) out.push(w);
  // 中文：单字 + 二元组
  const runs = lower.match(/[㐀-鿿豈-﫿]+/g) || [];
  for (const r of runs) {
    for (let i = 0; i < r.length; i++) {
      if (i + 1 < r.length) out.push(r.slice(i, i + 2));
      else if (r.length === 1) out.push(r);
    }
  }
  return out;
}

export function chunkText(text: string, size = 700, overlap = 120): string[] {
  const clean = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return [];
  const paras = clean.split(/\n\s*\n/);
  const chunks: string[] = [];
  let cur = '';
  for (const p of paras) {
    if ((cur + '\n\n' + p).length > size && cur) {
      chunks.push(cur.trim());
      cur = cur.slice(-overlap) + '\n\n' + p;
    } else {
      cur = cur ? cur + '\n\n' + p : p;
    }
    while (cur.length > size * 1.6) {
      chunks.push(cur.slice(0, size).trim());
      cur = cur.slice(size - overlap);
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}

export interface Hit {
  chunk: Chunk;
  score: number;
}

export function search(chunks: Chunk[], query: string, k = 5): Hit[] {
  if (!chunks.length) return [];
  const q = Array.from(new Set(tokenize(query)));
  if (!q.length) return [];
  const docs = chunks.map((c) => tokenize(c.text));
  const N = docs.length;
  const avg = docs.reduce((s, d) => s + d.length, 0) / N || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) || 0) + 1);
  const k1 = 1.4, b = 0.75;
  const hits: Hit[] = docs.map((d, i) => {
    const tf = new Map<string, number>();
    for (const t of d) tf.set(t, (tf.get(t) || 0) + 1);
    let s = 0;
    for (const t of q) {
      const f = tf.get(t);
      if (!f) continue;
      const n = df.get(t) || 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avg)));
    }
    return { chunk: chunks[i], score: s };
  });
  return hits.filter((h) => h.score > 0).sort((a, b) => b.score - a.score).slice(0, k);
}

export function formatContext(hits: Hit[]): string {
  return hits
    .map((h, i) => `[${i + 1}]（${h.chunk.materialName}${h.chunk.page ? ` 第${h.chunk.page}页` : ''}）\n${h.chunk.text}`)
    .join('\n\n');
}

export const isCJK = (s: string) => CJK.test(s);
