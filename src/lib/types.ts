// 全局数据模型

export type QType = 'single' | 'multi' | 'judge' | 'fill' | 'short';

export interface Question {
  id: string;
  pointId: string;
  type: QType;
  stem: string;
  options?: string[]; // 选择题选项，不带 "A." 前缀
  answer: string; // single: "A"; multi: "AC"; judge: "对"/"错"; fill/short: 参考答案
  explanation: string;
  score?: number; // 模拟卷中的分值
  difficulty?: 1 | 2 | 3;
  flagged?: boolean; // 独立重解结果不一致：答案存疑
  source?: string; // 校本题的来源，如「随堂小测 11月20日」
}

export interface AnswerRecord {
  questionId: string;
  given: string;
  correct: boolean;
  gained: number; // 0..1 得分比例
  ungraded?: boolean; // true = 批改失败，未判分（不得写回掌握度、不入错题本）
  feedback?: string;
}

/** 一次作答的行为日志：供科研统计与「学习记录导出」使用，不参与任何计算 */
export interface LogEntry {
  at: number;
  source: string; // 摸底诊断 / 专项练习 / 间隔复习 / 校本真题 / 学习检查 / 模拟卷·xxx
  pointId: string;
  qid: string;
  type: QType;
  correct: boolean;
  gained: number;
  ungraded?: boolean;
  flagged?: boolean;
}

export interface KnowledgePoint {
  id: string;
  chapter: string;
  title: string;
  summary: string;
  importance: 1 | 2 | 3; // 3 = 必考
  difficulty: 1 | 2 | 3;
  weight: number; // 估计占卷面分值的百分比（全部考点合计 100）
  prereqs: string[]; // 前置考点 id
  cost?: number; // 零基础学会它的标准分钟数（学习 + 练习）
  mastery: number | null; // 0..1，null = 未测
  attempts: number;
  lastStudied?: number;
}

export interface Lesson {
  pointId: string;
  content: string; // markdown，可含 ```mermaid
  checks: Question[];
  createdAt: number;
  passed?: boolean;
  /** 讲义结构版本：低于当前 LESSON_VER 的缓存会被重新生成（图解排版升级时 +1） */
  ver?: number;
}

export interface Material {
  id: string;
  name: string;
  size: number;
  chars: number;
  addedAt: number;
}

export interface Chunk {
  id: string;
  materialId: string;
  materialName: string;
  index: number;
  page?: number;
  text: string;
}

export interface PlanTask {
  kind: 'learn' | 'review' | 'quiz' | 'mock' | 'rest';
  pointIds: string[];
  title: string;
  minutes: number;
  done: boolean;
}

export interface PlanDay {
  date: string; // YYYY-MM-DD
  tasks: PlanTask[];
}

export interface AbandonItem {
  pointId: string;
  weightPct: number; // 占分
  timePct: number; // 学会它要花掉的时间占比
  minutes: number;
}

export interface Plan {
  createdAt: number;
  days: PlanDay[];
  note: string;
  abandon: AbandonItem[];
  coverPct: number; // 计划覆盖的卷面占分
  budgetMin: number;
  needMin: number;
}

export interface MockPaper {
  id: string;
  title: string;
  createdAt: number;
  durationMin: number;
  questions: Question[];
  answers?: Record<string, string>;
  result?: { total: number; full: number; records: AnswerRecord[]; finishedAt: number; comment?: string };
}

export interface WrongItem {
  question: Question;
  given: string;
  addedAt: number;
  source: string; // 来自哪里：诊断/学习/模拟卷
  reviewed: number;
}

export interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  sources?: { name: string; page?: number; text: string }[];
}

export interface Course {
  id: string;
  name: string;
  description: string;
  examDate: string; // YYYY-MM-DD
  dailyMinutes: number;
  weekendMinutes?: number; // 周末每天可用时间，不填则同工作日
  createdAt: number;
  materials: Material[];
  points: KnowledgePoint[];
  lessons: Record<string, Lesson>;
  plan?: Plan;
  papers: MockPaper[];
  wrong: WrongItem[];
  chat: ChatMsg[];
  diagnosed: boolean;
  goal?: 'pass' | 'high'; // 稳过保底档（目标掌握度 0.75）/ 高分冲刺档（0.88）
  forced?: string[]; // 用户从放弃清单里「强行加入计划」的考点
  styleBank?: Question[]; // 导入的校本真题（随堂小测、往年题），用于锚定出题风格
  progressNote?: string; // 课程讲到哪了（来自课程包）
  masteryAt?: number; // 掌握度最后一次变化的时间（用来提示计划该重算了）
  log?: LogEntry[]; // 作答行为日志，最多保留最近 5000 条
}

export interface Settings {
  provider: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  temperature: number;
  /** 自建课表服务地址（选填），例如 https://my.host/ykt ；留空则只能手动粘贴课表 */
  rosterUrl?: string;
  /** 课表服务口令（选填），服务器上配置的一致即可 */
  rosterToken?: string;
}
