// 自绘思维导图：课程 → 章节 → 考点，颜色表示掌握度，点击考点直接去学
import { useMemo, useRef } from 'react';
import type { KnowledgePoint } from '../lib/types';
import { chapterStats } from '../lib/engine';
import { svgToPng } from '../lib/png';
import { useTheme } from '../lib/theme';

const PALETTE = ['#3b6fb6', '#d0822a', '#2f9e6e', '#8a5cc7', '#c94f6d', '#1f9bb0', '#7a8a2e', '#b5673c'];
const ROW = 42;
const FONT = 13;

const textW = (s: string, size = FONT) => {
  let w = 0;
  for (const ch of s) w += /[\u0000-ÿ]/.test(ch) ? size * 0.58 : size;
  return w;
};

// 浅色 / 深色两套配色；导出图片一律换回浅色，保证白底上看得清
const LIGHT = {
  none: { fill: '#f3f5f8', stroke: '#cfd6e0', text: '#4a5668' },
  weak: { fill: '#fde3e1', stroke: '#e8a09b', text: '#8f2f2b' },
  mid: { fill: '#fdf0d3', stroke: '#e6c278', text: '#7d5a0e' },
  good: { fill: '#dcf3e8', stroke: '#8fd0b0', text: '#1d6b49' },
  root: '#1f3a5f',
  sub: '#6b7a8f',
  num: '#8a97a8',
};
const DARK: typeof LIGHT = {
  none: { fill: '#1b232e', stroke: '#364252', text: '#b9c3d1' },
  weak: { fill: '#3a1f1f', stroke: '#8a4a46', text: '#f2b4ae' },
  mid: { fill: '#3a301a', stroke: '#8a7238', text: '#f0d48e' },
  good: { fill: '#17332a', stroke: '#3f8a68', text: '#9fe0c0' },
  root: '#2a5487',
  sub: '#8d99aa',
  num: '#7d8a9c',
};
const flat = (p: typeof LIGHT) => [p.none, p.weak, p.mid, p.good].flatMap((x) => [x.fill, x.stroke, x.text]).concat([p.root, p.sub, p.num]);
function toLight(svg: string) {
  const d = flat(DARK), l = flat(LIGHT);
  return d.reduce((acc, c, i) => acc.split(`"${c}"`).join(`"${l[i]}"`).split(`: ${c}`).join(`: ${l[i]}`), svg);
}

function masteryFill(m: number | null, P: typeof LIGHT) {
  if (m === null) return P.none;
  if (m < 0.4) return P.weak;
  if (m < 0.75) return P.mid;
  return P.good;
}

