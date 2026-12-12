export const uid = (p = '') => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export function todayStr(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const DATE_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

export function parseDate(s: string): Date {
  // 空串、'undefined'、旧数据缺字段一律回落到今天，绝不落到 1900-01-01
  const m = DATE_RE.exec((s || '').trim());
  if (!m) return new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return new Date();
  return new Date(y, mo - 1, d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000);
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return todayStr(d);
}

export const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
export function fmtDay(s: string): string {
  const d = parseDate(s);
  return `${d.getMonth() + 1}月${d.getDate()}日 周${WEEK[d.getDay()]}`;
}

export const LETTERS = 'ABCDEFGH';

export function clamp(x: number, a = 0, b = 1) {
  return Math.max(a, Math.min(b, x));
}

export function masteryLabel(m?: number | null): { text: string; cls: string } {
  // 未测 / 旧数据缺失 / NaN 一律按「未测」处理，不能落到「已稳固」
  if (typeof m !== 'number' || !Number.isFinite(m)) return { text: '未测', cls: 'm-none' };
  if (m < 0.4) return { text: '薄弱', cls: 'm-low' };
  if (m < 0.75) return { text: '待巩固', cls: 'm-mid' };
  return { text: '已稳固', cls: 'm-top' };
}

export const QTYPE_NAME: Record<string, string> = {
  single: '单选题',
  multi: '多选题',
  judge: '判断题',
  fill: '填空题',
  short: '简答题',
};

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** 文件名安全化：去掉路径分隔符与不可见字符 */
export function safeName(s: string): string {
  return (s || '未命名').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 80);
}

/** 读文本文件：先按 UTF-8，失败再按 GBK（Excel「另存为 CSV」在中文 Windows 上默认是 GBK） */
export async function readTextFile(f: Blob): Promise<string> {
  const buf = await f.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('gb18030').decode(buf);
  }
}
