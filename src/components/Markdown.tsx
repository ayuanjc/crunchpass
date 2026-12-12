// Markdown 渲染：支持 LaTeX 公式（KaTeX）与 Mermaid 图（渲染失败可一键让 AI 修复）
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Marked } from 'marked';
import markedKatex from 'marked-katex-extension';
import DOMPurify from 'dompurify';
import 'katex/dist/katex.min.css';
import { fixDiagram, fixMermaid } from '../lib/ai';
import { CHART_COLORS, TEMPLATE_NAME, compareHtml, flowHtml, parseSpec, stepsHtml, toMermaid } from '../lib/diagram';
import { svgToPng } from '../lib/png';
import { getSettings } from '../lib/store';
import { errMsg } from '../lib/util';

const md = new Marked();
md.use(markedKatex({ throwOnError: false, nonStandard: true }));

let mermaidReady: Promise<typeof import('mermaid').default> | null = null;
function getMermaid() {
  if (!mermaidReady) {
    mermaidReady = import('mermaid').then((m) => {
      m.default.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        themeVariables: {
          fontFamily: '"PingFang SC","Microsoft YaHei",sans-serif',
          primaryColor: '#e8eef7',
          primaryBorderColor: '#1f3a5f',
          primaryTextColor: '#14243a',
          lineColor: '#5a6b82',
          secondaryColor: '#fdf1d8',
          tertiaryColor: '#f6f7f9',
          fontSize: '14px',
        },
        flowchart: { htmlLabels: true, curve: 'basis' },
      });
      return m.default;
    });
  }
  return mermaidReady;
}

let seq = 0;
// mermaid 是单例，并发 render 会互相污染（报 "Diagram already rendered" / 串图），这里串成一条队列
let mermaidQueue: Promise<unknown> = Promise.resolve();
function renderMermaid(mm: typeof import('mermaid').default, id: string, code: string) {
  const run = mermaidQueue.then(() => mm.render(id, code));
  mermaidQueue = run.catch(() => undefined);
  return run;
}

function DiagramBlock({ json: initial }: { json: string }) {
  const [json, setJson] = useState(initial);
  const [fixing, setFixing] = useState(false);
  const [fixErr, setFixErr] = useState('');
  let spec, err = '';
  try {
    spec = parseSpec(json);
  } catch (e) {
    err = errMsg(e);
  }
  const fix = async () => {
    setFixing(true);
    setFixErr('');
    try {
      setJson(await fixDiagram(getSettings(), json, err));
    } catch (e) {
      setFixErr(errMsg(e));
    } finally {
      setFixing(false);
    }
  };
  if (!spec)
    return (
      <div className="mmd-err">
        <div>图解参数有误：{err}</div>
        <button className="btn sm" onClick={fix} disabled={fixing}>{fixing ? '修复中…' : '让 AI 修复这张图'}</button>
        {fixErr && <div className="small">{fixErr}</div>}
      </div>
    );
  const badge = <span className="tpl-badge">受控模板 {TEMPLATE_NAME[spec.type]} · 确定性渲染</span>;
  const title = spec.title ? <div className="mmd-title">{spec.title}</div> : null;
  if (spec.type === 'compare')
    return (
      <figure className="mmd">
        {badge}
        {title}
        <div dangerouslySetInnerHTML={{ __html: compareHtml(spec) }} />
      </figure>
    );
  if (spec.type === 'flow')
    return (
      <figure className="mmd">
        {badge}
        {title}
        <div dangerouslySetInnerHTML={{ __html: flowHtml(spec) }} />
      </figure>
    );
  if (spec.type === 'steps')
    return (
      <figure className="mmd">
        {badge}
        {title}
        <div dangerouslySetInnerHTML={{ __html: stepsHtml(spec) }} />
      </figure>
    );
  const legend =
    spec.type === 'chart' ? (
      <div className="legend">
        {(spec.series || []).slice(0, 6).map((s, i) => (
          <span key={i}><i style={{ background: CHART_COLORS[i] }} />{s.name}</span>
        ))}
      </div>
    ) : null;
  return <MermaidBlock code={toMermaid(spec) || ''} title={spec.type === 'chart' ? undefined : spec.title} badge={badge} legend={legend} />;
}

