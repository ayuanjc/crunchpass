// 演示模式素材：讲义按章节分四组，图解按主题匹配，保证不同考点看到明显不同的内容
// 体例说明：正文用普通字符串数组 + join，不要改成模板字符串——正文里有 Markdown 的三反引号围栏，会被第一个反引号提前截断。
// diagram 块一律用 JSON.stringify(对象) 生成，避免手写 JSON 的引号出错。

import { pointDiagram } from './pointDiagram';

export type LessonGroup = 'linear' | 'tree' | 'search' | 'basic';

// 章节名形如「第5章 树和二叉树」，按章号归组，比按标题硬编码稳
export function groupOfChapter(chapter: string): LessonGroup {
  if (/第\s*[234]\s*章/.test(chapter)) return 'linear';
  if (/第\s*[56]\s*章/.test(chapter)) return 'tree';
  if (/第\s*[78]\s*章/.test(chapter)) return 'search';
  return 'basic';
}

const L_BASIC = (title: string): string => [
  '## 一句话抓住它',
  '**' + title + '** 只问一件事：当输入规模 n 翻倍时，运算次数按什么速度增长。大 O 记号丢掉一切常数和低阶项，只留增长量级。',
  '',
  '## 核心内容',
  '| 记号 | 含义 | 典型来源 |',
  '|---|---|---|',
  '| $O(1)$ | 与 n 无关 | 数组按下标取值、入栈出栈 |',
  '| $O(\\log n)$ | 每轮把规模砍一半 | 二分查找、`i *= 2` 的循环 |',
  '| $O(n)$ | 与 n 成正比 | 单层遍历、顺序查找、求最大值 |',
  '| $O(n\\log n)$ | 每层做 $O(n)$、共 $\\log n$ 层 | 归并排序、快排平均情况 |',
  '| $O(n^2)$ | 两层嵌套 | 冒泡、插入、选择排序 |',
  '| $O(2^n)$ | 每层分支翻倍 | 朴素递归求斐波那契 |',
  '',
  '**三条判定规则**',
  '1. 只保留最高阶项：$3n^2+5n+7=O(n^2)$。',
  '2. 循环看步长：`i++` 是 n 次，`i *= 2` 是 $\\log_2 n$ 次，`i *= 3` 是 $\\log_3 n$ 次。',
  '3. 并列循环相加取大者，嵌套循环相乘。',
  '',
  '## 图解',
  '```diagram',
  JSON.stringify({ type: 'chart', title: '四种复杂度的增长对比', xLabel: '规模 n', yLabel: '运算次数', x: [1, 2, 4, 8, 16, 32], series: [
    { name: 'log2 n', values: [0, 1, 2, 3, 4, 5] },
    { name: 'n', values: [1, 2, 4, 8, 16, 32] },
    { name: 'n log2 n', values: [0, 2, 8, 24, 64, 160] },
    { name: 'n^2', values: [1, 4, 16, 64, 256, 1024] },
  ] }),
  '```',
  '',
  '## 典型例题',
  '**例** 分析下面程序段的时间复杂度。',
  '```',
  'for (i = 1; i <= n; i *= 2)',
  '    for (j = 1; j <= n; j++)',
  '        x++;',
  '```',
  '**解**',
  '1. 外层：i 依次取 1, 2, 4, 8, … 直到超过 n。设执行 k 次，则 $2^{k-1} \\le n$，得 $k=\\lfloor \\log_2 n \\rfloor+1$。',
  '2. 内层：与外层无关，每次固定执行 n 次。',
  '3. 总次数 $n(\\lfloor \\log_2 n \\rfloor+1)$，去掉常数与低阶项，得 $O(n\\log n)$。',
  '',
  '## 易错点',
  '- 只看循环层数不看步长：`i *= 2` 的双层循环是 $O(n\\log n)$，不是 $O(n^2)$。',
  '- 把并列循环当成嵌套：两个独立的 n 次循环是 $O(n)+O(n)=O(n)$。',
  '- 递归不写递推式直接猜，展开时漏掉递归树的层数。',
  '',
  '## 考前速记',
  '1. 先数循环次数，再取最高阶项。',
  '2. 见到 `i *= 2` 或 `i /= 2` 就写 log。',
  '3. 排序平均复杂度一句话：快排、堆排、归并是 $n\\log n$；冒泡、插入、选择是 $n^2$。',
].join('\n');
const L_LINEAR = (title: string): string => [
  '## 一句话抓住它',
  '**' + title + '** 属于线性结构，考点几乎都能归结成三件事：谁指向谁（指针怎么改）、边界在哪（空表、满队、越界）、下标怎么算。',
  '',
  '## 核心内容',
  '| 结构 | 随机访问 | 插入删除 | 关键代价 |',
  '|---|---|---|---|',
  '| 顺序表 | $O(1)$ | $O(n)$ | 移动元素，第 i 个位置插入要移动 $n-i+1$ 个 |',
  '| 单链表 | $O(n)$ | $O(1)$（已知前驱） | 只改指针，不移动元素 |',
  '| 双向链表 | $O(n)$ | $O(1)$（已知结点） | 要改四个指针 |',
  '| 栈 | 只在一端进出 | $O(1)$ | 后进先出，用于递归、表达式求值 |',
  '| 循环队列 | 不支持 | $O(1)$ | 少用一个单元判满，元素个数 $(rear-front+n)\\bmod n$ |',
  '| 串 | 按下标 | 插入要移动 | BF 是 $O(nm)$，KMP 是 $O(n+m)$ |',
  '',
  '**两个必背公式**',
  '- 循环队列元素个数：$(rear-front+n)\\bmod n$（front 指向队头元素、rear 指向队尾元素的下一个位置）。',
  '- 顺序表在第 i 个位置插入要移动 $n-i+1$ 个元素：平均移动 $\\frac{n}{2}$ 个，最坏（插在表头）移动 $n$ 个。',
  '',
  '## 图解',
  '```diagram',
  JSON.stringify({ type: 'flow', title: '单链表在 p 之后插入结点 s 的四步', direction: 'TD', nodes: [
    { id: 'a', label: 's->next = p->next' },
    { id: 'b', label: 'p->next = s' },
    { id: 'c', label: '顺序能不能反？', shape: 'diamond' },
    { id: 'd', label: '先接后面，再断前面' },
    { id: 'e', label: '反了就丢掉 p 之后的整条链' },
  ], edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
    { from: 'c', to: 'd', label: '不能' },
    { from: 'c', to: 'e', label: '能' },
  ] }),
  '```',
  '',
  '## 典型例题',
  '**例** 循环队列存放在数组 Q[0..n-1] 中，front 指向队头元素，rear 指向队尾元素的下一个位置。写出队列中元素个数的公式，并验证 n=8、front=6、rear=2 时队列里有几个元素。',
  '**解**',
  '1. 当 rear ≥ front 时，元素个数是 rear − front，例如 front=2、rear=5 时有 3 个。',
  '2. 当 rear < front 时，队列绕过了数组末端，个数是 rear − front + n，例如 front=6、rear=2 时是 2−6+8=4 个。',
  '3. 两个式子合并成 $(rear-front+n)\\bmod n$，代 n=8、front=6、rear=2 得 $(2-6+8)\\bmod 8=4$，与第 2 步一致。',
  '4. 判满不能写 rear == front（那是队空），标准做法是少用一个单元：$(rear+1)\\bmod n==front$ 时队满。',
  '',
  '## 易错点',
  '- 顺序表插入移动个数写成 $n-i$：第 i 个位置插入（i 从 1 开始）要移动的是第 i 到第 n 个，共 $n-i+1$ 个。',
  '- 循环队列判满直接用 rear == front，把队空和队满混成一个条件。',
  '- KMP 的 next 数组有下标从 0 和从 1 两套约定，题目说哪套用哪套，不要混。',
  '',
  '## 考前速记',
  '1. 链表题先画三个指针：前驱、当前、后继。',
  '2. 队列题先写清 front 和 rear 各自指向什么，再套公式。',
  '3. 串题先手算 next 数组，再谈复杂度。',
].join('\n');

