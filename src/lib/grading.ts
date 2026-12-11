import type { AnswerRecord, Question, Settings } from './types';
import { gradeObjective } from './engine';
import { gradeSubjective } from './ai';
import { errMsg } from './util';

export async function gradeAll(s: Settings, qs: Question[], answers: Record<string, string>): Promise<{ records: AnswerRecord[]; warning?: string }> {
  const records: AnswerRecord[] = [];
  const pending: { q: Question; given: string }[] = [];
  for (const q of qs) {
    const given = answers[q.id] || '';
    const r = gradeObjective(q, given);
    if (r) records.push(r);
    else pending.push({ q, given });
  }
  let warning: string | undefined;
  if (pending.length) {
    try {
      const res = await gradeSubjective(s, pending);
      pending.forEach((p, i) => records.push({ questionId: p.q.id, given: p.given, gained: res[i].gained, correct: res[i].gained >= 0.8, feedback: res[i].feedback }));
    } catch (e) {
      // 批改失败不是「0 分」：标记 ungraded，调用方不得写回掌握度、不得进错题本
      warning = '主观题自动批改失败（' + errMsg(e) + '），这几题不计分也不计入掌握度，请对照参考答案自评。';
      pending.forEach((p) => records.push({ questionId: p.q.id, given: p.given, gained: 0, correct: false, ungraded: true, feedback: '未能自动批改，不计分' }));
    }
  }
  // 按原题顺序
  const order = new Map(qs.map((q, i) => [q.id, i]));
  records.sort((a, b) => (order.get(a.questionId) ?? 0) - (order.get(b.questionId) ?? 0));
  return { records, warning };
}
