# ReMe 记忆接入（reme）

ReMe 是一个长期记忆服务：你往里写事实，它做检索。知舍 AI 接它之后，复习就不再是「每次从零开始」。

## 1. 接上以后会怎样

| 时机 | 行为 | 失败时 |
| --- | --- | --- |
| 保存批注（开启自动写入） | 把批注正文连同课程名写进记忆 | 忽略错误，批注照常保存 |
| 提问前 | 用问题检索记忆，把命中结果拼成上下文 | 返回空数组，照常回答 |
| 资料与设置 → 把笔记写入 ReMe | 批量写最近 50 条笔记 | 提示失败原因 |

设计前提：**记忆是增强，不是依赖**。ReMe 挂掉不能影响任何主流程。

## 2. 两个接口

知舍 AI 只认这两个 HTTP 端点，其余都是你自己的事。

### 2.1 检索

```
POST {remeUrl}/search
Content-Type: application/json
Authorization: Bearer <remeToken>      # 可选

{ "query": "二叉树 遍历", "limit": 5, "course": "数据结构" }

200
{ "items": [
  { "id": "m1", "text": "先序第一个一定是根，中序找根分左右", "score": 0.82,
    "at": 1765000000000, "source": "crunchpass:note" }
] }
```

| 字段 | 必有 | 说明 |
| --- | --- | --- |
| query | 是 | 检索词，可能是整段问题 |
| limit | 是 | 只要前 N 条，客户端默认 5 |
| course | 否 | 只检索某门课的记忆 |
| items[].text | 是 | 命中的内容，客户端会截断到 400 字 |
| items[].score | 否 | 相关度，不给就按返回顺序 |
| items[].source | 否 | 来源标记，便于排查 |

### 2.2 写入

```
POST {remeUrl}/remember
Content-Type: application/json

{
  "text": "数据结构 · 「在中序里找到根，左边是左子树」老师强调这里最容易写反",
  "source": "crunchpass:note",
  "tags": ["复习笔记", "数据结构"],
  "course": "数据结构"
}

200 { "id": "m2" }
```

`text` 客户端已截断到 8000 字（实际发的是 1000 字以内的摘要）。

## 3. 把 MCP 版 ReMe 包成 HTTP

如果你手上的 ReMe 是 MCP 工具（`reme_search` / `reme_remember`），用 30 行适配器转一下：

```js
// reme-adapter.mjs
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);

async function mcp(tool, args) {
  // 换成你实际的 MCP 调用方式：stdio / SSE / HTTP JSON-RPC 都行
  const { stdout } = await run("reme", ["call", tool, JSON.stringify(args)]);
  return JSON.parse(stdout);
}

createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    const body = JSON.parse(raw || "{}");
    try {
      const out = req.url === "/search"
        ? await mcp("reme_search", { query: body.query, limit: body.limit || 5 })
        : await mcp("reme_remember", { content: body.text, tags: body.tags || [] });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify(req.url === "/search" ? { items: out.items || out } : { id: out.id || "" }));
    } catch (e) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: String(e) }));
    }
  });
}).listen(8795, "127.0.0.1", () => console.log("reme adapter on http://127.0.0.1:8795"));
```

```bash
node reme-adapter.mjs
# 设置 → ReMe 记忆 → 地址填 http://127.0.0.1:8795 → 点「测试 ReMe」
```

## 4. 检索结果怎么用

`memosToContext(items)` 拼成：

```
[1] 先序第一个一定是根，中序找根分左右
[2] 满二叉树第 i 层最多 2^(i-1) 个结点
```

最多 5 条、每条 400 字。这段文本会作为「参考资料」放进 prompt，位置在用户问题之前。

## 5. 典型用法

**考前回顾**：一周前记过「KMP 的 next 数组我总是算错」，今天再问 KMP，记忆里那条会先出现，AI 就会先讲这一块。
**跨课程关联**：「离散数学的等价关系」和「数据结构里的并查集」挂了同一个标签，检索时可能一起出现。
**个人化错题本**：把错题原因写成笔记并自动写入，比只存题目更有用。

## 6. 隐私

- 记忆里存的是**你自己写的笔记**和问答摘要，不含 API Key、不含原始课件全文。
- 只发给你自己配置的 `remeUrl`。
- 想彻底停用：设置里取消「启用 ReMe 记忆」，之后不会再发任何请求。

## 7. 调试

```bash
curl -s -X POST http://127.0.0.1:8795/remember \
  -H "Content-Type: application/json" \
  -d "{\"text\":\"测试一条记忆\",\"source\":\"debug\"}"

curl -s -X POST http://127.0.0.1:8795/search \
  -H "Content-Type: application/json" \
  -d "{\"query\":\"测试\",\"limit\":3}"
```

| 现象 | 原因 |
| --- | --- |
| 「ReMe 适配器上没有这个接口」 | 地址多了路径（应填根地址 `http://host:8795`） |
| 「ReMe 没有响应（超时）」 | 适配器里 MCP 调用卡住，默认 15 秒超时 |
| 检索总为空 | 适配器返回的结构不是 `{items:[...]}` |
| 中文乱码 | 响应头没带 `charset=utf-8` |