const L_TREE = (title: string): string => [
  '## 一句话抓住它',
  '**' + title + '** 在树与图这一章：树的题一半套公式、一半画遍历序列；图的题一半画邻接矩阵或邻接表、一半填算法过程表。',
  '',
  '## 核心内容',
  '**二叉树的五条性质**',
  '1. 第 i 层最多有 $2^{i-1}$ 个结点（i 从 1 开始）。',
  '2. 深度为 h 的二叉树最多有 $2^h-1$ 个结点。',
  '3. 叶子数与度为 2 的结点数：$n_0=n_2+1$，只对二叉树成立。',
  '4. n 个结点的完全二叉树深度是 $\\lfloor \\log_2 n \\rfloor+1$。',
  '5. 完全二叉树按层编号：结点 i 的左孩子是 2i、右孩子是 2i+1、父结点是 $\\lfloor i/2 \\rfloor$。',
  '',
  '**四种遍历**：先序「根左右」、中序「左根右」、后序「左右根」、层序用队列逐层访问。',
  '',
  '**图的存储与算法对比**',
  '| 存储 | 空间 | 适用 | 判断两点是否相邻 |',
  '|---|---|---|---|',
  '| 邻接矩阵 | $O(n^2)$ | 稠密图 | $O(1)$ |',
  '| 邻接表 | $O(n+e)$ | 稀疏图 | $O(deg(v))$ |',
  '',
  '| 算法 | 时间复杂度 | 适用 | 关键限制 |',
  '|---|---|---|---|',
  '| Prim | $O(n^2)$ | 稠密图求最小生成树 | 与边数无关 |',
  '| Kruskal | $O(e\\log e)$ | 稀疏图求最小生成树 | 要判是否成环 |',
  '| Dijkstra | $O(n^2)$ | 单源最短路径 | 不能有负权边 |',
  '| Floyd | $O(n^3)$ | 任意两点最短路径 | 不能有负环 |',
  '',
  '## 图解',
  '```diagram',
  JSON.stringify({ type: 'flow', title: '由先序和中序序列还原二叉树的四步', direction: 'TD', nodes: [
    { id: 'a', label: '先序第一个字符 = 根' },
    { id: 'b', label: '在中序里找到根，左边是左子树、右边是右子树' },
    { id: 'c', label: '按左右子树的结点个数切分先序序列' },
    { id: 'd', label: '对左右子树递归重复' },
    { id: 'e', label: '只剩一个结点？', shape: 'diamond' },
    { id: 'f', label: '该结点即为叶子' },
  ], edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
    { from: 'c', to: 'd' },
    { from: 'd', to: 'e' },
    { from: 'e', to: 'f', label: '是' },
    { from: 'e', to: 'a', label: '否' },
  ] }),
  '```',
  '',
  '## 典型例题',
  '**例** 已知一棵二叉树的先序序列为 ABDECF、中序序列为 DBEAFC，还原这棵二叉树并写出后序序列。',
  '**解**',
  '1. 先序第一个字符 A 是根。在中序 DBEAFC 里，A 左边 DBE 是左子树、右边 FC 是右子树。',
  '2. 左子树：先序是 BDE、中序是 DBE。B 是左子树的根；中序里 B 左边 D、右边 E，所以 D 是 B 的左孩子、E 是右孩子。',
  '3. 右子树：先序是 CF、中序是 FC。C 是右子树的根；中序里 C 左边 F，所以 F 是 C 的左孩子。',
  '4. 结构：A 的左孩子 B（D、E 分别为其左右孩子），A 的右孩子 C（F 为左孩子）。',
  '5. 按后序「左右根」写出：D E B F C A。',
  '',
  '## 易错点',
  '- 把 $n_0=n_2+1$ 用到一般树上：三叉树、森林都不成立，这条只对二叉树成立。',
  '- 哈夫曼树的形态不唯一（左右子树可以互换），但带权路径长度 WPL 唯一，只问 WPL 时不必纠结形状。',
  '- Dijkstra 遇到负权边会失效，负权要用 Bellman-Ford；Floyd 可以有负权边但不能有负环。',
  '',
  '## 考前速记',
  '1. 还原二叉树：先序定根、中序分左右、递归到底。',
  '2. 图算法先画表格：Dijkstra 写 dist 和已确定集合，Prim 写候选边。',
  '3. 见到「深度为 h 的二叉树最多几个结点」直接写 $2^h-1$。',
].join('\n');
const L_SEARCH = (title: string): string => [
  '## 一句话抓住它',
  '**' + title + '** 在查找与排序这一章：查找题算平均查找长度 ASL，排序题背一张四列的表——平均时间、最坏时间、空间、稳定性。',
  '',
  '## 核心内容',
  '**四个 ASL 公式**',
  '| 方法 | 成功时的 ASL | 备注 |',
  '|---|---|---|',
  '| 顺序查找 | $\\frac{n+1}{2}$ | 等概率假设下 |',
  '| 二分查找 | 约 $\\log_2(n+1)-1$ | 判定树高度 $\\lceil \\log_2(n+1) \\rceil$ |',
  '| 散列·线性探测 | 约 $\\frac{1}{2}(1+\\frac{1}{1-\\alpha})$ | $\\alpha=n/m$ 是装填因子 |',
  '| 散列·线性探测（失败） | 约 $\\frac{1}{2}(1+\\frac{1}{(1-\\alpha)^2})$ | 近似公式；考试手算时分母取散列函数的取值个数（如 mod 11 取 11） |',
  '',
  '**八种排序的四列表**',
  '| 排序 | 平均 | 最坏 | 空间 | 稳定 |',
  '|---|---|---|---|---|',
  '| 冒泡 | $n^2$ | $n^2$ | $O(1)$ | 稳定 |',
  '| 插入 | $n^2$ | $n^2$ | $O(1)$ | 稳定 |',
  '| 选择 | $n^2$ | $n^2$ | $O(1)$ | 不稳定 |',
  '| 希尔 | 约 $n^{1.3}$ | 与增量序列有关 | $O(1)$ | 不稳定 |',
  '| 快速 | $n\\log n$ | $n^2$ | $O(\\log n)$ | 不稳定 |',
  '| 堆 | $n\\log n$ | $n\\log n$ | $O(1)$ | 不稳定 |',
  '| 归并 | $n\\log n$ | $n\\log n$ | $O(n)$ | 稳定 |',
  '| 基数 | $d(n+r)$ | $d(n+r)$ | $O(n+r)$ | 稳定 |',
  '',
  '**一句话记不稳定**：快、希、堆、选——「快些堆选」四个不稳定，其余稳定。',
  '',
  '## 图解',
  '```diagram',
  JSON.stringify({ type: 'compare', title: '三种 n log n 排序的取舍', columns: ['快速排序', '堆排序', '归并排序'], rows: [
    { label: '平均时间', cells: ['n log n', 'n log n', 'n log n'] },
    { label: '最坏时间', cells: ['n^2', 'n log n', 'n log n'] },
    { label: '额外空间', cells: ['O(log n)', 'O(1)', 'O(n)'] },
    { label: '稳定性', cells: ['不稳定', '不稳定', '稳定'] },
    { label: '适用场景', cells: ['随机数据最快', '要求最坏也稳', '要求稳定或外排序'] },
  ] }),
  '```',
  '',
  '## 典型例题',
  '**例** 散列表长 m=11，散列函数 H(key)=key mod 11，用线性探测法处理冲突。依次插入关键字 22、41、53、46、30，求成功查找的平均查找长度。',
  '**解**',
  '1. 逐个算散列地址：22 mod 11=0；41 mod 11=8；53 mod 11=9；46 mod 11=2；30 mod 11=8。',
  '2. 线性探测遇到冲突就往后找空位：22 放 0；41 放 8；53 放 9；46 放 2；30 的 8、9 都被占，落到 10。',
  '3. 每个关键字的探测次数就是落位前看过的槽位数：1、1、1、1、3。',
  '4. 成功 ASL = 探测次数之和 ÷ 元素个数 = (1+1+1+1+3) ÷ 5 = **1.4**。',
  '5. 用公式验算：装填因子 α=5/11≈0.45，$(1+1/0.55)/2 \\approx 1.41$，与 1.4 吻合。',
  '',
  '## 易错点',
  '- 快排最坏是 $O(n^2)$ 而不是 $O(n\\log n)$：序列基本有序且取首元素作枢轴时退化成冒泡。',
  '- 堆排序的空间是 $O(1)$，不是 $O(n)$；归并排序的空间是 $O(n)$，不是 $O(1)$。',
  '- 基数排序不是比较排序，复杂度 $d(n+r)$ 与关键字位数 d 和基数 r 有关，题目给了位数就代入。',
  '',
  '## 考前速记',
  '1. ASL 的分母是元素个数，分子是每个元素的探测（比较）次数之和。',
  '2. 稳定性四个字：快、希、堆、选不稳定。',
  '3. 线性探测的 ASL 随装填因子急剧上升，所以装填因子一般控制在 0.75 以下。',
].join('\n');

