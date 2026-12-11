import { useEffect, useRef, useState } from 'react';
import type { TabProps } from '../Course';
import { askQuestion } from '../../lib/ai';
import { getSettings, updateCourse } from '../../lib/store';
import { errMsg } from '../../lib/util';
import Markdown from '../../components/Markdown';

export default function AskTab({ course, chunks }: TabProps) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth' });
  }, [course.chat.length, busy]);

  const send = async () => {
    const text = q.trim();
    if (!text || busy) return;
    setQ('');
    setErr('');
    setBusy(true);
    await updateCourse(course.id, (c) => ({ ...c, chat: [...c.chat, { role: 'user', content: text }] }));
    try {
      const hist = course.chat.map((m) => ({ role: m.role, content: m.content }));
      const { answer, sources } = await askQuestion(getSettings(), course, hist, text, chunks);
      await updateCourse(course.id, (c) => ({ ...c, chat: [...c.chat, { role: 'assistant', content: answer, sources }] }));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ask">
      <section className="card chat">
        {!course.chat.length && (
          <div className="muted">
            遇到看不懂的地方就问。{chunks.length ? `会优先依据你上传的 ${course.materials.length} 份资料回答，并标注出处。` : '你还没有上传资料，会按通用教材知识回答。'}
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
                    <p>{s.text.slice(0, 300)}{s.text.length > 300 ? '…' : ''}</p>
                  </div>
                ))}
              </details>
            )}
          </div>
        ))}
        {busy && <div className="working"><span className="spinner" />思考中…</div>}
        {err && <div className="alert">{err}</div>}
        <div ref={end} />
      </section>
      <div className="composer">
        <textarea rows={2} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())} placeholder="问一个问题，Enter 发送，Shift+Enter 换行" />
        <button className="btn primary" onClick={send} disabled={busy}>发送</button>
        {!!course.chat.length && <button className="btn ghost" onClick={() => confirm('清空对话？') && updateCourse(course.id, (c) => ({ ...c, chat: [] }))}>清空</button>}
      </div>
    </div>
  );
}
