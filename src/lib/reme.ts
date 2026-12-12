// ReMe 记忆：把「这个学生在这门课上问过什么、记过什么」沉淀成可检索的长期记忆。
// ReMe 本身可能是 MCP 服务或本地进程，crunchpass 只认一个很薄的 HTTP 契约（见 docs/reme.md），
// 用 30 行适配器就能把 MCP 的 reme_search / reme_remember 暴露出来。
import type { Settings } from './types';

export interface MemoItem {
  id?: string;
  text: string;
  score?: number;
  at?: number;
  source?: string;
  tags?: string[];
}

export interface MemoQuery {
  query: string;
  limit?: number;
  course?: string;
}

function base(s: Settings): string {
  return String(s.remeUrl || '').trim().replace(/\/+$/, '');
}

export function remeReady(s: Settings): boolean {
  return !!(s.remeEnabled && base(s));
}

async function post<T>(s: Settings, path: string, body: unknown, timeoutMs = 15000): Promise<T> {
  const b = base(s);
  if (!b) throw new Error('还没有填 ReMe 地址');
  if (!/^https?:\/\//.test(b)) throw new Error('ReMe 地址要以 http:// 或 https:// 开头');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(b + path, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(s.remeToken ? { Authorization: 'Bearer ' + s.remeToken } : {}) },
      body: JSON.stringify(body),
    });
    if (res.status === 401 || res.status === 403) throw new Error('ReMe 拒绝了这个口令');
    if (res.status === 404) throw new Error('ReMe 适配器上没有这个接口');
    if (!res.ok) throw new Error('ReMe 返回 HTTP ' + res.status);
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('ReMe 没有响应（超时）');
    throw new Error(e instanceof Error ? e.message : String(e));
  } finally {
    clearTimeout(timer);
  }
}

/** 检索记忆。失败返回空数组并带上原因，不阻断问答主流程 */
export async function remeSearch(s: Settings, q: MemoQuery): Promise<{ items: MemoItem[]; error?: string }> {
  if (!remeReady(s)) return { items: [] };
  try {
    const r = await post<{ items?: MemoItem[] }>(s, '/search', {
      query: q.query,
      limit: q.limit || 5,
      course: q.course,
    });
    return { items: Array.isArray(r.items) ? r.items.filter((x) => x && x.text) : [] };
  } catch (e) {
    return { items: [], error: e instanceof Error ? e.message : String(e) };
  }
}

/** 写一条记忆。失败不抛异常，返回 { ok:false, error } */
export async function remeRemember(
  s: Settings,
  item: { text: string; source?: string; tags?: string[]; course?: string }
): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (!remeReady(s)) return { ok: false, error: '没有启用 ReMe' };
  if (!String(item.text || '').trim()) return { ok: false, error: '内容为空' };
  try {
    const r = await post<{ id?: string }>(s, '/remember', {
      text: String(item.text).slice(0, 8000),
      source: item.source || 'crunchpass',
      tags: item.tags,
      course: item.course,
    });
    return { ok: true, id: r.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** 把检索结果拼成一段可塞进 prompt 的上下文 */
export function memosToContext(items: MemoItem[]): string {
  if (!items.length) return '';
  return items
    .slice(0, 5)
    .map((x, i) => '[' + (i + 1) + '] ' + String(x.text).replace(/\s+/g, ' ').slice(0, 400))
    .join('\n');
}

/** 冒烟测试：写一条再读回来 */
export async function pingReme(s: Settings): Promise<string> {
  const w = await remeRemember(s, { text: 'crunchpass 连接测试 ' + new Date().toISOString(), source: 'ping' });
  if (!w.ok) throw new Error(w.error || '写入失败');
  const r = await remeSearch(s, { query: 'crunchpass 连接测试', limit: 3 });
  if (r.error) throw new Error(r.error);
  return '写入成功，检索回 ' + r.items.length + ' 条';
}