// 学习记录导出：把作答日志整理成 CSV，供实验统计、材料附件与答辩举证使用。
// 只导出真实发生过的事件，不做任何加工或补全。
import type { Course, LogEntry } from './types';
import { QTYPE_NAME } from './util';

/** 老课程没有 log 字段时，从已有的模拟卷结果和错题本反推 */
function derive(c: Course): LogEntry[] {
  const out: LogEntry[] = [];
  for (const p of c.papers) {
    const r = p.result;
    if (!r) continue;
    for (const rec of r.records) {
      const q = p.questions.find((x) => x.id === rec.questionId);
      if (!q) continue;
      out.push({
        at: r.finishedAt,
        source: `模拟卷·${p.title}`,
        pointId: q.pointId,
        qid: q.id,
        type: q.type,
        correct: !!rec.correct,
        gained: rec.gained,
        ungraded: !!rec.ungraded,
      });
    }
  }
  for (const w of c.wrong) {
    out.push({
      at: w.addedAt,
      source: '错题本',
      pointId: w.question.pointId,
      qid: w.question.id,
      type: w.question.type,
      correct: false,
      gained: 0,
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

const esc = (v: unknown) => {
  let s = String(v ?? '');
  // Excel 会把 = + - @ 开头的单元格当公式执行，来源是模型输出，必须转义
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const stamp = (t: number) => {
  const d = new Date(t);
  if (!Number.isFinite(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function logToCsv(c: Course): string {
  const title = new Map(c.points.map((p) => [p.id, [p.chapter, p.title]]));
  const rows = (c.log && c.log.length ? c.log : derive(c)).slice();
  const head = ['时间', '来源', '章节', '考点', '题型', '是否答对', '得分率', '状态'];
  const body = rows.map((e) => {
    const [ch, ti] = title.get(e.pointId) ?? ['', ''];
    const status = e.ungraded ? '批改失败未计分' : e.flagged ? '答案存疑未计分' : '';
    return [stamp(e.at), e.source, ch, ti, QTYPE_NAME[e.type] || e.type, e.correct ? '对' : '错', Math.round(e.gained * 100) + '%', status].map(esc).join(',');
  });
  return '\ufeff' + [head.join(','), ...body].join('\r\n') + '\r\n';
}

/** 课程层面的汇总指标：实验报告直接引用这一张表 */
export function summaryRows(c: Course): string[][] {
  const rows = c.log && c.log.length ? c.log : derive(c);
  const graded = rows.filter((e) => !e.ungraded && !e.flagged);
  const bySource = new Map<string, { n: number; ok: number }>();
  for (const e of graded) {
    const k = e.source.split('·')[0];
    const cur = bySource.get(k) || { n: 0, ok: 0 };
    cur.n += 1;
    if (e.correct) cur.ok += 1;
    bySource.set(k, cur);
  }
  const out: string[][] = [];
  for (const [k, v] of bySource) out.push([k, String(v.n), String(v.ok), Math.round((v.ok / v.n) * 100) + '%']);
  return out;
}
