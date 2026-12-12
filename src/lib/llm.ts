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

/** 全量测试用：记录每次模型调用的任务、耗时、输出和错误（只存内存，最多 200 条） */
export interface LLMTrace { task: string; ms: number; json: boolean; out?: string; err?: string; at: number }
export const llmTrace: LLMTrace[] = [];
let tracing = false;
export function setTracing(on: boolean) {
  tracing = on;
  if (on) llmTrace.length = 0;
}

export async function chat(settings: Settings, messages: ChatMessage[], opt: CallOptions): Promise<string> {
  if (!tracing) return chatRaw(settings, messages, opt);
  const t0 = performance.now();
  try {
    const out = await chatRaw(settings, messages, opt);
    llmTrace.push({ task: opt.task, ms: Math.round(performance.now() - t0), json: !!opt.json, out, at: Date.now() });
    return out;
  } catch (e) {
    llmTrace.push({ task: opt.task, ms: Math.round(performance.now() - t0), json: !!opt.json, err: (e as Error).message, at: Date.now() });
    throw e;
  } finally {
    if (llmTrace.length > 200) llmTrace.splice(0, llmTrace.length - 200);
  }
}

async function chatRaw(settings: Settings, messages: ChatMessage[], opt: CallOptions): Promise<string> {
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

/** 从 start 开始找与之配对的右括号（跳过字符串里的括号），找不到返回 -1 */
function matchBracket(t: string, start: number): number {
  const stack: string[] = [];
  let q = '';
  for (let k = start; k < t.length; k++) {
    const ch = t[k];
    if (q) {
      if (ch === '\\') k++;
      else if (ch === q) q = '';
      continue;
    }
    if (ch === '"') q = ch;
    else if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
    else if (ch === '}' || ch === ']') {
      if (stack.pop() !== ch) return -1;
      if (!stack.length) return k;
    }
  }
  return -1;
}

/**
 * 字符串内部的修复（逐字符扫描）：
 * - 字符串里直接出现的换行、制表等控制字符 → 转义
 * - 字符串里没转义的双引号（如 printf("%d")、他说"对"）→ 看后面紧跟的字符判断：
 *   后面是 , } ] : 或结尾才算字符串结束，否则当成内容里的引号转义掉
 */
function repairStrings(t: string): string {
  let out = '';
  let inStr = false;
  for (let k = 0; k < t.length; k++) {
    const ch = t[k];
    if (!inStr) {
      if (ch === '"') inStr = true;
      out += ch;
      continue;
    }
    if (ch === '\\') {
      out += ch + (t[k + 1] ?? '');
      k++;
      continue;
    }
    if (ch === '"') {
      let j = k + 1;
      while (j < t.length && /\s/.test(t[j])) j++;
      const nx = t[j];
      // 逗号、冒号后面还得跟一个合法的 JSON 值开头，才算真的结束（排除 printf("%d", a) 这种）
      let after = j + 1;
      while (after < t.length && /\s/.test(t[after])) after++;
      const valueStart = after >= t.length || /["{\[\-0-9tfn\]}]/.test(t[after]);
      if (nx === undefined || nx === '}' || nx === ']' || ((nx === ',' || nx === ':') && valueStart)) {
        inStr = false;
        out += ch;
      } else out += '\\"';
      continue;
    }
    if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (ch < ' ') out += ' ';
    else out += ch;
  }
  return out;
}

/** 输出被截断（超长、断网）：退回到最后一个完整元素，再把没闭合的括号补上 */
function closeTruncated(t: string): string {
  const tryClose = (s: string) => {
    const stack: string[] = [];
    let inStr = false;
    for (let k = 0; k < s.length; k++) {
      const ch = s[k];
      if (inStr) {
        if (ch === '\\') k++;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') stack.push('}');
      else if (ch === '[') stack.push(']');
      else if (ch === '}' || ch === ']') stack.pop();
    }
    if (inStr) return null;
    return s.replace(/,\s*$/, '') + stack.reverse().join('');
  };
  let end = t.length;
  for (let n = 0; n < 60; n++) {
    const cut = t.lastIndexOf('}', end - 1);
    if (cut <= 0) break;
    const c = tryClose(t.slice(0, cut + 1));
    if (c) {
      try {
        JSON.parse(c);
        return c;
      } catch { /* 再往前退 */ }
    }
    end = cut;
  }
  return t;
}

/** 模型常犯的 JSON 毛病，逐条修 */
const REPAIRS: ((s: string) => string)[] = [
  // 字符串里的裸换行、没转义的引号（最常见）
  repairStrings,
  // 尾随逗号
  (s) => s.replace(/,\s*([}\]])/g, '$1'),
  // 中文引号当成了 JSON 引号：“key”: “value”
  (s) => s.replace(/([{,\[:]\s*)“([^“”]*)”/g, '$1"$2"'),
  // 双大括号 {{ ... }}（模板没替换干净）
  (s) => (/^\{\s*\{/.test(s) && /\}\s*\}$/.test(s) ? s.replace(/^\{\s*/, '').replace(/\s*\}$/, '') : s),
  // 键没加引号：{questions: [...]} / , stem: "..."
  (s) => s.replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":'),
  // 单引号键和值：{'a': 'b'}
  (s) => s.replace(/([{,\[:]\s*)'((?:[^'\\]|\\.)*)'/g, (_, a: string, b: string) => a + JSON.stringify(b.replace(/\\'/g, "'"))),
  // LaTeX 反斜杠没转义：\frac、\times、\{ 等
  (s) => s.replace(/\\(?!["\\/u])/g, '\\\\').replace(/\\u(?![0-9a-fA-F]{4})/g, '\\\\u'),
  // 去掉 // 注释
  (s) => s.replace(/^\s*\/\/.*$/gm, ''),
  // 被截断的输出：保住前面完整的部分
  closeTruncated,
];

const LATEX_ESC = /(?<!\\)\\(frac|forall|beta|bar|binom|bmod|bigcup|bigcap|bot|boldsymbol|because|times|theta|tau|text|textbf|tan|top|therefore|triangle|tilde|rho|right|rangle|rightarrow|Rightarrow|rceil|rfloor|nabla|neq|neg|notin)(?![a-zA-Z])/g;

/** 把 \\frac 这类会被当成合法转义的 LaTeX 补成双反斜杠 */
export const fixLatexEscapes = (t: string) => t.replace(LATEX_ESC, '\\\\$1');

function tryParse<T>(raw: string): T | undefined {
  try {
    return JSON.parse(raw) as T;
  } catch { /* 下面逐步修 */ }
  // 修复是累积的：前一步修完再修下一步，每修一步试一次
  let s = raw;
  for (const fix of REPAIRS) {
    const next = fix(s);
    if (next === s) continue;
    s = next;
    try {
      return JSON.parse(s) as T;
    } catch { /* 继续 */ }
  }
  return undefined;
}

/** 从模型输出中提取 JSON（兼容 ```json 代码块、前后多余文字、思考标签和常见格式毛病） */
export function extractJSON<T = unknown>(text: string): T {
  let t = text.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*<\/think>/, '').trim();
  // 只有在 JSON 外面包了一层代码块时才拆：题干里本身常带 ``` 代码段，不能在 JSON 内部找代码块
  // （曾因此把题干里的一段代码当成 JSON 去解析，报 "Expected property name… position 1"）
  if (!/^[{[]/.test(t)) {
    const fence = t.match(/```(?:json|JSON)?\s*([{[][\s\S]*?)(?:```\s*$|$)/);
    if (fence && fence[1].trim()) t = fence[1].trim();
  }
  // \frac、\times 这类 LaTeX 恰好是合法转义（\f 换页、\t 制表），直接解析会把公式弄坏，先补成双反斜杠
  t = fixLatexEscapes(t);
  const whole = tryParse<T>(t);
  if (whole !== undefined) return whole;
  // 依次从每个 { / [ 开始找一段配对完整、能解析的 JSON，优先取最长的
  const cands: string[] = [];
  for (let k = 0; k < t.length; k++) {
    if (t[k] !== '{' && t[k] !== '[') continue;
    const e = matchBracket(t, k);
    cands.push(e > 0 ? t.slice(k, e + 1) : t.slice(k, Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')) + 1));
    if (cands.length > 40) break;
  }
  cands.sort((a, b) => b.length - a.length);
  for (const c of cands) {
    const v = tryParse<T>(c);
    if (v !== undefined && typeof v === 'object' && v !== null) return v;
  }
  console.warn('模型返回的内容无法解析为 JSON：', text.slice(0, 2000));
  throw new LLMError(
    '模型这次返回的内容格式不对，没能读出来。一般再点一次就好；如果总是这样，可以到「设置 → AI 模型」换一个模型（推荐 deepseek-chat）。' +
      '\n（返回内容开头：' + text.trim().slice(0, 60).replace(/\s+/g, ' ') + '）'
  );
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
    try {
      return extractJSON<T>(fixed);
    } catch {
      // 有的服务商开了 JSON 模式反而输出怪格式，关掉 JSON 模式再要一次
      return extractJSON<T>(await chat(settings, messages, { ...opt, json: false }));
    }
  }
}
