// 深浅色主题：跟随系统 / 浅色 / 深色，写到 <html data-theme> 上，样式由 CSS 变量切换
import { useSyncExternalStore } from 'react';
import type { Settings } from './types';

let mq: MediaQueryList | null = null;
let listener: (() => void) | null = null;

export function applyTheme(pref: Settings['theme'] = 'system') {
  const resolve = () => (pref === 'system' ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : pref);
  const set = () => {
    document.documentElement.dataset.theme = resolve();
  };
  if (mq && listener) mq.removeEventListener('change', listener);
  mq = null;
  listener = null;
  if (pref === 'system' && window.matchMedia) {
    mq = window.matchMedia('(prefers-color-scheme: dark)');
    listener = set;
    mq.addEventListener('change', set);
  }
  set();
}

// 当前实际生效的主题（'light' | 'dark'），切换时组件会重新渲染
const read = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
const sub = (cb: () => void) => {
  const ob = new MutationObserver(cb);
  ob.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => ob.disconnect();
};
export function useTheme(): 'light' | 'dark' {
  return useSyncExternalStore(sub, read, () => 'light');
}
