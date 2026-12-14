// 各学习环节的 AI 任务：提示词 + 输出校验
import { chat, chatJSON, type ChatMessage } from './llm';
import type { Chunk, Course, KnowledgePoint, QType, Question, Settings } from './types';
import { formatContext, search } from './retrieval';
import { sampleForOutline } from './materials';
import { LETTERS, uid } from './util';
import { DIAGRAM_RULES } from './diagram';
import { specLines } from './specLine';

/** 合规拦截：不输出分数预测、保过、押题类承诺 */
export function guardClaims(text: string): string {
  return text
    .replace(/(预计|预测|估计)?你?(能|可以|将|大概|有望)?考(到|出|个)?\s*\d{2,3}\s*分(以上|左右)?/g, '（本工具只报告掌握度，不预测考试分数）')
    .replace(/保过|稳过率\s*\d+%|通过率\s*\d+%|押中原题|押题/g, '（不做通过承诺）');
}

const SYS = `你是「知舍 AI」考前突击复习助手，一位擅长帮大学生在考前高效复习的老师。
原则：
1. 准确第一：不确定的内容明确说明，不编造公式、数据或出处。
2. 突击导向：抓重点、讲清楚、给方法，少讲废话。
3. 使用简体中文；数学公式用 LaTeX（行内 $...$，独立 $$...$$）。
4. 绝不预测学生的考试分数，不说「保过」「押题」；只谈掌握度和考点覆盖。`;

const MERMAID_RULES = `Mermaid 语法要求：flowchart 节点文字一律用双引号包裹，节点 ID 只用英文字母数字；文字里不要出现双引号、分号和反引号。`;

function ctxBlock(chunks: Chunk[], query: string, k = 5) {
  const hits = search(chunks, query, k);
  return { hits, text: hits.length ? formatContext(hits) : '' };
}

// ---------- 1. 考点提取 ----------
interface RawPoint {
  chapter?: string;
  title?: string;
  summary?: string;
  importance?: number;
  difficulty?: number;
  weight?: number;
  prereqs?: number[];
  minutes?: number;
}

export async function genOutline(s: Settings, course: Pick<Course, 'name' | 'description'>, chunks: Chunk[]): Promise<KnowledgePoint[]> {
  const sample = sampleForOutline(chunks);
  const user = `课程：${course.name}
${course.description ? '课程说明/考试范围：' + course.description + '\n' : ''}
${sample ? '以下是用户上传的课程资料摘录（考点必须以资料为准）：\n' + sample : '用户没有上传资料，请按该课程在中国高校的常见教学大纲梳理。'}

请梳理这门课的考点清单，用于考前突击复习。要求：
- 按章节组织，共 12～36 个考点，每个考点是一个可以单独学习和出题的知识点。
- importance：3=几乎必考的核心考点，2=常考，1=了解即可。
- difficulty：1=容易，2=中等，3=难。
- summary：一句话说明这个考点要掌握什么（30 字以内）。
- weight：估计这个考点在期末卷面中大约占多少分（百分比，全部考点合计约 100）。
- minutes：一个零基础的学生把这个考点学会并能做对考试题，大约需要多少分钟（学习 + 练习，按实际情况估，不要偏乐观）。
- prereqs：学这个考点之前必须先会的考点，填它们在本列表中的序号（从 0 开始，只能引用排在前面的考点），没有就填 []。
只输出 JSON：{"points":[{"chapter":"第1章 xxx","title":"xxx","summary":"xxx","importance":3,"difficulty":2,"weight":6,"minutes":45,"prereqs":[]}]}`;
  const r = await chatJSON<{ points: RawPoint[] }>(s, [{ role: 'system', content: SYS }, { role: 'user', content: user }], { task: 'outline', maxTokens: 4000 });
  const pts = (r.points || []).filter((p) => p.title);
  if (!pts.length) throw new Error('模型没有返回考点，请重试或换一个模型。');
  const lvl = (x: unknown, d: 1 | 2 | 3): 1 | 2 | 3 => ([1, 2, 3].includes(Number(x)) ? (Number(x) as 1 | 2 | 3) : d);
  const ids = pts.map(() => uid('p_'));
  const rawW = pts.map((p) => {
    const w = Number(p.weight);
    return w > 0 && isFinite(w) ? w : [0, 2, 4, 7][lvl(p.importance, 2)];
  });
  const sumW = rawW.reduce((a, b) => a + b, 0) || 1;
  return pts.map((p, i) => ({
    id: ids[i],
    chapter: String(p.chapter || '未分章'),
    title: String(p.title),
    summary: String(p.summary || ''),
    importance: lvl(p.importance, 2),
    difficulty: lvl(p.difficulty, 2),
    weight: Math.round((rawW[i] / sumW) * 1000) / 10,
    cost: Number(p.minutes) > 0 ? Math.round(Math.min(180, Math.max(10, Number(p.minutes)))) : undefined,
    prereqs: (Array.isArray(p.prereqs) ? p.prereqs : []).map(Number).filter((j) => Number.isInteger(j) && j >= 0 && j < i).map((j) => ids[j]),
    mastery: null,
    attempts: 0,
  }));
}

