# 知舍 AI · CrunchPass

**倒计时驱动的考前突击复习助手**：离考试只剩几天时，帮你算清楚学哪些、放弃哪些，再把分数拿到手。

> 不是"教你从头学会整本书"，而是在剩下有限的时间里，决定"先学什么、放弃什么"。

一套代码同时出 **网页版** 和 **Windows 桌面版**。用户自己填大模型 API Key（任何兼容 OpenAI 格式的接口都可以），也可以用不联网的**演示模式**。

## 功能

| 环节 | 做什么 | 实现要点 |
|---|---|---|
| 选课 / 建课 | 写课程名，或导入课件（PDF / Word / PowerPoint / Markdown / TXT），或导入**课程包**（课件文字 + 校本真题） | 文件只在本机解析；中文 PDF 用 pdf.js + CMap |
| 考点图谱 | AI 梳理 12～36 个考点：章节、占分权重、难度、学习耗时、**前置依赖** | 清单 / 思维导图 / 前置依赖图三种视图，可手动调星级、增删考点 |
| 10 题诊断 | 优先考"枢纽考点"（被依赖最多）和高分值考点，难度 3:5:2 | 有校本真题时优先用真题 |
| 掌握度 | **简化 IRT**：答对难题涨得多、答错简单题跌得多；只显示掌握度，**不预测分数** | `src/lib/engine.ts` `applyResults` |
| 复习计划 | **带预算的取舍**：每天只排 80% 时间；按「占分 × 可提升掌握度 ÷ 耗时」贪心选；前置先学；第 1/3/7 天回访；放不下的进**放弃清单** | 确定性算法，不让大模型排计划；`buildPlan` |
| 放弃清单 | 每项写明"占卷面 x%、要花 y% 时间"；可「强行加入计划」，先模拟会挤掉谁、覆盖分值掉多少 | `simulateForce` |
| 引导学习 | 按计划自动带到下一个考点（前置没过关就先学前置）；讲义 + 图解 + 例题 + 易错点 + 速记，学完 3 道过关题 | |
| AI 图解 | **受控模板**：模型只输出 JSON 参数，前端转成图，渲染不会崩；9 种模板（分步、树/图、对比、状态机、曲线、层级、时间轴、流程/决策、时序） | `src/lib/diagram.ts` |
| 模拟卷 | 可配题型和分值；**答案自校验**：独立盲解 + 选项真值互斥，不通过的重出一次，仍不通过标"答案存疑"；交卷自动批改并点评 | 主观题按要点打分 |
| 错题本 | 自动收集；重练连续两次做对就移出；任何题都可以"报错" | 存疑题不计入掌握度 |
| 答疑 | 基于课程资料回答并标注出处 | 本地 BM25 检索（中文二元切分），不需要向量模型 |

## 快速开始

```bash
npm install
npm run dev          # 开发模式，浏览器打开 http://localhost:5173
```

首次打开默认是**演示模式**（内置《数据结构》示例，不联网）。到「设置」里选择服务商、填 API Key，点「测试连接并保存」即可切换到真实模型。

## 发行

### Windows 安装包
在 Windows 上：
```bash
npm install
npm run dist:win     # 产物：release/ZhisheAI-Setup-<版本>.exe
```
或者把代码推到 GitHub，打一个 `v*` 标签，`.github/workflows/release.yml` 会自动在 Windows 上构建安装包并挂到 Release。

桌面版的大模型请求由 Electron 主进程发出（没有浏览器跨域限制），API Key 用系统加密（safeStorage）保存。

### 网页版
```bash
npm run build
PORT=8080 node server/server.mjs
```
`server/server.mjs` 托管静态文件，并提供 `/api/llm` 转发，解决浏览器跨域问题。它**只转发到白名单里的模型服务商**，不保存也不记录 Key；自定义接口用 `ALLOWED_HOSTS=域名1,域名2` 添加。

## 课程包（接入课堂平台等外部数据）

App 本身**不包含任何第三方平台的协议代码**，只认一个公开的 JSON 格式。外部工具（例如从课堂平台导出本人课表、课件文字和随堂小测）按这个格式导出即可，见 [docs/course-pack.md](docs/course-pack.md)。

## 课表服务（一键读本人课表，可选）

不想手动粘课表，可以自己搭一个只读的课表服务：

```bash
ROSTER_TOKEN='自己定一个随机串' PORT=8791 node server/roster-service.mjs
```

然后在应用「设置 → 课表服务」里填地址与口令，新建课程页就会出现「读取我的课表」。
接口契约、nginx 反代、从已有采集结果生成数据文件的做法见 [docs/roster-service.md](docs/roster-service.md)。

## 实验
```bash
npm run experiment   # 排期算法仿真对比，结果写入 docs/实验一_排期仿真结果.md
```

## 目录

```
src/lib/engine.ts     判分、简化 IRT 掌握度、取舍排期、放弃清单、组卷选点
src/lib/ai.ts         各环节提示词与输出校验（考点、出题、讲义、批改、图解、答案自校验）
src/lib/diagram.ts    受控图解模板 → Mermaid
src/lib/llm.ts        OpenAI 兼容接口调用（桌面主进程 / 服务器转发 / 直连）
src/lib/retrieval.ts  BM25 检索
src/lib/pack.ts       课程包导入
src/lib/mock.ts       演示模式数据
electron/             桌面壳
server/               网页版服务器
scripts/experiment.ts 排期仿真实验
```

## 许可与致谢

Apache License 2.0，见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。

产品设计参考了香港大学数据智能实验室（HKUDS）的开源项目 [DeepTutor](https://github.com/HKUDS/DeepTutor)（Apache-2.0）。**本项目为独立实现，未包含 DeepTutor 源码。**

AI 生成的讲解和题目可能有错误，重要结论请以教材和老师讲授为准。
