/**
 * 课表服务客户端：从用户自建后端拉本人本学期的课程列表。
 * 后端只需要一个 GET /api/roster?token=xxx，返回下列任意一种 JSON：
 *   { "courses": [ { "name": "数据结构", "teacher": "张三" } ] }
 *   [ { "name": "数据结构" } ]
 *   { "data": [ { "name": "数据结构" } ] }
 * 拿不到就抛中文错误，UI 退回到「粘贴课表」的手动路径。
 */
import { parseTimetable, rankParsed, type ParsedCourse } from './timetable';

export interface RosterOptions {
  baseUrl?: string;
  token?: string;
  timeoutMs?: number;
}

export function rosterBase(u?: string): string {
  return String(u || '').trim().replace(/\/+$/, '');
}

function pickName(x: unknown): string {
  if (typeof x === 'string') return x.trim();
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>;
    for (const k of ['name', 'course', 'courseName', 'course_name', 'title']) {
      const v = o[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
  }
  return '';
}

function pickTeacher(x: unknown): string | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const o = x as Record<string, unknown>;
  for (const k of ['teacher', 'teacherName', 'teacher_name', 'instructor']) {
    const v = o[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
}

/** 拉课表。成功返回课程列表；网络/口令/格式问题抛 Error（中文提示）。 */
export async function fetchRoster(opt: RosterOptions): Promise<ParsedCourse[]> {
  const base = rosterBase(opt.baseUrl);
  if (!base) throw new Error('还没有填课表服务地址，先在「设置」里填');
  if (!/^https?:\/\//i.test(base)) throw new Error('课表服务地址要以 http:// 或 https:// 开头');

  const url = base + '/api/roster' + (opt.token ? '?token=' + encodeURIComponent(opt.token) : '');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opt.timeoutMs || 15000);
  let res: Response;
  try {
    res = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' } });
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    throw new Error(/abort/i.test(m) ? '课表服务没有响应（超时），检查地址和网络' : '连不上课表服务：' + m);
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 401 || res.status === 403) throw new Error('口令不对，服务器拒绝返回课表');
  if (res.status === 404) throw new Error('课表服务上没有 /api/roster 这个接口');
  if (!res.ok) throw new Error('课表服务返回 HTTP ' + res.status);

  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    // 有些后端直接吐纯文本课表，顺手兜一下
    const fb = rankParsed(parseTimetable(text));
    if (fb.length) return fb;
    throw new Error('课表服务返回的不是 JSON');
  }

  const obj = data as Record<string, unknown>;
  const arr: unknown[] = Array.isArray(data)
    ? data
    : Array.isArray(obj?.courses)
      ? (obj.courses as unknown[])
      : Array.isArray(obj?.data)
        ? (obj.data as unknown[])
        : [];

  const out: ParsedCourse[] = [];
  const seen = new Set<string>();
  for (const item of arr) {
    const name = pickName(item);
    const key = name.replace(/\s+/g, '');
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, teacher: pickTeacher(item), raw: typeof item === 'string' ? item : JSON.stringify(item) });
  }
  if (!out.length) throw new Error('课表是空的：服务器没返回任何课程');
  return out;
}