// 本地持久化：课程存 IndexedDB，设置存 localStorage；桌面版的 API Key 用系统加密存储
import { get, set, del } from 'idb-keyval';
import { useSyncExternalStore } from 'react';
import type { Chunk, Course, Settings } from './types';
import { PROVIDERS } from './llm';
import { errMsg, todayStr } from './util';

const SETTINGS_KEY = 'crampilot.settings';

export const DEFAULT_SETTINGS: Settings = {
  provider: 'demo',
  baseUrl: 'demo',
  model: 'demo',
  apiKey: '',
  temperature: 0.4,
};

/** 上一次启动读取数据时的错误（供界面提示，不再静默变空列表） */
export let loadError = '';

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
      return () => {
        ls.delete(l);
      };
    },
  };
}

const settingsStore = createStore<Settings>(DEFAULT_SETTINGS);
const coursesStore = createStore<Course[]>([]);

export const useSettings = () => useSyncExternalStore(settingsStore.subscribe, settingsStore.get);
export const useCourses = () => useSyncExternalStore(coursesStore.subscribe, coursesStore.get);
export const getSettings = () => settingsStore.get();
export const getCourses = () => coursesStore.get();

export async function loadAll() {
  loadError = '';
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    let s: Settings = raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
    if (window.cramDesktop) {
      const k = await window.cramDesktop.secretGet('apiKey');
      if (k !== null) s = { ...s, apiKey: k };
    } else {
      // 网页版 Key 存在 sessionStorage（不落盘），启动时必须读回来，否则刷新一次就得重填
      try {
        const k = sessionStorage.getItem(SETTINGS_KEY + '.key');
        if (k) s = { ...s, apiKey: k };
      } catch { /* 忽略 */ }
    }
    settingsStore.set(s);
  } catch {
    settingsStore.set(DEFAULT_SETTINGS);
  }
  // IndexedDB 读取失败不能变成「课程全被删了」
  try {
    const ids = ((await get('course-ids')) as string[] | undefined) || [];
    const list: Course[] = [];
    for (const id of ids) {
      const c = (await get('course:' + id)) as Course | undefined;
      if (c) {
        try {
          list.push(migrate(c));
        } catch (e) {
          console.warn('课程 ' + id + ' 数据损坏，已跳过：' + errMsg(e));
        }
      }
    }
    list.sort((a, b) => (a.examDate || '9999-12-31').localeCompare(b.examDate || '9999-12-31'));
    coursesStore.set(list);
  } catch (e) {
    loadError = '读取本地课程失败（浏览器存储可能被禁用或已满）：' + errMsg(e);
    coursesStore.set([]);
  }
}

export async function saveSettings(s: Settings) {
  settingsStore.set(s);
  const toStore = { ...s };
  if (window.cramDesktop) {
    await window.cramDesktop.secretSet('apiKey', s.apiKey);
    toStore.apiKey = '';
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(toStore));
  } else {
    // 网页版没有系统加密，Key 只放当前标签页，不落盘
    try {
      sessionStorage.setItem(SETTINGS_KEY + '.key', s.apiKey);
    } catch { /* 忽略 */ }
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...toStore, apiKey: '' }));
  }
}

export function providerName(id: string) {
  return PROVIDERS.find((p) => p.id === id)?.name || id;
}

// ---------- 课程 ----------
const WEIGHT_BY_IMPORTANCE = [0, 2, 4, 7];

/** 旧版本数据补齐新字段：缺什么补什么，绝不让旧备份把界面打崩 */
export function migrate(c: Course): Course {
  if (!c || typeof c !== 'object' || !Array.isArray(c.points)) throw new Error('课程数据结构不完整');
  const points = c.points.map((p) => ({
    ...p,
    prereqs: Array.isArray(p.prereqs) ? p.prereqs : [],
    // importance 缺失时给 2，不能让 weight 变成 undefined 把归一化算成 NaN
    weight: typeof p.weight === 'number' && Number.isFinite(p.weight) && p.weight >= 0 ? p.weight : WEIGHT_BY_IMPORTANCE[Number(p.importance)] ?? 2,
    mastery: typeof p.mastery === 'number' && Number.isFinite(p.mastery) ? p.mastery : null,
    attempts: typeof p.attempts === 'number' ? p.attempts : 0,
  }));
  const badWeight = points.some((p) => !Number.isFinite(p.weight) || p.weight <= 0);
  const sum = points.reduce((s, p) => s + (Number.isFinite(p.weight) && p.weight > 0 ? p.weight : 0), 0);
  if (badWeight || Math.abs(sum - 100) > 0.6) {
    // 全为 0 时均分，否则按比例归一到 100
    const w = (p: { weight: number }) => (Number.isFinite(p.weight) && p.weight > 0 ? p.weight : 0);
    const denom = sum > 0 ? sum : points.length || 1;
    for (const p of points) p.weight = Math.round(((sum > 0 ? w(p) : 1) / denom) * 1000) / 10;
  }
  const plan = c.plan
    ? {
        ...c.plan,
        days: Array.isArray(c.plan.days) ? c.plan.days : [],
        abandon: Array.isArray(c.plan.abandon) ? c.plan.abandon : [],
        coverPct: c.plan.coverPct ?? 0,
        budgetMin: c.plan.budgetMin ?? 0,
        needMin: c.plan.needMin ?? 0,
      }
    : undefined;
  return {
    ...c,
    name: c.name || '未命名课程',
    description: c.description || '',
    examDate: /^\d{4}-\d{1,2}-\d{1,2}$/.test(c.examDate || '') ? c.examDate : todayStr(),
    dailyMinutes: Number.isFinite(c.dailyMinutes) && c.dailyMinutes > 0 ? c.dailyMinutes : 120,
    createdAt: c.createdAt || Date.now(),
    materials: Array.isArray(c.materials) ? c.materials : [],
    lessons: c.lessons && typeof c.lessons === 'object' ? c.lessons : {},
    papers: Array.isArray(c.papers) ? c.papers : [],
    wrong: Array.isArray(c.wrong) ? c.wrong : [],
    chat: Array.isArray(c.chat) ? c.chat : [],
    forced: Array.isArray(c.forced) ? c.forced : [],
    // 笔记/共享来源可能是旧数据或坏数据，形状不对会让讲义页 filter 时抛错
    notes: Array.isArray(c.notes) ? c.notes.filter((n) => n && typeof n.body === 'string') : [],
    sharedFrom: Array.isArray(c.sharedFrom) ? c.sharedFrom.filter((x) => typeof x === 'string') : [],
    styleBank: Array.isArray(c.styleBank) ? c.styleBank : [],
    diagnosed: !!c.diagnosed,
    points,
    plan,
  };
}