function MermaidBlock({ code: initial, title, badge, legend }: { code: string; title?: string; badge?: React.ReactNode; legend?: React.ReactNode }) {
  const [code, setCode] = useState(initial);
  const [svg, setSvg] = useState('');
  const [err, setErr] = useState('');
  const [fixing, setFixing] = useState(false);
  const [showCode, setShowCode] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const id = 'mmd-' + ++seq;
      try {
        const mm = await getMermaid();
        const { svg } = await renderMermaid(mm, id, code);
        if (alive) {
          setSvg(svg);
          setErr('');
        }
      } catch (e) {
        if (alive) setErr(errMsg(e));
        // mermaid 失败时会在 body 下留一个 d<id> 的临时容器，只清自己这一个
        document.getElementById('d' + id)?.remove();
      }
    })();
    return () => {
      alive = false;
    };
  }, [code]);

  const fix = async () => {
    setFixing(true);
    try {
      setCode(await fixMermaid(getSettings(), code, err));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setFixing(false);
    }
  };

  const downloadSvg = () => {
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = '图解.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // 优先给 PNG：贴进笔记、Word、PPT 都不用再转格式
  const downloadPng = async () => {
    try {
      await svgToPng(svg, '图解.png');
    } catch {
      downloadSvg(); // 转不了 PNG 也不能让用户空手
    }
  };

  if (err)
    return (
      <div className="mmd-err">
        <div>这张图没能画出来。</div>
        <div className="row">
          <button className="btn sm" onClick={fix} disabled={fixing}>{fixing ? '修复中…' : '让 AI 修复这张图'}</button>
          <button className="btn sm ghost" onClick={() => setShowCode(!showCode)}>{showCode ? '收起代码' : '查看代码'}</button>
        </div>
        {showCode && <pre>{code}</pre>}
      </div>
    );
  if (!svg) return <div className="mmd-loading">正在绘图…</div>;
  return (
    <figure className="mmd">
      {badge}
      {title && <div className="mmd-title">{title}</div>}
      <div className="mmd-svg" dangerouslySetInnerHTML={{ __html: svg }} />
      {legend}
      <figcaption>
        <button className="link" onClick={downloadPng}>下载 PNG</button>
        <button className="link" onClick={downloadSvg}>下载 SVG</button>
      </figcaption>
    </figure>
  );
}

export default function Markdown({ text, className = '' }: { text: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { html, diagrams } = useMemo(() => {
    const diagrams: { kind: 'mermaid' | 'diagram'; code: string }[] = [];
    const src = text.replace(/```(mermaid|diagram)\s*\n([\s\S]*?)```/g, (_, kind: 'mermaid' | 'diagram', c: string) => {
      diagrams.push({ kind, code: c.trim() });
      return `\n\n<div data-mmd="${diagrams.length - 1}"></div>\n\n`;
    });
    const raw = md.parse(src, { async: false }) as string;
    const html = DOMPurify.sanitize(raw, { ADD_ATTR: ['data-mmd'], ADD_TAGS: ['semantics', 'annotation'] });
    return { html, diagrams };
  }, [text]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const roots: ReturnType<typeof createRoot>[] = [];
    el.querySelectorAll<HTMLElement>('[data-mmd]').forEach((node) => {
      const i = Number(node.dataset.mmd);
      const r = createRoot(node);
      const d = diagrams[i];
      r.render(d.kind === 'diagram' ? <DiagramBlock json={d.code} /> : <MermaidBlock code={d.code} />);
      roots.push(r);
    });
    return () => {
      setTimeout(() => roots.forEach((r) => r.unmount()));
    };
  }, [html, diagrams]);

  return <div ref={ref} className={'md ' + className} dangerouslySetInnerHTML={{ __html: html }} />;
}
