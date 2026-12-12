import { extractJSON, fixLatexEscapes } from './llm';
// 受控图解模板：模型只输出 JSON 参数，这里负责转换成合法的 Mermaid 代码（或表格），保证能渲染。
// 支持 8 种模板：flow 流程图 / steps 步骤 / tree 层级 / graph 图结构 / state 状态机 / sequence 时序 / timeline 时间线 / compare 对比表

export interface DNode { id?: string; label: string; shape?: 'box' | 'round' | 'diamond' | 'circle' }
export interface DEdge { from: string; to: string; label?: string }
export interface TreeNode { label: string; children?: TreeNode[] }

export type DiagramSpec =
  | { type: 'flow'; title?: string; direction?: 'TD' | 'LR'; nodes: DNode[]; edges: DEdge[] }
  | { type: 'steps'; title?: string; steps: { title: string; detail?: string }[] }
  | { type: 'tree'; title?: string; root: TreeNode }
  | { type: 'graph'; title?: string; directed?: boolean; nodes: DNode[]; edges: DEdge[] }
  | { type: 'state'; title?: string; states: DNode[]; transitions: DEdge[]; start?: string; end?: string[] }
  | { type: 'sequence'; title?: string; actors: string[]; messages: { from: string; to: string; label: string; reply?: boolean }[] }
  | { type: 'timeline'; title?: string; events: { time: string; label: string }[] }
  | { type: 'compare'; title?: string; columns: string[]; rows: { label: string; cells: string[] }[] }
  | { type: 'chart'; title?: string; xLabel?: string; yLabel?: string; x: (string | number)[]; series: { name: string; values: number[] }[] };

// 模板编号与名称（界面上显示「受控模板 · 确定性渲染」徽章）
export const TEMPLATE_NAME: Record<string, string> = {
  steps: 'T01 分步演进',
  graph: 'T02 树/图结构',
  compare: 'T03 对比矩阵',
  state: 'T04 状态机',
  chart: 'T05 曲线/复杂度',
  tree: 'T06 层级拆解',
  timeline: 'T07 时间轴',
  flow: 'T08 流程/决策',
  sequence: 'T09 交互时序',
};
export const CHART_COLORS = ['#1f3a5f', '#e0a020', '#2f9e6e', '#d9534f', '#7a5bc7', '#4c8fd6'];

export const DIAGRAM_RULES = `图解一律用 \`\`\`diagram 代码块，里面只放一个 JSON 对象（不要写 Mermaid 或 SVG），从下列模板中选一种：
- 流程/算法：{"type":"flow","direction":"TD","nodes":[{"id":"a","label":"开始"},{"id":"b","label":"条件?","shape":"diamond"}],"edges":[{"from":"a","to":"b","label":"可选"}]}
- 解题步骤：{"type":"steps","steps":[{"title":"第一步","detail":"做什么"}]}
- 概念层级：{"type":"tree","root":{"label":"总概念","children":[{"label":"子概念","children":[]}]}}
- 图/树/链表等结构：{"type":"graph","directed":true,"nodes":[{"id":"A","label":"A"}],"edges":[{"from":"A","to":"B","label":"4"}]}
- 状态转换：{"type":"state","states":[{"id":"ready","label":"就绪"}],"transitions":[{"from":"ready","to":"run","label":"调度"}],"start":"ready","end":["exit"]}
- 交互顺序：{"type":"sequence","actors":["客户端","服务器"],"messages":[{"from":"客户端","to":"服务器","label":"SYN"}]}
- 先后顺序：{"type":"timeline","events":[{"time":"1945","label":"事件"}]}
- 对比辨析：{"type":"compare","columns":["顺序表","链表"],"rows":[{"label":"随机访问","cells":["O(1)","O(n)"]}]}
- 函数曲线/增长对比：{"type":"chart","xLabel":"n","yLabel":"运算次数","x":[1,2,4,8,16],"series":[{"name":"n","values":[1,2,4,8,16]},{"name":"n²","values":[1,4,16,64,256]}]}（数值必须自己算准确，最多 5 条曲线）
要求：每个 label 不超过 16 个字；节点不超过 14 个；id 只用英文字母数字；可选 "title" 字段写图标题。`;

