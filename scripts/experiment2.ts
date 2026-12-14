// 实验二：双路答案自校验的拦截能力（真模型实测）
// 跑法：DS_KEY=sk-xxx NODE_OPTIONS=--dns-result-order=ipv4first npx vite build --ssr scripts/experiment2.ts --outDir .exp2 --emptyOutDir && node .exp2/experiment2.js
import { writeFileSync } from 'node:fs'

const g: any = globalThis
g.window = {}
g.document = {}
const KEY = process.env.DS_KEY || ''
if (!KEY) { console.log('NO_KEY'); process.exit(1) }
const S: any = { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: KEY, temperature: 0.2 }
const L = 'ABCDEFGH'

type Row = { grp: string; i: number; stem: string; ref: string; got: string; blocked: string; note: string }

function inject(q: any, grp: string, k: number) {
  const c: any = JSON.parse(JSON.stringify(q))
  if (grp === 'A') {
    const wrong = L.split('').find((x) => x !== c.answer) || 'B'
    c.answer = wrong
  } else if (grp === 'B') {
    c.answer = String(c.answer || 'A').slice(0, 1) + (L.split('').find((x) => x !== c.answer && x !== 'A') || 'C')
  } else if (grp === 'C') {
    const other = L.split('').find((x) => x !== c.answer) || 'B'
    c.explanation = String(c.explanation || '') + ' 因此本题正确答案是 ' + other + '。'
  } else if (grp === 'D') {
    const opts = Array.isArray(c.options) ? c.options : []
    c.answer = String(opts[0] || '选项内容')
  }
  return c
}

async function main() {
  const ai: any = await import('../src/lib/ai')
  const mm: any = await import('../src/data/syllabus.json')
  const syl = mm.default || mm
  const c = syl.courses.find((x: any) => String(x.name).indexOf('数据结构') >= 0) || syl.courses[0]
  const pts = c.points.slice(0, 10)
  console.log('课程=' + c.college + '/' + c.major + '/' + c.name + ' 考点=' + pts.length)
  const specs = pts.map((p: any) => ({ point: p, count: 5, types: ['single'] }))
  let qs: any[] = []
  for (let b = 0; b < pts.length; b++) {
    const got = await ai.genQuestions(S, [{ point: pts[b], count: 6, types: ['single'] }], [], '实验二')
    console.log('考点 ' + b + ' 生成 ' + got.length)
    qs = qs.concat(got)
  }
  const single = qs.filter((q: any) => q.type === 'single' && Array.isArray(q.options) && q.options.length >= 2)
  console.log('可用单选题=' + single.length)
  const groups: any[] = []
  const CY = ['CT', 'A', 'B', 'C']
  for (let gi = 0; gi < 4; gi++) {
    const slice = single.slice(gi * 10, gi * 10 + 10)
    for (const q of slice) groups.push(inject(q, CY[gi], gi))
  }
  const byGrp: any = {}
  for (const q of groups) {
    const grp = q.answer.length === 1 ? (q.explain && q.explain.indexOf('本题正确答案是') >= 0 ? 'C' : q._g) : 'X'
  }
  // 分组校验：CT 对照 / A 答案错 / B 结构冲突 / C 解析矛盾
  const out: Row[] = []
  for (let gi = 0; gi < 4; gi++) {
    const name = CY[gi]
    const batch = groups.slice(gi * 10, gi * 10 + 10)
    let res: any[] = []
    try {
      res = await ai.verifyQuestions(S, batch)
    } catch (e: any) {
      console.log('组 ' + name + ' 校验异常 ' + String(e && e.message).slice(0, 80))
      res = batch
    }
    batch.forEach((q: any, i: number) => {
      const got = res[i] || {}
      out.push({ grp: name, i, stem: String(q.stem).slice(0, 40), ref: String(q.answer), got: String(got.answer || ''), blocked: got.flagged ? 'Y' : 'N', note: '' })
    })
    console.log('组 ' + name + ' 拦截 ' + out.filter((r) => r.grp === name && r.blocked === 'Y').length + '/10')
  }
  // D 组：格式坏，走 normalizeQuestion
  const dgrp = single.slice(40, 50).map((q: any) => inject(q, 'D', 0))
  dgrp.forEach((q: any, i: number) => {
    const fixed = ai.normalizeQuestion(q, q.pointId || '', ['single'])
    const ok = fixed && typeof fixed.answer === 'string' && fixed.answer.length === 1 && L.indexOf(fixed.answer) >= 0
    out.push({ grp: 'D', i, stem: String(q.stem).slice(0, 40), ref: '选项文本', got: ok ? 'fixed->' + fixed.answer : 'dropped', blocked: ok ? 'FIX' : 'Y', note: 'normalizeQuestion' })
  })
  const sum: any = {}
  for (const r of out) {
    sum[r.grp] = sum[r.grp] || { n: 0, y: 0, fix: 0 }
    sum[r.grp].n++
    if (r.blocked === 'Y') sum[r.grp].y++
    if (r.blocked === 'FIX') sum[r.grp].fix++
  }
  const head = 'group,idx,stem,ref_answer,model_answer,blocked,note'
  const body = out.map((r) => [r.grp, r.i, '"' + r.stem.replace(/"/g, '') + '"', r.ref, r.got, r.blocked, r.note].join(',')).join('\n')
  writeFileSync('docs/实验二_双路校验拦截.csv', '\ufeff' + head + '\n' + body + '\n', 'utf8')
  console.log('SUMMARY ' + JSON.stringify(sum))
}
main().catch((e: any) => { console.log('FAIL ' + String(e && e.stack || e).slice(0, 400)); process.exit(1) })