export default function MindMap({ name, points, onPick }: { name: string; points: KnowledgePoint[]; onPick?: (id: string) => void }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const P = useTheme() === 'dark' ? DARK : LIGHT;
  const layout = useMemo(() => {
    const chs = chapterStats(points);
    const rootW = Math.max(120, textW(name, 16) + 36);
    const chW = Math.max(...chs.map((c) => textW(c.chapter) + 30), 100);
    const x0 = 16, x1 = x0 + rootW + 60, x2 = x1 + chW + 60;
    let row = 0;
    const chNodes = chs.map((c, ci) => {
      const start = row;
      const pts = c.points.map((p) => {
        const label = (p.importance === 3 ? '★ ' : '') + p.title;
        const w = textW(label) + 70;
        const y = 24 + row++ * ROW;
        return { p, label, w, y };
      });
      row += 0.4; // 章节之间留一点空
      // 章节可能一个考点都没有（考点被删/章节名为空），不能直接下标 pts[0]
      const y = pts.length ? (pts[0].y + pts[pts.length - 1].y) / 2 : 24 + (row - 0.4) * ROW;
      const avg = c.avg;
      return { title: c.chapter, color: PALETTE[ci % PALETTE.length], y, pts, start, avg };
    });
    const height = 24 + row * ROW;
    const rootY = chNodes.length ? (chNodes[0].y + chNodes[chNodes.length - 1].y) / 2 : height / 2;
    const width = x2 + Math.max(...chNodes.flatMap((c) => c.pts.map((x) => x.w)), 120) + 20;
    return { chNodes, rootW, chW, x0, x1, x2, height, rootY, width };
  }, [name, points]);

  const curve = (ax: number, ay: number, bx: number, by: number) => {
    const mx = (ax + bx) / 2;
    return `M${ax},${ay} C${mx},${ay} ${mx},${by} ${bx},${by}`;
  };

  const downloadSvg = () => {
    if (!svgRef.current) return;
    const src = toLight(new XMLSerializer().serializeToString(svgRef.current));
    const a = document.createElement('a');
    const url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' }));
    a.href = url;
    a.download = `${name}-思维导图.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadPng = async () => {
    if (!svgRef.current) return;
    const src = toLight(new XMLSerializer().serializeToString(svgRef.current));
    try {
      await svgToPng(src, `${name}-思维导图.png`);
    } catch {
      downloadSvg();
    }
  };

  const { chNodes, rootW, chW, x0, x1, x2, height, rootY, width } = layout;
  return (
    <div className="mindmap">
      <div className="mindmap-bar">
        <span className="lg"><i style={{ background: P.weak.fill }} />薄弱 &lt;40%</span>
        <span className="lg"><i style={{ background: P.mid.fill }} />待巩固</span>
        <span className="lg"><i style={{ background: P.good.fill }} />已稳固 ≥75%</span>
        <span className="lg"><i style={{ background: P.none.fill }} />未测</span>
        <span className="lg">★ 必考</span>
        <span className="grow" />
        <button className="link small" onClick={downloadPng}>下载 PNG</button>
        <button className="link small" onClick={downloadSvg}>下载 SVG</button>
      </div>
      <div className="mindmap-scroll">
        <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif' }}>
          {/* 连线 */}
          {chNodes.map((c) => (
            <g key={'l' + c.title}>
              <path d={curve(x0 + rootW, rootY, x1, c.y)} stroke={c.color} strokeWidth={3} fill="none" opacity={0.55} />
              {c.pts.map((x) => (
                <path key={x.p.id} d={curve(x1 + chW, c.y, x2, x.y)} stroke={c.color} strokeWidth={1.6} fill="none" opacity={0.45} />
              ))}
            </g>
          ))}
          {/* 根 */}
          <rect x={x0} y={rootY - 22} width={rootW} height={44} rx={22} fill={P.root} />
          <text x={x0 + rootW / 2} y={rootY + 6} textAnchor="middle" fontSize={16} fontWeight={700} fill="#fff">{name}</text>
          {/* 章节 */}
          {chNodes.map((c) => (
            <g key={'c' + c.title}>
              <rect x={x1} y={c.y - 16} width={chW} height={32} rx={16} fill={c.color} />
              <text x={x1 + chW / 2} y={c.y + 5} textAnchor="middle" fontSize={FONT} fontWeight={700} fill="#fff">{c.title}</text>
              {c.avg !== null && (
                <text x={x1 + chW / 2} y={c.y + 30} textAnchor="middle" fontSize={11} fill={P.sub}>平均掌握 {Math.round(c.avg * 100)}%</text>
              )}
            </g>
          ))}
          {/* 考点 */}
          {chNodes.flatMap((c) =>
            c.pts.map((x) => {
              const f = masteryFill(x.p.mastery, P);
              return (
                <g key={x.p.id} className="mm-node" onClick={() => onPick?.(x.p.id)} style={{ cursor: onPick ? 'pointer' : 'default', animationDelay: Math.min(x.y / ROW, 40) * 12 + 'ms' }}>
                  <title>{`${x.p.title}\n${x.p.summary}\n占分约 ${x.p.weight}% · 掌握度 ${x.p.mastery === null ? '未测' : Math.round(x.p.mastery * 100) + '%'}`}</title>
                  <rect x={x2} y={x.y - 15} width={x.w} height={30} rx={8} fill={f.fill} stroke={f.stroke} />
                  <rect x={x2} y={x.y - 15} width={5} height={30} rx={2} fill={c.color} />
                  <text x={x2 + 14} y={x.y + 5} fontSize={FONT} fill={f.text} fontWeight={x.p.importance === 3 ? 700 : 400}>{x.label}</text>
                  <text x={x2 + x.w - 10} y={x.y + 4} fontSize={11} textAnchor="end" fill={P.num}>{x.p.mastery === null ? `${x.p.weight}%` : `${Math.round(x.p.mastery * 100)}%`}</text>
                </g>
              );
            })
          )}
        </svg>
      </div>
      <p className="muted small">点任意考点直接去学；鼠标停在考点上能看到说明、占分和掌握度。考点右边的数字：未测时是占分比例，测过后是掌握度。</p>
    </div>
  );
}
