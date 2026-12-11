export const uid = (p = '') => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export function todayStr(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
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

export function masteryLabel(m: number | null): { text: string; cls: string } {
  if (m === null) return { text: '未测', cls: 'm-none' };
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
