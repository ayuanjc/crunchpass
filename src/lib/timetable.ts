// 课表文本一键解析：把教务系统/课程表里复制出来的文字，识别成课程名列表
// 目标场景：用户不想导出课程包，直接从教务系统全选复制粘进来就能建课

export interface ParsedCourse {
  name: string;
  teacher?: string;
  /** 命中的原始行，便于用户核对 */
  raw: string;
}

// 明显不是课程名的字段（表头、属性、场地）
const NOISE = [
  '课程名称', '课程名', '课程编号', '课程代码', '课程性质', '课程类别', '课程属性', '课程类型',
  '学分', '学时', '总学时', '周学时', '教师', '任课教师', '上课教师', '职称', '工号',
  '周次', '起止周', '上课周', '节次', '上课时间', '上课地点', '教室', '场地', '校区', '教学班',
  '考核方式', '考试方式', '成绩', '备注', '选课', '序号', '开课学院', '开课单位', '班级', '专业', '学院',
  '星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日', '周一', '周二', '周三', '周四', '周五', '周六', '周日',
  '上午', '下午', '晚上', '第1节', '第2节', '第3节', '第4节', '第5节',
]

const BAD_EXACT = /^(序号|合计|总计|备注|无|none|null|-|—|\d+(\.\d+)?)$/i
// 纯数字/时间/纯周次/学分这类整行直接丢
const BAD_LINE = /^[\d\s\-—~～:：\/\.]+$|^\d{1,2}:\d{2}(-\d{1,2}:\d{2})?$|^第?\d+[-~～至]\d+周$|^[A-Z]?\d{3,}$/
// 课程名：以中英文开头，允许括号、数字、顿号、连字符；不含换行
const CANDIDATE = /^[\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5A-Za-z0-9（）()【】\[\]·\-—、 ／\/＆&]{2,30}$/
// 括号里像老师名的（2~4 个汉字）
const TEACHER = /[（(]([\u4e00-\u9fa5]{2,4})[)）]/

function clean(s: string): string {
  return s.replace(/[\u00a0\u3000]/g, ' ').replace(/\s+/g, ' ').trim()
}

function isNoise(s: string): boolean {
  if (BAD_EXACT.test(s) || BAD_LINE.test(s)) return true
  if (NOISE.some((n) => s === n || s.startsWith(n + '：') || s.startsWith(n + ':'))) return true
  // 全是表头词拼起来的行
  if (NOISE.filter((n) => s.includes(n)).length >= 2) return true
  return false
}

function looksLikeCourse(s: string): boolean {
  if (!CANDIDATE.test(s)) return false
  if (isNoise(s)) return false
  // 至少 3 个字符，且至少包含一个汉字（纯英文课名另行放行：>=3 个字母单词）
  if (/[\u4e00-\u9fa5]/.test(s)) return s.length >= 3
  return /[A-Za-z]{3,}/.test(s)
}

/** 从任意课表文本里抽取课程名（支持一行一门，也支持表格行/单元格混排） */
export function parseTimetable(text: string): ParsedCourse[] {
  const out: ParsedCourse[] = []
  const seen = new Set<string>()
  const push = (name: string, raw: string, teacher?: string) => {
    const n = clean(name)
    if (!n || seen.has(n)) return
    seen.add(n)
    out.push({ name: n, teacher: teacher && teacher !== n ? teacher : undefined, raw })
  }

  for (const line of text.split(/\r?\n/)) {
    const row = clean(line)
    if (!row || row.length > 200) continue
    // 1) 先按 tab / 竖线 / 连续空格 / 逗号切单元格
    const cells = row.split(/\t|\||,|，|\s{2,}/).map(clean).filter(Boolean)
    let hit = false
    for (const cell of cells) {
      // 单元格可能是「数据结构(张三)」「数据结构 张三」
      const m = cell.match(TEACHER)
      const base = clean(cell.replace(/[（(][^)）]*[)）]/g, ''))
      if (looksLikeCourse(base)) {
        push(base, row, m?.[1])
        hit = true
      } else if (looksLikeCourse(cell)) {
        push(cell, row)
        hit = true
      }
    }
    // 2) 整行就是一本书名（没被切开时）
    if (!hit) {
      const m = row.match(TEACHER)
      const base = clean(row.replace(/[（(][^)）]*[)）]/g, ''))
      if (looksLikeCourse(base)) push(base, row, m?.[1])
      else if (looksLikeCourse(row)) push(row, row)
    }
  }
  return out
}

/** 解析后按「像不像课程名」粗排：含书名号/括号周次的优先，过长过短靠后 */
export function rankParsed(list: ParsedCourse[]): ParsedCourse[] {
  const score = (c: ParsedCourse) => {
    let s = 0
    if (c.teacher) s += 2
    if (/[\u4e00-\u9fa5]{4,}/.test(c.name)) s += 2
    if (/[A-Za-z]/.test(c.name)) s += 1
    if (c.name.length >= 4 && c.name.length <= 14) s += 2
    return s
  }
  return [...list].sort((a, b) => score(b) - score(a))
}