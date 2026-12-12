# 共享资料服务（share-service）

一个约 310 行的 Node 脚本，零依赖，文件存储。给「同课程资料共享」用。自带 CORS、按 IP 限流、原子写。

## 1. 它做什么

- 按**课程指纹**（8 位十六进制）分目录存资料。
- 提供 4 个接口：健康检查、列表、取单条、发布。
- 只存资料名与文本片段，不存用户的笔记、成绩、答题记录。发布时的 `owner` 是用户自己填的对外昵称（默认「匿名同学」）。

## 2. 快速启动

```bash
mkdir -p ~/share && cd ~/share
cp /path/to/share-service.mjs .
PORT=8792 HOST=127.0.0.1 DATA_DIR=./data SHARE_TOKEN=mysecret node share-service.mjs
```

看到 `[share] listening on http://127.0.0.1:8792 data=...` 就成功。

```bash
curl -s http://127.0.0.1:8792/api/health
# {"ok":true,"service":"share"}
```

## 3. 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| PORT | 8792 | 监听端口 |
| HOST | 127.0.0.1 | 监听地址。**不要直接填 0.0.0.0 暴露公网**，用 nginx 反代 |
| DATA_DIR | ./data/share | 数据目录，自动创建 |
| SHARE_TOKEN | 空 | 写入口令。**HOST 不是 127.0.0.1 / ::1 时必须设置**，否则服务拒绝启动；设了之后 POST 必须带 `Authorization: Bearer <token>` |
| LIMIT_PER_MIN | 120 | 每 IP 每分钟请求上限（一次浏览列表 + 取 N 条 ≈ N+1 次请求，别设太小） |
| TRUST_PROXY | 空 | 填 `1` 时按 `X-Forwarded-For` / `X-Real-IP` 的第一个地址限流。**只有放在 nginx 后面才开**，否则客户端可以自己伪造这个头绕过限流 |
| CORS_ORIGIN | `*` | 允许的跨域来源。桌面版是 `file://` 打开、Origin 为字符串 `null`，保持 `*` 最省事；要收紧就填 `https://你的域名` |
| REQUEST_TIMEOUT_MS | 20000 | 单请求读取超时，防慢速逐字节上传长期占住连接 |

## 4. 接口

### 4.1 健康检查

```
GET /api/health
200 {"ok":true,"service":"share"}
```

### 4.2 列表

```
GET /api/share?key=1a2b3c4d
200 {"items":[{"id":"uuid","key":"1a2b3c4d","name":"第3章 树.pdf","owner":"匿名同学","chars":12034,"chunks":200,"createdAt":1765000000000}]}
400 key 不合法
```

按 `createdAt` 倒序。单个坏文件会被跳过，不会让整个列表 500。

### 4.3 取单条

```
GET /api/share/item?key=1a2b3c4d&id=UUID
200 {"id","key","createdAt","owner","material":{...},"chunks":[{"index","page","text"}]}
400 参数不合法  404 没有这条资料
```

### 4.4 发布

```
POST /api/share
Content-Type: application/json
Authorization: Bearer <SHARE_TOKEN>   # 仅在服务端设了 token 时需要

{
  "key": "1a2b3c4d",
  "owner": "匿名同学",
  "material": { "name": "第3章 树.pdf", "chars": 12034, "size": 812345 },
  "chunks": [ { "index": 0, "page": 1, "text": "……" } ]
}

200 {"id":"新 UUID","chars":1893,"chunks":200,"truncated":false}
400 key 不合法 / 资料名或内容为空
401 口令不对
413 资料太大（超过 2 MB，响应头带 Connection: close）
415 请求体不是 application/json
429 请求太频繁
```

服务端行为：

- `chunks` 超过 500 条截断；单段 `text` 超过 4000 字截断；响应里的 `truncated: true` 表示发生过截断。
- 记录 id 由服务端生成（UUID v4），客户端不能指定。
- `material.chars` 由服务端按落盘后的正文重算，不采信客户端传来的数字。
- 落盘路径 `DATA_DIR/<key>/<id>.json`，写入走「临时文件 + rename」：进程被杀不会留下半截 JSON 被当成合法记录。
- 取单条时会重新解析并校验 `id`/`key` 归属，坏记录返回 500 而不是把半截内容当成功。

### 4.5 跨域（CORS）

服务端对所有响应回 `Access-Control-Allow-Origin`，并单独处理 `OPTIONS` 预检（204 No Content）。

