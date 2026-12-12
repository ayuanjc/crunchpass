import { parseSpec, toMermaid } from '../src/lib/diagram';
const raw = JSON.stringify({ type: 'flow', title: 't', direction: 'LR', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b' }] });
const s = parseSpec(raw);
console.log('parsed-direction=' + JSON.stringify((s as any).direction));
console.log('code=' + JSON.stringify(toMermaid(s)));