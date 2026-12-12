// 共享资料：把本课程的资料发布到自建服务，同课程的同学可以在「资料与设置」里一键引用。
// 设计原则与课表服务一致：只定义只读/写入契约，不绑任何第三方平台；服务端由用户自己部署。
import type { Chunk, Material, SharedItem } from './types';

export interface ShareOptions {
  baseUrl?: string;
  token?: string;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT = 15000;

function base(u?: string): string {
  return String(u || '').trim().replace(/\/+$/, '');
}

/** FNV-1a 32 位：课程指纹只用来分组，不需要抗碰撞 */
function hash32(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * 课程指纹：同一门课（课程名归一化后相同）落在同一个 key 上。
 * 去掉空格、书名号、括号写法差异和下/上册后缀，「数据结构」和「数据结构（上）」算同一门。
 */
export function courseKey(course: { name: string }): string {
  const norm = String(course.name || '')
    .trim()
    .toLowerCase()
    .replace(/[\s《》()（）\-—_·]/g, '')
    .replace(/(上|下|i{1,3}|Ⅰ|Ⅱ|Ⅲ)$/g, '');
  return hash32(norm || 'untitled');
}

function errText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m || '未知错误';
}

async function call<T>(opt: ShareOptions, path: string, init?: RequestInit, notFound = '共享服务上没有这个接口'): Promise<T> {
  const b = base(opt.baseUrl);
  if (!b) throw new Error('还没有填共享服务地址，先在「设置」里填');
  if (!/^https?:\/\//.test(b)) throw new Error('共享服务地址要以 http:// 或 https:// 开头');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opt.timeoutMs || DEFAULT_TIMEOUT);
  try {
    const res = await fetch(b + path, {
      ...init,
      signal: ctrl.signal,
      headers: {
        // GET 不带 Content-Type：简单请求不触发预检，桌面版 file:// 下更稳
        ...(init && init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(opt.token ? { Authorization: 'Bearer ' + opt.token } : {}),
        ...((init && init.headers) || {}),
      },
    });
    if (res.status === 401 || res.status === 403) throw new Error('共享服务拒绝了这个口令');
    if (res.status === 404) throw new Error(notFound);
    if (res.status === 413) throw new Error('资料太大，超出了服务器允许的上限');
    if (res.status === 429) throw new Error('请求太频繁，过一会儿再试');
    if (!res.ok) throw new Error('共享服务返回 HTTP ' + res.status);
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('共享服务没有响应（超时）');
    throw new Error(errText(e));
  } finally {
    clearTimeout(timer);
  }
}

/** 列出同一门课下大家共享的资料 */
export async function listShared(opt: ShareOptions, key: string): Promise<SharedItem[]> {
  const r = await call<{ items?: unknown }>(opt, '/api/share?key=' + encodeURIComponent(key));
  const raw = Array.isArray(r.items) ? r.items : [];
  // 服务端可能是别人搭的：逐项验形状，别把 undefined 漏给 UI
  return raw.filter((x): x is SharedItem => {
    if (!x || typeof x !== 'object') return false;
    const o = x as Record<string, unknown>;
    return typeof o.id === 'string' && typeof o.name === 'string';
  });
}

/** 取一条共享资料的完整内容（含检索片段） */
export async function fetchShared(opt: ShareOptions, key: string, id: string): Promise<{ material: Material; chunks: Chunk[] }> {
  const r = await call<{ material: Material; chunks: Chunk[] }>(
    opt,
    '/api/share/item?key=' + encodeURIComponent(key) + '&id=' + encodeURIComponent(id),
    undefined,
    '这条资料已被删除，或者共享服务重启过'
  );
  if (!r || !r.material || !Array.isArray(r.chunks)) throw new Error('共享服务返回的资料格式不对');
  return r;
}

/** 把本课程的一份资料发布上去 */
export async function publishShared(
  opt: ShareOptions,
  key: string,
  material: Material,
  chunks: Chunk[],
  owner: string
): Promise<{ id: string }> {
  const body = {
    key,
    owner: String(owner || '匿名同学').slice(0, 40),
    material: { name: material.name, chars: material.chars, size: material.size },
    chunks: chunks.map((c) => ({ index: c.index, page: c.page, text: c.text })),
  };
  // 发布可能带 2MB 正文：单独放宽超时（默认 15s 在上行不足 1Mbps 时必超），不能塞进 RequestInit
  return call<{ id: string; chars?: number; chunks?: number; truncated?: boolean }>(
    { ...opt, timeoutMs: Math.max(60000, opt.timeoutMs || 0) },
    '/api/share',
    { method: 'POST', body: JSON.stringify(body) },
    '共享服务上没有发布接口'
  );
}

/** 把共享资料转成本地可用的 Material + Chunk（换上新 id，避免和本地撞车） */
export function asLocal(material: Material, chunks: Chunk[], courseId: string, stamp: number): { material: Material; chunks: Chunk[] } {
  // 用课程 id 前缀 + 时间戳 + 随机串：同一毫秒导两条也不会撞 id，还能看出是哪门课带过来的
  const tag = String(courseId || '').replace(/^course_/, '').slice(0, 6) || 'x';
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 6) : Math.random().toString(36).slice(2, 8);
  const mid = 'mat_' + tag + '_' + stamp.toString(36) + '_' + rnd;
  return {
    material: { ...material, id: mid, addedAt: stamp },
    chunks: chunks.map((c, i) => ({ ...c, id: 'ck_' + stamp.toString(36) + '_' + i, materialId: mid, materialName: material.name })),
  };
}