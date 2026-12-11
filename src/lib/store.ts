// 本地持久化：课程存 IndexedDB，设置存 localStorage；桌面版的 API Key 用系统加密存储
import { get, set, del } from 'idb-keyval';
import { useSyncExternalStore } from 'react';
import type { Chunk, Course, Settings } from './types';
import { PROVIDERS } from './llm';

const SETTINGS_KEY = 'crampilot.settings';

export const DEFAULT_SETTINGS: Settings = {
  provider: 'demo',
  baseUrl: 'demo',
  model: 'demo',
  apiKey: '',
  temperature: 0.4,
};

// ---------- 简单的全局状态 ----------
type Listener = () => void;
function createStore<T>(initial: T) {
  let state = initial;
  const ls = new Set<Listener>();
  return {
    get: () => state,
    set: (v: T) => {
      state = v;
      ls.forEach((l) => l());
    },
    subscribe: (l: Listener) => {
      ls.add(l);
      return () => ls.delete(l);
    },
  };
}

const settingsStore = createStore<Settings>(DEFAULT_SETTINGS);
const coursesStore = createStore<Course[]>([]);

export const useSettings = () => useSyncExternalStore(settingsStore.subscribe, settingsStore.get);
export const useCourses = () => useSyncExternalStore(coursesStore.subscribe, coursesStore.get);
export const getSettings = () => settingsStore.get();

export async function loadAll() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    let s: Settings = raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
    if (window.cramDesktop) {
      const k = await window.cramDesktop.secretGet('apiKey');
      if (k !== null) s = { ...s, apiKey: k };
    }
    settingsStore.set(s);
  } catch {
    settingsStore.set(DEFAULT_SETTINGS);
  }
  const ids = ((await get('course-ids')) as string[] | undefined) || [];
  const list: Course[] = [];
  for (const id of ids) {
    const c = (await get('course:' + id)) as Course | undefined;
    if (c) list.push(migrate(c));
  }
  coursesStore.set(list);
}

export async function saveSettings(s: Settings) {
  settingsStore.set(s);
  const toStore = { ...s };
  if (window.cramDesktop) {
    await window.cramDesktop.secretSet('apiKey', s.apiKey);
    toStore.apiKey = '';
  }
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(toStore));
}

export function providerName(id: string) {
  return PROVIDERS.find((p) => p.id === id)?.name || id;
}

// ---------- 课程 ----------
/** 旧版本数据补齐新字段 */
export function migrate(c: Course): Course {
  const needW = c.points.some((p) => typeof p.weight !== 'number');
  let points = c.points.map((p) => ({ ...p, prereqs: p.prereqs || [], weight: typeof p.weight === 'number' ? p.weight : [0, 2, 4, 7][p.importance] }));
  if (needW) {
    const sum = points.reduce((s, p) => s + p.weight, 0) || 1;
    points = points.map((p) => ({ ...p, weight: Math.round((p.weight / sum) * 1000) / 10 }));
  }
  const plan = c.plan && { ...c.plan, abandon: c.plan.abandon || [], coverPct: c.plan.coverPct ?? 0, budgetMin: c.plan.budgetMin ?? 0, needMin: c.plan.needMin ?? 0 };
  return { ...c, points, plan };
}

async function persistIds() {
  await set('course-ids', coursesStore.get().map((c) => c.id));
}

export async function saveCourse(c: Course) {
  const list = coursesStore.get();
  const i = list.findIndex((x) => x.id === c.id);
  const next = i >= 0 ? list.map((x) => (x.id === c.id ? c : x)) : [...list, c];
  coursesStore.set(next);
  await set('course:' + c.id, c);
  if (i < 0) await persistIds();
}

/** 基于最新状态修改课程，避免异步操作互相覆盖 */
export async function updateCourse(id: string, fn: (c: Course) => Course) {
  const cur = coursesStore.get().find((x) => x.id === id);
  if (!cur) return;
  await saveCourse(fn(cur));
}

export async function deleteCourse(id: string) {
  coursesStore.set(coursesStore.get().filter((c) => c.id !== id));
  await del('course:' + id);
  await del('chunks:' + id);
  await persistIds();
}

export async function getChunks(courseId: string): Promise<Chunk[]> {
  return ((await get('chunks:' + courseId)) as Chunk[] | undefined) || [];
}
export async function setChunks(courseId: string, chunks: Chunk[]) {
  await set('chunks:' + courseId, chunks);
}

// ---------- 导入导出（备份 / 换电脑）----------
export async function exportCourse(c: Course) {
  const chunks = await getChunks(c.id);
  const blob = new Blob([JSON.stringify({ format: 'crunchpass-course', version: 1, course: c, chunks })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${c.name}.zhishe.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function importCourse(file: File): Promise<Course> {
  const j = JSON.parse(await file.text());
  if (!['crunchpass-course', 'crampilot-course'].includes(j.format)) throw new Error('不是知舍 AI 课程备份文件');
  const c = migrate(j.course as Course);
  if (coursesStore.get().some((x) => x.id === c.id)) c.id = c.id + '_' + Date.now().toString(36);
  await saveCourse(c);
  await setChunks(c.id, j.chunks || []);
  return c;
}
