// 界面级的全局状态：AI 对话框开关、当前页面上下文（让 AI 知道你在看什么）
import { useSyncExternalStore } from 'react';

interface UIState {
  chatOpen: boolean;
  draft: string; // 打开对话框时预填的问题
  context: string; // 当前所在页面 / 考点
}

let state: UIState = { chatOpen: false, draft: '', context: '' };
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

// subscribe 必须是稳定引用，否则每次 render 都会退订重订
const subscribe = (l: () => void) => {
  ls.add(l);
  return () => {
    ls.delete(l);
  };
};
export const getUI = () => state;

export const useUI = () => useSyncExternalStore(subscribe, getUI);

export function openChat(draft = '') {
  state = { ...state, chatOpen: true, draft };
  emit();
}
export function closeChat() {
  state = { ...state, chatOpen: false, draft: '' };
  emit();
}
export function setContext(context: string) {
  if (state.context === context) return;
  state = { ...state, context };
  emit();
}

// ---------- 一次性提示的「已读」记录 ----------
const SEEN = 'zhishe.seen';
function seenSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]'));
  } catch {
    return new Set();
  }
}
export const hasSeen = (k: string) => seenSet().has(k);
export function markSeen(k: string) {
  const s = seenSet();
  s.add(k);
  try {
    localStorage.setItem(SEEN, JSON.stringify([...s]));
  } catch { /* 忽略 */ }
}
export function resetSeen() {
  try {
    localStorage.removeItem(SEEN);
  } catch { /* 忽略 */ }
}
