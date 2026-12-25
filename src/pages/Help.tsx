// 使用文档：简单版（第一次用）和专业版（配置、原理、扩展、排错）
import { useState } from 'react';
import { FLOW } from '../components/Onboarding';
import Onboarding from '../components/Onboarding';
import { resetSeen } from '../lib/ui';
import { navigate } from '../App';

function Simple() {
  return (
    <>
      <section className="card">
        <h2>它是做什么的</h2>
        <p>知舍 AI 是考前突击复习助手。它根据<b>离考试还有几天、每天能学多久、你现在会多少</b>，算出最值得学的考点，把占分低、耗时长的考点放进「放弃清单」。</p>
      </section>

      <section className="card">
        <h2>先试一遍（不用 Key）</h2>
        <p>回到首页点「一键体验」，用内置的《数据结构》示例把流程走一遍。</p>
      </section>

      <section className="card">
        <h2>复习自己的课</h2>
        <ol>
          <li>右上角「设置」→「AI 模型」→ 服务商选 <b>DeepSeek</b>（便宜，中文好）。</li>
          <li>点「去获取」，注册并充值几块钱，创建 API Key 并复制。</li>
          <li>粘贴到 API Key 一栏，点「测试连接并保存」，看到"连接成功"就好了。</li>
          <li>回首页点「新建突击课程」，选课程、填考试日期，可以导入课件。</li>
        </ol>
        <p className="muted small">不会操作？点页面底部「重新看新手引导」，第 3 页有「如何填入 API Key」的分步说明；GitHub README 里还有带截图的图文教程。</p>
      </section>

      <section className="card">
        <h2>跟着五步走</h2>
        <ol className="ob-flow">
          {FLOW.map((f) => (
            <li key={f.n}>
              <b>{f.n}</b>
              <div>
                <strong>{f.t}</strong>
                <span>{f.d}</span>
              </div>
            </li>
          ))}
        </ol>
        <p className="muted small">每个页面顶部都有「下一步」提示，照着点就不会迷路。</p>
      </section>

      <section className="card">
        <h2>小技巧</h2>
        <ul>
          <li>看不懂就点课程页右下角「问 AI」；先选中页面上的文字再点，会自动带上。</li>
          <li>想要深色界面：设置 →「外观」→ 深色。</li>
          <li>课程和资料只存在这台电脑上，换新版本后原来的课程还在。</li>
          <li>Windows 提示"已保护你的电脑"：点「更多信息」→「仍要运行」（软件没做数字签名）。</li>
          <li>AI 讲的内容可能有错，重要结论以教材和老师为准。</li>
        </ul>
      </section>
    </>
  );
}

