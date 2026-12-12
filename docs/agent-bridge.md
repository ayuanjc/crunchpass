# 个人 Agent 接入协议（agent-bridge）

知舍 AI 不绑定任何一家 Agent。它只规定一件事：**POST 一个 JSON，拿回一段文字或几条批注**。
所以 WorkBuddy、DSH、LangChain、Dify、你自己的脚本，接入方式都一样——把端点填进设置即可。

## 1. 一次调用的全貌

```
知舍 AI                          你的 Agent
   |                                 |
   |-- POST {agentUrl} ------------->|
   |   Content-Type: application/json|
   |   Authorization: Bearer <token> |   （可选）
   |                                 |
   |<-- {"ok":true,"notes":[...]} ---|
```

没有握手、没有会话、没有流式。一次请求一次响应，超时 60 秒。

## 2. 请求字段

```json
{
  "v": 1,
  "task": "annotate",
  "course": { "name": "数据结构", "examDate": "2026-12-16" },
  "point": {
    "id": "p_12",
    "chapter": "第5章 树和二叉树",
    "title": "二叉树的性质",
    "summary": "五个性质与推导"
  },
  "text": "## 一句话抓住它\n……",
  "params": { "count": "3" },
  "locale": "zh-CN"
}
```

| 字段 | 类型 | 必有 | 说明 |
| --- | --- | --- | --- |
| v | number | 是 | 协议版本，恒为 1。服务端应忽略不认识的字段 |
| task | string | 是 | ask / annotate / summarize / quiz |
| course | object | 是 | `name` 必有，`examDate` 可能缺 |
| point | object | 否 | 有考点上下文时给；`id/chapter/title/summary` |
| text | string | 否 | 待处理正文，**客户端已截断到 6000 字** |
| params | object | 否 | 字符串键值对，扩展用 |
| locale | string | 是 | 恒为 `zh-CN` |

### task 语义

| task | 什么时候发 | 期望返回 |
| --- | --- | --- |
| ask | 用户提问（未来接入统一问答时） | `text` |
| annotate | 点「让 Agent 读这段并批注」 | `notes[]` 为主，`text` 可选 |
| summarize | 需要摘要时 | `text` |
| quiz | 需要额外出题时 | `text` 或 `notes[]` |

## 3. 响应字段

```json
{
  "ok": true,
  "text": "可选的一段话，Markdown 也可以",
  "notes": [
    { "quote": "讲义里的原文片段", "body": "批注内容", "color": "blue" }
  ]
}
```

| 字段 | 说明 |
| --- | --- |
| ok | false 时客户端只显示 `error`，不写入任何笔记 |
| text | 纯文本回答；为空且 notes 也为空时提示「没有返回批注」 |
| notes[].quote | 会尝试在讲义里做高亮；找不到就只显示在笔记面板 |
| notes[].body | 批注正文，支持 Markdown |
| notes[].color | yellow / green / blue / pink，缺省 blue |
| error | ok=false 时的原因 |

**允许直接返回纯文本**（不是 JSON）。客户端会把整个响应体当作 `text`。这样一行 shell 脚本也能当 Agent：

```bash
#!/bin/sh
echo "这是一条来自 shell 的批注"
```

## 4. 最小可用服务（Node，30 行）

```js
// agent.mjs
import { createServer } from "node:http";

createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    const q = JSON.parse(raw || "{}");
    const title = (q.point && q.point.title) || (q.course && q.course.name) || "课程";
    const text = String(q.text || "");

    // ↓↓↓ 换成你的模型 / RAG / 工作流
    const notes = text.split("\n")
      .filter((l) => l.startsWith("## "))
      .slice(0, 3)
      .map((l) => ({ quote: l.slice(3), body: "这条来自 " + title + " 的小节。", color: "blue" }));
    // ↑↑↑

    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, notes }));
  });
}).listen(8790, "127.0.0.1", () => console.log("agent on http://127.0.0.1:8790/agent"));
```

```bash
node agent.mjs
# 设置里端点填 http://127.0.0.1:8790/agent，点「测试 Agent」
```

## 5. 接 WorkBuddy

WorkBuddy 这类工具通常有两种形态，任选一种：

**A. 它支持自定义 HTTP 工具 / Webhook**

把你的 Agent 逻辑挂到它的自定义动作上，或者让它暴露一个 HTTP 入口，然后把那个 URL 填进「Agent 端点」。

**B. 它只能本地调用（CLI 或 SDK）**

写一个 20 行的桥，把它的调用包成 HTTP：

```js
// workbuddy-bridge.mjs
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);

createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    const q = JSON.parse(raw || "{}");
    try {
      // 换成 WorkBuddy 实际的 CLI 调用：可能叫 run / chat / invoke
      const { stdout } = await run("workbuddy", ["run", "--json", JSON.stringify(q)]);
      const out = JSON.parse(stdout);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, text: out.text || "", notes: out.notes || [] }));
    } catch (e) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: String(e) }));
    }
  });
}).listen(8790, "127.0.0.1");
```

## 6. 接 DSH

DSH（DeepSeek Harness）本身有 CLI 和 MCP 两种用法，两种都能接：

**A. 用 CLI 包一层**

```js
// dsh-bridge.mjs
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);

createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    const q = JSON.parse(raw || "{}");
    const prompt = [
      "你是复习助教。下面是课程《" + (q.course && q.course.name) + "》的考点「" + (q.point && q.point.title) + "」的讲义。",
      "请挑 3 处最容易被忽略的细节，用 JSON 返回：{\"notes\":[{\"quote\":\"原文\",\"body\":\"为什么重要\"}]}",
      "讲义：",
      String(q.text || "").slice(0, 6000),
    ].join("\n");
    try {
      // 换成你机器上 dsh 的实际非交互命令
      const { stdout } = await run("dsh", ["run", "--json", prompt], { maxBuffer: 8 * 1024 * 1024 });
      const out = JSON.parse(stdout);
      const m = String(out.text || out.output || "").match(/\{[\s\S]*\}/);
      const parsed = m ? JSON.parse(m[0]) : { notes: [] };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, notes: parsed.notes || [], text: out.text }));
    } catch (e) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: String(e) }));
    }
  });
}).listen(8790, "127.0.0.1");
```

**B. 用 MCP 工具**

如果你的 DSH 侧已经把能力注册成 MCP 工具，照 `reme.md` 里那份适配器的写法，把工具调用换成你的即可。关键是：**把非 HTTP 能力包成一个 HTTP 端点**，协议本身不关心后面是什么。

## 7. 常见错误

| 现象 | 原因 |
| --- | --- |
| 「Agent 端点要以 http:// 或 https:// 开头」 | 填了 `127.0.0.1:8790`，要带协议 |
| 「Agent 返回 HTTP 404」 | 端点路径不对，或你的服务只接受 POST 到根路径 |
| 「Agent 没有响应（超时）」 | 处理超过 60 秒；先在服务端加缓存或异步 |
| 「Agent 回了话但没给批注」 | 返回的 JSON 里 notes 为空；检查字段名是否写成 `annotations` |
| 中文乱码 | 响应头要带 `charset=utf-8` |

## 8. 安全建议

- 端点默认监听 `127.0.0.1`，不要直接暴露公网。
- 需要跨机时加 `Authorization: Bearer` 并在服务端校验。
- Agent 会收到课程讲义片段（用户自己上传的资料），不要把它转发给不信任的第三方。
- 生产环境建议加请求日志与速率限制，协议本身不含重试，客户端失败即显示。