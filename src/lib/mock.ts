// 演示模式：不调用任何接口，返回内置的「数据结构」示例内容，便于路演展示和离线体验
import type { ChatMessage } from './llm';
import type { KnowledgePoint, MockPaper, QType, Question } from './types';
import type { PaperConfig } from './engine';
import { lessonFor, visualFor } from './mockContent';
import { uid } from './util';

// 演示模式是否把最后一题标成「答案存疑」：路演用 false，想演示自校验功能时改 true
const DEMO_FLAG_ONE = false;

export const OUTLINE: [string, string, string, number, number, number, number[]][] = [
  ['第1章 绪论', '时间复杂度分析', '会用大 O 记号分析循环与递归的时间复杂度', 3, 2, 6, []],
  ['第2章 线性表', '顺序表与链表的比较', '掌握两种存储结构的插入删除代价与适用场景', 3, 1, 5, [0]],
  ['第2章 线性表', '单链表的插入与删除', '能写出带头结点单链表的插入、删除步骤', 3, 2, 8, [1]],
  ['第3章 栈和队列', '栈的应用：表达式求值', '会用栈完成中缀转后缀并求值', 2, 2, 5, []],
  ['第3章 栈和队列', '循环队列', '掌握队空、队满判断与元素个数公式', 3, 2, 5, [1]],
  ['第5章 树和二叉树', '二叉树的性质', '掌握结点数、叶子数、深度之间的关系式', 3, 2, 7, []],
  ['第5章 树和二叉树', '二叉树的遍历', '会由两种遍历序列还原二叉树', 3, 3, 9, [5]],
  ['第5章 树和二叉树', '哈夫曼树与哈夫曼编码', '会构造哈夫曼树并计算带权路径长度 WPL', 3, 2, 8, [5]],
  ['第6章 图', '图的存储结构', '掌握邻接矩阵与邻接表的空间复杂度和适用场景', 2, 1, 4, []],
  ['第6章 图', '图的遍历 DFS 与 BFS', '能写出给定图的深度/广度优先序列', 3, 2, 7, [8]],
  ['第6章 图', '最小生成树', '会用 Prim 与 Kruskal 算法求最小生成树', 3, 3, 7, [8]],
  ['第6章 图', '最短路径 Dijkstra', '会手工模拟 Dijkstra 算法求单源最短路径', 3, 3, 8, [8]],
  ['第7章 查找', '二分查找', '掌握二分查找过程与判定树的平均查找长度', 2, 2, 4, []],
  ['第7章 查找', '散列表与冲突处理', '会用线性探测法构造散列表并计算 ASL', 3, 3, 3, []],
  ['第8章 排序', '快速排序', '掌握一趟划分过程与时间复杂度', 3, 2, 6, [0]],
  ['第8章 排序', '排序算法稳定性比较', '记住各类排序的稳定性和复杂度', 2, 1, 2, [14]],
  ['第6章 图', '图的基本概念与术语', '分清连通图、生成树、顶点的度与路径长度', 3, 1, 3, []],
  ['第1章 绪论', '数据结构基本概念', '分清逻辑结构与存储结构，说出四种基本操作', 3, 1, 3, []],
  ['第2章 线性表', '双向链表与循环链表', '能写出双向链表插入与删除时要改的指针', 2, 2, 4, [2]],
  ['第3章 栈和队列', '栈与队列的基本操作', '掌握后进先出与先进先出的差别与典型应用', 3, 1, 4, []],
  ['第3章 栈和队列', '递归与递归调用过程', '能跟踪递归函数的调用栈并写出输出结果', 2, 2, 4, [19]],
  ['第4章 串', '串的模式匹配 BF 算法', '能写出 BF 的比较过程与最坏时间复杂度', 2, 2, 4, []],
  ['第4章 串', 'KMP 与 next 数组', '会手工求 next 数组并说明 KMP 为什么更快', 3, 3, 7, [21]],
  ['第5章 树和二叉树', '树、森林与二叉树的转换', '掌握树与森林同二叉树之间的转换规则', 2, 2, 4, [5]],
  ['第5章 树和二叉树', '线索二叉树', '理解线索化的目的，会画中序线索二叉树', 1, 3, 3, [6]],
  ['第5章 树和二叉树', '二叉排序树', '会插入与删除结点并分析查找效率', 3, 2, 6, [6]],
  ['第5章 树和二叉树', '平衡二叉树 AVL', '判断失衡类型并完成 LL/RR/LR/RL 旋转', 2, 3, 5, [25]],
  ['第6章 图', '拓扑排序', '会求 AOV 网的拓扑序列并判断是否存在环', 3, 2, 6, [8]],
  ['第6章 图', '关键路径', '会求 AOE 网的最早与最迟开始时间、关键活动', 2, 3, 5, [27]],
  ['第7章 查找', 'B 树与 B+ 树', '说清两者的差别以及在磁盘索引中的用途', 1, 3, 3, []],
  ['第7章 查找', '分块查找', '掌握索引表加块内顺序查找的 ASL 计算', 1, 2, 3, [12]],
  ['第8章 排序', '冒泡排序与插入排序', '会写一趟排序过程并判断最好与最坏复杂度', 3, 1, 4, []],
  ['第8章 排序', '堆排序', '会建大根堆并写出筛选调整的每一步', 3, 3, 6, []],
  ['第8章 排序', '归并排序', '掌握二路归并过程与 O(n log n) 的由来', 3, 2, 5, [31]],
  ['第8章 排序', '希尔排序与基数排序', '说清两者各属于哪一类排序、是否稳定', 1, 2, 3, [31]],
  ['第8章 排序', '排序算法的选择', '给定数据特征选出最合适的排序并说明理由', 2, 3, 5, [15]],
];

// 零基础学会每个考点的估计分钟数（演示数据）
export const MINUTES: Record<string, number> = {
  时间复杂度分析: 40, 顺序表与链表的比较: 25, 单链表的插入与删除: 45, '栈的应用：表达式求值': 50, 循环队列: 35,
  二叉树的性质: 35, 二叉树的遍历: 70, 哈夫曼树与哈夫曼编码: 50, 图的存储结构: 30, '图的遍历 DFS 与 BFS': 55,
  最小生成树: 70, '最短路径 Dijkstra': 80, 二分查找: 40, 散列表与冲突处理: 90, 快速排序: 50, 排序算法稳定性比较: 30,
  图的基本概念与术语: 25, 数据结构基本概念: 20, 双向链表与循环链表: 35, 栈与队列的基本操作: 30,
  递归与递归调用过程: 40, '串的模式匹配 BF 算法': 35, 'KMP 与 next 数组': 65,
  '树、森林与二叉树的转换': 35, 线索二叉树: 40, 二叉排序树: 55, '平衡二叉树 AVL': 55,
  拓扑排序: 50, 关键路径: 60, 'B 树与 B+ 树': 45, 分块查找: 30,
  冒泡排序与插入排序: 35, 堆排序: 55, 归并排序: 45, 希尔排序与基数排序: 30, 排序算法的选择: 40,
};

