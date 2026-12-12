// 36 个内置考点各自的图解：手写、贴内容、不复用组模板。
// 只用 diagram.ts 确定支持的四种模板：steps / compare / flow / graph。
const MAP: Record<string, unknown> = {
  '时间复杂度分析': {
    type: 'steps', title: '两层循环怎么数次数',
    steps: [
      { title: '外层 i 每次乘 2', detail: 'i 取 1、2、4、8，一共执行 log2 n 次' },
      { title: '内层 j 取 1 到 n', detail: '每进一次外层，内层都跑满 n 次' },
      { title: '两者相乘', detail: 'log2 n 乘 n 得 n log2 n，记作 O(n log n)' },
    ],
  },
  '顺序表与链表的比较': {
    type: 'compare', title: '顺序表与链表：三处关键差别',
    columns: ['顺序表', '链表'],
    rows: [
      { label: '按下标访问', cells: ['O(1)，直接算地址', 'O(n)，只能顺着走'] },
      { label: '插入删除', cells: ['平均移动 n/2 个元素', '改指针，O(1)'] },
      { label: '空间', cells: ['一次分配，可能空着也可能不够', '按需申请，每结点多一个指针'] },
    ],
  },
  '单链表的插入与删除': {
    type: 'steps', title: '在第 i 个位置插入结点 s',
    steps: [
      { title: '先找前驱', detail: '从头结点走 i-1 步，停在 p' },
      { title: '先接后链', detail: 's 的下一个指向 p 的下一个' },
      { title: '再断前驱', detail: 'p 的下一个改成 s；两步顺序反了会丢后半段' },
      { title: '删除是反过来', detail: '先让 p 跳过 q，再释放 q' },
    ],
  },
  '栈的应用：表达式求值': {
    type: 'flow', title: '中缀转后缀，再用栈求值', direction: 'LR',
    nodes: [
      { id: 'a', label: '中缀表达式' },
      { id: 'b', label: '按优先级转后缀' },
      { id: 'c', label: '遇数字压栈' },
      { id: 'd', label: '遇运算符弹两个算一个' },
      { id: 'e', label: '栈顶就是结果' },
    ],
    edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' }, { from: 'd', to: 'e' }],
  },
  '循环队列': {
    type: 'steps', title: '三个判断，一个都别记错',
    steps: [
      { title: '队空', detail: 'rear 等于 front' },
      { title: '队满', detail: 'rear 加 1 再对 n 取模等于 front，牺牲一个单元来区分空和满' },
      { title: '元素个数', detail: 'rear 减 front 加 n 再对 n 取模' },
    ],
  },
  '二叉树的性质': {
    type: 'compare', title: '五条性质里最常考的三条',
    columns: ['结论', '什么时候用'],
    rows: [
      { label: '第 i 层最多 2 的 i-1 次方个', cells: ['2^(i-1)', '问某一层的结点数'] },
      { label: '深度 h 最多 2 的 h 次方减 1 个', cells: ['2^h - 1', '问满二叉树一共多少结点'] },
      { label: '叶子数等于度为 2 的结点数加 1', cells: ['n0 = n2 + 1', '给一个求另一个'] },
    ],
  },
  '二叉树的遍历': {
    type: 'flow', title: '先序加中序还原一棵二叉树', direction: 'TD',
    nodes: [
      { id: 'a', label: '先序第一个就是根' },
      { id: 'b', label: '在中序里找根：左边左子树，右边右子树' },
      { id: 'c', label: '对左右两段递归做同样切分' },
      { id: 'd', label: '切到只剩一个结点就停' },
    ],
    edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' }],
  },
  '哈夫曼树与哈夫曼编码': {
    type: 'graph', title: '权值 2、3、5、7 构造出的哈夫曼树', directed: false,
    nodes: [
      { id: 'r', label: '17' }, { id: 'l', label: '7' }, { id: 'm', label: '10' },
      { id: 'k5', label: '5' }, { id: 's5', label: '5' }, { id: 'k2', label: '2' }, { id: 'k3', label: '3' },
    ],
    edges: [
      { from: 'r', to: 'l', label: '0' }, { from: 'r', to: 'm', label: '1' },
      { from: 'm', to: 'k5', label: '0' }, { from: 'm', to: 's5', label: '1' },
      { from: 's5', to: 'k2', label: '0' }, { from: 's5', to: 'k3', label: '1' },
    ],
  },
  '图的存储结构': {
    type: 'compare', title: '邻接矩阵与邻接表怎么选',
    columns: ['邻接矩阵', '邻接表'],
    rows: [
      { label: '空间', cells: ['n 的平方，稠密图划算', 'n 加 2e，稀疏图省'] },
      { label: '判断两点是否有边', cells: ['O(1)，查一格', 'O(顶点度数)，要扫链表'] },
      { label: '适用', cells: ['顶点少、边多', '顶点多、边少'] },
    ],
  },
  '图的遍历 DFS 与 BFS': {
    type: 'steps', title: '两种遍历只差一个容器',
    steps: [
      { title: 'DFS 用栈', detail: '沿一条路走到黑，走不动再退回上一个分叉' },
      { title: 'BFS 用队列', detail: '先把一圈邻居全访问完，再进下一圈' },
      { title: '都要标记已访问', detail: '否则有环的图会绕死；邻接表下两者都是 O(n+e)' },
    ],
  },
  '最小生成树': {
    type: 'steps', title: 'Prim 与 Kruskal 的选择',
    steps: [
      { title: 'Prim 加点', detail: '从一个点出发，每次挑连到树上的最短边，适合稠密图' },
      { title: 'Kruskal 加边', detail: '把所有边排序，从小到大取，用并查集判断会不会成环，适合稀疏图' },
      { title: '结果一样', detail: '两者都得到 n-1 条边、总权最小，但树形可能不同' },
    ],
  },
  '最短路径 Dijkstra': {
    type: 'steps', title: '手工模拟 Dijkstra 的四步循环',
    steps: [
      { title: '初始化', detail: '源点距离 0，其余无穷，集合 S 只有源点' },
      { title: '选最小', detail: '从不在 S 的点里挑距离最小的 u，加入 S' },
      { title: '松弛', detail: '用 u 更新它的邻居：新距离更短就替换' },
      { title: '重复', detail: '共做 n-1 轮；边权不能为负，否则 Dijkstra 失效' },
    ],
  },
  '二分查找': {
    type: 'steps', title: '循环写法的三个边界',
    steps: [
      { title: '区间取左闭右闭', detail: 'low 等于 0，high 等于 n-1' },
      { title: '中点向下取整', detail: 'mid 等于 low 加 high 除以 2，用 low 加 high 减 low 除以 2 防溢出' },
      { title: '收缩要一致', detail: 'mid 比目标小则 low 等于 mid 加 1，否则 high 等于 mid 减 1' },
      { title: '判定树', detail: '比较次数最多 log2 n 加 1，成功 ASL 约为 log2(n+1) 减 1' },
    ],
  },
  '散列表与冲突处理': {
    type: 'compare', title: '线性探测的一次完整落位',
    columns: ['关键字', '位置'],
    rows: [
      { label: '22，散列值 0', cells: ['22', '0，直接放'] },
      { label: '41，散列值 8', cells: ['41', '8，直接放'] },
      { label: '53，散列值 9', cells: ['53', '9，直接放'] },
      { label: '46，散列值 2 已被占', cells: ['46', '往后找到 2 号空位'] },
      { label: '30，散列值 8 已被占', cells: ['30', '一直往后找到 10 号空位'] },
    ],
  },
  '快速排序': {
    type: 'steps', title: '一趟划分（以首元素为枢轴）',
    steps: [
      { title: '取枢轴', detail: '把第一个元素挖出来存到临时变量，留出一个空位' },
      { title: '从右往左找小的', detail: '找到比枢轴小的就填进左边的空位，右边空出来' },
      { title: '从左往右找大的', detail: '找到比枢轴大的就填进右边的空位，左边空出来' },
      { title: '两头相遇', detail: '把枢轴放进相遇位置，左边全小、右边全大，再对两段递归' },
    ],
  },
  '排序算法稳定性比较': {
    type: 'compare', title: '哪些不稳定，一句话记住',
    columns: ['算法', '稳定性'],
    rows: [
      { label: '冒泡、插入、归并、基数', cells: ['稳定', '相等元素不会换位'] },
      { label: '快速、希尔、堆、选择', cells: ['不稳定', '口诀：快希堆选'] },
      { label: '只记四个字', cells: ['快希堆选', '其余都稳定'] },
    ],
  },
  '图的基本概念与术语': {
    type: 'compare', title: '四组容易混的术语',
    columns: ['术语', '区别'],
    rows: [
      { label: '连通图与生成树', cells: ['连通图', '任意两点有路径；生成树是它的极小连通子图，n 点 n-1 边'] },
      { label: '顶点的度', cells: ['无向图', '顶点的度就是关联边数，全部度数之和等于边数的两倍'] },
      { label: '路径长度', cells: ['不带权', '路径上边的条数'] },
      { label: '完全图', cells: ['无向', 'n 点有 n(n-1)/2 条边'] },
    ],
  },
  '数据结构基本概念': {
    type: 'compare', title: '逻辑结构与存储结构',
    columns: ['层次', '说的是什么'],
    rows: [
      { label: '逻辑结构', cells: ['集合、线性、树、图', '数据元素之间的关系，与怎么存无关'] },
      { label: '存储结构', cells: ['顺序、链式、索引、散列', '在内存里怎么摆'] },
      { label: '四种基本操作', cells: ['增、删、改、查', '加上建表与销毁'] },
    ],
  },
  '双向链表与循环链表': {
    type: 'steps', title: '双向链表插入要改四个指针',
    steps: [
      { title: '先接新结点的两条线', detail: 's 的前驱指向 p，s 的后继指向 p 的后继' },
      { title: '再改后结点的前驱', detail: 'p 的后继的前驱改成 s' },
      { title: '最后改前结点的后继', detail: 'p 的后继改成 s；顺序错一个就断链' },
      { title: '循环链表', detail: '尾结点的后继指回头结点，判空看头结点的后继是不是自己' },
    ],
  },
  '栈与队列的基本操作': {
    type: 'compare', title: '一句话区分，再看典型用途',
    columns: ['栈', '队列'],
    rows: [
      { label: '进出规则', cells: ['后进先出', '先进先出'] },
      { label: '操作名', cells: ['push / pop，只在栈顶动', 'enqueue / dequeue，一头进一头出'] },
      { label: '典型用途', cells: ['括号匹配、表达式求值、递归、撤销', '调度、缓冲、BFS、打印队列'] },
    ],
  },
  '递归与递归调用过程': {
    type: 'steps', title: '跟踪递归就看调用栈',
    steps: [
      { title: '递推下去', detail: '每调用一次就压一个栈帧，存参数与返回地址' },
      { title: '碰到出口', detail: '基准情形不再调用自己，开始往回走' },
      { title: '回归时出栈', detail: '栈帧弹出，把结果交回上一层继续算' },
      { title: '空间代价', detail: '递归深度就是栈的最大深度，写输出题时按出栈顺序写' },
    ],
  },
  '串的模式匹配 BF 算法': {
    type: 'steps', title: '朴素匹配为什么是 O(n*m)',
    steps: [
      { title: '对齐比较', detail: '主串第 i 位与模式串第 1 位对齐，逐位比' },
      { title: '失配就回退', detail: 'i 回到 i 加 1，模式串从头再来' },
      { title: '最坏情况', detail: '每趟都在最后一位失配，共比较 n 乘 m 次' },
      { title: 'KMP 改的就是这一步', detail: '失配时主串指针不回退，模式串按 next 数组滑' },
    ],
  },
  'KMP 与 next 数组': {
    type: 'steps', title: '手算 next 数组的三步',
    steps: [
      { title: '先把 next 第 1 位置成 0', detail: '有的教材从 0 开始，有的从 1 开始，答题按教材口径' },
      { title: '看前缀后缀最长公共长度', detail: '对每个位置，找它前面那段的真前缀与真后缀最长的相同长度' },
      { title: '整体移位', detail: '教材用 0 起就整体加 1，得到失配时模式串该滑到的位置' },
      { title: '为什么更快', detail: '失配时主串指针不回退，所以是 O(n+m)' },
    ],
  },
  '树、森林与二叉树的转换': {
    type: 'flow', title: '树转二叉树：左孩子右兄弟', direction: 'TD',
    nodes: [
      { id: 'a', label: '每个结点保留第一个孩子作左孩子' },
      { id: 'b', label: '其余孩子依次挂成右兄弟链' },
      { id: 'c', label: '森林就把各棵树的根当兄弟连起来' },
      { id: 'd', label: '逆推：右链拆兄弟，左孩子还原孩子' },
    ],
    edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' }],
  },
  '线索二叉树': {
    type: 'steps', title: '线索化只做一件事：填空指针',
    steps: [
      { title: '先数空指针', detail: 'n 个结点的二叉树有 n 加 1 个空指针域' },
      { title: '左空指向前驱', detail: '按中序遍历，把空的左指针指向遍历中的前一个结点' },
      { title: '右空指向后继', detail: '空的右指针指向后一个结点，并打上标记区分孩子与线索' },
      { title: '好处', detail: '不用栈也能中序走完全树，找前驱后继是 O(1)' },
    ],
  },
  '二叉排序树': {
    type: 'steps', title: '插入、删除、效率',
    steps: [
      { title: '插入一路比到底', detail: '比当前结点小往左，大往右，落到空位就挂上' },
      { title: '中序必有序', detail: '中序遍历一定是从小到大，这是判据' },
      { title: '删有两个孩子', detail: '用中序前驱或后继顶替，再删那个顶替者' },
      { title: '效率看树形', detail: '越平衡越快；退化成单支链时查找变 O(n)' },
    ],
  },
  '平衡二叉树 AVL': {
    type: 'compare', title: '四种失衡，四种旋转',
    columns: ['失衡类型', '怎么转'],
    rows: [
      { label: 'LL：左边高，插在左子树的左边', cells: ['LL', '对最小失衡子树右单旋'] },
      { label: 'RR：右边高，插在右子树的右边', cells: ['RR', '左单旋'] },
      { label: 'LR：左子树高，但插在它的右边', cells: ['LR', '先对左子树左旋，再整体右旋'] },
      { label: 'RL：右子树高，但插在它的左边', cells: ['RL', '先对右子树右旋，再整体左旋'] },
    ],
  },
  '拓扑排序': {
    type: 'steps', title: 'AOV 网求拓扑序列',
    steps: [
      { title: '算入度', detail: '统计每个顶点的入度' },
      { title: '入度为 0 的入队', detail: '这些课没有先修要求，可以先修' },
      { title: '出队并减入度', detail: '输出的同时把它的出边删掉，邻居入度减 1，减到 0 就入队' },
      { title: '判环', detail: '若输出的顶点数少于 n，说明有环，不存在拓扑序列' },
    ],
  },
  '关键路径': {
    type: 'steps', title: 'AOE 网四步求关键活动',
    steps: [
      { title: '正推最早开始', detail: '按拓扑序求每个事件的最早发生时间 ve' },
      { title: '反推最迟开始', detail: '按逆拓扑序求 vl，终点 vl 等于 ve' },
      { title: '算时间余量', detail: '每个活动的最迟减最早，等于 0 就是关键活动' },
      { title: '关键路径', detail: '全由关键活动连成，长度就是整个工程的最短工期' },
    ],
  },
  'B 树与 B+ 树': {
    type: 'compare', title: 'B 树与 B+ 树的关键差别',
    columns: ['B 树', 'B+ 树'],
    rows: [
      { label: '关键字存哪', cells: ['每个结点都存关键字和记录', '只有叶结点存记录，内部结点只当索引'] },
      { label: '叶结点是否相连', cells: ['不相连', '按大小连成链表，支持范围查询'] },
      { label: '查找路径', cells: ['可能在内部结点就命中', '必须走到叶结点才算找到'] },
      { label: '为什么数据库选它', cells: ['较少用', '内部结点能放更多索引，树更矮，磁盘 IO 更少'] },
    ],
  },
  '分块查找': {
    type: 'steps', title: '索引表加分块，两步查',
    steps: [
      { title: '先分块并建索引', detail: '块内无序、块间有序，索引表存每块的最大关键字与起始地址' },
      { title: '先查索引表', detail: '用二分找到目标可能落在哪一块，这一步 O(log b)' },
      { title: '再块内顺序查', detail: '块内只能顺序比，平均 s 除以 2 次' },
      { title: '最优块长', detail: '块长取根号 n 时平均查找长度最小，约为根号 n 加 1' },
    ],
  },
  '冒泡排序与插入排序': {
    type: 'compare', title: '两种 O(n²) 的差别在哪',
    columns: ['冒泡排序', '直接插入排序'],
    rows: [
      { label: '怎么动', cells: ['相邻两两比，大的往后挤', '取一个元素，在前面已排好的序列里找位置插入'] },
      { label: '交换次数', cells: ['多，逆序对有几个就换几次', '少，移动比交换便宜'] },
      { label: '最好情况', cells: ['已有序，加个标志位后 O(n)', '已有序，每次只比一次，O(n)'] },
      { label: '稳定性', cells: ['稳定', '稳定'] },
    ],
  },
  '堆排序': {
    type: 'steps', title: '建堆加反复取顶',
    steps: [
      { title: '先建大根堆', detail: '从最后一个非叶结点往前逐个向下调整，整体是 O(n)' },
      { title: '取堆顶换到末尾', detail: '堆顶是最大值，与当前末尾交换，有序区扩大一位' },
      { title: '再向下调整', detail: '新的堆顶继续下沉，恢复大根堆，每次 O(log n)' },
      { title: '复杂度', detail: '总计 O(n log n)，原地排序，不稳定' },
    ],
  },
  '归并排序': {
    type: 'steps', title: '先分到只剩一个，再两两合并',
    steps: [
      { title: '分', detail: '从中间切开，递归处理左右两半，切到长度 1 就返回' },
      { title: '合', detail: '两个有序表各设一个指针，谁小取谁，取完即有序' },
      { title: '层数', detail: '一共 log2 n 层，每层合并总共比较 n 次，所以 O(n log n)' },
      { title: '代价', detail: '需要 O(n) 辅助空间，是稳定的排序' },
    ],
  },
  '希尔排序与基数排序': {
    type: 'compare', title: '两种非比较思路',
    columns: ['希尔排序', '基数排序'],
    rows: [
      { label: '核心想法', cells: ['按增量分组做插入排序，增量逐步缩到 1', '按个位十位百位依次分配收集'] },
      { label: '复杂度', cells: ['与增量序列有关，约 O(n 的 1.3 次方)', 'O(d(n+r))，d 是位数'] },
      { label: '稳定性', cells: ['不稳定', '稳定'] },
      { label: '适用', cells: ['中等规模、内存受限', '关键字位数少、取值范围小'] },
    ],
  },
  '排序算法的选择': {
    type: 'compare', title: '按场景挑，别背表',
    columns: ['场景', '选谁'],
    rows: [
      { label: '基本有序', cells: ['基本有序', '直接插入或冒泡，接近 O(n)'] },
      { label: 'n 很大且要求稳定', cells: ['n 大且要稳定', '归并排序'] },
      { label: 'n 很大、内存紧', cells: ['n 大内存紧', '堆排序，原地且最坏也是 O(n log n)'] },
      { label: '平均最快', cells: ['平均最快', '快速排序，但最坏 O(n²)，要随机选枢轴'] },
    ],
  },
};

// 按考点名取专属图（已 JSON.stringify 成 diagram 块的正文）；没有就返回 null
export function pointDiagram(title: string): string | null {
  const v = MAP[title];
  if (!v) return null;
  return '```diagram\n' + JSON.stringify(v) + '\n```';
}

export const POINT_DIAGRAM: string[] = Object.keys(MAP);
