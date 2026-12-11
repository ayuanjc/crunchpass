// 课程资料解析：PDF / Word / Markdown / TXT，全部在本地完成，不上传
import type { Chunk, Material } from './types';
import { chunkText } from './retrieval';
import { uid } from './util';

interface PageText {
  page?: number;
  text: string;
}

async function parsePdf(buf: ArrayBuffer): Promise<PageText[]> {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const base = new URL('./pdfjs/', location.href).href;
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buf),
    cMapUrl: base + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: base + 'standard_fonts/',
  }).promise;
  const pages: PageText[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let line = '';
    let lastY: number | null = null;
    const lines: string[] = [];
    for (const it of tc.items as { str: string; transform: number[]; hasEOL?: boolean }[]) {
      const y = it.transform?.[5];
      if (lastY !== null && y !== undefined && Math.abs(y - lastY) > 2) {
        lines.push(line);
        line = '';
      }
      line += it.str;
      if (it.hasEOL) {
        lines.push(line);
        line = '';
      }
      lastY = y ?? lastY;
    }
    if (line) lines.push(line);
    pages.push({ page: i, text: lines.join('\n') });
  }
  return pages;
}

async function parseDocx(buf: ArrayBuffer): Promise<PageText[]> {
  const mammoth = await import('mammoth');
  const r = await mammoth.extractRawText({ arrayBuffer: buf });
  return [{ text: r.value }];
}

export const ACCEPT = '.pdf,.docx,.md,.markdown,.txt';

export async function parseFile(file: File): Promise<{ material: Material; chunks: Chunk[] }> {
  const name = file.name;
  const ext = name.split('.').pop()?.toLowerCase() || '';
  const buf = await file.arrayBuffer();
  let pages: PageText[];
  if (ext === 'pdf') pages = await parsePdf(buf);
  else if (ext === 'docx') pages = await parseDocx(buf);
  else if (['md', 'markdown', 'txt'].includes(ext)) pages = [{ text: new TextDecoder('utf-8').decode(buf) }];
  else throw new Error(`暂不支持 .${ext} 格式（支持 PDF、Word .docx、Markdown、TXT）`);

  const materialId = uid('m_');
  const chunks: Chunk[] = [];
  let chars = 0;
  for (const p of pages) {
    chars += p.text.length;
    for (const t of chunkText(p.text)) {
      chunks.push({ id: uid('c_'), materialId, materialName: name, index: chunks.length, page: p.page, text: t });
    }
  }
  if (chars < 20) throw new Error(`「${name}」里没有读到文字。如果是扫描版 PDF，需要先做文字识别（OCR）。`);
  return { material: { id: materialId, name, size: file.size, chars, addedAt: Date.now() }, chunks };
}

/** 为考点提取选取有代表性的资料片段：均匀抽样 + 优先含标题特征的片段 */
export function sampleForOutline(chunks: Chunk[], budget = 12000): string {
  if (!chunks.length) return '';
  const headingLike = (t: string) => /^(第[一二三四五六七八九十百\d]+[章节讲]|\d+(\.\d+)*\s|[一二三四五六七八九十]+、|#)/m.test(t);
  const picked = new Set<number>();
  chunks.forEach((c, i) => headingLike(c.text) && picked.add(i));
  const step = Math.max(1, Math.floor(chunks.length / 30));
  for (let i = 0; i < chunks.length; i += step) picked.add(i);
  let out = '';
  for (const i of Array.from(picked).sort((a, b) => a - b)) {
    const c = chunks[i];
    const piece = `【${c.materialName}${c.page ? ' p' + c.page : ''}】${c.text.slice(0, 450)}\n`;
    if (out.length + piece.length > budget) break;
    out += piece;
  }
  return out;
}
