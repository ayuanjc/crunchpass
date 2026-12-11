// 课程资料解析：PDF / Word / PowerPoint / Markdown / TXT，全部在本地完成，不上传
import type { Chunk, Material } from './types';
import { chunkText } from './retrieval';
import { uid } from './util';

interface PageText {
  page?: number;
  text: string;
}

const MAX_BYTES = 60 * 1024 * 1024;
const MAX_PDF_PAGES = 800;

async function parsePdf(buf: ArrayBuffer): Promise<PageText[]> {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const base = new URL('./pdfjs/', location.href).href;
  const task = pdfjs.getDocument({
    data: new Uint8Array(buf),
    cMapUrl: base + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: base + 'standard_fonts/',
  });
  const doc = await task.promise;
  try {
    const n = Math.min(doc.numPages, MAX_PDF_PAGES);
    const pages: PageText[] = [];
    for (let i = 1; i <= n; i++) {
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
      page.cleanup();
      // 每 5 页让出主线程，避免大 PDF 卡成「未响应」
      if (i % 5 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return pages;
  } finally {
    // 不销毁 loadingTask 会让反复导入不断累积内存
    await task.destroy().catch(() => {});
  }
}

async function parseDocx(buf: ArrayBuffer): Promise<PageText[]> {
  const mammoth = await import('mammoth');
  const r = await mammoth.extractRawText({ arrayBuffer: buf });
  return [{ text: r.value }];
}

/** 从 PowerPoint XML 里按段落抽文字：同一 <a:p> 内的多个 run 合成一行，避免被拆碎 */
function slideText(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const paras = doc.getElementsByTagName('a:p');
  const lines: string[] = [];
  for (let i = 0; i < paras.length; i++) {
    const runs = paras[i].getElementsByTagName('a:t');
    let line = '';
    for (let j = 0; j < runs.length; j++) line += runs[j].textContent || '';
    if (line.trim()) lines.push(line.trim());
  }
  return lines.join('\n');
}

async function parsePptx(buf: ArrayBuffer): Promise<PageText[]> {
  const JSZip = (await import('jszip')).default;
  let zip: Awaited<ReturnType<typeof JSZip.loadAsync>>;
  try {
    zip = await JSZip.loadAsync(buf);
  } catch {
    throw new Error('这个 .pptx 打不开：可能已加密或不是有效的 PowerPoint 文件');
  }
  const num = (n: string) => Number((n.match(/\d+/) || ['0'])[0]) || 0;
  const slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => num(a.split('/').pop() || '') - num(b.split('/').pop() || ''));
  if (!slides.length) throw new Error('这个 .pptx 里没有找到幻灯片');
  const limit = Math.min(slides.length, 500);
  const pages: PageText[] = [];
  for (let i = 0; i < limit; i++) {
    const name = slides[i];
    const xml = await zip.file(name)!.async('string');
    let text = slideText(xml);
    // 备注页里常写着老师补充的考点，按 rels 精确对应第几页，对不上就不猜
    try {
      const k = num(name.split('/').pop() || '');
      const rels = zip.file(`ppt/slides/_rels/slide${k}.xml.rels`);
      const rel = rels ? await rels.async('string') : '';
      const hit = rel.match(/Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/);
      const noteFile = hit ? zip.file('ppt/notesSlides/' + hit[1]) : null;
      const note = noteFile ? slideText(await noteFile.async('string')) : '';
      if (note) text += (text ? '\n' : '') + '【备注】' + note;
    } catch {
      // 备注读取失败不影响正文
    }
    pages.push({ page: i + 1, text });
    if (i % 10 === 9) await new Promise((r) => setTimeout(r, 0));
  }
  return pages;
}

/** UTF-8 优先，失败回落 GB18030；替换字符过多视为编码不明，报错而不是喂给模型 */
function decodeText(buf: ArrayBuffer, name: string): string {
  let text = '';
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    try {
      text = new TextDecoder('gb18030').decode(buf);
    } catch {
      throw new Error(`「${name}」的文本编码无法识别，请另存为 UTF-8 后重试`);
    }
  }
  const bad = (text.match(/\uFFFD/g) || []).length;
  if (text.length > 200 && bad / text.length > 0.01) {
    throw new Error(`「${name}」解码后出现大量乱码（${Math.round((bad / text.length) * 100)}%），请另存为 UTF-8 编码后重试`);
  }
  return text;
}

export const ACCEPT = '.pdf,.docx,.pptx,.md,.markdown,.txt';

export async function parseFile(file: File): Promise<{ material: Material; chunks: Chunk[] }> {
  const name = file.name;
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (!['pdf', 'docx', 'pptx', 'md', 'markdown', 'txt'].includes(ext)) {
    throw new Error(`暂不支持 .${ext || '无扩展名'} 格式（支持 PDF、Word .docx、PowerPoint .pptx、Markdown、TXT）`);
  }
  if (file.size > MAX_BYTES) throw new Error(`「${name}」超过 60MB，请拆分后再导入`);
  if (file.size === 0) throw new Error(`「${name}」是空文件`);
  const buf = await file.arrayBuffer();
  let pages: PageText[];
  if (ext === 'pdf') pages = await parsePdf(buf);
  else if (ext === 'docx') pages = await parseDocx(buf);
  else if (ext === 'pptx') pages = await parsePptx(buf);
  else pages = [{ text: decodeText(buf, name) }];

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
    if (!c) continue;
    const piece = `【${c.materialName}${c.page ? ' p' + c.page : ''}】${c.text.slice(0, 450)}\n`;
    if (out.length + piece.length > budget) break;
    out += piece;
  }
  return out;
}
