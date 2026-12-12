// 大模型调用层：OpenAI 兼容的 /chat/completions
// 传输方式自动选择：Electron 主进程（无跨域限制）> 自带网页服务器的 /api/llm 代理 > 浏览器直连
import type { Settings } from './types';
import { mockRespond } from './mock';

export interface ProviderPreset {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  keyUrl?: string;
}

// 模型名会随厂商更新，用户可在设置里自行修改
export const PROVIDERS: ProviderPreset[] = [
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'qwen', name: '通义千问（阿里云百炼）', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', keyUrl: 'https://bailian.console.aliyun.com/' },
  { id: 'zhipu', name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', keyUrl: 'https://open.bigmodel.cn/' },
  { id: 'moonshot', name: 'Kimi（月之暗面）', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-32k', keyUrl: 'https://platform.moonshot.cn/' },
  { id: 'siliconflow', name: '硅基流动 SiliconFlow', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-72B-Instruct', keyUrl: 'https://cloud.siliconflow.cn/' },
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'ollama', name: 'Ollama（本地模型）', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:7b' },
  { id: 'custom', name: '自定义（OpenAI 兼容）', baseUrl: '', model: '' },
  { id: 'demo', name: '演示模式（无需 Key，内置示例数据）', baseUrl: 'demo', model: 'demo' },
];

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CallOptions {
  task: string; // 用于演示模式和日志
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

declare global {
  interface Window {
    cramDesktop?: {
      isDesktop: true;
      httpRequest: (req: { url: string; method: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; text: string }>;
      secretGet: (k: string) => Promise<string | null>;
      secretSet: (k: string, v: string) => Promise<void>;
    };
  }
}

let proxyAvailable: boolean | null = null;
async function hasProxy(): Promise<boolean> {
  if (proxyAvailable !== null) return proxyAvailable;
  try {
    const r = await fetch('./api/health', { method: 'GET' });
    proxyAvailable = r.ok && (await r.text()).includes('crunchpass');
  } catch {
    proxyAvailable = false;
  }
  return proxyAvailable;
}

async function httpPost(url: string, headers: Record<string, string>, body: string, signal?: AbortSignal): Promise<{ status: number; text: string }> {
  if (window.cramDesktop) {
    return window.cramDesktop.httpRequest({ url, method: 'POST', headers, body });
  }
  if (await hasProxy()) {
    const r = await fetch('./api/llm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, headers, body }),
      signal,
    });
    return { status: r.status, text: await r.text() };
  }
  const r = await fetch(url, { method: 'POST', headers, body, signal });
  return { status: r.status, text: await r.text() };
}

export class LLMError extends Error {}

export async function chat(settings: Settings, messages: ChatMessage[], opt: CallOptions): Promise<string> {
  if (settings.provider === 'demo' || settings.baseUrl === 'demo') {
    await new Promise((r) => setTimeout(r, 500));
    return mockRespond(opt.task, messages);
  }
  if (!settings.baseUrl || !settings.model) throw new LLMError('还没有配置模型接口，请先到「设置」里填写。');
  if (!settings.apiKey && !settings.baseUrl.includes('localhost')) throw new LLMError('还没有填写 API Key，请先到「设置」里填写。');

  const url = settings.baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const payload: Record<string, unknown> = {
    model: settings.model,
    messages,
    temperature: opt.temperature ?? settings.temperature ?? 0.4,
    stream: false,
  };
  if (opt.maxTokens) payload.max_tokens = opt.maxTokens;
  if (opt.json) payload.response_format = { type: 'json_object' };

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey}`;

  let res: { status: number; text: string };
  try {
    res = await httpPost(url, headers, JSON.stringify(payload), opt.signal);
  } catch (e) {
    throw new LLMError(
      '网络请求失败：' + (e as Error).message + '。如果是网页版直连被浏览器跨域拦截，请改用桌面版，或用自带服务器（npm run serve）部署。'
    );
  }
  // 部分厂商不支持 response_format，自动去掉重试一次
  if (res.status === 400 && opt.json && /response_format|json_object/i.test(res.text)) {
    delete payload.response_format;
    res = await httpPost(url, headers, JSON.stringify(payload), opt.signal);
  }
  if (res.status < 200 || res.status >= 300) {
    let msg = res.text.slice(0, 300);
    try {
      const j = JSON.parse(res.text);
      msg = j.error?.message || j.message || msg;
    } catch { /* 保留原文 */ }
    if (res.status === 401) msg = 'API Key 无效或已过期（401）：' + msg;
    if (res.status === 402) msg = '账户余额不足（402），到服务商官网充值后再试：' + msg;
    if (res.status === 404) msg = '接口地址或模型名不对（404），到「设置 → AI 模型 → 高级」检查：' + msg;
    if (res.status === 429) msg = '请求太频繁或额度不足（429）：' + msg;
    throw new LLMError(`模型接口返回错误 ${res.status}：${msg}`);
  }
  try {
    const j = JSON.parse(res.text);
    const content = j.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('empty');
    return content;
  } catch {
    throw new LLMError('无法解析模型返回内容：' + res.text.slice(0, 200));
  }
}

/** 从模型输出中提取 JSON（兼容 ```json 代码块、前后多余文字、思考标签） */
export function extractJSON<T = unknown>(text: string): T {
  let t = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  try {
    return JSON.parse(t) as T;
  } catch { /* 继续尝试 */ }
  const starts = [t.indexOf('{'), t.indexOf('[')].filter((i) => i >= 0);
  if (!starts.length) throw new LLMError('模型没有返回 JSON');
  const s = Math.min(...starts);
  const open = t[s];
  const close = open === '{' ? '}' : ']';
  const e = t.lastIndexOf(close);
  const slice = t.slice(s, e + 1);
  try {
    return JSON.parse(slice) as T;
  } catch {
    // 常见问题：尾随逗号
    return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')) as T;
  }
}

/** 要求 JSON 的调用，解析失败时让模型自我修正一次 */
export async function chatJSON<T>(settings: Settings, messages: ChatMessage[], opt: CallOptions): Promise<T> {
  const text = await chat(settings, messages, { ...opt, json: true });
  try {
    return extractJSON<T>(text);
  } catch {
    const fixed = await chat(
      settings,
      [
        ...messages,
        { role: 'assistant', content: text },
        { role: 'user', content: '上面的输出不是合法 JSON。请只输出合法 JSON，不要任何解释或代码块标记。' },
      ],
      { ...opt, json: true }
    );
    return extractJSON<T>(fixed);
  }
}