// ---------- 2. 出题 ----------
interface RawQ {
  pointId?: string;
  type?: string;
  stem?: string;
  options?: string[];
  answer?: string | string[] | boolean;
  explanation?: string;
  difficulty?: number;
}

export function normalizeQuestion(q: RawQ, fallbackPoint: string, allowed: QType[]): Question | null {
  let type = (q.type || '').toLowerCase() as QType;
  if (!allowed.includes(type)) type = q.options?.length ? 'single' : allowed.includes('short') ? 'short' : allowed[0];
  if (!q.stem) return null;
  let answer = Array.isArray(q.answer) ? q.answer.join('') : String(q.answer ?? '');
  let options = q.options?.map((o) => String(o).replace(/^\s*[A-H][.、．:：)）]\s*/, ''));
  if (type === 'single' || type === 'multi') {
    if (!options || options.length < 2) return null;
    const rawAns = String(answer).trim();
    answer = answer.toUpperCase().replace(/[^A-H]/g, '');
    answer = Array.from(new Set(answer.split(''))).filter((c) => LETTERS.indexOf(c) < options!.length).sort().join('');
    // 答案被写成选项内容（"19"、"主串指针不回溯"）时按内容回查一次，否则整道题会被丢掉
    if (!answer && rawAns) {
      const exact = options.findIndex((o) => o.trim() === rawAns);
      const loose = exact >= 0 ? exact : options.findIndex((o) => o.includes(rawAns) || rawAns.includes(o.trim()));
      if (loose >= 0) answer = LETTERS[loose];
    }
    if (!answer) return null;
    if (type === 'single') answer = answer[0];
    if (type === 'multi' && answer.length === 1) type = 'single';
  } else if (type === 'judge') {
    options = undefined;
    answer = /^(对|正确|true|t|√|yes|是)/i.test(answer) ? '对' : '错';
  } else {
    options = undefined;
  }
  return {
    id: uid('q_'),
    pointId: q.pointId || fallbackPoint,
    type,
    stem: String(q.stem),
    options,
    answer,
    explanation: String(q.explanation || ''),
    difficulty: [1, 2, 3].includes(Number(q.difficulty)) ? (Number(q.difficulty) as 1 | 2 | 3) : undefined,
  };
}

export interface QSpec {
  point: KnowledgePoint;
  count: number;
  types: QType[];
  level?: 'basic' | 'exam' | 'hard';
}

function styleBlock(style?: Question[]) {
  if (!style?.length) return '';
  const pick = [...style].sort(() => Math.random() - 0.5).slice(0, 4);
  return '以下是这门课老师出过的真实题目（随堂小测/往年题），请模仿它们的出题风格、难度和表述习惯，但不要照抄：\n' +
    pick.map((q, i) => `${i + 1}. [${q.type}] ${q.stem}${q.options ? '\n   ' + q.options.map((o, j) => LETTERS[j] + '. ' + o).join('  ') : ''}`).join('\n') + '\n';
}

