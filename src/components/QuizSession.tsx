// 逐题作答、即时反馈的测验组件（诊断、学习检查、错题重练共用）
import { useState } from 'react';
import type { AnswerRecord, KnowledgePoint, Question } from '../lib/types';
import { gradeAll } from '../lib/grading';
import { getSettings } from '../lib/store';
import { errMsg } from '../lib/util';
import QuestionView from './QuestionView';

interface Props {
  questions: Question[];
  points: KnowledgePoint[];
  onDone: (records: AnswerRecord[]) => void;
  doneLabel?: string;
}

export default function QuizSession({ questions, points, onDone, doneLabel = '查看结果' }: Props) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<AnswerRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [, bump] = useState(0);
  const q = questions[i];
  const rec = records.find((r) => r.questionId === q.id);
  const title = (id: string) => points.find((p) => p.id === id)?.title;

  const submit = async (giveUp = false) => {
    setBusy(true);
    setErr('');
    try {
      const { records: r, warning } = await gradeAll(getSettings(), [q], giveUp ? { [q.id]: '' } : answers);
      if (warning) setErr(warning);
      setRecords((x) => [...x.filter((y) => y.questionId !== q.id), r[0]]);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const correct = records.filter((r) => r.correct).length;

  return (
    <div className="quiz">
      <div className="quiz-bar">
        <div className="progress">
          <div style={{ width: `${((i + (rec ? 1 : 0)) / questions.length) * 100}%` }} />
        </div>
        <span>
          第 {i + 1} / {questions.length} 题　答对 {correct}
        </span>
      </div>
      <QuestionView q={q} value={answers[q.id] || ''} onChange={rec ? undefined : (v) => setAnswers({ ...answers, [q.id]: v })} record={rec} pointTitle={title(q.pointId)} onReport={() => { q.flagged = true; bump((x) => x + 1); }} />
      {err && <div className="alert">{err}</div>}
      <div className="row end">
        {!rec && (
          <>
            <button className="btn ghost" onClick={() => {
                setAnswers({ ...answers, [q.id]: '' });
                void submit(true);
              }} disabled={busy}>不会，看答案</button>
            <button className="btn primary" onClick={() => submit()} disabled={busy || !(answers[q.id] || '').trim()}>{busy ? '判分中…' : '提交'}</button>
          </>
        )}
        {rec && i < questions.length - 1 && <button className="btn primary" onClick={() => setI(i + 1)}>下一题 →</button>}
        {rec && i === questions.length - 1 && <button className="btn primary" onClick={() => onDone(records)}>{doneLabel}</button>}
      </div>
    </div>
  );
}
