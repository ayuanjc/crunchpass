import { useState } from 'react';
import type { TabProps } from '../Course';
import { chapterStats } from '../../lib/engine';
import { updateCourse } from '../../lib/store';
import { masteryLabel, uid } from '../../lib/util';
import Markdown from '../../components/Markdown';
import { toMermaid } from '../../lib/diagram';
import type { KnowledgePoint } from '../../lib/types';

const clean = (s: string) => s.replace(/[()[\]{}"`:;]/g, ' ').replace(/\s+/g, ' ').trim();

function mindmap(name: string, points: KnowledgePoint[]) {
  const lines = ['mindmap', `  root((${clean(name)}))`];
  for (const ch of chapterStats(points)) {
    lines.push(`    ${clean(ch.chapter)}`);
    for (const p of ch.points) lines.push(`      ${p.importance === 3 ? '★ ' : ''}${clean(p.title)}`);
  }
  return '```mermaid\n' + lines.join('\n') + '\n```';
}

function depGraph(points: KnowledgePoint[]) {
  const linked = points.filter((p) => p.prereqs?.length || points.some((q) => q.prereqs?.includes(p.id)));
  if (!linked.length) return '';
  const code = toMermaid({
    type: 'flow',
    direction: 'LR',
    nodes: linked.map((p) => ({ id: p.id.replace(/[^A-Za-z0-9]/g, ''), label: (p.mastery !== null && p.mastery < 0.5 ? '⚠ ' : '') + p.title })),
    edges: linked.flatMap((p) => (p.prereqs || []).filter((id) => linked.some((x) => x.id === id)).map((id) => ({ from: id.replace(/[^A-Za-z0-9]/g, ''), to: p.id.replace(/[^A-Za-z0-9]/g, '') }))),
  });
  return '```mermaid\n' + code + '\n```';
}

export default function MapTab({ course, go }: TabProps) {
  const [view, setView] = useState<'list' | 'mind' | 'dep'>('list');
  const [adding, setAdding] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const chapters = chapterStats(course.points);

  const patch = (id: string, f: (p: KnowledgePoint) => KnowledgePoint | null) =>
    updateCourse(course.id, (c) => ({ ...c, points: c.points.map((p) => (p.id === id ? f(p) : p)).filter(Boolean) as KnowledgePoint[] }));

  const add = (chapter: string) => {
    if (!title.trim()) return;
    updateCourse(course.id, (c) => ({
      ...c,
      points: [...c.points, { id: uid('p_'), chapter, title: title.trim(), summary: '', importance: 2, difficulty: 2, weight: 3, prereqs: [], mastery: null, attempts: 0 }],
    }));
    setTitle('');
    setAdding(null);
  };

  return (
    <div>
      <div className="row between">
        <p className="muted">
          ★★★ 必考　★★ 常考　★ 了解。点星级可以调整重要程度（比如按老师划的重点），点考点名进入学习。
        </p>
        <div className="seg">
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>清单</button>
          <button className={view === 'mind' ? 'on' : ''} onClick={() => setView('mind')}>思维导图</button>
          <button className={view === 'dep' ? 'on' : ''} onClick={() => setView('dep')}>前置依赖</button>
        </div>
      </div>

      {view === 'mind' && (
        <section className="card">
          <Markdown text={mindmap(course.name, course.points)} />
        </section>
      )}

      {view === 'dep' && (
        <section className="card">
          <p className="muted small">箭头表示「先学 → 后学」。带 ⚠ 的是测出来薄弱的考点：后面的考点学不会，往往是前面的没打牢。</p>
          {depGraph(course.points) ? <Markdown text={depGraph(course.points)} /> : <div className="empty">还没有识别出考点之间的依赖关系。</div>}
        </section>
      )}

      {view === 'list' &&
        chapters.map((ch) => (
          <section key={ch.chapter} className="card chapter">
            <h3>{ch.chapter}</h3>
            <table className="points">
              <tbody>
                {ch.points.map((p) => {
                  const ml = masteryLabel(p.mastery);
                  return (
                    <tr key={p.id}>
                      <td className="stars" title="点击调整重要程度">
                        <button className="link" onClick={() => patch(p.id, (x) => ({ ...x, importance: ((x.importance % 3) + 1) as 1 | 2 | 3 }))}>
                          {'★'.repeat(p.importance)}
                          <span className="faint">{'★'.repeat(3 - p.importance)}</span>
                        </button>
                      </td>
                      <td className="grow">
                        <button className="link strong" onClick={() => go('learn', p.id)}>{p.title}</button>
                        <div className="muted small">{p.summary}</div>
                        {!!p.prereqs?.length && (
                          <div className="small faint-text">前置：{p.prereqs.map((id) => course.points.find((x) => x.id === id)?.title).filter(Boolean).join('、')}</div>
                        )}
                      </td>
                      <td className="small muted nowrap" title="估计占卷面分值">占分 {p.weight}%</td>
                      <td className="small muted nowrap">难度 {'●'.repeat(p.difficulty)}</td>
                      <td className="nowrap">
                        <span className={'pill ' + ml.cls}>{p.mastery === null ? ml.text : `${ml.text} ${Math.round(p.mastery * 100)}%`}</span>
                      </td>
                      <td className="nowrap">
                        <button className="link danger small" onClick={() => confirm(`删除考点「${p.title}」？`) && patch(p.id, () => null)}>删除</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {adding === ch.chapter ? (
              <div className="row">
                <input className="grow" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add(ch.chapter)} placeholder="考点名称" />
                <button className="btn sm primary" onClick={() => add(ch.chapter)}>添加</button>
                <button className="btn sm ghost" onClick={() => setAdding(null)}>取消</button>
              </div>
            ) : (
              <button className="link small" onClick={() => setAdding(ch.chapter)}>＋ 补充考点</button>
            )}
          </section>
        ))}
    </div>
  );
}