export async function genQuestions(s: Settings, specs: QSpec[], chunks: Chunk[], purpose: string, style?: Question[]): Promise<Question[]> {
  const ctxQuery = specs.map((x) => x.point.title).join(' ');
  const { text: ctx } = ctxBlock(chunks, ctxQuery, 6);
  const lines = specLines(specs);
  const user = `用途：${purpose}
${ctx ? '参考资料（出题须与资料一致）：\n' + ctx + '\n' : ''}${styleBlock(style)}
请按下列要求出题：
${lines}

题型说明：single=单选(4个选项)，multi=多选(4个选项，2~3个正确)，judge=判断，fill=填空(题干中用 ____ 表示空)，short=简答/计算。
题量必须严格等于每行写的「出 N 题」，总共 ${specs.reduce((a, x) => a + x.count, 0)} 题，不要多出。
字符串里出现双引号要写成 \\"，换行写成 \\n。
要求：贴近高校期末考试风格；干扰项要有迷惑性但无争议；每题给出简洁解析（指出关键步骤或易错点）。
answer 格式：single 如 "B"，multi 如 "AC"，judge 为 "对" 或 "错"，fill/short 为参考答案。options 不要带 A. B. 前缀。
difficulty：这道题本身的难度，1=基础 2=中等 3=较难。
出完后逐题自查：答案唯一且正确，单选题只有一个选项成立。自查发现有问题就换一道题，不要在解析里写修正过程。
只输出 JSON：{"questions":[{"pointId":"...","type":"single","difficulty":2,"stem":"...","options":["...","...","...","..."],"answer":"B","explanation":"..."}]}`;
  const r = await chatJSON<{ questions: RawQ[] }>(s, [{ role: 'system', content: SYS }, { role: 'user', content: user }], { task: 'questions', maxTokens: 6000, temperature: 0.6 });
  const allowedAll = Array.from(new Set(specs.flatMap((x) => x.types)));
  const valid = new Set(specs.map((x) => x.point.id));
  const out: Question[] = [];
  const quota = new Map(specs.map((x) => [x.point.id, x.count]));
  (r.questions || []).forEach((q, i) => {
    const fb = specs[Math.min(i, specs.length - 1)].point.id;
    const pid = valid.has(q.pointId || '') ? (q.pointId as string) : fb;
    // 模型在解析里自我推翻（「选项设计有误」「无正确选项」「重新检查」）的题，答案不可信，直接丢掉
    const ex = String(q.explanation || '');
    if (/选项设计有误|无正确选项|需调整题目|重新检查|重新计算|再核对|需复核|修正后|再算|算错|题目有误|可能选项|改为：|实际树结构|常见答案/.test(ex) || (ex.match(/？/g) || []).length >= 2) return;
    // 模型多出的题按考点配额截掉（诊断要求每个考点 1 题，曾出现一个考点出 3 题、总数翻倍）
    if ((quota.get(pid) ?? 0) <= 0) return;
    const nq = normalizeQuestion({ ...q, pointId: pid }, fb, specs.find((x) => x.point.id === pid)?.types || allowedAll);
    if (nq) {
      out.push(nq);
      quota.set(pid, (quota.get(pid) ?? 1) - 1);
    }
  });
  if (!out.length) throw new Error('出题失败：模型返回的题目格式不正确，请重试。');
  return out;
}

// ---------- 3. 引导学习 ----------
export async function genLesson(s: Settings, course: Course, point: KnowledgePoint, chunks: Chunk[]): Promise<string> {
  const { text: ctx } = ctxBlock(chunks, point.title + ' ' + point.summary, 5);
  const m = point.mastery;
  const levelHint = m === null ? '学生还没测过这个考点' : m < 0.4 ? '学生这个考点很薄弱，请从最基础讲起' : m < 0.7 ? '学生有一定基础但不扎实' : '学生基础不错，重点讲提分技巧和难点';
  const user = `课程：${course.name}
考点：${point.chapter} / ${point.title}
目标：${point.summary}
学生情况：${levelHint}
${ctx ? '参考资料（讲解须与资料一致，引用时用 [1] [2] 标注）：\n' + ctx + '\n' : ''}
请写一份考前突击讲义，Markdown 格式，严格按以下小节：
## 一句话抓住它
## 核心内容
（定义、公式、结论，必要时用表格对比）
## 图解
（一张图把结构、流程或对比画出来）
## 典型例题
（1～2 道，给出完整解题步骤）
## 易错点
## 考前速记
（3～5 条口诀或要点）

${DIAGRAM_RULES}
篇幅控制在 900 字左右（不含图和公式）。`;
  return guardClaims(await chat(s, [{ role: 'system', content: SYS }, { role: 'user', content: user }], { task: 'lesson', maxTokens: 3500 }));
}

