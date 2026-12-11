// 全局「问 AI」对话框：任意页面都能打开，自动带上当前在看的考点和选中的文字
import { useEffect, useRef, useState } from 'react';
import type { Chunk, Course } from '../lib/types';
import { askQuestion } from '../lib/ai';
import { getSettings, updateCourse } from '../lib/store';
import { closeChat, openChat, useUI } from '../lib/ui';
import { errMsg } from '../lib/util';
import Markdown from './Markdown';

const QUICK = ['用大白话再讲一遍', '举一个具体例子', '画张图帮我理解', '这个考试一般怎么考？', '和容易混的概念有什么区别？'];

export function AskButton() {
  const { chatOpen } = useUI();
  if (chatOpen) return null;
  return (
    <button
      className="ask-fab"
      title="随时问 AI（选中页面上的文字再点，会自动带上）"
      onMouseDown={(e) => {
        e.preventDefault(); // 保住页面上的选中文字
        const sel = window.getSelection()?.toString().trim() || '';
        openChat(sel ? `「${sel.slice(0, 300)}」这段是什么意思？` : '');
      }}
    >
      <span className="ask-fab-icon">?</span>
      <span>问 AI</span>
    </button>
  );
}

export default function ChatDrawer({ course, chunks }: { course: Course; chunks: Chunk[] }) {
  const { chatOpen, draft, context } = useUI();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (chatOpen) {
      setQ(draft);
      setTimeout(() => input.current?.focus(), 50);
    }
  }, [chatOpen, draft]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [course.chat.length, busy, chatOpen]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && closeChat();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  if (!chatOpen) return null;

  const send = async (text = q) => {
    const t = text.trim();
    if (!t || busy) return;
    setQ('');
    setErr('');
    setBusy(true);
    const history = course.chat.map((m) => ({ role: m.role, content: m.content }));
    try {
      await updateCourse(course.id, (c) => ({ ...c, chat: [...c.chat, { role: 'user', content: t }] }));
      const { answer, sources } = await askQuestion(getSettings(), course, history, t, chunks, context);
      await updateCourse(course.id, (c) => ({ ...c, chat: [...c.chat, { role: 'assistant', content: answer, sources }] }));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="drawer" role="dialog" aria-label="问 AI">
      <header>
        <div>
          <b>问 AI</b>
          <small>{course.name}</small>
        </div>
        <div className="row">
          {!!course.chat.length && (
            <button className="link small" onClick={() => confirm('清空这门课的对话记录？') && updateCourse(course.id, (c) => ({ ...c, chat: [] }))}>清空</button>
          )}
          <button className="x" onClick={closeChat} title="关闭（Esc）">×</button>
        </div>
      </header>
      {context && <div className="ctx-chip">正在看：{context}</div>}

      <div className="drawer-body">
        {!course.chat.length && !busy && (
          <div className="drawer-empty">
            <p>哪里没看懂就直接问。</p>
            <p className="muted small">
              小技巧：先在页面上<b>选中</b>一段看不懂的文字，再点右下角「问 AI」，会自动带上这段话。
              {chunks.length ? ' 回答会优先依据你导入的课程资料，并标出处。' : ''}
            </p>
          </div>
        )}
        {course.chat.map((m, i) => (
          <div key={i} className={'msg ' + m.role}>
            {m.role === 'user' ? <div className="bubble">{m.content}</div> : <Markdown text={m.content} />}
            {!!m.sources?.length && (
              <details className="sources">
                <summary>参考资料 {m.sources.length} 段</summary>
                {m.sources.map((s, j) => (
                  <div key={j} className="src">
                    <b>[{j + 1}] {s.name}{s.page ? ` 第${s.page}页` : ''}</b>
                    <p>{s.text.slice(0, 240)}{s.text.length > 240 ? '…' : ''}</p>
                  </div>
                ))}
              </details>
            )}
          </div>
        ))}
        {busy && <div className="working"><span className="spinner" />思考中…</div>}
        {err && <div className="alert">{err}</div>}
        <div ref={end} />
      </div>

      <div className="quick">
        {QUICK.map((x) => (
          <button key={x} className="chip" disabled={busy} onClick={() => send(context ? `${x}（关于：${context}）` : x)}>{x}</button>
        ))}
      </div>
      <div className="drawer-input">
        <textarea
          ref={input}
          rows={3}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder="输入问题，Enter 发送，Shift+Enter 换行"
        />
        <button className="btn primary" onClick={() => send()} disabled={busy || !q.trim()}>发送</button>
      </div>
    </aside>
  );
}
