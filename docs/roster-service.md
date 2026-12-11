# 课表服务对接说明

知舍 AI 支持从**你自己搭的服务**一键拉取本人本学期课程，省掉手动粘贴课表。
服务端只暴露一个只读接口，不涉及雨课堂/教务的账号口令，产品本身不依赖任何第三方平台协议。

## 1. 接口契约

```
GET /api/roster?token=<口令>
Accept: application/json
```

返回（三种形态客户端都认）：

```json
{ "count": 12, "courses": [ { "name": "数据结构", "teacher": "张三" } ] }
```

- `courses`（或 `data`，或直接顶层数组）里每一项至少有 `name`（也接受 `course`/`courseName`/`title`），`teacher` 可选。
- 名字重复的会被客户端去重；空名字跳过。
- 口令不对返回 401/403，没有接口返回 404，超时按 15 秒算。
- 客户端拉到的只是课名，用来填课程名；不会上传到任何第三方。

## 2. 最快跑起来（静态 JSON）

```bash
# 服务器上
mkdir -p /opt/roster && cd /opt/roster
cat > roster.json <<'JSON'
{ "courses": [
  { "name": "数据结构与算法", "teacher": "李老师" },
  { "name": "离散数学" },
  { "name": "计算机组成与系统结构" }
] }
JSON
ROSTER_TOKEN='换成你自己的随机串' PORT=8791 node roster-service.mjs
```

`roster-service.mjs` 就在本仓库 `server/roster-service.mjs`。它只读文件、带口令校验、每 IP 每分钟 30 次限流。

## 3. 从真实课表生成 roster.json

已经有用 ykt-ops 采到的账号课程列表（`/v2/api/web/courses/list?identity=2` 的 `data.list[]`，实测单个账号 52 门课）时，把结果直接落成上面的 JSON 即可：

```bash
# 伪代码：把已有采集结果转成 roster.json
node -e "const l=require('/opt/ykt-scan/out/courses.json');console.log(JSON.stringify({courses:l.map(x=>({name:x.name}))}))" > roster.json
```

也可以让 ykt-ops 自己加一条路由：`GET /api/roster?token=...` 内部复用 `svcclient.courses(acct)`，把 `classroom_id`/`name` 映射成 `{name}` 返回，就与静态版完全等价。

## 4. 反向代理（可选，但建议）

```nginx
location /api/roster {
    proxy_pass http://127.0.0.1:8791;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
}
```

拿到 `https://your.host/api/roster` 之后，在客户端「设置 → 课表服务」里填 `https://your.host` 与口令即可。

## 5. 安全边界

- 服务只读文件，不接受写操作，也不持有任何第三方账号口令。
- 口令走 query，务必只在内网或 https 下使用；不想暴露就只绑 `127.0.0.1` 并走本机反代。
- 客户端只保存地址与口令在本地（桌面版进系统加密存储），随请求发给你自己的服务器。

## 6. 客户端行为

- 新建课程页「读取我的课表」→ 成功则列出课程 chips，打 ✓ 的是已内置考点的课，点一下即填。
- 失败给出中文原因（没填地址 / 连不上 / 口令不对 / 接口不存在 / 返回不是 JSON / 课表为空），并提示可以改用手动粘贴。
- 该功能完全可选，不填地址时其它功能不受影响。