const TPL: Record<LessonGroup, (title: string) => string> = {
  linear: L_LINEAR,
  tree: L_TREE,
  search: L_SEARCH,
  basic: L_BASIC,
};

// 考点专属的「解题主线」图：节点文字直接来自这个考点的摘要，所以每个考点各不相同。
// 组模板里那张图讲的是这一类题的整体结构，两张图并存——先看自己的主线，再看同类结构。
// 每一类题的通用解法步骤：拼在考点摘要后面，让图有多步而不是一个标题加一句话
const GROUP_STEPS: Record<LessonGroup, string[]> = {
  basic: ['写出基本语句执行了几次', '只保留最高阶项', '用 O 记号写结论'],
  linear: ['先定结构：顺序存储还是链式存储', '写出插入或删除时的指针/下标变化', '检查空表、表头、表尾这些边界'],
  tree: ['先画一棵三五个结点的小样例', '按定义推一步，在样例上验证', '把结论推广到 n 的一般情况'],
  search: ['写出查找或排序的判定过程', '数清比较次数', '代入公式算 ASL 或复杂度'],
};

function ownDiagram(chapter: string, title: string, summary: string): string {
  // 有手工画的专属图就用它；没有才退回「摘要 + 组内通用步骤」的通用图
  const exact = pointDiagram(title);
  if (exact) return exact;
  const body = summary || `掌握「${title}」的定义、做法与适用条件`;
  const steps = [body, ...GROUP_STEPS[groupOfChapter(chapter)]];
  const cut = (s: string) => (s.length > 24 ? s.slice(0, 24) + '…' : s);
  const nodes = [{ id: 'q', label: cut(title), shape: 'round' }, ...steps.map((p, i) => ({ id: 's' + i, label: cut(p) }))];
  const edges = steps.map((_, i) => ({ from: i === 0 ? 'q' : 's' + (i - 1), to: 's' + i }));
  return ['```diagram', JSON.stringify({ type: 'flow', title: title + '：解题主线', direction: 'TD', nodes, edges }), '```'].join('\n');
}

