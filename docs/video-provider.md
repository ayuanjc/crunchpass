# 视频讲解接口（video-provider）

现状：**接口已留，还没有内容**。没接任何源时，学习页不显示视频区。

## 1. 数据形状

```ts
export interface VideoSource {
  id: string;
  title: string;
  url: string;          // mp4 / m3u8 / 带时间戳的网页
  poster?: string;
  provider: string;     // 卡片角标
  startAt?: number;     // 从第几秒开始
  durationMin?: number;
}
```

## 2. 三种接法

### 2.1 HTTP 源（推荐，最省事）

设置 → 视频与笔记 → 填「视频服务地址」，客户端会请求：

```
GET {videoUrl}/api/videos?course=数据结构&point=二叉树的性质&chapter=第5章 树和二叉树

{ "videos": [
  { "id": "v1", "title": "二叉树性质 8 分钟讲透", "url": "https://cdn/a.mp4",
    "provider": "自建", "durationMin": 8, "poster": "https://cdn/a.jpg" }
] }
```

查询参数已 URL 编码。超时 12 秒，失败时学习页显示一行错误，不影响其它内容。

### 2.2 内置 Provider

```ts
import { registerVideoProvider } from "./lib/video";

registerVideoProvider("local", "本地视频库", async (ctx, settings) => {
  const all = await (await fetch("/video-index.json")).json();
  return all
    .filter((v) => v.point === ctx.point.title)
    .map((v) => ({ id: v.id, title: v.title, url: v.url, provider: "本地视频库" }));
});
```

注册后到设置 → 视频与笔记 → 视频源，就能选到「本地视频库」。

### 2.3 AI 生成（推荐链路）

生成放在服务端，前端只取列表：

```
考点 + 讲义（已有）
      │
      ├─ ① PPT 页图（把讲义按图解模板排版成 6~10 页）
      ├─ ② TTS（每页一段讲解词）
      ├─ ③ 字幕（SRT/VTT，与音频对齐）
      ├─ ④ 合成（ffmpeg：png + mp3 → mp4，烧字幕）
      └─ ⑤ 落索引 { course, point, url, duration } → /api/videos 返回
```

成本参考：一门课 36 个考点 × 6 页 × (0.02 元/页 TTS + 0.005 元/页图) ≈ 10 元级别（按国产中端模型与 TTS 估）。生成一次可复用。

建议先用 1 个考点跑通链路，再批量。视频不必全量覆盖，优先「占分高 + 学生普遍薄弱」的考点。

## 3. 界面行为

| 情况 | 学习页 |
| --- | --- |
| 没接任何源 | 不显示视频区 |
| 接了但该考点没有视频 | 不显示视频区 |
| 有视频 | 讲义上方出现「视频讲解」卡片列表，点开新标签播放 |
| 请求失败 | 显示一行错误 + 重试按钮 |

当前不做内嵌播放器（避免引入播放库与 HLS 兼容问题），卡片用链接打开。要内嵌就把 `url` 直接放进 `<video src>`——在 `LearnTab` 的视频区改一行即可。

## 4. 调试

```bash
curl -s "http://127.0.0.1:8790/api/videos?course=数据结构&point=二叉树的性质&chapter=第5章"
```

| 现象 | 原因 |
| --- | --- |
| 视频区不出现 | 设置里地址为空，或 Provider 选的是「未接入」 |
| 「视频服务返回 HTTP 404」 | 路径不是 `/api/videos`，或少了协议头 |
| 有卡片但打不开 | url 是相对路径；客户端按原样使用，需给绝对地址 |