function Pro() {
  return (
    <>
      <section className="card">
        <h2>数据与隐私</h2>
        <ul>
          <li>课程、资料、答题记录、掌握度都只存在本机。桌面版目录：<code>%APPDATA%\ZhisheAI</code>；网页版存在浏览器本地，换浏览器或清缓存会丢。</li>
          <li>备份：课程里的「资料与设置」导出课程备份（.json），在另一台电脑「导入课程备份」；或直接复制上面的目录。</li>
          <li>桌面版的 API Key 用系统加密存储，不会明文写盘。</li>
          <li>调用 AI 时请求直接从本机发往你选的服务商，不经过中转服务器。</li>
          <li>只有手动开启「共享资料」并发布时，资料原文和检索片段才会上传到你填的共享服务；笔记、答题记录、掌握度不上传。</li>
        </ul>
      </section>

      <section className="card">
        <h2>AI 模型配置</h2>
        <ul>
          <li>支持所有兼容 OpenAI Chat Completions 格式的接口：DeepSeek、通义千问、智谱、Kimi、硅基流动、OpenAI、本地 Ollama，或选「自定义」。</li>
          <li>选好服务商会自动填接口地址和模型名；换服务商会清空 Key（不同家的 Key 不通用）。</li>
          <li>「高级」里可改接口地址（如 <code>https://api.deepseek.com/v1</code>）、模型名（如 <code>deepseek-chat</code>）和创造性 temperature，出题和批改建议 0.3～0.5。</li>
          <li>「演示模式」不联网，只能用内置示例。</li>
        </ul>
      </section>

      <section className="card">
        <h2>五步的原理</h2>
        <dl className="faq">
          <dt>① 考点</dt>
          <dd>AI 根据课件或课程名列出考点、占分、重要度（★）和前置关系；常见课程可直接用内置的 800 多门课考点库。「清单」里可调星级、删改考点；大改到「资料与设置」导出考点表，改完导回。</dd>
          <dt>② 诊断</dt>
          <dd>约 10 题。掌握度用贝叶斯知识追踪（BKT）估计，考虑了猜对和失误的概率，不会因为一题蒙对就判定已掌握。</dd>
          <dt>③ 计划</dt>
          <dd>只用可用时间的 80%，留缓冲；先学前置考点；优先"占分高、掌握低、花时少"的考点；按 1 / 3 / 7 天间隔安排复习。时间不够时给出放弃清单，点「强行加入计划」会先告诉你会挤掉什么。没按时完成就点「重算剩余计划」。</dd>
          <dt>④ 学习</dt>
          <dd>讲义 + 图解 + 过关题，过关后自动勾掉计划。图解用 9 种固定模板生成，保证能显示，可下载 PNG / SVG（导出一律白底）。</dd>
          <dt>⑤ 模拟卷</dt>
          <dd>自动出卷、批改、点评，错题进错题本。出题时让 AI 独立求解两次并检查选项互斥，减少错题；仍有错可点「报错」，被报错的题不计入掌握度。</dd>
        </dl>
        <p className="muted small">软件不预测考试分数，只显示掌握度和"已稳固分值"。</p>
      </section>

      <section className="card">
        <h2>课程包</h2>
        <p>新建课程时可导入课程包（crunchpass-pack 格式）：课件文字 + 随堂小测，一键带进来。课程包只含考点、讲义、题目等内容，不含答题记录。</p>
      </section>

      <section className="card">
        <h2>扩展（全部选填）</h2>
        <dl className="faq">
          <dt>课表服务</dt>
          <dd>服务端提供 <code>GET /api/roster</code>，返回 <code>courses</code> 数组，每项至少有 <code>name</code>。口令随请求发送，与服务端一致即可。</dd>
          <dt>共享资料</dt>
          <dd>填自建共享服务地址和昵称；写入口令对应服务端 <code>SHARE_TOKEN</code>。关掉开关不会删除已发布内容，删除需在服务端操作。只共享你有权分享的资料。</dd>
          <dt>个人 Agent</dt>
          <dd>通过 HTTP 把课程、考点和正文发给你自己的 Agent，取回文字或批注；口令以 <code>Authorization: Bearer</code> 发送。</dd>
          <dt>长期记忆 ReMe</dt>
          <dd>提问前先检索记忆；可选保存笔记时自动写入。</dd>
          <dt>视频与笔记导出</dt>
          <dd>视频源可选内置源或自建服务；笔记导出为带 frontmatter 的 Markdown，Obsidian 可直接打开。</dd>
        </dl>
      </section>

      <section className="card">
        <h2>常见问题</h2>
        <dl className="faq">
          <dt>测试连接报 401 / 403</dt>
          <dd>Key 错误、过期或余额不足；确认 Key 和服务商对应。</dd>
          <dt>报 404</dt>
          <dd>接口地址或模型名不对，检查「高级」里的两项。</dd>
          <dt>超时或网络错误</dt>
          <dd>检查网络或代理；部分国内服务商需要直连。</dd>
          <dt>导入 PDF 后没有文字</dt>
          <dd>扫描版 PDF 没有文字层，先用 OCR 转成能复制文字的 PDF。</dd>
          <dt>图解显示"没能画出来"</dt>
          <dd>点「让 AI 修复这张图」。</dd>
          <dt>想恢复成全新状态</dt>
          <dd>关闭软件，备份后删除 <code>%APPDATA%\ZhisheAI</code>，再打开即可。</dd>
        </dl>
      </section>

      <section className="card">
        <h2>许可与声明</h2>
        <p className="muted small">Apache-2.0 开源许可。产品设计参考 DeepTutor（HKUDS，Apache-2.0），核心代码自研，未包含 DeepTutor 源码。AI 生成的讲解和题目可能有错误，重要结论请以教材和老师讲授为准。</p>
      </section>
    </>
  );
}

export default function Help({ mode }: { mode?: string }) {
  const [show, setShow] = useState(false);
  const pro = mode === 'pro';
  return (
    <div className="page narrow help">
      <div className="row between">
        <h1>使用文档</h1>
        <div className="seg">
          <button className={!pro ? 'on' : ''} onClick={() => navigate('/help')}>简单版</button>
          <button className={pro ? 'on' : ''} onClick={() => navigate('/help/pro')}>专业版</button>
        </div>
      </div>
      <p className="muted small">{pro ? '给想自己配置、排错或接扩展的同学。' : '第一次用，看这一页就够。'}</p>

      {pro ? <Pro /> : <Simple />}

      <div className="row">
        <button className="btn primary" onClick={() => setShow(true)}>重新看新手引导</button>
        <button className="btn ghost" onClick={() => { resetSeen(); alert('已恢复所有页面提示。'); }}>恢复所有页面提示</button>
      </div>
      {show && <Onboarding onClose={() => setShow(false)} />}
    </div>
  );
}