// chapter 形如「第5章 树和二叉树」，title 是考点名；两者都由 mock.ts 从提示词里正则提取
// summary 用来生成专属图；缺省时退回只有组模板图的老行为
export function lessonFor(chapter: string, title: string, summary = ''): string {
  const body = TPL[groupOfChapter(chapter)](title);
  const own = ownDiagram(chapter, title, summary);
  if (!own) return body;
  return body.replace('## 图解\n', '## 图解\n' + own + '\n\n**这一类题的整体结构**\n');
}
// ── 图解素材：按用户输入的主题关键词匹配，匹配不到时给出说明卡 ──
const V_DIJKSTRA = [
  '## 主图：一个带权有向图',
  '```diagram',
  JSON.stringify({ type: 'graph', title: '从 A 出发求最短路径', directed: true, nodes: [
    { id: 'A', label: 'A 起点' }, { id: 'B', label: 'B' }, { id: 'C', label: 'C' }, { id: 'D', label: 'D' }, { id: 'E', label: 'E 终点' },
  ], edges: [
    { from: 'A', to: 'B', label: '4' }, { from: 'A', to: 'C', label: '1' }, { from: 'C', to: 'B', label: '2' },
    { from: 'B', to: 'D', label: '5' }, { from: 'C', to: 'D', label: '8' }, { from: 'D', to: 'E', label: '3' },
  ] }),
  '```',
  '',
  '',
  '**四步走完 Dijkstra**',
  '1. 每轮从「未确定」的顶点里选出 dist 最小的，标为「已确定」。',
  '2. 用新确定的顶点去松弛邻居：若 dist[u] + w < dist[v]，就更新 dist[v]。',
  '3. 本图中 A→C→B 的距离 3 比直接 A→B 的 4 更短，这就是松弛的作用。',
  '4. 它不能处理负权边；有负权要用 Bellman-Ford。',
  '',
  '## 算法步骤',
  '```diagram',
  JSON.stringify({ type: 'steps', steps: [
    { title: '初始化', detail: 'dist[起点]=0，其余为无穷大' },
    { title: '选点', detail: '未确定顶点中 dist 最小的 u' },
    { title: '标记', detail: '把 u 加入已确定集合' },
    { title: '松弛', detail: '更新 u 的所有邻接点' },
    { title: '重复', detail: '直到所有顶点都已确定' },
  ] }),
  '```',
  '',
  '## 曲线：为什么 O(n^2) 在大图上吃不消',
  '```diagram',
  JSON.stringify({ type: 'chart', title: '不同复杂度的增长', xLabel: '顶点数 n', yLabel: '运算次数', x: [2, 4, 8, 16, 32], series: [
    { name: 'n^2', values: [4, 16, 64, 256, 1024] },
    { name: 'n log n', values: [2, 8, 24, 64, 160] },
  ] }),
  '```',
  '',
  '## 对比：Dijkstra 与 Floyd',
  '```diagram',
  JSON.stringify({ type: 'compare', columns: ['Dijkstra', 'Floyd'], rows: [
    { label: '解决问题', cells: ['单源最短路径', '任意两点最短路径'] },
    { label: '时间复杂度', cells: ['O(n^2)', 'O(n^3)'] },
    { label: '负权边', cells: ['不支持', '支持（无负环）'] },
  ] }),
  '```',
].join('\n');

