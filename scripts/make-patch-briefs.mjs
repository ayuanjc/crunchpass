import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const raw = JSON.parse(fs.readFileSync(path.join(root, 'data', 'catalog.json'), 'utf8'))
const majors = Array.isArray(raw) ? raw : (raw.majors || [])

const genDir = path.join(root, 'data', 'gen')
const have = new Map()
for (const f of fs.readdirSync(genDir).filter((x) => x.endsWith('.json'))) {
  let j
  try { j = JSON.parse(fs.readFileSync(path.join(genDir, f), 'utf8')) } catch { continue }
  const k = j.college + '/' + j.major
  if (!have.has(k)) have.set(k, new Set())
  const s = have.get(k)
  for (const c of j.courses || []) s.add(String(c.name || '').replace(/\s+/g, ''))
}

const RULES = [
  '1. 每门课 16—22 个考点；课时很短的课可 12—15 个。',
  '2. chapter：写「第N章 章名」，N 从 1 起连续递增，章名用这门课真实的教学章节名，不同课不要共用一套章名。',
  '3. title：8—20 字，具体到一个可出题的落点，例如「顺序表的插入与删除」。禁止「概述」「复习」「综合」这类空标题。同一门课内 title 不可重复。',
  '4. summary：40—70 字，说清「这个考点要求会做什么、会判断什么」。禁止「本节将介绍」「同学们」。',
  '5. importance：1=了解，2=理解，3=掌握且常考。分布约 3:5:3，不要全给 3。',
  '6. difficulty：1=记忆，2=理解应用，3=综合推导或计算。分布约 4:4:3。',
  '7. weight：卷面占比，0.5—12 的一位小数，同一门课合计正好 100.0。',
  '8. minutes：学会它的建议分钟数，20—120 的整数，必须随 difficulty 递增（d1 约 20—40，d2 约 35—70，d3 约 55—120）。',
  '9. prereqs：本课其它考点的 title 原文，0—2 个；必须在本课 points 里真实存在，不能自指，不能跨课；没有前置写 []。',
  '10. 禁止：具体数值结论、教材页码、教师或校名人名年份、「必考」「重点」这类空话。公认定理名与算法名可以写。',
]

const outDir = path.join(root, 'data', 'briefs-fix')
fs.rmSync(outDir, { recursive: true, force: true })
fs.mkdirSync(outDir, { recursive: true })

const index = []
let n = 0
for (const m of majors) {
  const k = m.college + '/' + m.major
  const s = have.get(k) || new Set()
  const miss = (m.core || []).filter((c) => !s.has(String(c).replace(/\s+/g, '')))
  if (!miss.length) continue
  n += 1
  const no = String(n).padStart(2, '0')
  const outFile = path.join(root, 'data', 'gen', 'fix-' + m.college + '__' + m.major + '.json')
  const body = [
    '# 任务：补齐「珠海科技学院 · ' + m.college + ' · ' + m.major + '」缺失核心课的考点骨架',
    '',
    '你是课程大纲工程师。该专业已有部分课程完成考点标注，目前还差 ' + miss.length + ' 门核心课。只为这 ' + miss.length + ' 门课产出考点清单。',
    '不要读取或修改仓库里其它任何文件；不要重做已有数据的课；只写下面指定的一个输出文件。',
    '',
    '## 输出文件（只有 1 个，全部 ' + miss.length + ' 门课都写在这里）',
    '- ' + outFile.replace(/\\/g, '/'),
    '',
    '用 ops_write_file 写，expectedRevision 传 "absent"。UTF-8，无 BOM。',
    '',
    '## JSON 结构（严格照抄字段名）',
    '{',
    '  "college": "' + m.college + '",',
    '  "major": "' + m.major + '",',
    '  "batch": 1,',
    '  "courses": [',
    '    { "name": "课程名", "points": [',
    '      { "chapter": "第1章 绪论", "title": "数据结构的基本概念", "summary": "能区分逻辑结构与存储结构，说明四种基本逻辑结构的差别。", "importance": 2, "difficulty": 1, "weight": 6.0, "minutes": 30, "prereqs": [] }',
    '    ] }',
    '  ]',
    '}',
    '',
    '## 字段规则（逐条检查）',
    ...RULES,
    '',
    '## 写完必须自检（用 node 读回文件跑一遍）',
    '- JSON.parse 成功、无 BOM；',
    '- courses[].name 与本清单逐字一致，不合并、不改写、不省略；',
    '- 每门课 weight 合计 100.0（±0.2）；',
    '- prereqs 全部命中同课 title，无自指；',
    '- chapter 序号从 1 连续递增；title 课内无重复。',
    '',
    '## 回报格式',
    '一张表：课程 / 考点数 / weight 合计 / 章节数；再写一句你判断有风险的地方。',
    '',
    '## 必须逐字照抄的课程清单（共 ' + miss.length + ' 门，顺序不限）',
    ...miss.map((c) => '- ' + c),
    '',
  ].join('\n')
  fs.writeFileSync(path.join(outDir, no + '.md'), body, 'utf8')
  index.push(no + '\t' + k + '\t' + miss.length + '门' + '\t' + path.basename(outFile))
}
fs.writeFileSync(path.join(outDir, 'index.txt'), index.join('\n') + '\n', 'utf8')
console.log('生成 ' + n + ' 份缺口任务书，位于 data/briefs-fix/')
console.log(index.join('\n'))