async function persistIds() {
  await set('course-ids', coursesStore.get().map((c) => c.id));
}

export async function saveCourse(c: Course) {
  const list = coursesStore.get();
  const i = list.findIndex((x) => x.id === c.id);
  const next = i >= 0 ? list.map((x) => (x.id === c.id ? c : x)) : [...list, c];
  // 先写盘，成功了再改内存：写盘失败时界面不能显示「已保存」
  try {
    await set('course:' + c.id, c);
    if (i < 0) {
      coursesStore.set(next);
      await persistIds();
    } else {
      coursesStore.set(next);
    }
  } catch (e) {
    throw new Error('保存失败（本地存储可能已满，建议删掉旧课程或导出备份）：' + errMsg(e));
  }
}

/**
 * 同一门课的写入按 id 排队。读—改—写必须独占：课程对象含讲义和笔记时写盘要几十毫秒，
 * 这期间若另一个写入（讲义自动生成、保存批注、引用共享资料）也拿到同一份旧快照，
 * 后写者会把先写的数据整体覆盖掉——表现就是「刚写的笔记不见了」。
 */
const writeQueue = new Map<string, Promise<unknown>>();

export function updateCourse(id: string, fn: (c: Course) => Course): Promise<Course | undefined> {
  const prev = writeQueue.get(id) ?? Promise.resolve();
  // 前一次写失败也要继续排队，否则一次配额错误会把这门课永久卡住
  const run = prev.catch(() => undefined).then(async () => {
    const cur = coursesStore.get().find((x) => x.id === id);
    if (!cur) return undefined;
    const updated = fn(cur);
    await saveCourse(updated);
    return updated;
  });
  const tail = run.catch(() => undefined);
  writeQueue.set(id, tail);
  void tail.then(() => {
    if (writeQueue.get(id) === tail) writeQueue.delete(id);
  });
  return run;
}

export async function deleteCourse(id: string) {
  // 先删盘再改内存：删盘失败时不能让人以为已经删掉了（刷新后课程又回来）
  await del('course:' + id);
  await del('chunks:' + id);
  coursesStore.set(coursesStore.get().filter((c) => c.id !== id));
  await persistIds();
}

export async function getChunks(courseId: string): Promise<Chunk[]> {
  const v = (await get('chunks:' + courseId)) as Chunk[] | undefined;
  return Array.isArray(v) ? v.filter((c) => c && typeof c.text === 'string') : [];
}
export async function setChunks(courseId: string, chunks: Chunk[]) {
  await set('chunks:' + courseId, chunks);
}

// ---------- 导入导出（备份 / 换电脑）----------
export async function exportCourse(c: Course) {
  const chunks = await getChunks(c.id);
  const blob = new Blob([JSON.stringify({ format: 'crunchpass-course', version: 1, course: c, chunks })], { type: 'application/json' });
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = `${(c.name || '未命名').replace(/[\\/:*?"<>|]/g, '_')}.zhishe.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const IMPORT_MAX_BYTES = 80 * 1024 * 1024;

export async function importCourse(file: File): Promise<Course> {
  if (file.size > IMPORT_MAX_BYTES) throw new Error('备份文件超过 80MB，无法导入');
  let j: { format?: string; course?: unknown; chunks?: unknown };
  try {
    j = JSON.parse(await file.text());
  } catch {
    throw new Error('这不是有效的 JSON 文件');
  }
  if (!j || !['crunchpass-course', 'crampilot-course'].includes(String(j.format))) throw new Error('不是知舍 AI 课程备份文件');
  const raw = j.course as Course;
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as Course).points)) throw new Error('备份里的课程数据结构不完整（缺少考点列表）');
  const c = migrate(raw);
  c.id = typeof raw.id === 'string' && raw.id ? raw.id : c.id;
  if (coursesStore.get().some((x) => x.id === c.id)) c.id = c.id + '_' + Date.now().toString(36);
  const chunks = Array.isArray(j.chunks) ? (j.chunks as Chunk[]).filter((x) => x && typeof x === 'object' && typeof x.text === 'string') : [];
  await saveCourse(c);
  await setChunks(c.id, chunks);
  return c;
}