const V_TREE = [
  '## 主图：一棵待遍历的二叉树',
  '```diagram',
  JSON.stringify({ type: 'graph', title: 'A 为根，B/C 为左右孩子', directed: true, nodes: [
    { id: 'A', label: 'A 根' }, { id: 'B', label: 'B 左' }, { id: 'C', label: 'C 右' },
    { id: 'D', label: 'D' }, { id: 'E', label: 'E' }, { id: 'F', label: 'F' },
  ], edges: [
    { from: 'A', to: 'B', label: '左' }, { from: 'A', to: 'C', label: '右' },
    { from: 'B', to: 'D', label: '左' }, { from: 'B', to: 'E', label: '右' },
    { from: 'C', to: 'F', label: '左' },
  ] }),
  '```',
  '',
  '## 三种遍历的结果对比',
  '```diagram',
  JSON.stringify({ type: 'compare', columns: ['先序（根左右）', '中序（左根右）', '后序（左右根）'], rows: [
    { label: '访问顺序', cells: ['A B D E C F', 'D B E A F C', 'D E B F C A'] },
    { label: '用途', cells: ['复制一棵树', '二叉排序树得有序序列', '释放结点、求表达式值'] },
  ] }),
  '```',
  '',
  '## 还原二叉树的步骤',
  '```diagram',
  JSON.stringify({ type: 'steps', steps: [
    { title: '定根', detail: '先序第一个字符就是根' },
    { title: '分左右', detail: '在中序里找到根，左边是左子树、右边是右子树' },
    { title: '切先序', detail: '按左右子树的结点个数切分先序序列' },
    { title: '递归', detail: '对左右子树重复以上三步' },
    { title: '验算', detail: '用得到的树回推三种遍历，与原序列比对' },
  ] }),
  '```',
  '',
  '## 一句话提醒',
  '只知道先序和后序不能唯一确定一棵二叉树，必须有一组中序序列，或者题目给的是满二叉树、完全二叉树这类附加条件。',
].join('\n');