// ---------- 工具 ----------
const safeId = (s: string, i: number) => {
  const x = String(s ?? '').replace(/[^A-Za-z0-9_]/g, '');
  // end、graph、subgraph 等是 Mermaid 关键字，当节点 id 会直接语法错（AI 很爱用 end 当终点）
  if (/^(end|graph|subgraph|flowchart|style|class|classDef|click|linkStyle|default|direction|state|note|start)$/i.test(x)) return `n${i}_${x}`;
  return x && /^[A-Za-z]/.test(x) ? x : `n${i}_${x}`;
};
/** Mermaid 标签转义：去掉会破坏语法的字符，双引号改实体 */
const lab = (s: unknown) =>
  String(s ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/"/g, '#quot;')
    .replace(/[`;]/g, ' ')
    .replace(/[<>]/g, (c) => (c === '<' ? '‹' : '›'))
    .trim()
    .slice(0, 60) || ' ';
const plain = (s: unknown) => lab(s).replace(/#quot;/g, '').replace(/[()[\]{}:]/g, ' ').replace(/\s+/g, ' ').trim() || ' ';

function shape(id: string, n: DNode) {
  const l = lab(n.label);
  switch (n.shape) {
    case 'diamond': return `${id}{"${l}"}`;
    case 'round': return `${id}("${l}")`;
    case 'circle': return `${id}(("${l}"))`;
    default: return `${id}["${l}"]`;
  }
}

function idMap(nodes: DNode[]) {
  const m = new Map<string, string>();
  nodes.forEach((n, i) => {
    const key = String(n.id ?? n.label);
    m.set(key, safeId(key, i));
    m.set(String(n.label), m.get(key)!);
  });
  return m;
}

function edgesWithImplicit(nodes: DNode[], edges: DEdge[]) {
  // 边里引用了不存在的节点：自动补上
  const all = [...nodes];
  const known = new Set(nodes.flatMap((n) => [String(n.id ?? n.label), String(n.label)]));
  for (const e of edges) for (const k of [e.from, e.to]) if (k != null && !known.has(String(k))) {
    all.push({ id: String(k), label: String(k) });
    known.add(String(k));
  }
  return all;
}

// ---------- 转换 ----------
export function toMermaid(spec: DiagramSpec): string | null {
  switch (spec.type) {
    case 'flow':
    case 'graph': {
      const nodes = edgesWithImplicit(spec.nodes || [], spec.edges || []);
      const m = idMap(nodes);
      const dir = spec.type === 'flow' ? (spec.direction === 'LR' ? 'LR' : 'TD') : 'LR';
      const arrow = spec.type === 'graph' && spec.directed === false ? '---' : '-->';
      const lines = [`flowchart ${dir}`];
      nodes.forEach((n) => lines.push('  ' + shape(m.get(String(n.id ?? n.label))!, spec.type === 'graph' ? { ...n, shape: n.shape || 'circle' } : n)));
      for (const e of spec.edges || []) {
        const a = m.get(String(e.from)), b = m.get(String(e.to));
        if (!a || !b) continue;
        lines.push(e.label ? `  ${a} ${arrow}|"${lab(e.label)}"| ${b}` : `  ${a} ${arrow} ${b}`);
      }
      return lines.join('\n');
    }
    case 'steps': {
      const lines = ['flowchart TD'];
      (spec.steps || []).forEach((s, i) => {
        const text = lab(`${i + 1}. ${s.title}`) + (s.detail ? '<br/>' + lab(s.detail) : '');
        lines.push(`  s${i}["${text}"]`);
        if (i) lines.push(`  s${i - 1} --> s${i}`);
      });
      return lines.join('\n');
    }
    case 'tree': {
      const lines = ['mindmap', `  root((${plain(spec.root?.label)}))`];
      const walk = (n: TreeNode, depth: number) => {
        for (const c of n.children || []) {
          lines.push('  '.repeat(depth + 1) + plain(c.label));
          if (depth < 6) walk(c, depth + 1);
        }
      };
      if (spec.root) walk(spec.root, 1);
      return lines.join('\n');
    }
    case 'state': {
      const states = edgesWithImplicit(spec.states || [], spec.transitions || []);
      const m = idMap(states);
      const lines = ['stateDiagram-v2'];
      states.forEach((s) => lines.push(`  state "${plain(s.label)}" as ${m.get(String(s.id ?? s.label))}`));
      if (spec.start && m.get(spec.start)) lines.push(`  [*] --> ${m.get(spec.start)}`);
      for (const t of spec.transitions || []) {
        const a = m.get(String(t.from)), b = m.get(String(t.to));
        if (a && b) lines.push(`  ${a} --> ${b}${t.label ? ' : ' + plain(t.label) : ''}`);
      }
      for (const e of spec.end || []) if (m.get(e)) lines.push(`  ${m.get(e)} --> [*]`);
      return lines.join('\n');
    }
    case 'sequence': {
      const ids = new Map<string, string>();
      const lines = ['sequenceDiagram'];
      const actors = Array.from(new Set([...(spec.actors || []), ...(spec.messages || []).flatMap((x) => [x.from, x.to])]));
      actors.forEach((a, i) => {
        ids.set(a, `P${i}`);
        lines.push(`  participant P${i} as ${plain(a)}`);
      });
      for (const msg of spec.messages || []) lines.push(`  ${ids.get(msg.from)}${msg.reply ? '-->>' : '->>'}${ids.get(msg.to)}: ${plain(msg.label)}`);
      return lines.join('\n');
    }
    case 'chart': {
      const xs = (spec.x || []).slice(0, 30);
      const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
      // 每条曲线的点数必须与 x 轴一致，短了补 0、长了截断，否则 mermaid 直接报错
      const series = (spec.series || [])
        .slice(0, 6)
        .map((s) => Array.from({ length: xs.length }, (_, i) => num((s.values || [])[i])));
      if (!xs.length || !series.length) return null;
      const all = series.flat();
      let lo = Math.min(...all, 0);
      let hi = Math.max(...all, 0);
      if (!(hi > lo)) hi = lo + 1;
      hi = hi + Math.abs(hi - lo) * 0.05;
      const lines = [
        `%%{init: {"themeVariables": {"xyChart": {"plotColorPalette": "${CHART_COLORS.slice(0, series.length).join(',')}"}}}}%%`,
        'xychart-beta',
      ];
      if (spec.title) lines.push(`  title "${plain(spec.title)}"`);
      lines.push(`  x-axis "${plain(spec.xLabel || '')}" [${xs.map((x) => `"${plain(x)}"`).join(', ')}]`);
      lines.push(`  y-axis "${plain(spec.yLabel || '')}" ${Math.round(lo * 100) / 100} --> ${Math.round(hi * 100) / 100}`);
      for (const s of series) lines.push(`  line [${s.join(', ')}]`);
      return lines.join('\n');
    }
    case 'timeline': {
      const lines = ['timeline'];
      if (spec.title) lines.push(`  title ${plain(spec.title)}`);
      for (const e of spec.events || []) lines.push(`  ${plain(e.time)} : ${plain(e.label)}`);
      return lines.join('\n');
    }
    default:
      return null;
  }
}

// flow 也不走 Mermaid：横向排 5-6 个长中文节点时视图框会拉到 1200 以上，
// 缩到容器宽度后字号只剩七成、节点内文字被 foreignObject 裁掉（实测 106 宽节点塞 84 宽文本）。
// 流程本身是「一步接一步」的线性语义，用 HTML 竖排卡片，宽度自适应、字号恒定、可读性最好。
export function flowHtml(spec: Extract<DiagramSpec, { type: 'flow' }>): string {
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const nodes = (spec.nodes || []).map((n, i) => ({ ...n, id: String(n.id ?? n.label ?? 'n' + i) }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = (spec.edges || []).filter((e) => byId.has(String(e.from)) && byId.has(String(e.to)));
  const out = new Map<string, DEdge[]>();
  edges.forEach((e) => { const k = String(e.from); const arr = out.get(k) || []; arr.push(e); out.set(k, arr); });
  const indeg = new Map<string, number>();
  edges.forEach((e) => indeg.set(String(e.to), (indeg.get(String(e.to)) || 0) + 1));
  const first = nodes.find((n) => !indeg.get(n.id)) || nodes[0];
  const order: { n: DNode; via?: string; branch?: string[] }[] = [];
  const seen = new Set<string>();
  let cur: string | undefined = first ? first.id : undefined;
  while (cur && byId.has(cur) && !seen.has(cur)) {
    seen.add(cur);
    const outs = out.get(cur) || [];
    const main = outs[0];
    const step: { n: DNode; via?: string; branch?: string[] } = { n: byId.get(cur)! };
    if (main && main.label) step.via = String(main.label);
    // 一条出边之外的其余分支：挂成说明行，不让它悄悄消失
    if (outs.length > 1) step.branch = outs.slice(1).map((e) => (e.label ? String(e.label) + ' → ' : '→ ') + String(byId.get(String(e.to))?.label ?? e.to));
    order.push(step);
    cur = main ? String(main.to) : undefined;
  }
  nodes.forEach((n) => { if (!seen.has(n.id)) { seen.add(n.id); order.push({ n, via: '另一条分支' }); } });
  const rows = order.map((it, i) => {
    const isBr = it.n.shape === 'diamond';
    const tag = isBr ? '<em>判断</em>' : '';
    const via = it.via ? '<i class="via">' + esc(it.via) + '</i>' : '';
    const br = it.branch && it.branch.length ? '<ul class="br-list">' + it.branch.map((b) => '<li>' + esc(b) + '</li>').join('') + '</ul>' : '';
    return '<li class="dflow-row"><span class="n">' + (i + 1) + '</span><div class="bx' + (isBr ? ' br' : '') + '"><b>' + esc(it.n.label) + '</b>' + tag + via + br + '</div></li>';
  }).join('');
  return '<ol class="dflow">' + rows + '</ol>';
}
export function compareHtml(spec: Extract<DiagramSpec, { type: 'compare' }>): string {
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const head = `<tr><th></th>${(spec.columns || []).map((c) => `<th>${esc(c)}</th>`).join('')}</tr>`;
  const body = (spec.rows || []).map((r) => `<tr><th>${esc(r.label)}</th>${(r.cells || []).map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
  return `<table class="compare">${head}${body}</table>`;
}

// steps 不走 Mermaid：纵向流程图在宽屏里会被压成一条细窄长条（实测 240×778），
// 分步说明本来就是「编号 + 标题 + 说明」的列表语义，直接用 HTML 渲染，宽度自适应。
export function stepsHtml(spec: Extract<DiagramSpec, { type: 'steps' }>): string {
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const items = (spec.steps || [])
    .map((s, i) => `<li><span class="n">${i + 1}</span><div><b>${esc(s.title)}</b>${s.detail ? `<p>${esc(s.detail)}</p>` : ''}</div></li>`)
    .join('');
  return `<ol class="dsteps">${items}</ol>`;
}

const TYPES = ['flow', 'steps', 'tree', 'graph', 'state', 'sequence', 'timeline', 'compare', 'chart'];

/** 去掉 ,} ,] 这类尾逗号，但绝不改动字符串字面量内部 */
function stripTrailingCommas(s: string): string {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      continue;
    }
    if (c === ',') {
      let k = i + 1;
      while (k < s.length && /\s/.test(s[k])) k++;
      if (s[k] === '}' || s[k] === ']') continue; // 丢掉这个逗号
    }
    out += c;
  }
  return out;
}

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** 模型给的 JSON 经常缺字段/类型不对：这里把结构收敛到模板能安全渲染的形状 */
function sanitize(j: any): any {
  if (!j || typeof j !== 'object') return null;
  const o: any = { ...j };
  o.nodes = arr(o.nodes);
  o.edges = arr(o.edges);
  o.steps = arr(o.steps).map((s: any) => ({ title: String(s?.title ?? ''), detail: s?.detail ? String(s.detail) : undefined }));
  o.states = arr(o.states);
  o.transitions = arr(o.transitions);
  o.actors = arr(o.actors).map((a: any) => String(a));
  o.messages = arr(o.messages).map((m: any) => ({ from: String(m?.from ?? ''), to: String(m?.to ?? ''), label: String(m?.label ?? ''), reply: !!m?.reply }));
  o.events = arr(o.events).map((e: any) => ({ time: String(e?.time ?? ''), label: String(e?.label ?? '') }));
  o.columns = arr(o.columns).map((c: any) => String(c));
  o.rows = arr(o.rows).map((r: any) => ({ label: String(r?.label ?? ''), cells: arr(r?.cells).map((c: any) => String(c)) }));
  o.x = arr(o.x);
  o.series = arr(o.series).map((s: any) => ({ name: String(s?.name ?? ''), values: arr(s?.values) }));
  o.end = arr(o.end).map((e: any) => String(e));
  if (o.root && typeof o.root === 'object') {
    const walk = (n: any, d: number): TreeNode => ({
      label: String(n?.label ?? ''),
      children: d >= 6 ? [] : arr(n?.children).map((c: any) => walk(c, d + 1)),
    });
    o.root = walk(o.root, 0);
  } else if (o.type === 'tree') {
    o.root = { label: '（模型没有给出层级结构）', children: [] };
  }
  return o;
}

export function parseSpec(text: string): DiagramSpec {
  let t = String(text || '').trim().replace(/^```\w*\s*/, '').replace(/```$/, '');
  const s = t.indexOf('{'), e = t.lastIndexOf('}');
  if (s >= 0 && e > s) t = t.slice(s, e + 1);
  t = fixLatexEscapes(t);
  let j: any;
  try {
    j = JSON.parse(t);
  } catch {
    try {
      j = JSON.parse(stripTrailingCommas(t));
    } catch {
      j = extractJSON(t); // 单引号、无引号键、LaTeX 反斜杠等毛病交给通用修复
    }
  }
  if (!j || typeof j !== 'object' || !TYPES.includes(j.type)) throw new Error('不认识的图类型：' + (j?.type ?? '空'));
  return sanitize(j) as DiagramSpec;
}