这一点是必须的：桌面版用 `file://` 加载页面，浏览器把 Origin 记作字符串 `null`；`POST` 带 `Content-Type: application/json` 和 `Authorization` 都会先发预检。没有预检响应时，整个共享功能在打包版里根本连不上。

自建时不用再配 nginx 的 CORS 头，服务自己会加；只有想收紧来源时才设 `CORS_ORIGIN`。

## 5. systemd

先把目录建好并交给运行用户，否则服务能起、但每次发布都是 500（`www-data` 写不进 root 属主的目录）：

```bash
sudo install -d -o www-data -g www-data -m 0750 /opt/crunchpass-share
sudo install -d -o www-data -g www-data -m 0750 /opt/crunchpass-share/data
sudo cp share-service.mjs /opt/crunchpass-share/
```

```ini
[Unit]
Description=CrunchPass share service
After=network.target

[Service]
WorkingDirectory=/opt/crunchpass-share
Environment=PORT=8792 HOST=127.0.0.1 DATA_DIR=/opt/crunchpass-share/data SHARE_TOKEN=改成你的口令
ExecStart=/usr/bin/node /opt/crunchpass-share/share-service.mjs
Restart=always
RestartSec=3
User=www-data

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now crunchpass-share
sudo journalctl -u crunchpass-share -f
```

## 6. nginx 反代

```nginx
location /share/ {
    proxy_pass http://127.0.0.1:8792/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    client_max_body_size 4m;
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
curl -s https://你的域名/share/api/health
```

注意末尾的斜杠：`proxy_pass http://127.0.0.1:8792/;` 会把 `/share/api/...` 变成 `/api/...`，与脚本的路由一致。

## 7. 鉴权与隐私

- **读不鉴权**：知道课程指纹就能看到该课程的全部共享资料。这是产品前提（同班同学互相看）。
- 想更私密：把服务放内网、或用 nginx basic auth 包一层。
- **注意课程指纹不是访问控制**：它是课程名的 FNV-1a 哈希，纯函数、可离线枚举，而全校课程名本身是公开信息 —— 知道课程名就等于能读对应目录（`数据结构`→`7480c18c`）。要真私密就得改成服务端发放的随机 shareId，或只在内网开放。
- **不上传**：笔记、答题记录、掌握度、错题本、API Key。客户端 `publishShared` 只发送资料名与文本片段。

## 8. 容量与清理

```
DATA_DIR/1a2b3c4d/  9f8e...-uuid.json
```

- 单条估：200 段 × 600 字 ≈ 500 KB。
- 100 门课 × 1 份 ≈ 50 MB。
- 备份：`tar czf share-$(date +%F).tgz DATA_DIR`。
- 删除：删 json 即可，无需重启。
- 想按时间清理：`find DATA_DIR -name "*.json" -mtime +180 -delete`。

## 9. 故障排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 客户端「共享服务上没有这个接口」 | 地址少了 `/share` 前缀，或 nginx 少写了末尾斜杠 | 用 curl 直接打 `/share/api/health` 验证 |
| 401 | `SHARE_TOKEN` 与客户端「写入口令」不一致 | 两边对齐 |
| 413 | 单次发布超过 2 MB | 拆分课件，或同时调大脚本的 `MAX_BODY` 与 nginx 的 `client_max_body_size 4m`（两者必须一起改，否则 2–4 MB 区间会被 nginx 先拦，客户端只看到网络错误） |
| 429 | 同一 IP 一分钟超过 120 次 | 调 `LIMIT_PER_MIN`，或检查是否有循环重试 |
| 浏览器控制台报 CORS / preflight 错误 | 服务是旧版本（没有 OPTIONS 处理），或 nginx 拦了 OPTIONS | 升级到带 CORS 的版本；确认 `curl -X OPTIONS -i /share/api/share` 回 204 |
| 反代后所有人共用一个限流额度 | 没开 `TRUST_PROXY` | 设 `TRUST_PROXY=1`，并确认 nginx 传了 `X-Forwarded-For` |
| 列表空但确实传过 | key 不一致（课程名改过） | 用同一课程名；或直接在 DATA_DIR 里看目录名 |
| 服务启动即退出 | 端口被占 | `ss -lntp | grep 8792` |

## 10. 与前端对接

设置 → 共享资料：

- 共享服务地址填 `https://你的域名/share`（脚本会自己拼 `/api/share`）。
- 写入口令填 `SHARE_TOKEN`。
- 保存后到课程 → 资料与设置 → 共享资料 → 发布 / 浏览 / 引用。