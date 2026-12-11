// 考点表 CSV 导入/导出：让同学在 Excel 里人工校对考点图谱（章节、占分、耗时、前置依赖），再导回来
import type { KnowledgePoint } from './types';
import { uid } from './util';

export const CSV_HEADER = ['章节', '考点', '说明', '重要度(1-3)', '难度(1-3)', '占分%', '学习分钟', '前置考点(用、分隔)'];

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell === '') {
      // 只有单元格开头（引号前没有内容）才进入引号态，否则中间的引号按字面量处理
      q = true;
    } else if (c === ',' || c === '\t') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (q) throw new Error('CSV 里有没闭合的双引号，请检查第 ' + (rows.length + 1) + ' 行');
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const lvl = (s: string, d: 1 | 2 | 3): 1 | 2 | 3 => (['1', '2', '3'].includes(s.trim()) ? (Number(s) as 1 | 2 | 3) : d);

/** 兼容 "12"、"12%"、"12 %" 三种写法 */
function num(s: string | undefined): number {
  const v = parseFloat(String(s ?? '').replace(/[%％,\s]/g, ''));
  return Number.isFinite(v) ? v : 0;
}

const isHeaderRow = (r: string[]) => r.slice(0, 4).some((x) => /考点|章节|说明|重要度/.test(x || ''));

/** 解析考点表；保留同名考点已有的掌握度 */
export function pointsFromCsv(text: string, existing: KnowledgePoint[] = []): KnowledgePoint[] {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('表格是空的');
  const body = isHeaderRow(rows[0]) ? rows.slice(1) : rows;
  const seen = new Set<string>();
  const dup: string[] = [];
  const pts = body
    .filter((r) => (r[1] || '').trim())
    .map((r) => {
      const title = r[1].trim();
      if (seen.has(title)) dup.push(title);
      seen.add(title);
      const old = existing.find((p) => p.title === title);
      return {
        id: old?.id || uid('p_'),
        chapter: (r[0] || '未分章').trim(),
        title,
        summary: (r[2] || '').trim(),
        importance: lvl(r[3] || '', 2),
        difficulty: lvl(r[4] || '', 2),
        weight: Math.max(0, num(r[5])),
        cost: num(r[6]) > 0 ? Math.round(num(r[6])) : undefined,
        prereqs: [] as string[],
        mastery: old?.mastery ?? null,
        attempts: old?.attempts ?? 0,
        _pre: (r[7] || '').split(/[、,，;；/]/).map((x) => x.trim()).filter(Boolean),
      };
    });
  if (!pts.length) throw new Error('没有读到考点（第 2 列「考点」不能为空）');
  // 同名考点会共用同一个 id，直接断掉
  if (dup.length) throw new Error('考点名重复了，请改成唯一名称：' + Array.from(new Set(dup)).slice(0, 5).join('、'));
  const idByTitle = new Map(pts.map((p) => [p.title, p.id]));
  const missing: string[] = [];
  for (const p of pts) {
    p.prereqs = p._pre.map((t) => idByTitle.get(t) || (missing.push(`${p.title} → ${t}`), '')).filter(Boolean);
  }
  if (missing.length) throw new Error('这些前置考点在表里找不到（名称要和「考点」列完全一致）：' + missing.slice(0, 5).join('；'));
  const sum = pts.reduce((s, p) => s + p.weight, 0);
  const out: KnowledgePoint[] = pts.map(({ _pre, ...p }) => ({ ...p, weight: sum ? Math.round((p.weight / sum) * 1000) / 10 : Math.round(1000 / pts.length) / 10 }));
  // 前置依赖不能成环
  const byId = new Map(out.map((p) => [p.id, p]));
  const done = new Set<string>();
  const visiting = new Set<string>();
  const dfs = (id: string): void => {
    if (done.has(id)) return;
    if (visiting.has(id)) throw new Error('前置依赖成环了：' + (byId.get(id)?.title || id));
    visiting.add(id);
    (byId.get(id)?.prereqs || []).forEach(dfs);
    visiting.delete(id);
    done.add(id);
  };
  out.forEach((p) => dfs(p.id));
  return out;
}

/** 导出时给公式前缀加单引号，防止 Excel 把不可信文本当公式执行 */
const defuse = (s: string) => (/^[=+\-@\t\r]/.test(s) ? "'" + s : s);

export function pointsToCsv(points: KnowledgePoint[]): string {
  const esc = (s: unknown) => {
    const v = defuse(String(s ?? ''));
    return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const title = (id: string) => points.find((p) => p.id === id)?.title || '';
  const lines = [CSV_HEADER, ...points.map((p) => [p.chapter, p.title, p.summary, p.importance, p.difficulty, p.weight, p.cost ?? '', p.prereqs.map(title).join('、')])];
  return '﻿' + lines.map((r) => r.map(esc).join(',')).join('\r\n');
}
