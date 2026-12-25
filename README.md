<div align="center">

<img src="build/icon.png" width="96" alt="知舍 AI 图标" />

# 知舍 AI · CrunchPass

**倒计时驱动的考前突击复习助手**

离考试只剩几天时，帮你算清楚学哪些、放弃哪些，再把分数拿到手。

`v0.2.10` · 网页版 + Windows 桌面版 · Apache-2.0

</div>

---

> 不是"教你从头学会整本书"，而是在剩下有限的时间里，决定"先学什么、放弃什么"。

## 目录

- [为什么做它](#为什么做它)
- [核心特性](#核心特性)
- [界面预览](#界面预览)
- [五步走完一门课](#五步走完一门课)
- [快速开始](#快速开始)
- [接入大模型](#接入大模型)
  - [获取 DeepSeek API Key（图文）](#获取-deepseek-api-key图文)
- [导入你的课程资料](#导入你的课程资料)
- [课表服务（可选）](#课表服务一键读本人课表可选)
- [部署](#部署)
- [数据与隐私](#数据与隐私)
- [算法说明](#算法说明)
- [项目结构](#项目结构)
- [开发与发布](#开发与发布)
- [常见问题](#常见问题)
- [已知限制](#已知限制)
- [许可与致谢](#许可与致谢)

## 为什么做它

期末前几天，大多数同学的问题不是"不会学"，而是**时间不够**：课件几百页，能用的只有几个晚上。从第一章往后啃，常常啃到一半就考试了，后面占分大的章节一眼没看。

知舍 AI 把这件事当成一个**带预算的取舍问题**来解：

1. 先把课程拆成考点，估出每个考点的**占分、难度、学会要花多少分钟、依赖哪些前置考点**；
2. 用 10 道诊断题测出你现在哪里会、哪里不会；
3. 按"占分 × 还能提升多少 ÷ 要花的时间"排出每天的复习计划，**明确告诉你哪些考点这次放弃**，以及放弃它们损失多少分。

排计划这一步用的是**确定性算法**，不交给大模型拍脑袋；大模型只负责它擅长的事：梳理考点、讲解、出题、批改、答疑。

## 核心特性

| 环节 | 做什么 | 实现要点 |
|---|---|---|
| 选课 / 建课 | 按「学院 → 专业 → 课程」选课：**内置 823 门课、15,093 个考点**，带 ✓ 的课不用调用模型、不填 Key 就能秒建；也可以写课程名，或导入课件（PDF / Word / PowerPoint / Markdown / TXT）、**课程包**（课件文字 + 校本真题） | 考点库 `src/data/syllabus.json` 懒加载；文件只在本机解析；中文 PDF 用 pdf.js + CMap |
| 读课表 | 把教务系统里的课表整段粘进来自动识别；或接自己部署的只读课表服务，一键读本人课表 | `src/lib/timetable.ts`、`src/lib/roster.ts` |
| 考点图谱 | 内置课直接用考点库；其它课由 AI 梳理 12～36 个考点：章节、占分权重、难度、学习耗时、**前置依赖** | 清单 / 思维导图 / 前置依赖图三种视图；可调星级、增删考点 |
| 考点表 CSV | 把考点图谱导出成 CSV，用 Excel 人工校对章节、占分、学习分钟和前置依赖，再导回来 | 导回时同名考点的掌握度会保留；`src/lib/pointsCsv.ts` |
| 10 题诊断 | 优先考"枢纽考点"（被依赖最多）和高分值考点，难度 3:5:2 | 有校本真题时优先用真题 |
| 掌握度 | **贝叶斯后验更新**（考虑猜对率和随难度变化的失误率）：答对难题涨得多、答错简单题跌得多；只显示掌握度，**不预测分数** | `src/lib/engine.ts` `bktPosterior` / `applyResults` |
| 复习计划 | **带预算的取舍**：每天只排 80% 时间；按「占分 × 可提升掌握度 ÷ 耗时」贪心选；前置先学；第 1/3/7 天回访；放不下的进**放弃清单**；做完的任务自动打勾 | 确定性算法；`buildPlan` |
| 目标档位 | 「稳过保底」（目标掌握度 75%）或「高分冲刺」（88%） | 可随时切换后重算计划 |
| 放弃清单 | 每项写明"占卷面 x%、要花 y% 时间"；可「强行加入计划」，先模拟会挤掉谁、覆盖分值掉多少 | `simulateForce` |
| 引导学习 | 按计划自动带到下一个考点（前置没过关就先学前置）；讲义 + 图解 + 例题 + 易错点 + 速记，学完 3 道过关题 | |
| AI 图解 | **受控模板**：模型只输出 JSON 参数，前端转成图，渲染不会崩；9 种模板（分步、树/图、对比、状态机、曲线、层级、时间轴、流程/决策、时序）；可下载 PNG / SVG | `src/lib/diagram.ts`、`src/lib/png.ts`；Mermaid 渲染失败可一键让 AI 修复 |
| 模拟卷 | 可配题型和分值，带「完整期末卷」和「考前 15 分钟速刷」两个预设；**答案自校验**：独立盲解 + 选项真值互斥，不通过的重出一次，仍不通过标"答案存疑"；交卷自动批改并点评 | 主观题按要点打分 |
| 错题本 | 自动收集；重练连续两次做对就移出；任何题都可以"报错" | 被报错的题不计入掌握度 |
| 问 AI | 任何页面右下角都能打开；自动带上你正在学的考点和选中的文字；回答基于课程资料并标注出处 | 本地 BM25 检索（中文二元切分），不需要向量模型 |
| 新手引导 | 首次打开有 3 页引导；每页第一次进入有一句说明；课程页顶部总提示"下一步做什么" | 「使用说明」页可以重看引导 |
| 课程备份 | 整门课导出成 `.json`，换电脑或分享给同学后「导入课程备份」 | |
| 作答日志 | 每次作答都留记录，可在「资料与设置」导出 CSV 做分析 | `src/lib/logCsv.ts`（含公式注入防护） |
| 演示模式 | 内置《数据结构》示例课程，不需要 API Key、不联网，就能把全流程走一遍 | `src/lib/mock.ts`、`src/lib/demoCourse.ts` |

## 界面预览

> 截图待补。建议放在 `docs/screenshots/` 下，并在这里引用：
>
> - 首页（课程列表 + 「体验示例课程」）
> - 考点图谱（思维导图视图）
> - 复习计划与放弃清单
> - 引导学习页（讲义 + 图解）
> - 模拟卷批改结果

## 五步走完一门课

课程页顶部的标签按顺序编了号，跟着走即可：

1. **考点**：看考点图谱（内置考点库或 AI 梳理），不准的地方调星级、删改，或导出 CSV 精修。
2. **诊断**：做 10 道诊断题（3～5 分钟），测出薄弱点。
3. **计划**：选目标档位，生成每天的复习计划和放弃清单。
4. **学习**：按计划逐个考点学，学完做 3 道过关题。
5. **模拟卷**：考前做一套完整的模拟卷，自动批改。

另外还有「总览」「图解」「错题本」「资料与设置」四个随时可用的页面。

## 快速开始

**环境要求**：Node.js 22（与 CI 一致）及 npm。

```bash
git clone https://github.com/ayuanjc/crunchpass.git
cd crunchpass
npm install
npm run dev          # 开发模式，浏览器打开 http://localhost:5173
```

首次打开点「**体验示例课程**」，不需要 API Key 就能把五步流程走一遍。想用自己的课程时，再到「设置」里接上大模型。

## 接入大模型

到「设置」里选择服务商、填 API Key，点「测试连接并保存」。任何兼容 OpenAI 格式的接口都可以用，内置了以下预设：

### 获取 DeepSeek API Key（图文）

不接大模型也能先用演示模式：首页点「体验示例课程」，五步流程全部可点。要复习自己的课程时，按下面 5 步拿一个 Key（DeepSeek 按量计费，几块钱能用很久）：

1. 打开 DeepSeek 官网，点首页的「**API 开放平台**」进入开放平台（不是点「开始对话」）。

   ![打开 DeepSeek API 开放平台](docs/images/deepseek-api-1.jpg)

2. 登录后，在左侧菜单点「**API keys**」；首次使用先在「**充值**」充几块钱。

   ![选择 API keys](docs/images/deepseek-api-2.jpg)

3. 点右上角「**创建 API key**」，起个名字（随便写）并确认创建。

   ![创建 API key](docs/images/deepseek-api-3.jpg)

4. 创建成功后，在弹窗里点「**复制**」，把 `sk-` 开头的 Key 复制下来。**这个弹窗只显示一次**，关掉就看不到了，丢了只能重新创建。

   ![复制 API key](docs/images/deepseek-api-4.jpg)

5. 回到知舍 AI：右上角「**设置**」→「**AI 模型**」→ 服务商选 **DeepSeek** → 把 Key 粘贴到「API Key」→ 点「**测试连接并保存**」，看到「连接成功，已保存」就配置好了。

> 安全提醒：API Key 相当于你的账户密码，不要发给别人，也不要贴进公开仓库或截图。桌面版用系统加密保存；网页版只保存在当前标签页的会话里，关掉页面或换浏览器需要重新填写。

| 服务商 | 默认模型 |
|---|---|
| DeepSeek | `deepseek-chat` |
| 通义千问（阿里云百炼） | `qwen-plus` |
| 智谱 GLM | `glm-4-flash` |
| Kimi（月之暗面） | `moonshot-v1-32k` |
| 硅基流动 SiliconFlow | `Qwen/Qwen2.5-72B-Instruct` |
| OpenAI | `gpt-4o-mini` |
| Ollama（本地模型） | `qwen2.5:7b`，无需 Key |
| 自定义（OpenAI 兼容） | 自己填 Base URL 和模型名 |
| 演示模式 | 无需 Key，内置示例数据 |

请求怎么发出去，App 会按下面的顺序自动选择：

1. **桌面版**：由 Electron 主进程发出，没有浏览器跨域限制；只允许 https，本机模型（`localhost`）可以用 http。
2. **网页版 + 自带服务器**：走 `server/server.mjs` 的 `/api/llm` 转发。
3. **纯静态网页 / 开发模式**：浏览器直连。部分服务商会被浏览器跨域拦截，这时请改用桌面版或自带服务器。

## 导入你的课程资料

### 课件文件

在「新建突击课程」或课程里的「资料与设置」导入 **PDF / Word（.docx）/ PowerPoint（.pptx）/ Markdown / TXT**。文件在本机解析，不上传。导入后课件文字进入本课程的检索库，讲解、出题、答疑都会参考并标注出处。

只有页面图片、没有文字的课件，需要先用 OCR 转成文字。

### 课程包（接入课堂平台等外部数据）

课程包是一个公开的 JSON 格式，可以一次性带上课程信息、课件文字、校本真题，甚至人工校对过的考点图谱（有它就跳过 AI 梳理）。App 本身**不包含任何第三方平台的协议代码**，外部工具按这个格式导出即可。

- 格式说明：[docs/course-pack.md](docs/course-pack.md)
- 示例文件：[docs/course-pack.example.json](docs/course-pack.example.json)

### 考点表 CSV

在课程的「资料与设置」里「导出考点表」，用 Excel 改完再导回来。表头如下（导入时也接受 Tab 分隔，占分写 `12` 或 `12%` 都行）：

```
章节,考点,说明,重要度(1-3),难度(1-3),占分%,学习分钟,前置考点(用、分隔)
```

- 模板：[docs/考点表模板-数据结构.csv](docs/考点表模板-数据结构.csv)
- 导回时同名考点的掌握度会保留，复习计划需要重新生成。

## 课表服务（一键读本人课表，可选）

不想手动粘课表，可以自己搭一个只读的课表服务：

```bash
ROSTER_TOKEN='自己定一个随机串' PORT=8791 node server/roster-service.mjs
```

然后在应用「设置 → 课表服务」里填地址与口令，新建课程页就会出现「读取我的课表」。
接口契约、nginx 反代、从已有采集结果生成数据文件的做法见 [docs/roster-service.md](docs/roster-service.md)。

## 共享资料与笔记（可选）

v0.2.3 起，除了本机使用，还可以把资料共享给同学、把笔记接进自己的工具链。**全部默认关闭**，不打开不会有任何额外请求。

| 能力 | 入口 | 你需要准备 |
| --- | --- | --- |
| 共享资料 | 设置 → 共享资料；课程 → 资料与设置 → 共享资料 | 一个自建服务：`node server/share-service.mjs`，见 [docs/share-service.md](docs/share-service.md) |
| 笔记与批注 | 学习页选中讲义文字 → 加批注；高亮会跟着讲义显示 | 无 |
| 导出 / 导回 Obsidian | 资料与设置 → 笔记与导出 | 无（多文件导出需 Chromium 系浏览器） |
| 个人 Agent | 设置 → 个人 Agent（WorkBuddy、DSH 或任意 HTTP 服务） | 一个按协议回话的端点，见 [docs/agent-bridge.md](docs/agent-bridge.md) |
| ReMe 记忆 | 设置 → ReMe 记忆 | 两个接口的适配器，见 [docs/reme.md](docs/reme.md) |
| 视频讲解 | 设置 → 视频与笔记（接口已留，尚无内容） | 一个 `/api/videos` 端点，见 [docs/video-provider.md](docs/video-provider.md) |

两份说明书：

- [docs/使用说明-普通用户.md](docs/使用说明-普通用户.md)：点哪里、填什么、怎么反悔。
- [docs/使用说明-专业用户.md](docs/使用说明-专业用户.md)：协议、字段、部署、扩展点。

隐私边界：共享只上传资料原文与检索片段；笔记只在你自己点「写入 ReMe」时才离开本机；Agent 只收到你当前打开的讲义片段。

## 部署

### Windows 桌面版

在 Windows 上：

```bash
npm install
npm run dist:win     # 产物：release/ZhisheAI-Setup-<版本>.exe
```

或者推一个 `v*` 标签到 GitHub，由 CI 自动构建安装包并挂到 Release（见[开发与发布](#开发与发布)）。

桌面版的 API Key 用系统加密（Electron `safeStorage`）保存；窗口开启了 `contextIsolation` 和 `sandbox`，生产构建注入了 CSP。

### 网页版

```bash
npm run build
PORT=8080 node server/server.mjs     # 或 npm run serve（默认端口 8080）
```

`server/server.mjs` 托管 `dist/` 静态文件，并提供 `/api/llm` 转发，解决浏览器跨域问题。它**只转发 https 请求，且只转发到白名单里的模型服务商**，不保存也不记录 Key。

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `8080` | 监听端口 |
| `HOST` | `127.0.0.1` | 默认只监听本机；要对外提供服务请显式设为 `0.0.0.0` |
| `ALLOWED_HOSTS` | 空 | 追加允许转发的域名，逗号分隔，例如 `api.example.com,my-llm.internal` |
| `BODY_LIMIT` | `524288`（512 KB） | 单个请求体上限 |
| `MAX_INFLIGHT` | `16` | 同时转发的请求数上限 |
| `LLM_TIMEOUT_MS` | `180000` | 单次模型请求超时（毫秒） |

默认白名单包括 DeepSeek、阿里云百炼、智谱、Moonshot、硅基流动、OpenAI、OpenRouter、火山方舟、百度千帆、腾讯混元的官方接口域名。

## 数据与隐私

- 课程数据存在本机浏览器的 IndexedDB，设置存在 localStorage；桌面版的 API Key 用系统加密存储。免安装版把数据放在 exe 旁边的 `ZhisheAI-data` 文件夹（不可写时回落到系统默认目录）。
- 课件在本机解析，不会上传到任何服务器。发给大模型的只有生成讲解、出题、答疑所需的文字片段，发往你在「设置」里选的服务商。
- 自带的网页服务器只做转发，不保存、不记录 Key。
- 换电脑时，用「资料与设置」里的「导出课程备份」带走数据。

## 算法说明

- **掌握度**（`bktPosterior` / `applyResults`）：按贝叶斯后验更新，猜对率取 0.25，失误率随题目难度在 0.02～0.4 之间变化，再按作答次数衰减步长；标了「答案存疑」的题不参与更新；只显示掌握度，不把它换算成"预测分数"。`npm run selftest` 守着这套公式的关键数值。
- **复习排期**（`buildPlan`）：每天只排可用时间的 80%，留 20% 缓冲；按「占分 × 可提升掌握度 ÷ 耗时」贪心选考点，保证前置先学；在第 1/3/7 天安排回访，另含模拟卷和考前回顾；排不下的进放弃清单。
- **强行加入**（`simulateForce`）：先模拟加入后会挤掉哪些考点、覆盖分值变化多少，再让你决定。

### 仿真实验

仿真对比实验（本系统 vs 按章节顺序 vs 平均分配）可以一键复现：

```bash
npm run experiment   # 结果写入 docs/实验一_排期仿真结果.md
```

在时间最紧的"3 天 × 每天 2 小时"场景下，同样的学习时长，本系统的期望提分比按章节顺序学高 2%～18%；时间充裕时两者接近。这是基于内置示例数据的确定性仿真，不是真实用户实验，详见[实验报告](docs/实验一_排期仿真结果.md)。

## 项目结构

```
crunchpass/
├─ src/
│  ├─ main.tsx / App.tsx      入口与路由
│  ├─ styles.css
│  ├─ pages/
│  │  ├─ Home.tsx              课程列表、示例课程、导入课程备份
│  │  ├─ NewCourse.tsx         新建突击课程（学院→专业→课程、读课表、考试日期、每天可用时间、目标档位、资料）
│  │  ├─ Course.tsx            课程页框架与"下一步"提示
│  │  ├─ Settings.tsx          模型服务商与 Key、课表服务地址
│  │  ├─ Help.tsx              使用说明与常见问题
│  │  └─ tabs/                 总览、考点、诊断、计划、学习、模拟卷、图解、错题本、资料与设置
│  ├─ components/
│  │  ├─ QuizSession.tsx       逐题作答（诊断、过关题、错题重练共用）
│  │  ├─ QuestionView.tsx      单题展示
│  │  ├─ ChatDrawer.tsx        全局「问 AI」对话框
│  │  ├─ MindMap.tsx           自绘思维导图
│  │  ├─ Markdown.tsx          Markdown + KaTeX + Mermaid 渲染
│  │  ├─ Onboarding.tsx        新手引导
│  │  ├─ PageHint.tsx          每页首次进入的说明
│  │  ├─ Ring.tsx              环形进度
│  │  └─ ErrorBoundary.tsx
│  ├─ data/syllabus.json       内置考点库：823 门课 / 15,093 考点（脚本生成，不要手改）
│  └─ lib/
│     ├─ engine.ts             判分、贝叶斯掌握度、取舍排期、放弃清单、组卷选点、作答日志
│     ├─ ai.ts                 各环节提示词与输出校验（考点、出题、讲义、批改、图解、答案自校验）
│     ├─ grading.ts            客观题与主观题批改汇总
│     ├─ diagram.ts            受控图解模板 → Mermaid
│     ├─ llm.ts                OpenAI 兼容接口调用（桌面主进程 / 服务器转发 / 直连）与服务商预设
│     ├─ retrieval.ts          文本切块与 BM25 检索
│     ├─ materials.ts          PDF / Word / PowerPoint / Markdown / TXT 本地解析
│     ├─ catalog.ts            学院 / 专业 / 核心课目录（考点库的唯一源头）
│     ├─ syllabus.ts           考点库查询与转换
│     ├─ timetable.ts          课表文字解析
│     ├─ roster.ts             课表服务客户端
│     ├─ logCsv.ts             作答日志导出
│     ├─ png.ts                图解与思维导图导出 PNG
│     ├─ pack.ts               课程包导入
│     ├─ pointsCsv.ts          考点表 CSV 导入导出
│     ├─ store.ts              本地持久化（IndexedDB / localStorage / 系统加密）
│     ├─ mock.ts               演示模式数据
│     ├─ demoCourse.ts         内置示例课程
│     ├─ ui.ts                 界面级全局状态
│     ├─ types.ts              数据模型
│     └─ util.ts
├─ electron/
│  ├─ main.cjs                桌面壳：窗口、模型请求转发、Key 加密存储
│  └─ preload.cjs             向页面暴露受限的桌面接口
├─ server/
│  ├─ server.mjs              网页版服务器：静态托管 + /api/llm 白名单转发
│  └─ roster-service.mjs      可选的只读课表服务（零依赖单文件）
├─ scripts/
│  ├─ selftest.ts             算法自检（掌握度数值、考点与题库完整性）
│  ├─ experiment.ts           排期仿真实验
│  ├─ extract-catalog.mjs     从 catalog.ts 抽出 data/catalog.json
│  ├─ make-briefs.mjs         生成考点标注任务书
│  ├─ merge-syllabus.mjs      校验并合并 data/gen/*.json → src/data/syllabus.json
│  ├─ fix-names.mjs / coverage-check.mjs   课名修正与覆盖率核对
│  └─ afterPack.cjs           打包后给 Windows exe 写入图标和版本信息
├─ data/                      考点库管线的中间产物（catalog.json、任务书、标注结果）
├─ docs/                      课程包格式与示例、课表服务契约、考点表模板、实验报告
├─ build/                     应用图标
└─ .github/workflows/release.yml
```

## 开发与发布

| 命令 | 作用 |
|---|---|
| `npm run dev` | 开发模式（Vite），浏览器直连模型接口 |
| `npm run build` | 类型检查（`tsc --noEmit`）+ 生产构建到 `dist/` |
| `npm run preview` | 预览生产构建 |
| `npm run serve` | 用自带服务器托管 `dist/` |
| `npm run electron` | 构建后用 Electron 打开桌面版 |
| `npm run dist:win` | 打 Windows 安装包（NSIS，x64），产物 `release/ZhisheAI-Setup-<版本>.exe` |
| `npm run dist:linux` | 打 Linux AppImage |
| `npm run dist:win:linux` | 在 Linux 上交叉打 Windows 包（图标和版本信息由 `afterPack.cjs` 写入） |
| `npm run selftest` | 算法自检；改掌握度公式或题库后必须跑 |
| `npm run experiment` | 运行排期仿真实验 |
| `npm run catalog` | 从 `src/lib/catalog.ts` 重新生成 `data/catalog.json` |
| `npm run merge` / `npm run merge:check` | 重算内置考点库 / 只校验不写盘 |

改完代码建议依次跑：`npx tsc --noEmit` → `npm run selftest` → `npm run build`。

**两个容易踩的坑**：运行时依赖都放在 `devDependencies`（Vite 会全部打进 `dist/`），所以不要用 `npm ci --omit=dev`；`package.json` 里 `build.productName` 决定桌面版数据目录名，改它会让用户读不到原来的课程和 Key。

**技术栈**：React 19、TypeScript、Vite、Electron；Mermaid（图解）、KaTeX（公式）、pdf.js 与 mammoth（课件解析）、marked + DOMPurify（Markdown 安全渲染）、idb-keyval（本地存储）。

**发布流程**：推一个 `v*` 标签（例如 `v0.2.0`）会触发 `.github/workflows/release.yml`：

- `windows` 任务在 Windows 上构建 `ZhisheAI-Setup-<版本>.exe`，上传为构建产物，并挂到对应的 GitHub Release；
- `web` 任务构建网页版，打包成 `zhishe-ai-web.tar.gz`（含 `dist/`、`server/`、`package.json`）上传为构建产物。

也可以在 Actions 页面手动运行（`workflow_dispatch`），这时只产出构建产物，不发 Release。

## 常见问题

**考点不准怎么办？**
「考点」页可以调星级、删改考点；大改的话到「资料与设置」导出考点表，用 Excel 改完再导回来。

**为什么让我放弃一些考点？**
时间不够全学完时，按占分和学会要花的时间取舍。放弃清单写明了每项占分和耗时；坚持要学就点「强行加入计划」，它会先告诉你会挤掉什么。

**计划没按时完成怎么办？**
到「计划」页点「重算剩余计划」，会按你现在的掌握度重新排后面的天数。

**题目答案好像错了？**
点题目下面的「报错」。被报错的题不计入掌握度，也不会进错题本。

**网页版提示网络请求失败？**
多半是浏览器直连被服务商的跨域策略拦截。改用桌面版，或用自带服务器（`npm run serve`）部署。

**数据存在哪？换电脑怎么办？**
都只存在本机。在「资料与设置」导出课程备份（.json），到另一台电脑「导入课程备份」即可。

**Windows 提示"已保护你的电脑"？**
安装包目前没有数字签名。点「更多信息」→「仍要运行」即可。

## 已知限制

- AI 生成的讲解和题目可能有错误，重要结论请以教材和老师讲授为准。
- 只有图片、没有文字层的课件需要先 OCR。
- Windows 安装包未做代码签名。
- 排期实验是基于示例数据的确定性仿真，还没有和"让大模型直接排计划"做对比，也没有真实用户数据。
- 内置考点库的章节名按公开教学大纲整理，没有对齐具体学校的教材和培养方案；考点的占分是相对权重，不是真实卷面分值。
- 掌握度模型没有遗忘曲线，题目难度来自人工标注、尚未用作答数据校准。

## 许可与致谢

Apache License 2.0，见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。

产品设计参考了香港大学数据智能实验室（HKUDS）的开源项目 [DeepTutor](https://github.com/HKUDS/DeepTutor)（Apache-2.0）。**本项目为独立实现，未包含 DeepTutor 源码。**
