import type { AnswerRecord, Question } from '../lib/types';
import { LETTERS, QTYPE_NAME } from '../lib/util';
import Markdown from './Markdown';

interface Props {
  q: Question;
  index?: number;
  value: string;
  onChange?: (v: string) => void;
  record?: AnswerRecord; // 有记录则展示判分结果
  pointTitle?: string;
  flagged?: boolean; // 用户已报错（答案存疑）
  onReport?: () => void; // 「答案存疑」报错
}

export default function QuestionView({ q, index, value, onChange, record, pointTitle, flagged, onReport }: Props) {
  const locked = !!record || !onChange;
  const options = Array.isArray(q.options) ? q.options : [];
  const doubt = !!flagged || !!q.flagged;
  const toggle = (l: string) => {
    if (!onChange) return;
    if (q.type === 'multi') {
      const s = new Set(value.split('').filter(Boolean));
      s.has(l) ? s.delete(l) : s.add(l);
      onChange(Array.from(s).sort().join(''));
    } else onChange(l);
  };
  const optState = (l: string) => {
    if (!record) return value.includes(l) ? 'sel' : '';
    const isAns = q.answer.includes(l);
    const chosen = record.given.includes(l);
    if (isAns) return 'right';
    if (chosen) return 'wrong';
    return '';
  };

  return (
    <div className={'q ' + (record ? (record.correct ? 'q-ok' : record.gained > 0 ? 'q-part' : 'q-bad') : '')}>
      <div className="q-head">
        {index !== undefined && <span className="q-no">{index + 1}</span>}
        <span className="tag">{QTYPE_NAME[q.type]}</span>
        {q.score !== undefined && <span className="tag ghost">{q.score} 分</span>}
        {pointTitle && <span className="tag ghost">{pointTitle}</span>}
        {q.source && <span className="tag gold">{q.source}</span>}
        {doubt && <span className="tag warn" title="这道题的参考答案可能有误，不计入掌握度">答案存疑</span>}
      </div>
      <Markdown className="q-stem" text={q.stem} />

      {(q.type === 'single' || q.type === 'multi') && options.length === 0 && (
        <div className="alert small">这道题没有给出选项（模型返回不完整），可以点下面的「报错」跳过它。</div>
      )}

      {(q.type === 'single' || q.type === 'multi') && options.length > 0 && (
        <div className="opts">
          {options.map((o, i) => {
            const l = LETTERS[i];
            return (
              <button key={l} className={'opt ' + optState(l)} disabled={locked} onClick={() => toggle(l)}>
                <b>{l}</b>
                <Markdown text={o} className="inline" />
              </button>
            );
          })}
          {q.type === 'multi' && !record && <div className="hint">多选题，可选多个</div>}
        </div>
      )}

      {q.type === 'judge' && (
        <div className="opts row">
          {['对', '错'].map((l) => (
            <button key={l} className={'opt judge ' + optState(l)} disabled={locked} onClick={() => toggle(l)}>
              {l === '对' ? '✓ 正确' : '✗ 错误'}
            </button>
          ))}
        </div>
      )}

      {(q.type === 'fill' || q.type === 'short') && record && (
        <div className="given">
          <b>你的答案：</b>
          {record.given ? <span className="pre">{record.given}</span> : <span className="muted">（未作答）</span>}
        </div>
      )}
      {(q.type === 'fill' || q.type === 'short') && !record && (
        <textarea
          className="ans"
          rows={q.type === 'short' ? 5 : 2}
          placeholder={q.type === 'fill' ? '填写答案，多个空用分号 ; 隔开' : '写出你的答案（要点即可）'}
          value={value}
          disabled={locked}
          onChange={(e) => onChange?.(e.target.value)}
        />
      )}

      {record && (
        <div className="q-result">
          <div className="verdict">
            {record.ungraded ? '未判分（批改失败，不计入掌握度）' : record.correct ? '✓ 回答正确' : record.gained > 0 ? `△ 部分正确（${Math.round(record.gained * 100)}%）` : '✗ 回答错误'}
            {q.type !== 'short' && q.type !== 'fill' ? <span>　正确答案：<b>{q.answer}</b></span> : null}
          </div>
          {(q.type === 'short' || q.type === 'fill') && (
            <div className="ref">
              <b>参考答案：</b>
              <Markdown text={q.answer} />
            </div>
          )}
          {record.feedback && <div className="fb">批改意见：{record.feedback}</div>}
          {q.explanation && (
            <div className="exp">
              <b>解析：</b>
              <Markdown text={q.explanation} />
            </div>
          )}
          {onReport && !doubt && (
            <div className="report">
              <button className="link small" onClick={onReport}>⚑ 觉得答案有误？报错</button>
            </div>
          )}
          {doubt && <div className="report small muted">已标记为答案存疑：这道题不计入掌握度，也不进错题本。</div>}
        </div>
      )}
    </div>
  );
}