const V_QUICK = [
  '## 主图：一趟划分在做什么',
  '```diagram',
  JSON.stringify({ type: 'steps', steps: [
    { title: '取枢轴', detail: '通常取第一个元素 49 作为枢轴 pivot' },
    { title: '从右往左找小的', detail: 'high 指针左移，找到比 49 小的 27，换到低位' },
    { title: '从左往右找大的', detail: 'low 指针右移，找到比 49 大的 65，换到高位' },
    { title: '交替进行', detail: '直到 low 与 high 相遇，把枢轴放进相遇位置' },
    { title: '结果', detail: '枢轴左边全比它小、右边全比它大，再对两段递归' },
  ] }),
  '```',
  '',
  '## 一趟划分的中间状态',
  '序列 49 38 65 97 76 13 27 以 49 为枢轴：',
  '',
  '| 轮次 | 序列状态 | 说明 |',
  '|---|---|---|',
  '| 初始 | 49 38 65 97 76 13 27 | low 指 38 之后，high 指末尾 |',
  '| 第 1 次 | 27 38 65 97 76 13 49 | high 找到 27，与低位交换 |',
  '| 第 2 次 | 27 38 49 97 76 13 65 | low 找到 65，与高位交换 |',
  '| 第 3 次 | 27 38 13 97 76 49 65 | high 找到 13，与低位交换 |',
  '| 第 4 次 | 27 38 13 49 76 97 65 | low 找到 97，与高位交换 |',
  '| 结束 | 27 38 13 49 76 97 65 | low 与 high 相遇，枢轴归位 |',
  '',
  '## 与归并排序的区别',
  '```diagram',
  JSON.stringify({ type: 'compare', columns: ['快速排序', '归并排序'], rows: [
    { label: '思路', cells: ['先划分再递归，划分时就有序', '先递归再合并，合并时才有序'] },
    { label: '最坏时间', cells: ['O(n^2)，序列基本有序时', 'O(n log n)，与数据无关'] },
    { label: '额外空间', cells: ['O(log n)，递归栈', 'O(n)，合并要辅助数组'] },
    { label: '稳定性', cells: ['不稳定', '稳定'] },
  ] }),
  '```',
  '',
  '## 一句话提醒',
  '快排的「快」建立在枢轴把序列分得比较均匀上。工程上为避免最坏情况，会用三数取中或随机选枢轴，而不是固定取第一个。',
].join('\n');
const V_HASH = [
  '## 主图：两种冲突处理方式的对比',
  '```diagram',
  JSON.stringify({ type: 'compare', columns: ['线性探测（开放定址）', '链地址法'], rows: [
    { label: '冲突时', cells: ['往后找下一个空槽', '挂到同一槽位的链表尾部'] },
    { label: '空间', cells: ['只用表本身，不额外申请', '要额外的指针域'] },
    { label: '删除', cells: ['不能直接删，要做删除标记', '直接摘链即可'] },
    { label: '聚集问题', cells: ['有一次聚集，ASL 随装填因子急剧上升', '无聚集'] },
    { label: '适用', cells: ['装填因子较小、内存紧张', '装填因子较大、频繁删除'] },
  ] }),
  '```',
  '',
  '## 线性探测的插入过程',
  '```diagram',
  JSON.stringify({ type: 'steps', steps: [
    { title: '算散列地址', detail: 'H(key) = key mod 11，得到基地址' },
    { title: '看槽位', detail: '该槽为空就直接放入，探测次数记为 1' },
    { title: '冲突', detail: '被占用就 (H+1) mod m，再判断，直到找到空槽' },
    { title: '记探测次数', detail: '从基地址到落位一共看了几个槽，就是该关键字的探测次数' },
    { title: '算 ASL', detail: '所有关键字探测次数之和 ÷ 关键字个数' },
  ] }),
  '```',
  '',
  '## 例题：线性探测构造散列表',
  '关键字 22、41、53、46、30，m=11，H(key)=key mod 11。',
  '',
  '| 关键字 | 基地址 | 落位 | 探测次数 |',
  '|---|---|---|---|',
  '| 22 | 0 | 0 | 1 |',
  '| 41 | 8 | 8 | 1 |',
  '| 53 | 9 | 9 | 1 |',
  '| 46 | 2 | 2 | 1 |',
  '| 30 | 8（冲突） | 10 | 3 |',
  '',
  '成功 ASL = (1+1+1+1+3) / 5 = **1.4**。装填因子 α = 5/11 ≈ 0.45，与公式 $(1+1/(1-\\alpha))/2$ 的结果 1.41 吻合。',
].join('\n');

