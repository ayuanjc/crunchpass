// Obsidian 互通：把课程导出成 Markdown（可直接放进 vault），也支持把带批注的 Markdown 导回来。
// 约定：一个考点一个二级标题；批注用 Callout（> [!note]）；高亮用 ==文字==；标签用 #标签。
import type { Course, Note } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
function stamp(t: number): string {
  const d = new Date(t);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function noteBlock(n: Note): string {
  const head = n.color === 'green' ? 'tip' : n.color === 'blue' ? 'info' : n.color === 'pink' ? 'danger' : 'note';
  const lines: string[] = [];
  lines.push('> [!' + head + '] 批注 · ' + stamp(n.createdAt));
  if (n.quote) lines.push('> ==' + n.quote.replace(/\n/g, ' ') + '==');
  for (const l of String(n.body || '').split('\n')) lines.push('> ' + l);
  if (n.tags && n.tags.length) lines.push('> ' + n.tags.map((t) => '#' + t).join(' '));
  return lines.join('\n');
}

/** 单文件汇总：一个 md 装下整门课，适合直接拖进 Obsidian 或发给同学 */
export function courseToMarkdown(course: Course, author = ''): string {
  const out: string[] = [];
  out.push('---');
  out.push('title: "' + course.name.replace(/"/g, "'") + '"');
  out.push('course: crunchpass');
  out.push('exam: ' + (course.examDate || ''));
  out.push('points: ' + course.points.length);
  out.push('tags: [crunchpass, 复习笔记]');
  if (author) out.push('author: "' + author + '"');
  out.push('exported: ' + new Date().toISOString());
  out.push('---');
  out.push('');
  out.push('# ' + course.name);
  if (course.description) out.push('', '> ' + course.description.replace(/\n/g, ' '));
  out.push('', '共 ' + course.points.length + ' 个考点，考试日期 ' + (course.examDate || '未设置') + '。');

  const byPoint = new Map<string, Note[]>();
  for (const n of course.notes || []) {
    const arr = byPoint.get(n.pointId) || [];
    arr.push(n);
    byPoint.set(n.pointId, arr);
  }

  for (const p of course.points) {
    out.push('', '## ' + p.title);
    out.push('', '-' + p.chapter + ' · 重要度 ' + p.importance + ' · 占分 ' + p.weight + '%');
    if (p.summary) out.push('', p.summary);
    const m = p.mastery;
    out.push('', '> 掌握度：' + (m === null || m === undefined ? '未测' : Math.round(m * 100) + '%'));
    const ls = course.lessons[p.id];
    if (ls && ls.content) {
      const brief = String(ls.content).split('\n').filter((l) => l.trim() && !l.startsWith('```') && !l.startsWith('#')).slice(0, 4).join(' ');
      if (brief) out.push('', '摘要：' + brief.slice(0, 200));
    }
    for (const n of byPoint.get(p.id) || []) out.push('', noteBlock(n));
  }
  // 考点被「重新梳理」换掉后，旧笔记的 pointId 会指向不存在的考点；这一节保证它们不会凭空消失
  const liveIds = new Set(course.points.map((p) => p.id));
  const orphan = (course.notes || []).filter((n) => !liveIds.has(n.pointId));
  if (orphan.length) {
    out.push('', '## 未归类笔记', '', '这些笔记原来的考点已经不在当前清单里（通常是重新梳理过考点）。');
    for (const n of orphan) out.push('', noteBlock(n));
  }
  out.push('', '---', '', '由 知舍 AI（CrunchPass）导出 · ' + stamp(Date.now()));
  return out.join('\n');
}

/** 分文件导出：每个考点一个 md，文件名即考点名，放进 vault 就是一个「复习」文件夹 */
export function courseToFiles(course: Course, author = ''): { name: string; content: string }[] {
  const safe = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  const byPoint = new Map<string, Note[]>();
  for (const n of course.notes || []) {
    const arr = byPoint.get(n.pointId) || [];
    arr.push(n);
    byPoint.set(n.pointId, arr);
  }
  // 同名考点（或清洗后同名）会互相覆盖，重名时追加序号
  const used = new Map<string, number>();
  return course.points.map((p) => {
    const lines: string[] = [];
    lines.push('---');
    lines.push('title: "' + p.title.replace(/"/g, "'") + '"');
    lines.push('course: "' + course.name.replace(/"/g, "'") + '"');
    lines.push('chapter: "' + p.chapter.replace(/"/g, "'") + '"');
    lines.push('importance: ' + p.importance);
    lines.push('weight: ' + p.weight);
    lines.push('mastery: ' + (p.mastery === null || p.mastery === undefined ? 'null' : p.mastery));
    lines.push('tags: [crunchpass, "' + safe(p.chapter) + '"]');
    if (author) lines.push('author: "' + author + '"');
    lines.push('---');
    lines.push('');
    lines.push('# ' + p.title);
    lines.push('', '[[' + course.name + ']]');
    if (p.summary) lines.push('', p.summary);
    for (const n of byPoint.get(p.id) || []) lines.push('', noteBlock(n));
    const base = safe(p.title) || '未命名考点';
    const seq = (used.get(base) || 0) + 1;
    used.set(base, seq);
    return { name: (seq > 1 ? base + '-' + seq : base) + '.md', content: lines.join('\n') };
  });
}

export interface ParsedNote { quote?: string; body: string; color?: Note['color']; tags?: string[] }

/** 从 Markdown 里解析批注：兼容 Obsidian Callout、纯引用块和 ==高亮== */
export function parseMarkdownNotes(text: string): ParsedNote[] {
  const lines = String(text || '').split(/\r?\n/);
  const notes: ParsedNote[] = [];
  let cur: { head?: string; body: string[] } | null = null;
  const flush = () => {
    if (!cur) return;
    const bodyLines = cur.body.map((l) => l.replace(/^>\s?/, '')).filter((l) => l.trim());
    if (bodyLines.length) {
      const quote = bodyLines.find((l) => /^==.+==$/.test(l.trim()));
      const rest = bodyLines.filter((l) => l !== quote);
      const tags = rest.join(' ').match(/#[\u4e00-\u9fa5A-Za-z0-9_-]+/g) || [];
      const color = /tip|success/i.test(cur.head || '') ? 'green' : /info|abstract/i.test(cur.head || '') ? 'blue' : /danger|warning|caution/i.test(cur.head || '') ? 'pink' : 'yellow';
      notes.push({
        quote: quote ? quote.replace(/^==|==$/g, '').trim() : undefined,
        // 只剔除「整行只有标签」的行：全局删 # 会吃掉 #include、## 子标题和 URL 片段
        body: rest.filter((l) => !/^#[\u4e00-\u9fa5A-Za-z0-9_-]+(\s+#[\u4e00-\u9fa5A-Za-z0-9_-]+)*\s*$/.test(l.trim())).join('\n').trim(),
        color,
        tags: tags.map((t) => t.slice(1)),
      });
    }
    cur = null;
  };
  for (const line of lines) {
    const isCallout = /^>\s*\[![a-zA-Z]+\]/.test(line);
    if (isCallout) { flush(); cur = { head: line, body: [] }; continue; }
    if (cur && /^>/.test(line)) { cur.body.push(line); continue; }
    if (/^==.+==$/.test(line.trim())) { flush(); notes.push({ quote: line.trim().replace(/^==|==$/g, ''), body: '' }); continue; }
    flush();
  }
  flush();
  return notes.filter((n) => n.body || n.quote);
}

/** 把导入的批注挂到考点上：先按标题精确匹配，再退化为包含匹配 */
export function matchPointTitle(titles: string[], hint: string): string | null {
  const h = String(hint || '').trim();
  if (!h) return null;
  const exact = titles.find((t) => t === h);
  if (exact) return exact;
  const inc = titles.find((t) => t.includes(h) || h.includes(t));
  return inc || null;
}