import { useEffect, useState } from 'react';
import type { TabProps } from '../Course';
import { genVisual } from '../../lib/ai';
import { getSettings } from '../../lib/store';
import { errMsg } from '../../lib/util';
import Markdown from '../../components/Markdown';
import PageHint from '../../components/PageHint';

const KINDS = [
  ['auto', '自动选择最合适的图'],
  ['流程图（步骤、算法过程）', '流程图：步骤 / 算法过程'],
  ['思维导图（概念的层级结构）', '思维导图：概念层级'],
  ['结构关系图（概念之间的联系与区别）', '关系图：概念的联系与区别'],
  ['时序图（多个对象之间的交互顺序）', '时序图：交互顺序'],
  ['状态图（状态及其转换条件）', '状态图：状态转换'],
  ['时间线（发展过程、历史顺序）', '时间线：先后顺序'],
  ['对比矩阵（几个概念的多维度对比）', '对比矩阵：多维度对比'],
  ['曲线图（函数、复杂度、增长趋势）', '曲线图：趋势与复杂度'],
  ['决策树（判断路径、常见陷阱）', '决策树：判断路径'],
];

interface Item {
  topic: string;
  kind: string;
  content: string;
}

export default function VisualTab({ course, chunks, arg }: TabProps) {
  const [topic, setTopic] = useState(arg || '');
  const [kind, setKind] = useState('auto');
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = async (t = topic) => {
    if (!t.trim()) return;
    setBusy(true);
    setErr('');
    try {
      const content = await genVisual(getSettings(), course, t.trim(), kind === 'auto' ? '根据内容自动选择最合适的一种' : kind, chunks);
      setItems((x) => [{ topic: t.trim(), kind, content }, ...x]);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (arg) {
      setTopic(arg);
      void run(arg);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arg]);

  return (
    <div>
      <PageHint id="visual">输入任何没看懂的概念、算法或题目，AI 会用固定模板画成图（流程、结构、对比、曲线等），保证能显示出来，还能下载图片放进笔记。</PageHint>
      <section className="card">
        <h2>AI 图解</h2>
        <p className="muted">输入一个概念、算法、公式推导或一道题，AI 会画成图再配上要点说明。图可以下载成 SVG，放进笔记里。</p>
        <div className="row">
          <input className="grow" value={topic} onChange={(e) => setTopic(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} placeholder="例如：Dijkstra 算法的执行过程 / 进程的五种状态 / 中值定理之间的关系" />
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
          <button className="btn primary" onClick={() => run()} disabled={busy}>{busy ? '绘制中…' : '画图讲解'}</button>
        </div>
        <div className="chips">
          {course.points.slice(0, 12).map((p) => (
            <button key={p.id} className="chip" onClick={() => setTopic(p.title)}>{p.title}</button>
          ))}
        </div>
        {err && <div className="alert">{err}</div>}
      </section>
      {busy && <div className="working card"><span className="spinner" />AI 正在构思图解…</div>}
      {items.map((it, i) => (
        <section key={i} className="card">
          <h3>{it.topic}</h3>
          <Markdown text={it.content} />
        </section>
      ))}
    </div>
  );
}