const V_STACK = [
  '## 主图：栈与队列的根本区别',
  '```diagram',
  JSON.stringify({ type: 'compare', columns: ['栈 Stack', '队列 Queue'], rows: [
    { label: '进出规则', cells: ['后进先出 LIFO', '先进先出 FIFO'] },
    { label: '操作端', cells: ['只在栈顶进出', '队尾进、队头出'] },
    { label: '典型应用', cells: ['递归、表达式求值、括号匹配、撤销', '层序遍历、任务调度、缓冲区'] },
    { label: '顺序存储要点', cells: ['栈顶指针 top，栈空 top=-1', '循环队列少用一个单元判满'] },
    { label: '基本操作', cells: ['push / pop / top', 'enqueue / dequeue / front'] },
  ] }),
  '```',
  '',
  '## 循环队列的五个状态',
  '```diagram',
  JSON.stringify({ type: 'steps', steps: [
    { title: '初始', detail: 'front = rear = 0，队列为空' },
    { title: '入队', detail: 'Q[rear] = x; rear = (rear+1) mod n' },
    { title: '出队', detail: 'x = Q[front]; front = (front+1) mod n' },
    { title: '判满', detail: '(rear+1) mod n == front，牺牲一个单元区分空和满' },
    { title: '元素个数', detail: '(rear - front + n) mod n' },
  ] }),
  '```',
  '',
  '## 例题：用栈求中缀表达式的值',
  '中缀表达式 3 + 4 * 2 - (1 + 5) 的求值过程：',
  '1. 转后缀（调度场算法）：数字直接输出，运算符按优先级入栈，遇到右括号弹出到左括号。得 3 4 2 * + 1 5 + -。',
  '2. 从左到右扫描后缀：遇数字入栈。',
  '3. 遇到运算符就弹出两个操作数计算，结果压回栈。',
  '4. 最后栈里只剩一个数，就是结果 **6**。',
  '',
  '## 一句话提醒',
  '表达式求值考的是两个栈（操作数栈 + 运算符栈）还是一个栈加后缀，要看清题目。用后缀更直观，用两个栈可以边扫边算。',
].join('\n');
const V_GROWTH = [
  '## 主图：复杂度增长的直观对比',
  '```diagram',
  JSON.stringify({ type: 'chart', title: '常见复杂度随规模的增长', xLabel: '规模 n', yLabel: '运算次数（量级）', x: [1, 2, 4, 8, 16, 32], series: [
    { name: 'log2 n', values: [0, 1, 2, 3, 4, 5] },
    { name: 'n', values: [1, 2, 4, 8, 16, 32] },
    { name: 'n log2 n', values: [0, 2, 8, 24, 64, 160] },
    { name: 'n^2', values: [1, 4, 16, 64, 256, 1024] },
  ] }),
  '```',
  '',
  '_（四条曲线按画图顺序是：log2 n、n、n log2 n、n^2。看 n 翻倍时谁涨得最快，就是它了）_',
  '',
  '## 拿到一段代码怎么定复杂度',
  '```diagram',
  JSON.stringify({ type: 'flow', title: '复杂度分析的固定流程', direction: 'TD', nodes: [
    { id: 'a', label: '找出基本语句' },
    { id: 'b', label: '它被几层循环包着？', shape: 'diamond' },
    { id: 'c', label: '每层循环的次数是 n 还是 log n？', shape: 'diamond' },
    { id: 'd', label: '相乘得到总次数' },
    { id: 'e', label: '只留最高阶项，丢掉常数' },
    { id: 'f', label: '写成 O(...)' },
  ], edges: [
    { from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' },
    { from: 'd', to: 'e' }, { from: 'e', to: 'f' },
  ] }),
  '```',
  '',
  '## 四个高频结论',
  '',
  '| 代码形态 | 复杂度 | 原因 |',
  '|---|---|---|',
  '| for (i=0; i<n; i++) | $O(n)$ | 执行 n 次 |',
  '| for (i=1; i<=n; i*=2) | $O(\\log n)$ | 每轮翻倍，只走 log 轮 |',
  '| 两层都从 1 到 n 的嵌套 | $O(n^2)$ | 内层 n 次 × 外层 n 次 |',
  '| $T(n)=2T(n/2)+O(n)$ | $O(n\\log n)$ | 递归树每层 O(n)，共 log n 层 |',
  '',
  '## 一句话提醒',
  '空间复杂度只看额外申请的空间，不算输入本身。递归的空间要看递归栈深度，例如快排平均 $O(\\log n)$、归并 $O(n)$。',
].join('\n');

const V_FALLBACK = [
  '## 演示模式只内置了这几个图解主题',
  '```diagram',
  JSON.stringify({ type: 'steps', steps: [
    { title: '最短路径', detail: '问 Dijkstra、最短路、松弛' },
    { title: '二叉树遍历', detail: '问先序、中序、后序、还原二叉树' },
    { title: '快速排序', detail: '问快排、划分、枢轴' },
    { title: '散列冲突', detail: '问哈希、散列、线性探测、链地址' },
    { title: '栈与队列', detail: '问 LIFO、FIFO、循环队列' },
    { title: '复杂度增长', detail: '问大 O、log n、n log n' },
  ] }),
  '```',
  '',
  '接入真实模型后，这里会根据你上传的课程资料为任意考点现画图解。演示模式为了保证渲染稳定，只预置了上面六类。',
].join('\n');

// 按主题关键词匹配；顺序从具体到宽泛，避免「排序」抢先命中其他分支
export function visualFor(question: string): string {
  const q = (question || '').toLowerCase();
  if (/dijkstra|迪杰斯特拉|最短路径|最短路|松弛/.test(q)) return V_DIJKSTRA;
  if (/哈希|散列|冲突|探测|链地址|hash/.test(q)) return V_HASH;
  if (/快速排序|快排|划分|枢轴|partition|pivot/.test(q)) return V_QUICK;
  if (/栈|队列|lifo|fifo|先进先出|后进先出|循环队列/.test(q)) return V_STACK;
  if (/遍历|先序|中序|后序|层序|二叉树|哈夫曼|线索/.test(q)) return V_TREE;
  if (/复杂度|大\s*o|增长|时间开销|空间开销|log/.test(q)) return V_GROWTH;
  return V_FALLBACK;
}