import { useState } from 'react';
import type { TabProps } from '../Course';
import type { AnswerRecord, Question } from '../../lib/types';
import { applyResults } from '../../lib/engine';
import { updateCourse } from '../../lib/store';
import { uid } from '../../lib/util';
import QuestionView from '../../components/QuestionView';
import QuizSession from '../../components/QuizSession';

export default function WrongTab({ course }: TabProps) {
  const [filter, setFilter] = useState('');
  // origin: 重练用的新题 id → 错题本里原题 id（重练改了 id，靠它把判分对回原题）
  const [redo, setRedo] = useState<{ qs: Question[]; origin: Record<string, string> } | null>(null);
  const [msg, setMsg] = useState('');
  const title = (id: string) => course.points.find((p) => p.id === id)?.title || '（已删除的考点）';
  const list = course.wrong.filter((w) => !filter || w.question.pointId === filter);
  const pointIds = Array.from(new Set(course.wrong.map((w) => w.question.pointId)));

  const startRedo = () => {
    const pick = list.slice(0, 15);
    const origin: Record<string, string> = {};
    const qs = pick.map((w) => {
      const nid = uid('q_');
      origin[nid] = w.question.id;
      return { ...w.question, id: nid };
    });
    setRedo({ qs, origin });
    setMsg('');
  };

  const finish = async (records: AnswerRecord[]) => {
    const r = redo!;
    // 重练题的 id 是新生成的，先用 origin 把判分记录映射回错题本里的原始题目
    const byOrig = new Map<string, AnswerRecord>();
    for (const rec of records) {
      const oid = r.origin[rec.questionId];
      if (oid) byOrig.set(oid, rec);
    }
    const graded = records.filter((x) => !x.ungraded);
    let cleared = 0;
    let skipped = 0;
    await updateCourse(course.id, (c) => {
      const wrong = c.wrong
        .map((w) => {
          const rec = byOrig.get(w.question.id);
          if (!rec || rec.ungraded) {
            if (rec) skipped++;
            return w; // 没参与本次重练 / 批改失败的题，原样保留计数
          }
          return rec.correct ? { ...w, reviewed: w.reviewed + 1 } : { ...w, reviewed: 0 };
        })
        .filter((w) => {
          if (w.reviewed >= 2) cleared++;
          return w.reviewed < 2;
        });
      return { ...c, wrong, points: applyResults(c.points, r.qs, graded, 0.6), masteryAt: Date.now() };
    });
    setRedo(null);
    setMsg(`重练完成。连续两次做对的题已移出错题本（本次移出 ${cleared} 题）${skipped ? `，另有 ${skipped} 题批改失败未计入。` : '。'}`);
  };

  if (redo)
    return (
      <section className="card">
        <h2>错题重练</h2>
        <QuizSession questions={redo.qs} points={course.points} onDone={finish} doneLabel="完成重练" />
      </section>
    );

  return (
    <div>
      <section className="card">
        <div className="row between">
          <h2>错题本（{course.wrong.length}）</h2>
          <div className="row">
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">全部考点</option>
              {pointIds.map((id) => (
                <option key={id} value={id}>{title(id)}</option>
              ))}
            </select>
            <button className="btn primary" disabled={!list.length} onClick={startRedo}>重练{list.length > 15 ? '前 15 题' : '这些题'}</button>
          </div>
        </div>
        <p className="muted small">测试、学习检查和模拟卷中做错的题会自动收进来；重练时连续两次做对就自动移出。</p>
        {msg && <div className="ok">{msg}</div>}
        {!list.length && <div className="empty">暂时没有错题。</div>}
      </section>
      {list.map((w) => (
        <section key={w.question.id} className="card">
          <div className="row between small muted">
            <span>{title(w.question.pointId)} · 来自{w.source} · {new Date(w.addedAt).toLocaleDateString()}{w.reviewed ? ` · 已连续做对 ${w.reviewed} 次` : ''}</span>
            <button className="link danger" onClick={() => updateCourse(course.id, (c) => ({ ...c, wrong: c.wrong.filter((x) => x.question.id !== w.question.id) }))}>移出</button>
          </div>
          <QuestionView
            q={w.question}
            value={w.given}
            record={{ questionId: w.question.id, given: w.given, correct: false, gained: 0 }}
            onReport={() => confirm('标记这道题答案有误，并移出错题本？') && updateCourse(course.id, (c) => ({ ...c, wrong: c.wrong.filter((x) => x.question.id !== w.question.id) }))}
          />
        </section>
      ))}
    </div>
  );
}