// ---------- 4. 主观题批改 ----------
export interface GradeItem {
  q: Question;
  given: string;
}
export async function gradeSubjective(s: Settings, items: GradeItem[]): Promise<{ gained: number; feedback: string }[]> {
  if (!items.length) return [];
  const list = items
    .map((it, i) => `#${i}\n题目：${it.q.stem}\n参考答案：${it.q.answer}\n学生作答：${it.given || '（空）'}`)
    .join('\n\n');
  const user = `请批改下列${items.length}道题。按要点给分，score 为 0～1 之间的小数（意思对即可给分，不苛求原文；空答 0 分）。feedback 用一两句话指出缺失或错误之处。
${list}

只输出 JSON：{"results":[{"i":0,"score":0.5,"feedback":"..."}]}`;
  const r = await chatJSON<{ results: { i: number; score: number; feedback: string }[] }>(s, [{ role: 'system', content: SYS }, { role: 'user', content: user }], { task: 'grade', temperature: 0.1, maxTokens: 2500 });
  return items.map((_, i) => {
    const hit = (r.results || []).find((x) => Number(x.i) === i);
    const sc = Math.max(0, Math.min(1, Number(hit?.score ?? 0)));
    return { gained: isNaN(sc) ? 0 : sc, feedback: hit?.feedback || '' };
  });
}

// ---------- 5. 可视化讲解 ----------
export async function genVisual(s: Settings, course: Course, topic: string, kind: string, chunks: Chunk[]): Promise<string> {
  const { text: ctx } = ctxBlock(chunks, topic, 4);
  const user = `课程：${course.name}
要讲解的内容：${topic}
希望的图类型：${kind}
${ctx ? '参考资料：\n' + ctx + '\n' : ''}
请用「图 + 简短文字」帮学生看懂它：
1. 先给一张主图。
2. 再用 3～6 条要点解释图中的关键关系。
3. 如有必要，再补一张不同类型的辅助图（例如对比、步骤或时间线）。
${DIAGRAM_RULES}`;
  return guardClaims(await chat(s, [{ role: 'system', content: SYS }, { role: 'user', content: user }], { task: 'visual', maxTokens: 2500 }));
}

export async function fixMermaid(s: Settings, code: string, error: string): Promise<string> {
  const user = `下面这段 Mermaid 代码渲染失败：
\`\`\`
${code}
\`\`\`
报错：${error.slice(0, 300)}
请修正语法并保持原意。${MERMAID_RULES}
只输出修正后的代码，不要解释，不要代码块标记。`;
  const out = await chat(s, [{ role: 'user', content: user }], { task: 'fixmermaid', temperature: 0.1 });
  return out.replace(/^```(?:mermaid)?\s*/i, '').replace(/```\s*$/, '').trim();
}

export async function fixDiagram(s: Settings, json: string, error: string): Promise<string> {
  const user = `下面这个图解 JSON 有问题：
${json.slice(0, 3000)}
错误：${error.slice(0, 200)}
请修正，保持原意。${DIAGRAM_RULES}
只输出修正后的 JSON 对象，不要代码块标记。`;
  const out = await chat(s, [{ role: 'user', content: user }], { task: 'fixdiagram', temperature: 0.1, json: true });
  return out.replace(/^```(?:json|diagram)?\s*/i, '').replace(/```\s*$/, '').trim();
}

// ---------- 答案自校验：独立重解一遍，不一致的标记为存疑 ----------
/** 最近一次自校验失败的原因（全量测试用；校验失败不阻断出卷，所以平时看不到） */
export let lastVerifyError = '';

