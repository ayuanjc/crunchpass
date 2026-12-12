// 视频讲解：先只留接口，具体视频源（自制 / B 站 / 校内平台）后面接。
// 约定：Provider 拿到考点上下文，返回若干条可直接播放的地址；没有 Provider 时界面显示占位说明。
import type { Settings } from './types';

export interface VideoSource {
  id: string;
  title: string;
  /** 可直接播放的地址（mp4 / m3u8 / 带时间戳的网页都行） */
  url: string;
  poster?: string;
  /** 来源标签，显示在卡片角上 */
  provider: string;
  /** 从第几秒开始看 */
  startAt?: number;
  durationMin?: number;
}

export interface VideoContext {
  courseName: string;
  point: { id: string; chapter: string; title: string; summary: string };
}

export type VideoResolver = (ctx: VideoContext, s: Settings) => Promise<VideoSource[]>;

interface Provider { id: string; label: string; resolve: VideoResolver }

const registry = new Map<string, Provider>();

/** 注册一个视频源。内置源、用户自建服务、AI 生成结果都通过这个入口接进来 */
export function registerVideoProvider(id: string, label: string, resolve: VideoResolver): void {
  registry.set(id, { id, label, resolve });
}

export function listVideoProviders(): { id: string; label: string }[] {
  return [...registry.values()].map((p) => ({ id: p.id, label: p.label }));
}

/**
 * 取某个考点的视频。
 * 1) 设置了 videoUrl 时走 HTTP 源（GET {videoUrl}?point=&chapter=&course=，返回 {videos:[...]}）
 * 2) 否则用注册过的 Provider；一个都没注册就返回空数组，界面给占位提示。
 */
export async function resolveVideos(ctx: VideoContext, s: Settings): Promise<VideoSource[]> {
  const url = String(s.videoUrl || '').trim().replace(/\/+$/, '');
  if (url) {
    const q = new URLSearchParams({ course: ctx.courseName, point: ctx.point.title, chapter: ctx.point.chapter });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(url + '/api/videos?' + q.toString(), { signal: ctrl.signal });
      if (!res.ok) throw new Error('视频服务返回 HTTP ' + res.status);
      const data = (await res.json()) as { videos?: unknown };
      const raw = Array.isArray(data.videos) ? data.videos : [];
      // 外部服务返回的条目不可信：只留 http(s) + 有标题的，其余丢掉（界面另做一层白名单）
      return raw
        .filter((x): x is VideoSource => {
          if (!x || typeof x !== 'object') return false;
          const o = x as Record<string, unknown>;
          return typeof o.url === 'string' && /^https?:\/\//i.test(o.url) && typeof o.title === 'string' && o.title.trim() !== '';
        })
        .map((x, i) => ({
          ...x,
          id: typeof x.id === 'string' && x.id ? x.id : 'v' + i,
          provider: typeof x.provider === 'string' && x.provider ? x.provider : '外部源',
        }));
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') throw new Error('视频服务没有响应（超时）');
      throw new Error(e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(timer);
    }
  }
  const p = registry.get(String(s.videoProvider || ''));
  if (!p) return [];
  return p.resolve(ctx, s);
}

/** 默认内置一个空实现，方便界面判断「已接入但没有内容」和「压根没接」 */
registerVideoProvider('none', '未接入', async () => []);