type Bank = { type: string; stem: string; options?: string[]; answer: string; explanation: string }[];
const BANK: Record<string, Bank> = {
  时间复杂度分析: [
    { type: 'single', stem: '下面程序段的时间复杂度是：for(i=1;i<n;i*=2) for(j=0;j<n;j++) x++;', options: ['O(n)', 'O(n log n)', 'O(n²)', 'O(log n)'], answer: 'B', explanation: '外层循环 i 每次翻倍，执行约 log₂n 次；内层每次执行 n 次，合计 O(n log n)。' },
  ],
  顺序表与链表的比较: [
    { type: 'judge', stem: '在顺序表中按序号访问第 i 个元素的时间复杂度为 O(1)。', answer: '对', explanation: '顺序表支持随机存取，地址可直接计算：LOC(aᵢ)=LOC(a₁)+(i-1)×L。' },
  ],
  单链表的插入与删除: [
    { type: 'single', stem: '在单链表中指针 p 所指结点之后插入结点 s，正确的语句序列是：', options: ['p->next=s; s->next=p->next;', 's->next=p->next; p->next=s;', 's->next=p; p->next=s;', 'p->next=s->next; s->next=p;'], answer: 'B', explanation: '必须先让 s 接上 p 的后继，再修改 p->next，顺序反了会丢失后继结点。' },
  ],
  循环队列: [
    { type: 'fill', stem: '循环队列的容量为 MaxSize，队头指针 front、队尾指针 rear，则队列中元素个数为 ____。', answer: '(rear-front+MaxSize)%MaxSize', explanation: '加 MaxSize 再取模是为了处理 rear 绕回到 front 前面的情况。' },
  ],
  二叉树的性质: [
    { type: 'single', stem: '一棵二叉树有 10 个度为 2 的结点，5 个度为 1 的结点，则叶子结点个数为：', options: ['9', '10', '11', '12'], answer: 'C', explanation: '二叉树性质 n₀ = n₂ + 1 = 10 + 1 = 11，与度为 1 的结点数无关。' },
  ],
  二叉树的遍历: [
    { type: 'short', stem: '已知某二叉树的先序序列为 ABDECF，中序序列为 DBEAFC，请画出该二叉树并写出后序序列。', answer: '根为 A；左子树中序 DBE、先序 BDE，根 B，左 D 右 E；右子树中序 FC、先序 CF，根 C，左孩子 F。后序序列：DEBFCA。', explanation: '先序第一个是根，再在中序中定位根，划分左右子树，递归处理。' },
  ],
  哈夫曼树与哈夫曼编码: [
    { type: 'fill', stem: '权值为 {2, 3, 4, 7} 的四个叶子结点构造哈夫曼树，其带权路径长度 WPL = ____。', answer: '30', explanation: '先合并 2+3=5，再合并 4+5=9，最后 7+9=16。深度：7 为 1，4 为 2，2 和 3 为 3。WPL = 7×1 + 4×2 + 2×3 + 3×3 = 30。' },
  ],
  '图的遍历 DFS 与 BFS': [
    { type: 'multi', stem: '关于图的遍历，下列说法正确的有：', options: ['BFS 借助队列实现', 'DFS 可以用递归实现', '同一个图的 DFS 序列唯一', '用邻接矩阵存储时 BFS 的时间复杂度为 O(n²)'], answer: 'ABD', explanation: '遍历序列与邻接点的访问顺序有关，一般不唯一；邻接矩阵需扫描整行，总复杂度 O(n²)。' },
  ],
  快速排序: [
    { type: 'single', stem: '快速排序在下列哪种情况下最不利于发挥其长处？', options: ['数据量大', '数据已基本有序', '数据随机分布', '数据分布均匀'], answer: 'B', explanation: '以首元素为枢轴时，基本有序会导致每次划分极不均衡，退化为 O(n²)。' },
  ],
  排序算法稳定性比较: [
    { type: 'multi', stem: '下列排序算法中，稳定的有：', options: ['直接插入排序', '快速排序', '归并排序', '堆排序'], answer: 'AC', explanation: '口诀：「快些选堆」（快速、希尔、选择、堆）不稳定，其余常见排序稳定。' },
  ],
  图的基本概念与术语: [{ type: 'single', stem: '含 n 个顶点的无向连通图至少有多少条边？', options: ['n-1', 'n', 'n+1', 'n(n-1)/2'], answer: 'A', explanation: '连通图至少需要 n-1 条边，此时即为一棵生成树；少于 n-1 条必不连通。' }],
  数据结构基本概念: [{ type: 'judge', stem: '数据的逻辑结构是数据元素之间逻辑关系的表示，它与计算机无关。', answer: '对', explanation: '逻辑结构是抽象关系；存储结构才是逻辑结构在计算机中的表示。' }],
  双向链表与循环链表: [{ type: 'single', stem: '在双向循环链表结点 p 之后插入结点 s，正确的语句序列是：', options: ['s->prior=p; s->next=p->next; p->next->prior=s; p->next=s;', 'p->next=s; s->prior=p; p->next->prior=s; s->next=p->next;', 's->next=p->next; p->next=s; s->prior=p; p->next->prior=s;', 's->prior=p; p->next=s; s->next=p->next; p->next->prior=s;'], answer: 'A', explanation: '先让 s 接住 p 原来的后继，再改后继的 prior，最后才改 p->next。' }],
  栈与队列的基本操作: [{ type: 'judge', stem: '栈和队列的插入与删除都只能在表的一端进行。', answer: '错', explanation: '栈的插入删除都在栈顶一端；队列是队尾进、队头出，两端各管一件事。' }],
  递归与递归调用过程: [{ type: 'fill', stem: '一个正确的递归函数必须包含递归出口和 ____ 两个要素。', answer: '递归体', explanation: '递归出口给出终止条件，递归体把问题化为规模更小的同类问题。' }],
  '串的模式匹配 BF 算法': [{ type: 'single', stem: '朴素模式匹配（BF 算法）在最坏情况下的时间复杂度是：', options: ['O(n)', 'O(n+m)', 'O(n×m)', 'O(n log m)'], answer: 'C', explanation: '主串长 n、模式串长 m，最坏时每趟都到末尾才失配并回退指针，比较次数达 (n-m+1)×m。' }],
  'KMP 与 next 数组': [{ type: 'fill', stem: '模式串 ababaa 的 next 数组（下标从 1 开始，next[1]=0）是 ____。', answer: '0,1,1,2,3,4', explanation: 'next[j] 为前 j-1 个字符最长相等前后缀长度加 1：a 得 1，ab 得 1，aba 得 2，abab 得 3，ababa 得 4。' }],
  '树、森林与二叉树的转换': [{ type: 'judge', stem: '把一棵树转换成二叉树后，该二叉树的根结点没有右子树。', answer: '对', explanation: '树转二叉树用孩子兄弟表示法，根结点没有兄弟，右子树恒为空。' }],
  线索二叉树: [{ type: 'single', stem: '含 n 个结点的二叉树线索化后，空指针域的个数是：', options: ['n-1', 'n', 'n+1', '2n'], answer: 'C', explanation: '共 2n 个指针域，其中 n-1 个指向非根结点，剩下 2n-(n-1)=n+1 个空域存放线索。' }],
  二叉排序树: [{ type: 'single', stem: '对二叉排序树进行哪种遍历可得到关键字递增序列？', options: ['先序遍历', '中序遍历', '后序遍历', '层序遍历'], answer: 'B', explanation: '二叉排序树满足左子树小于根、根小于右子树，中序访问顺序正好从小到大。' }],
  '平衡二叉树 AVL': [{ type: 'single', stem: 'AVL 树中某结点平衡因子为 2 且其左孩子平衡因子为 1，应做的调整是：', options: ['LL 型，右单旋转', 'RR 型，左单旋转', 'LR 型，先左后右双旋转', 'RL 型，先右后左双旋转'], answer: 'A', explanation: '平衡因子 2 说明左子树过高，左孩子为 1 说明偏高仍在左侧，属 LL 型，一次右旋即可。' }],
  拓扑排序: [{ type: 'fill', stem: '对含 n 个顶点、e 条弧的 AOV 网用邻接表做拓扑排序，时间复杂度为 ____。', answer: 'O(n+e)', explanation: '每条弧贡献一次入度减一，每个顶点入栈出栈各一次，合计 O(n+e)。' }],
  关键路径: [{ type: 'single', stem: 'AOE 网中的关键路径指的是：', options: ['边数最多的路径', '长度最长（耗时最多）的路径', '长度最短的路径', '顶点最多的路径'], answer: 'B', explanation: '边权表示活动持续时间，工程最短工期取决于最长路径，这条路径上的活动即关键活动。' }],
  'B 树与 B+ 树': [{ type: 'judge', stem: 'B+ 树的所有关键字都出现在叶子结点，非叶结点只起索引作用。', answer: '对', explanation: '非叶结点只存索引键，叶结点存全部关键字并串成有序链表，范围查询只需扫叶子层。' }],
  分块查找: [{ type: 'single', stem: '分块查找的平均查找长度由哪两部分组成？', options: ['块内查找与失败查找', '确定所在块的索引查找与块内顺序查找', '建表与查找', '比较次数与移动次数'], answer: 'B', explanation: '先在索引表中确定记录所在块，再在块内顺序查找，两段之和即 ASL。' }],
  冒泡排序与插入排序: [{ type: 'judge', stem: '直接插入排序在待排序列基本有序时效率较高，时间复杂度接近 O(n)。', answer: '对', explanation: '基本有序时每个元素只需少量比较即可就位，已有序时比较 n-1 次、移动 0 次。' }],
  堆排序: [{ type: 'single', stem: '对 n 个元素建立初始大根堆的时间复杂度是：', options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'], answer: 'C', explanation: '自底向上从最后一个非叶结点开始筛选，总比较次数不超过 4n；之后 n-1 次调整才是 O(n log n)。' }],
  归并排序: [{ type: 'fill', stem: '二路归并排序的空间复杂度为 ____。', answer: 'O(n)', explanation: '归并需要与原数组等长的辅助数组，递归深度 log n 不影响主导项。' }],
  希尔排序与基数排序: [{ type: 'single', stem: '下列排序算法中属于稳定排序的是：', options: ['希尔排序', '快速排序', '堆排序', '基数排序'], answer: 'D', explanation: '基数排序按位分配收集，相同关键字相对次序不变；希尔、快排、堆排都会跨间隔交换。' }],
  排序算法的选择: [{ type: 'single', stem: '待排序列基本有序且要求稳定，最合适的选择是：', options: ['快速排序', '直接插入排序', '堆排序', '简单选择排序'], answer: 'B', explanation: '直接插入排序稳定且基本有序时接近 O(n)；快排此时易退化为 O(n²)，另两个不稳定。' }],
};
// 每个考点的第二道题：题库单题时，出第 2 道会掉进通用占位题，路演观感很差。这里把 36 个考点补齐到每题点 2 道，题型与首题错开。
const EXTRA: Record<string, Bank> = {
  时间复杂度分析: [{ type: 'judge', stem: '算法的时间复杂度只与问题规模和输入性质有关，与具体机器的快慢无关。', answer: '对', explanation: '复杂度是渐进分析，衡量的是执行次数的增长量级，不依赖具体硬件。' }],
  顺序表与链表的比较: [{ type: 'single', stem: '在长度为 n 的顺序表中删除第 i 个元素（1≤i≤n），平均需要移动的元素个数是：', options: ['i-1', 'n-i', '(n-1)/2', 'n/2'], answer: '(n-1)/2', explanation: '删除第 i 个需移动 n-i 个元素，i 从 1 到 n 等概率取，平均 (0+1+…+n-1)/n=(n-1)/2。' }],
  单链表的插入与删除: [{ type: 'fill', stem: '要删除单链表中 p 所指结点的后继结点，已有 q=p->next，还需执行 ____ 之后再 free(q)。', answer: 'p->next=q->next', explanation: '先让 p 越过 q 指向 q 的后继，否则释放 q 之后就找不到链表后半段。' }],
  '栈的应用：表达式求值': [{ type: 'single', stem: '中缀表达式 a+b*c 对应的后缀表达式是：', options: ['abc*+', 'ab+c*', 'a+bc*', '*+abc'], answer: 'abc*+', explanation: '乘法优先级高先算，得 a+(b*c)；转后缀时先输出 a、b、c 再把 * 和 + 依次出栈，即 abc*+。' }],
  循环队列: [{ type: 'judge', stem: '循环队列中队满的条件是 rear == front。', answer: '错', explanation: 'rear == front 表示队空；为区分空与满，通常牺牲一个单元，用 (rear+1)%MaxSize == front 表示队满。' }],
  二叉树的性质: [{ type: 'fill', stem: '一棵完全二叉树有 1000 个结点，则其叶子结点数为 ____。', answer: '500', explanation: '完全二叉树中 n 为偶数时度为 1 的结点恰有 1 个，由 n0=n2+1 与 n0+n1+n2=1000 解得 n0=500。' }],
  二叉树的遍历: [{ type: 'single', stem: '已知先序序列 ABDECF、中序序列 DBEAFC，其后序序列是：', options: ['DEBFCA', 'DBEFCA', 'DEBCFA', 'EDBFCA'], answer: 'DEBFCA', explanation: '先序首元素 A 为根，中序中 DBE 在左、FC 在右；逐层递归得左右子树结构，最后按左右根输出即 DEBFCA。' }],
  哈夫曼树与哈夫曼编码: [{ type: 'single', stem: '用权值 {1,2,3,4} 构造哈夫曼树，其带权路径长度 WPL 为：', options: ['19', '18', '20', '21'], answer: 'A', explanation: '依次合并 1+2=3、3+3=6、6+4=10，WPL 等于所有非叶结点权值之和 3+6+10=19；也可按深度算 1×3+2×3+3×2+4×1=19。' }],
  图的存储结构: [{ type: 'judge', stem: '无向图的邻接矩阵一定是对称矩阵。', answer: '对', explanation: '无向边 (i,j) 与 (j,i) 是同一条边，故 a[i][j]=a[j][i]，矩阵沿主对角线对称。' }],
  '图的遍历 DFS 与 BFS': [{ type: 'single', stem: '用邻接表存储含 n 个顶点、e 条边的图时，广度优先遍历的时间复杂度是：', options: ['O(n)', 'O(e)', 'O(n+e)', 'O(n×e)'], answer: 'O(n+e)', explanation: '每个顶点入队出队各一次共 O(n)，每条边被检查一次共 O(e)（无向图每条边两次仍为 O(e)）。' }],
  最小生成树: [{ type: 'judge', stem: '最小生成树中任意两顶点之间的路径，一定是原图中这两点间的最短路径。', answer: '错', explanation: '最小生成树只保证所有边权之和最小，不保证点对间路径最短；点对最短路径要用 Dijkstra/Floyd 求。' }],
  '最短路径 Dijkstra': [{ type: 'judge', stem: 'Dijkstra 算法可以正确处理含负权边的图。', answer: '错', explanation: 'Dijkstra 依赖已确定的最短距离不会再被缩短这一贪心前提，负权边会破坏该前提，含负权应用 Bellman-Ford 或 SPFA。' }],
  二分查找: [{ type: 'single', stem: '对长度为 n 的有序表做二分查找，最多比较次数是：', options: ['n/2', 'log2 n', '⌈log2(n+1)⌉', 'n'], answer: 'C', explanation: '二分查找的判定树是一棵平衡二叉树，n 个结点的树高为 ⌈log2(n+1)⌉，最多比较次数即树高。' }],
  散列表与冲突处理: [{ type: 'fill', stem: '散列表的装填因子 α 定义为 ____。', answer: '表中记录数/散列表长度', explanation: 'α=n/m，反映表的装满程度；α 越大冲突概率越高，开放定址法的查找长度随 α 上升而变长。' }],
  快速排序: [{ type: 'judge', stem: '快速排序在待排序列基本有序时性能最好。', answer: '错', explanation: '基本有序时每次划分极不均衡，递归深度退化为 n，时间复杂度退到 O(n²)；此时插入排序反而接近 O(n)。' }],
  排序算法稳定性比较: [{ type: 'fill', stem: '常见排序中时间复杂度为 O(n log n) 且稳定的是 ____。', answer: '归并排序', explanation: '归并排序合并时遇到相等元素优先取左边，故稳定；快排、堆排、希尔都不稳定。' }],
  图的基本概念与术语: [{ type: 'single', stem: '含 n 个顶点的无向完全图共有多少条边？', options: ['n(n-1)/2', 'n(n-1)', 'n²', 'n-1'], answer: 'n(n-1)/2', explanation: '任意两顶点之间都有一条边，共 C(n,2)=n(n-1)/2 条；有向完全图则是 n(n-1) 条。' }],
  数据结构基本概念: [{ type: 'single', stem: '下列属于逻辑结构的是：', options: ['顺序表', '链表', '线性表', '散列表'], answer: '线性表', explanation: '线性表描述元素之间一对一的抽象关系，属逻辑结构；顺序表、链表、散列表都是它在计算机中的存储表示。' }],
  双向链表与循环链表: [{ type: 'judge', stem: '在循环单链表中，从任意一个结点出发都能遍历整个链表。', answer: '对', explanation: '循环链表的尾结点指回首结点，环上没有断点，从任一结点顺着 next 都能走遍全部结点。' }],
  栈与队列的基本操作: [{ type: 'fill', stem: '队列的操作特点是先进先出，通常记作 ____。', answer: 'FIFO', explanation: '队列只允许队尾插入、队头删除，先进入的元素先出队，即 First In First Out。' }],
  递归与递归调用过程: [{ type: 'single', stem: '递归调用时，系统用来保存返回地址和局部变量的是：', options: ['队列', '栈', '数组', '散列表'], answer: '栈', explanation: '每层递归的返回地址、参数、局部变量压入系统栈，返回时弹出，因此递归深度过大就会栈溢出。' }],
  '串的模式匹配 BF 算法': [{ type: 'judge', stem: 'BF 算法在某趟失配后，需要把主串指针回退到本趟起始位置的下一个字符。', answer: '对', explanation: '这正是 BF 慢的原因：每趟失配都要回退主串指针再从头比模式串，最坏比较次数达 (n-m+1)×m。' }],
  'KMP 与 next 数组': [{ type: 'single', stem: 'KMP 算法相对于 BF 算法的关键改进是：', options: ['主串指针不回溯', '模式串指针不移动', '先把主串排序', '用散列比较字符'], answer: 'A', explanation: 'KMP 利用已匹配部分的最长相等前后缀信息，失配时只把模式串右滑，主串指针始终单向前进，复杂度降到 O(n+m)。' }],
  '树、森林与二叉树的转换': [{ type: 'single', stem: '把森林转换成二叉树后，二叉树根结点的右子树对应的是：', options: ['第一棵树的最左孩子', '第二棵树转换后的根', '空', '最后一棵树的根'], answer: '第二棵树转换后的根', explanation: '孩子兄弟表示法中根的右指针存兄弟，森林里其他树的根都是第一棵树根的兄弟，因此右子树是第二棵树的转换结果。' }],
  线索二叉树: [{ type: 'judge', stem: '中序线索二叉树中，某结点的右线索指向该结点的中序后继。', answer: '对', explanation: '中序线索化把空的右指针改为指向中序后继，从而不用递归也能按中序顺序遍历。' }],
  二叉排序树: [{ type: 'judge', stem: '当二叉排序树退化成单支树时，其查找效率降为 O(n)。', answer: '对', explanation: '单支树等价于有序单链表，查找需逐个比较，平均与最坏均为 O(n)。' }],
  '平衡二叉树 AVL': [{ type: 'judge', stem: 'AVL 树中任一结点左右子树高度之差的绝对值不超过 1。', answer: '对', explanation: '这正是平衡二叉树的定义；插入或删除破坏平衡时通过 LL/RR/LR/RL 旋转恢复。' }],
  拓扑排序: [{ type: 'single', stem: '一个有向图存在拓扑序列的充要条件是：', options: ['图是连通的', '图是有向无环图', '每个顶点入度都不为 0', '图中没有孤立顶点'], answer: '图是有向无环图', explanation: '有环时环上顶点互相等待，入度永远减不到 0，无法输出；拓扑排序也可用来判环。' }],
  关键路径: [{ type: 'fill', stem: '在 AOE 网中缩短某个关键活动的持续时间，可能会使整个工期 ____。', answer: '缩短', explanation: '工期由关键路径长度决定；缩短关键活动有可能让它不再是关键活动，从而缩短总工期，但缩得过多关键路径会转移。' }],
  'B 树与 B+ 树': [{ type: 'single', stem: 'm 阶 B 树中，除根结点外的每个非叶结点至少有多少个孩子？', options: ['⌈m/2⌉', 'm-1', '⌊m/2⌋', '2'], answer: '⌈m/2⌉', explanation: 'B 树要求非根非叶结点至少有 ⌈m/2⌉ 个孩子、⌈m/2⌉-1 个关键字，至多 m 个孩子、m-1 个关键字。' }],
  分块查找: [{ type: 'judge', stem: '分块查找要求块间有序，块内元素可以无序。', answer: '对', explanation: '索引表记录每块的最大关键字，块间必须按关键字递增；块内没有顺序要求，只能顺序查找。' }],
  冒泡排序与插入排序: [{ type: 'fill', stem: '冒泡排序每完成一趟，当前未排序部分的最大元素会被放到它的 ____ 上。', answer: '最终位置', explanation: '每趟把最大元素像气泡一样冒到末尾，之后不再参与比较，所以一趟结束即有一个元素就位。' }],
  堆排序: [{ type: 'judge', stem: '大根堆中任一非叶结点的值都不小于其左右孩子的值。', answer: '对', explanation: '大根堆只要求父结点不小于孩子，兄弟之间没有大小约束，因此堆不是二叉排序树。' }],
  归并排序: [{ type: 'single', stem: '对 n 个元素做二路归并排序，需要归并的趟数为：', options: ['n', '⌈log2 n⌉', 'n/2', 'log2 n + n'], answer: '⌈log2 n⌉', explanation: '每趟把长度翻倍，从 1 增长到 n 需要 ⌈log2 n⌉ 趟，每趟 O(n)，合计 O(n log n)。' }],
  希尔排序与基数排序: [{ type: 'judge', stem: '希尔排序是稳定的排序算法。', answer: '错', explanation: '希尔排序按增量跳跃式分组插入，相同关键字可能被分到不同组而改变相对次序，属不稳定排序。' }],
  排序算法的选择: [{ type: 'judge', stem: '只要求找出前 k 个最小元素时，用堆排序比把全部元素排好序更高效。', answer: '对', explanation: '建含 k 个元素的大根堆扫一遍即可得前 k 小，时间 O(n log k)，不必付出 O(n log n) 的全排序代价。' }],
};
function genericQ(title: string, type: string, k: number) {
  if (type === 'judge') return { type, stem: `「${title}」是本课程的重点内容，考试中常结合具体例子考查。`, answer: '对', explanation: '演示模式下的通用题。接入真实模型后会根据资料生成具体题目。' };
  if (type === 'fill') return { type, stem: `关于「${title}」，填写其核心结论：____。`, answer: '（见讲义「核心内容」）', explanation: '演示模式下的通用题。' };
  if (type === 'short') return { type, stem: `请简述「${title}」的核心思想，并举一个例子说明。`, answer: `${title}的定义、关键步骤及一个具体例子。`, explanation: '答出定义、步骤、例子三个要点即可。' };
  return {
    type: type === 'multi' ? 'multi' : 'single',
    stem: `关于「${title}」，下列说法最准确的是：`,
    options: [`${title}只在理论中出现，考试不考`, `掌握${title}的关键是理解原理并会手工模拟`, `${title}与其他章节没有联系`, `${title}只需要死记结论`],
    answer: 'B',
    explanation: '演示模式下的通用题。接入真实模型后会根据你的资料出题。',
  };
}

// 有 9 个考点原本没有内置题（第一轮只覆盖了 27 个），这里各补一道，使 36 个考点都有 2 道可选。
const EXTRA2: Record<string, Bank> = {
  '栈的应用：表达式求值': [{ type: 'fill', stem: '后缀表达式「3 4 + 5 *」的运算结果是 ____。', answer: '35', explanation: '后缀表达式从左到右遇数入栈、遇运算符弹出两个数计算：(3+4)=7 入栈，再 7*5=35。' }],
  二叉树的遍历: [{ type: 'single', stem: '一棵二叉树的先序序列为 ABCD、中序序列为 DCBA，则其后序序列是：', options: ['DCBA', 'BCDA', 'ABCD', 'DCAB'], answer: 'DCBA', explanation: '中序与先序互为逆序说明每个结点都没有右孩子，是一条向左的单支链，后序遍历正好自底向上得 DCBA。' }],
  图的存储结构: [{ type: 'single', stem: '含 n 个顶点、e 条边的无向图用邻接表存储，表中边结点的总数为：', options: ['e', '2e', 'n+e', 'n²'], answer: '2e', explanation: '无向图每条边 (i,j) 要存两次：挂在 i 的链表里一次，挂在 j 的链表里一次，故共 2e 个边结点。' }],
  '图的遍历 DFS 与 BFS': [{ type: 'judge', stem: '用邻接表存储图时，深度优先遍历得到的顶点序列是唯一的。', answer: '错', explanation: '邻接表中各顶点的邻接点次序可以不同，从同一顶点出发选哪个未访问邻接点先走会影响序列，故 DFS 序列不唯一。' }],
  最小生成树: [{ type: 'single', stem: '含 n 个顶点的连通图，其任意一棵生成树的边数为：', options: ['n', 'n-1', 'n+1', 'e-n+1'], answer: 'n-1', explanation: '生成树含全部 n 个顶点且无回路，连通无回路的 n 个顶点图恰有 n-1 条边。' }],
  '最短路径 Dijkstra': [{ type: 'fill', stem: '用邻接矩阵存储图、用一维数组记录最短距离时，Dijkstra 算法的时间复杂度为 ____。', answer: 'O(n²)', explanation: '每轮在 n 个顶点中线性选出距离最小者 O(n)，共 n 轮，合计 O(n²)；用堆优化可降到 O(e log n)。' }],
  二分查找: [{ type: 'judge', stem: '二分查找要求待查表必须采用顺序存储且按关键字有序。', answer: '对', explanation: '二分要靠下标随机定位中间元素，链表无法 O(1) 取中点；同时必须有序才能用比较结果排除一半区间。' }],
  散列表与冲突处理: [{ type: 'single', stem: '用线性探测法解决冲突时，最容易出现的问题是：', options: ['二次聚集', '一次聚集（堆积）', '死循环', '散列函数失效'], answer: '一次聚集（堆积）', explanation: '线性探测遇冲突就顺序往后找空位，连续占用的单元越来越长，不同散列地址的元素争抢同一段空间，形成一次聚集；二次探测可缓解。' }],
  排序算法稳定性比较: [{ type: 'single', stem: '下列排序算法中不稳定的是：', options: ['冒泡排序', '插入排序', '归并排序', '快速排序'], answer: '快速排序', explanation: '快排划分时把元素跨区间交换，相同关键字的相对次序会被打乱；冒泡、插入、归并都是稳定的。' }],
};
// 演示卷专用题：多选两道、简答三道、四个无单选考点各补一道单选，保证完整期末卷五段都有真题、不出占位题
const PAPER: Record<string, Bank> = {
  '哈夫曼树与哈夫曼编码': [
    { type: 'multi', stem: '关于哈夫曼树与哈夫曼编码，下列说法正确的有：', options: ['哈夫曼树的带权路径长度最小', '哈夫曼树中不存在度为 1 的结点', '字符出现频率越高，其哈夫曼编码越短', '同一组权值构造出的哈夫曼编码唯一'], answer: 'ABC', explanation: '哈夫曼树 WPL 最小且是严格二叉树（没有度为 1 的结点），频率越高路径越短。左右子树可互换、合并次序也可能不同，所以编码不唯一但 WPL 相同，D 错。' },
    { type: 'short', stem: '给定字符频率 a:1、b:2、c:3、d:4，构造哈夫曼树，写出各字符的哈夫曼编码和带权路径长度 WPL（约定左分支为 0、右分支为 1）。', answer: '依次合并 1+2=3、3+3=6、4+6=10。按左 0 右 1，一种编码为 a=110、b=111、c=10、d=0。WPL = 1×3 + 2×3 + 3×2 + 4×1 = 19。', explanation: '每次取权值最小的两棵树合并；WPL 等于所有非叶结点权值之和 3+6+10=19，左右互换会影响编码但不影响 WPL。' },
  ],
  '循环队列': [
    { type: 'multi', stem: '设循环队列的容量为 MaxSize，队头指针 front、队尾指针 rear，下列说法正确的有：', options: ['元素个数为 (rear-front+MaxSize)%MaxSize', '牺牲一个单元时，队满条件为 (rear+1)%MaxSize==front', '循环队列中 front 一定不大于 rear', '入队只移动 rear，出队只移动 front'], answer: 'ABD', explanation: '元素个数公式加了 MaxSize 再取模，能处理 rear 绕回的情况；队空 rear==front，队满 (rear+1)%MaxSize==front；rear 绕回后可以小于 front，C 错。' },
    { type: 'single', stem: '设循环队列的容量为 MaxSize，队头指针 front、队尾指针 rear，则队列中元素个数为：', options: ['rear-front', '(rear-front+MaxSize)%MaxSize', 'rear-front+MaxSize', '(front-rear+MaxSize)%MaxSize'], answer: 'B', explanation: '加 MaxSize 再取模是为了处理 rear 绕回到 front 前面的情况。' },
  ],
  '栈与队列的基本操作': [
    { type: 'single', stem: '下列关于栈和队列的说法正确的是：', options: ['栈是先进先出，队列是后进先出', '栈的插入和删除都在栈顶进行', '队列的插入和删除都在队头进行', '栈和队列都是非线性结构'], answer: 'B', explanation: '栈只在栈顶插入、删除（LIFO）；队列队尾进、队头出（FIFO），两者都是操作受限的线性表。' },
  ],
  '冒泡排序与插入排序': [
    { type: 'single', stem: '对 n 个元素进行冒泡排序，最坏情况下需要比较的次数是：', options: ['n-1', 'n(n-1)/2', 'n²', 'n log₂n'], answer: 'B', explanation: '最坏时（逆序）第 i 趟需比较 n-i 次，总计 (n-1)+(n-2)+…+1 = n(n-1)/2。' },
  ],
  '快速排序': [
    { type: 'short', stem: '对序列 {5, 3, 8, 4, 2} 以首元素 5 为枢轴做一趟快速排序（挖坑法），写出一趟划分后的序列，并说明划分过程。', answer: '以 5 为枢轴，从右往左找到小于 5 的 2 填入左端坑位，再从左往右找到大于 5 的 8 填入右端坑位，重复直到指针相遇后把 5 放入坑中。一趟划分结果：{2, 3, 4, 5, 8}，5 左边都不大于 5，右边都不小于 5。', explanation: '快排每趟划分把枢轴放到它的最终位置，再对左右两个子区间递归。' },
  ],
  '最短路径 Dijkstra': [
    { type: 'single', stem: '用 Dijkstra 算法求单源最短路径时，下列情况中会使算法失效的是：', options: ['图中有权值为 0 的边', '图中有负权边', '图中存在环', '图是有向图'], answer: 'B', explanation: 'Dijkstra 依赖“已确定的最短距离不会再被更新”这一贪心前提，负权边会破坏它；此时应改用 Bellman-Ford。' },
    { type: 'short', stem: '已知有向带权图：A→B=4，A→C=1，C→B=2，B→D=5，D→E=3。用 Dijkstra 算法求 A 到其余各点的最短距离。', answer: '依次确定：C=1；B=3（A→C→B，优于 A→B=4）；D=8（A→C→B→D，优于 A→C→D=9）；E=11（A→C→B→D→E）。', explanation: '每轮从未确定的顶点中选 dist 最小者，并用它松弛相邻顶点；Dijkstra 不适用于负权边。' },
  ],
};
/** 按「｜」分段解析每行考点规格：不依赖固定文案，提示词改措辞也不会把出题打空 */
function parseSpecs(user: string): { pointId: string; title: string; n: number; types: string[] }[] {
  const out: { pointId: string; title: string; n: number; types: string[] }[] = [];
  for (const line of user.split('\n')) {
    const t = line.trim().replace(/^-\s*/, '');
    if (!t.startsWith('pointId=')) continue;
    const seg = t.split('｜');
    if (seg.length < 4) continue;
    const pointId = seg[0].replace(/^pointId=/, '').trim();
    const title = (seg[2] || '').trim();
    const n = Number((seg[3].match(/\d+/) || ['0'])[0]);
    const tSeg = seg.slice(4).find((x) => /\[[^\]]+\]/.test(x)) || '';
    const types = (tSeg.match(/\[([^\]]+)\]/)?.[1] || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (!pointId || !title || !n) continue;
    out.push({ pointId, title, n, types: types.length ? types : ['single', 'judge', 'fill'] });
  }
  return out;
}
function questions(user: string) {
  const out: object[] = [];
  for (const { pointId, title, n, types } of parseSpecs(user)) {
    const pool = [...(BANK[title] || []), ...(EXTRA[title] || []), ...(EXTRA2[title] || []), ...(PAPER[title] || [])].filter((q) => types.includes(q.type));
    for (let i = 0; i < n; i++) {
      const want = types[i % types.length];
      let idx = pool.findIndex((q) => q.type === want);
      // 多选没有真题时退到同考点的单选真题，避免出占位题
      if (idx < 0 && want === 'multi') idx = pool.findIndex((q) => q.type === 'single');
      const q = (idx >= 0 ? pool.splice(idx, 1)[0] : pool.shift()) || genericQ(title, want, i);
      out.push({ pointId, ...q });
    }
  }
  // 提示词格式一旦改动，上面的解析就会失效；这里兜底出 3 道通用题，绝不给空卷（路演不能出现空白）
  if (!out.length) {
    const title = (user.match(/考点[：:]\s*([^\n｜/]+)/)?.[1] || '本考点').trim().slice(0, 20);
    ['single', 'judge', 'fill'].forEach((t, i) => out.push({ pointId: '', ...genericQ(title, t, i) }));
  }
  return JSON.stringify({ questions: out });
}

// ---------- 演示模式专用：五段齐全的精致模拟卷（题型、分值、考点标题全部对齐示例课） ----------
const PAPER_SET: Record<QType, string[]> = {
  single: ['时间复杂度分析', '单链表的插入与删除', '二叉树的性质', '快速排序', '图的存储结构', '二叉排序树', '堆排序', '最小生成树', '二分查找', '散列表与冲突处理', '拓扑排序', '关键路径'],
  multi: ['图的遍历 DFS 与 BFS', '排序算法稳定性比较', '哈夫曼树与哈夫曼编码', '循环队列'],
  judge: ['顺序表与链表的比较', '栈与队列的基本操作', '最小生成树', '平衡二叉树 AVL', '堆排序'],
  fill: ['循环队列', '哈夫曼树与哈夫曼编码', 'KMP 与 next 数组', '拓扑排序', '散列表与冲突处理'],
  short: ['二叉树的遍历', '快速排序', '哈夫曼树与哈夫曼编码', '最短路径 Dijkstra'],
};
const PAPER_TYPES: QType[] = ['single', 'multi', 'judge', 'fill', 'short'];

/** 演示模式的模拟卷：题量、分值、题型、考点标题都来自内置题库；配置超出内置范围时返回 null，由调用方回退到普通出题 */
export function demoPaper(points: KnowledgePoint[], cfg: PaperConfig, courseName: string, n: number): MockPaper | null {
  const byTitle = new Map(points.map((p) => [p.title, p.id]));
  const qs: Question[] = [];
  for (const t of PAPER_TYPES) {
    const k = cfg.counts[t] || 0;
    if (!k) continue;
    const titles = PAPER_SET[t];
    if (k > titles.length) return null;
    for (let i = 0; i < k; i++) {
      const title = titles[i];
      const pid = byTitle.get(title);
      const pool = [...(BANK[title] || []), ...(EXTRA[title] || []), ...(EXTRA2[title] || []), ...(PAPER[title] || [])].filter((q) => q.type === t);
      const src = pool[0];
      if (!pid || !src) return null;
      qs.push({ id: uid('q_'), pointId: pid, type: t, stem: src.stem, options: src.options, answer: src.answer, explanation: src.explanation, difficulty: 2, score: cfg.scores[t] });
    }
  }
  if (!qs.length) return null;
  return { id: uid('paper_'), title: `${courseName} 模拟卷（${n}）`, createdAt: Date.now(), durationMin: cfg.durationMin, questions: qs };
}

// ---------- 演示模式的“问 AI”：按关键词给内置讲解，并参考页面正在看的考点 ----------
const ASK_RULES: { re: RegExp; text: string }[] = [
  { re: /哈夫曼|霍夫曼|Huffman|前缀编码/, text: [
    '哈夫曼树的构造只有一条规则：每次从森林里选出**权值最小的两棵树**合并，新根权值等于两者之和，重复到只剩一棵树。',
    '',
    '- WPL = 所有非叶结点权值之和，也等于 Σ(叶子权值 × 路径长度)。例：权值 1、2、3、4 依次合并得 3、6、10，WPL = 19。',
    '- 字符频率越高离根越近、编码越短；哈夫曼编码是前缀编码，同一组权值编码不唯一，但 WPL 唯一。',
    '',
    '```diagram',
    JSON.stringify({ type: 'flow', title: '哈夫曼树构造流程', direction: 'LR', nodes: [{ id: 'a', label: '权值看成单结点树' }, { id: 'b', label: '选两棵最小的合并' }, { id: 'c', label: '新根权值为两者之和' }, { id: 'd', label: '只剩一棵树？', shape: 'diamond' }, { id: 'e', label: '得到哈夫曼树', shape: 'round' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' }, { from: 'd', to: 'b', label: '否' }, { from: 'd', to: 'e', label: '是' }] }),
    '```',
  ].join('\n') },
  { re: /时间复杂度|大 ?O|O\(n/, text: [
    '时间复杂度看的是 n 增大时运算次数的**增长量级**，不是精确次数：丢掉常数和低阶项。',
    '',
    '- 循环步长 `i *= 2` 或 `i /= 2` → 贡献 log₂n 次；`i++` 贡献 n 次。',
    '- 并列循环相加取大，嵌套循环相乘。',
    '- 例：`for(i=1;i<n;i*=2) for(j=0;j<n;j++)` 是 O(n log n)，不是 O(n²)。',
    '- 常见：二分查找 O(log n)，归并/快排平均 O(n log n)，冒泡/插入/选择 O(n²)。',
  ].join('\n') },
  { re: /最小生成树|Prim|Kruskal/, text: [
    '最小生成树只保证**边的权值总和最小**，不保证两两之间路径最短。两种做法：',
    '',
    '- Prim：从任一顶点出发，每次把“连接树内和树外的最小边”拉进来，适合稠密图，O(n²)。',
    '- Kruskal：把所有边按权值从小到大排序，不构成环就选，直到选满 n−1 条，适合稀疏图，O(e log e)。',
    '- 含 n 个顶点的连通图，生成树恰有 n−1 条边。',
  ].join('\n') },
  { re: /Dijkstra|Floyd|最短路径/, text: [
    'Dijkstra 从源点出发，每轮选出**未确定顶点中距离最小**的一个，并用它松弛所有邻边。',
    '',
    '- 例：A→B=4、A→C=1、C→B=2；先定 C=1，再用 C 松弛得 B=3（比直接 4 短），这就是“松弛”。',
    '- 它要求边权非负——负权边会破坏“已确定的最短距离不会再变短”的贪心前提；有负权要用 Bellman-Ford。',
    '- 邻接矩阵实现 O(n²)，堆优化 O(e log n)；Floyd 求任意两点最短路，O(n³)。',
  ].join('\n') },
  { re: /KMP|next 数组|next数组/, text: [
    'KMP 的关键改进是**主串指针不回溯**：失配时利用 next 数组只把模式串向右滑。',
    '',
    '- next[j] = 模式串前 j−1 个字符的最长相等前后缀长度 + 1（下标从 1 起，next[1]=0）。',
    '- 例：`ababaa` 的 next = 0,1,1,2,3,4。',
    '- 时间复杂度 O(n+m)，朴素 BF 最坏 O(n×m)。',
  ].join('\n') },
  { re: /AVL|平衡二叉树|旋转/, text: [
    'AVL 树要求任一结点左右子树高度差绝对值 ≤ 1。失衡时看**新结点插入在哪一侧**：',
    '',
    '- LL 型（左孩子的左子树过长）→ 右单旋转；RR 型 → 左单旋转；LR、RL → 先旋孩子再旋根（双旋）。',
    '- 判断口诀：从失衡结点往下找两个方向，LL/RR 一次转，LR/RL 两次转。',
  ].join('\n') },
  { re: /拓扑|关键路径|AOV|AOE/, text: [
    '拓扑排序适用于 AOV 网：每次输出一个入度为 0 的顶点并删掉它的出边；有拓扑序列的充要条件是**有向无环图**。用邻接表实现复杂度 O(n+e)，也可用来判环。',
    '',
    '关键路径在 AOE 网（边表示活动）中求：长度最长的路径决定最短工期，关键活动的最早开始时间等于最迟开始时间（e = l）。',
  ].join('\n') },
  { re: /排序|快排|快速排序|堆|归并|冒泡|插入|希尔|基数/, text: [
    '排序先记一张表：',
    '',
    '- O(n log n)：归并、堆、快排（平均）；其中**归并稳定**，快排/堆/希尔不稳定。',
    '- O(n²)：冒泡、插入、选择；基本有序时插入排序接近 O(n)。',
    '- 快排：每趟划分把枢轴放到最终位置；基本有序且取首元素为枢轴时会退化成 O(n²)。',
    '- 稳定性口诀：**快、希、选、堆不稳定**。',
  ].join('\n') },
  { re: /二分|散列|哈希|查找|ASL/, text: [
    '查找三件事：**范围、比较次数、ASL**。',
    '',
    '- 二分查找：必须顺序存储且有序；最多比较 ⌈log₂(n+1)⌉ 次。',
    '- 散列表：装填因子 α = 记录数/表长；线性探测会产生一次聚集，二次探测或链地址法可缓解。',
    '- 分块查找：先查索引表确定块，再在块内顺序查找。',
  ].join('\n') },
  { re: /栈|队列/, text: [
    '栈：后进先出（LIFO），只在栈顶插入删除；队列：先进先出（FIFO），队尾进、队头出。',
    '',
    '- 循环队列（容量 MaxSize，牺牲一个单元）：元素个数 = (rear−front+MaxSize)%MaxSize；队空 rear==front；队满 (rear+1)%MaxSize==front。',
    '- 栈的典型应用：括号匹配、表达式求值（中缀转后缀）、递归、DFS；队列用于 BFS 与缓冲。',
    '- 后缀表达式“3 4 + 5 *”= 35：遇数入栈，遇运算符弹出两个数算完再入栈。',
  ].join('\n') },
  { re: /链表|指针/, text: [
    '单链表插入/删除的关键只有一句：**先让新结点或前驱接住后继，再改前驱的 next**。',
    '',
    '- 在 p 后插入 s：`s->next = p->next; p->next = s;`（顺序反了会丢失后继）。',
    '- 删除 p 的后继 q：`q = p->next; p->next = q->next; free(q);`',
    '- 双向链表插入时还要记得改 `p->next->prior`；带头结点能统一首元结点的插入删除。',
  ].join('\n') },
  { re: /二叉树|遍历|先序|中序|后序|叶子|结点|完全二叉树/, text: [
    '二叉树先记三条性质：叶子数 n₀ = n₂ + 1；第 i 层最多 2ⁱ⁻¹ 个结点；深度为 h 的二叉树最多 2ʰ−1 个结点。',
    '',
    '- 遍历口诀：**先序根左右、中序左根右、后序左右根**；先序第一个是根，到中序里一分为二，递归还原。',
    '- 完全二叉树有 n 个结点时深度为 ⌊log₂n⌋+1；按层编号，结点 i 的左孩子是 2i，右孩子是 2i+1。',
  ].join('\n') },
  { re: /图|DFS|BFS|邻接/, text: [
    '图的遍历两种基本功：**DFS 靠递归/栈，BFS 靠队列**；都需要 visited 数组防止重复访问。',
    '',
    '- 邻接矩阵：空间 O(n²)，查边 O(1)；邻接表：空间 O(n+e)，找邻居方便。',
    '- 遍历复杂度：邻接表 O(n+e)，邻接矩阵 O(n²)。',
    '- 同一个图的遍历序列一般不唯一，取决于邻接点的访问顺序。',
  ].join('\n') },
  { re: /递归/, text: [
    '递归函数 = 递归出口 + 递归体：先写什么时候停，再把问题缩小后交给自身。',
    '',
    '- 系统用**栈**保存每层的返回地址、参数和局部变量，所以递归过深会栈溢出。',
    '- 看输出题时手动画出调用栈，按“压栈—到底—逐层返回”三个步骤模拟即可。',
  ].join('\n') },
];

function demoAsk(question: string, system: string): string {
  const ctx = (system.match(/学生现在正在看：(.+?)。/) || [])[1] || '';
  const q = question.trim();
  const note = '（演示模式 · 内置讲解）';
  const rule = ASK_RULES.find((r) => r.re.test(`${q} ${ctx}`));
  if (rule) return note + '\n\n' + rule.text;
  const title = (ctx.match(/考点「([^」]+)」/) || [])[1] || '';
  if (title) {
    const row = OUTLINE.find((x) => x[1] === title);
    return `${note}\n\n你正在看「${title}」。演示模式没有接入大模型，先给你这个考点的一句话摘要：**${row ? row[2] : title}**。\n\n建议先看左侧讲义的「核心内容」「典型例题」，再点「换个讲法再讲一遍」或做一组题；接入真实模型后，我会直接回答你这句话，并用 [1] [2] 标出资料出处。`;
  }
  return `演示模式没有接入大模型，暂时答不了「${q.slice(0, 40)}」这类具体问题。\n\n可以试着问内置示例课里的关键词，比如“哈夫曼树怎么构造”“Dijkstra 为什么不能有负权边”“快速排序的时间复杂度”。`;
}

export function mockRespond(task: string, messages: ChatMessage[]): string {
  const user = messages.filter((m) => m.role === 'user').pop()?.content || '';
  switch (task) {
    case 'outline':
      return JSON.stringify({ points: OUTLINE.map(([chapter, title, summary, importance, difficulty, weight, prereqs]) => ({ chapter, title, summary, importance, difficulty, weight, prereqs, minutes: MINUTES[title] })) });
    case 'questions':
      return questions(user);
    case 'lesson': {
      // 讲义按章节分组：同一套里线性结构/树与图/查找排序/算法基础的例子完全不同
      const m = user.match(/考点：([^/]*)\/\s*(.+)/);
      const chapter = (m?.[1] || '').trim();
      const title = (m?.[2] || '本考点').trim();
      // 带上这个考点的摘要，讲义里会据此生成一张专属主线图
      const row = OUTLINE.find((r) => r[1] === title);
      return lessonFor(chapter, title, row ? String(row[2]) : '');
    }
    case 'grade': {
      // 演示评分：提示词里每题都带「参考答案」和「学生作答」，按要点重合度给分（不调用模型）
      const norm = (x: string) => x.toLowerCase().replace(/[\s，。；;、,.:：!?！？（）()【】\[\]“”"'`]/g, '');
      const units = (x: string) => {
        const t = norm(x);
        const set = new Set<string>();
        for (const w of t.match(/[a-z0-9^+\-*/=<>]+/g) || []) set.add(w);
        const cjk = t.replace(/[a-z0-9^+\-*/=<>]+/g, ' ');
        for (const run of cjk.split(' ')) for (let k = 0; k + 1 < run.length; k++) set.add(run.slice(k, k + 2));
        return set;
      };
      const recall = (r: Set<string>, a: Set<string>) => {
        if (!r.size) return 0;
        let hit = 0;
        r.forEach((u) => a.has(u) && hit++);
        return hit / r.size;
      };
      const chars = (x: string) => new Set((norm(x).match(/[a-z0-9]+|[^a-z0-9]/g) || []).filter((c) => !/^[的了是和与及在把被就也都]$/.test(c)));
      // 重合度 = 二元词组召回与单字召回的平均：既看说法是否接近，也不因换个说法就判零分
      const cover = (ref: string, ans: string) => (recall(units(ref), units(ans)) + recall(chars(ref), chars(ans))) / 2;
      const blocks = user.split(/^#\d+\s*$/m).slice(1);
      return JSON.stringify({
        results: blocks.map((raw, i) => {
          const ref = (raw.match(/参考答案：([\s\S]*?)\n学生作答：/) || [])[1]?.trim() || '';
          let ans = (raw.match(/学生作答：([\s\S]*)$/) || [])[1]?.trim() || '';
          if (ans === '（空）') ans = '';
          if (!ans) return { i, score: 0, feedback: '这道题没有作答。' };
          if (ref && norm(ans) === norm(ref)) return { i, score: 1, feedback: '和参考答案一致。（演示评分）' };
          const c = cover(ref, ans);
          let score = Math.min(0.95, c * 1.25);
          // 参考答案最后给出的结果（如 DEBFCA、2^k-1、30）答对了，至少给 0.6
          const result = (ref.match(/[A-Za-z0-9^+\-*/=().]{2,}/g) || []).pop();
          if (result && norm(ans).includes(norm(result))) score = Math.max(score, 0.6);
          score = Math.round(score * 100) / 100;
          const missing = ref
            .split(/[，。；;\n]/)
            .map((x) => x.trim())
            .filter((x) => x.length >= 4 && cover(x, ans) < 0.5)
            .slice(0, 2)
            .map((x) => (x.length > 22 ? x.slice(0, 22) + '…' : x));
          const fb = score >= 0.85 ? '要点基本答全。' : missing.length ? `还缺这些要点：${missing.join('；')}` : '和参考答案的要点对得不够，再对照参考答案补一补。';
          return { i, score, feedback: fb + '（演示评分：按和参考答案的要点重合度给分）' };
        }),
      });
    }
    case 'visual':
      return visualFor(user);
    case 'verify': {
      // 演示模式不做真实自校验：默认全部通过。想看「答案存疑」红标就把 DEMO_FLAG_ONE 改成 true
      const n = (user.match(/^#\d+/gm) || []).length;
      return JSON.stringify({ answers: DEMO_FLAG_ONE && n ? [{ i: n - 1, answer: '?' }] : [] });
    }
    case 'fixdiagram':
      return '{"type":"steps","steps":[{"title":"图已修复（演示）"}]}';
    case 'fixmermaid':
      return 'flowchart TD\n  A["图表已修复（演示）"] --> B["继续学习"]';
    case 'comment': {
      // 按卷面分与各考点得分率生成点评，不写死“中等”
      const m = user.match(/总分\s*([\d.]+)\s*\/\s*([\d.]+)/);
      const total = m ? Number(m[1]) : 0;
      const full = m && Number(m[2]) > 0 ? Number(m[2]) : 100;
      const ratio = total / full;
      const rows = Array.from(user.matchAll(/^(.+?)：\s*(\d+)%$/gm))
        .map((x) => ({ name: x[1].trim(), pct: Number(x[2]) }))
        .sort((a, b) => a.pct - b.pct);
      const under = rows.filter((r) => r.pct < 60).slice(0, 3);
      const weak = under.length ? under : rows.slice(0, 3);
      const weakTxt = weak.length ? weak.map((r) => `**${r.name}**`).join('、') : '**本卷错题对应的考点**';
      const head = ratio >= 0.85 ? '较好' : ratio >= 0.6 ? '中等' : '偏弱';
      const plan = ratio >= 0.6
        ? '每天先过一遍错题本，再各学 1 个薄弱考点，最后用 20 分钟限时自测。'
        : '先别急着刷整套卷：把上面的考点各学 1 遍、把错题本做会，最后用 20 分钟限时自测 1 套小卷。';
      return [
        `- 整体掌握：**${head}**（本卷 ${total} / ${full} 分）。`,
        `- 优先补：${weakTxt}。`,
        `- 接下来两天：${plan}`,
      ].join('\n');
    }
    case 'ask':
      return demoAsk(user, messages.find((x) => x.role === 'system')?.content || '');
    default:
      return '{}';
  }
}