export async function verifyQuestions(s: Settings, qs: Question[]): Promise<Question[]> {
  lastVerifyError = '';
  const checkable = qs.filter((q) => q.type !== 'short');
  if (!checkable.length) return qs;
  const list = checkable
    .map((q, i) => `#${i} [${q.type}] ${q.stem}${q.options ? '\n' + q.options.map((o, j) => LETTERS[j] + '. ' + o).join('\n') : ''}`)
    .join('\n\n');
  const user = `请独立解答下列题目（你看不到参考答案）。逐题认真推理后给出答案。
single 填一个字母，multi 填所有正确字母如 "AC"，judge 填 "对" 或 "错"，fill 填答案。若题目本身有歧义或无正确选项，answer 填 "?"。
对 single 和 multi 题，还要把每个选项单独当作一个命题判断真假，填在 truths 里（按 A、B、C… 顺序）。
${list}

只输出 JSON：{"answers":[{"i":0,"answer":"B","truths":[false,true,false,false]}]}`;
  try {
    const r = await chatJSON<{ answers: { i: number; answer: string; truths?: boolean[] }[] }>(s, [{ role: 'system', content: SYS }, { role: 'user', content: user }], { task: 'verify', temperature: 0, maxTokens: 3000 });
    const norm = (x: string) => String(x ?? '').toUpperCase();
    const flagged = new Set<string>();
    checkable.forEach((q, i) => {
      const item = (r.answers || []).find((a) => Number(a.i) === i);
      const got = item?.answer;
      // 解析里自己写出「正确答案是 X / 故选 X」却与 answer 不一致：自相矛盾，直接标存疑
      const claim = String(q.explanation || '').match(/(?:正确答案|答案为|答案应?选|应选|故选)\s*[是为：:]?\s*([A-H])(?![A-Za-z])/);
      if (claim && claim[1] !== q.answer) return flagged.add(q.id);
      if (got === undefined) return;
      // 选项真值互斥：单选必须恰有一个选项为真，且与参考答案一致
      if (item?.truths && q.options && item.truths.length === q.options.length) {
        const trueSet = item.truths.map((t, j) => (t === true || String(t) === 'true' ? LETTERS[j] : '')).join('');
        if (q.type === 'single' && (trueSet.length !== 1 || trueSet !== q.answer)) return flagged.add(q.id);
        if (q.type === 'multi' && trueSet !== q.answer) return flagged.add(q.id);
      }
      if (String(got).trim() === '?') return flagged.add(q.id);
      if (q.type === 'single' || q.type === 'multi') {
        const g = Array.from(new Set(norm(got).replace(/[^A-H]/g, '').split(''))).sort().join('');
        if (g !== q.answer) flagged.add(q.id);
      } else if (q.type === 'judge') {
        if (!String(got).includes(q.answer)) flagged.add(q.id);
      }
      // 填空题表述方式多样，只比数字：同一个空里双方都写了数字、却一个都对不上，才算存疑（如 WPL=86 vs 87）
      if (q.type === 'fill') {
        const blanks = (x: string) => String(x).split(/[;；\n]/).map((b) => new Set(b.match(/\d+(?:\.\d+)?/g) || []));
        const A = blanks(q.answer), G = blanks(String(got));
        if (A.length === G.length && A.some((a, k) => a.size && G[k].size && ![...a].some((n) => G[k].has(n)))) flagged.add(q.id);
      }
    });
    return qs.map((q) => (flagged.has(q.id) ? { ...q, flagged: true } : q));
  } catch (e) {
    lastVerifyError = (e as Error).message;
    return qs; // 校验失败不阻断出卷
  }
}

// ---------- 6. 资料答疑 ----------
export async function askQuestion(s: Settings, course: Course, history: ChatMessage[], q: string, chunks: Chunk[], pageContext = '', memos = '') {
  const { hits, text: ctx } = ctxBlock(chunks, q + ' ' + pageContext, 5);
  const sys = `${SYS}
当前课程：${course.name}。${pageContext ? '\n学生现在正在看：' + pageContext + '。如果问题里说「这个」「这里」，指的就是它。' : ''}
回答要短而清楚：先一句话直接回答，再展开；学生没要求就不要超过 400 字。
${ctx ? '回答时优先依据下列课程资料，用 [1] [2] 标注出处；资料没有涉及的内容要说明「资料中未提及，以下为通用知识」。\n' + ctx : '用户没有上传资料，请依据通用教材知识回答。'}
需要时可以画图帮助理解。${DIAGRAM_RULES}${memos ? '\n这个学生在这门课上留下的长期记忆（只作背景，不要照抄，也不要声称记得）：\n' + memos : ''}`;
  const msgs: ChatMessage[] = [{ role: 'system', content: sys }, ...history.slice(-8), { role: 'user', content: q }];
  const answer = guardClaims(await chat(s, msgs, { task: 'ask', maxTokens: 2500 }));
  return { answer, sources: hits.map((h) => ({ name: h.chunk.materialName, page: h.chunk.page, text: h.chunk.text })) };
}

// ---------- 7. 模拟卷点评 ----------
export async function genPaperComment(s: Settings, course: Course, summary: string): Promise<string> {
  const user = `课程：${course.name}，距离考试 ${course.examDate}。
学生刚完成一套模拟卷，各考点得分情况：
${summary}
请给出简短点评（200 字以内）：整体掌握情况、最该补的 2～3 个考点、接下来两天怎么安排。不要预测真实考试分数。Markdown 列表即可。`;
  return guardClaims(await chat(s, [{ role: 'system', content: SYS }, { role: 'user', content: user }], { task: 'comment', maxTokens: 800 }));
}
