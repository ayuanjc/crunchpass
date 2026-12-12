// 个人 Agent 桥：把课程 / 考点 / 讲义片段按固定协议发出去，拿回文字或批注。
// workbuddy、dsh、自建 HTTP 服务、本地脚本都走同一套协议，接入说明见 docs/agent-bridge.md。
import type { Note, Settings } from './types';

export type AgentTask = 'ask' | 'annotate' | 'summarize' | 'quiz';

export interface AgentRequest {
  /** 协议版本，方便以后加字段不破坏老客户端 */
  v: 1;
  task: AgentTask;
  course: { name: string; examDate?: string };
  point?: { id: string; chapter: string; title: string; summary: string };
  /** 需要处理的正文（讲义片段、题目、学生笔记等） */
  text?: string;
  /** 额外的键值参数，例如 {"count":"3"} */
  params?: Record<string, string>;
  locale: string;
}

export interface AgentResponse {
  ok: boolean;
  /** 纯文本回答（Markdown 可用） */
  text?: string;
  /** 结构化批注：Agent 可以直接往讲义里写笔记 */
  notes?: { quote?: string; body: string; color?: Note['color'] }[];
  error?: string;
}

export function agentReady(s: Settings): boolean {
  return !!(s.agentEnabled && String(s.agentUrl || '').trim());
}

/** 调一次 Agent。失败不抛异常，返回 {ok:false,error}，调用方决定怎么提示 */
export async function callAgent(s: Settings, req: AgentRequest, timeoutMs = 60000): Promise<AgentResponse> {
  const url = String(s.agentUrl || '').trim();
  if (!s.agentEnabled || !url) return { ok: false, error: '还没有启用个人 Agent，先在「设置」里配置端点' };
  if (!/^https?:\/\//.test(url)) return { ok: false, error: 'Agent 端点要以 http:// 或 https:// 开头' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(s.agentToken ? { Authorization: 'Bearer ' + s.agentToken } : {}),
      },
      body: JSON.stringify(req),
    });
    if (res.status === 401 || res.status === 403) return { ok: false, error: 'Agent 拒绝了口令' };
    if (!res.ok) return { ok: false, error: 'Agent 返回 HTTP ' + res.status };
    const raw = await res.text();
    let data: AgentResponse;
    try {
      data = JSON.parse(raw) as AgentResponse;
    } catch {
      // 允许 Agent 直接返回纯文本，省得人人都写 JSON
      return { ok: true, text: raw.slice(0, 20000) };
    }
    if (typeof data !== 'object' || data === null) return { ok: true, text: String(raw).slice(0, 20000) };
    // Agent 是外部服务：notes 逐条验形状，别把 body 缺失的条目塞进课程数据
    const notes = Array.isArray(data.notes)
      ? data.notes
          .filter((n) => n && typeof n === 'object' && typeof (n as { body?: unknown }).body === 'string' && (n as { body: string }).body.trim())
          .slice(0, 50)
          .map((n) => ({
            quote: typeof n.quote === 'string' ? n.quote.slice(0, 400) : undefined,
            body: String(n.body).slice(0, 4000),
            color: typeof n.color === 'string' ? (n.color as Note['color']) : undefined,
          }))
      : undefined;
    return {
      ok: data.ok !== false,
      text: typeof data.text === 'string' ? data.text : undefined,
      notes,
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') return { ok: false, error: 'Agent 没有响应（超时）' };
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

/** 冒烟测试：发一个最小请求，确认端点通不通 */
export async function pingAgent(s: Settings): Promise<string> {
  const r = await callAgent(
    s,
    { v: 1, task: 'ask', course: { name: '连接测试' }, text: 'ping', locale: 'zh-CN' },
    10000
  );
  if (!r.ok) throw new Error(r.error || 'Agent 没有返回内容');
  return (r.text || '（返回为空，但连接是通的）').slice(0, 200);
}