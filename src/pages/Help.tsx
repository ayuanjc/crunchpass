import { useState } from 'react';
import { FLOW } from '../components/Onboarding';
import Onboarding from '../components/Onboarding';
import { resetSeen } from '../lib/ui';

export default function Help() {
  const [show, setShow] = useState(false);
  return (
    <div className="page narrow help">
      <h1>使用说明</h1>

      <section className="card">
        <h2>它是做什么的</h2>
        <p>知舍 AI 是考前突击复习助手。它不假设你有无限时间，而是根据<b>离考试还有几天、每天能学多久、你现在会多少</b>，算出最值得学的考点，并把占分低、耗时长的考点放进「放弃清单」。</p>
      </section>

      <section className="card">
        <h2>五步走完一门课</h2>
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
        <p className="muted small">课程页每个页面顶部都有「下一步」提示，照着点就不会迷路。</p>
      </section>

      <section className="card">
        <h2>第一次用：接上大模型</h2>
        <ol>
          <li>到服务商官网注册并创建 API Key。推荐 <b>DeepSeek</b>（便宜，中文好），也支持通义千问、智谱、Kimi、硅基流动、OpenAI 和本地 Ollama。</li>
          <li>右上角「设置」→ 选服务商 → 粘贴 Key → 点「测试连接并保存」，看到"连接成功"就好了。</li>
          <li>没有 Key 也能用：选「演示模式」，或在首页点「体验示例课程」。</li>
        </ol>
      </section>

      <section className="card">
        <h2>常见问题</h2>
        <dl className="faq">
          <dt>怎么随时问问题？</dt>
          <dd>课程页右下角的「问 AI」。先选中一段看不懂的文字再点，会自动带上；在学习页打开时，AI 知道你正在学哪个考点。</dd>
          <dt>考点不准怎么办？</dt>
          <dd>「考点」页的清单里可以调星级、删改考点；大改的话到课程里的「资料与设置」导出考点表，用 Excel 改完再导回来。</dd>
          <dt>为什么让我放弃一些考点？</dt>
          <dd>时间不够全学完时，按「占分 ÷ 学会要花的时间」取舍。放弃清单里写明了每项占分和耗时；你坚持要学，点「强行加入计划」，它会先告诉你会挤掉什么。</dd>
          <dt>计划没按时完成怎么办？</dt>
          <dd>到「计划」页点「重算剩余计划」，会按你现在的掌握度重新排后面的天数。</dd>
          <dt>题目答案好像错了？</dt>
          <dd>点题目下面的「报错」。被报错的题不计入掌握度，也不会进错题本。</dd>
          <dt>数据存在哪？换电脑怎么办？</dt>
          <dd>都只存在本机。课程里的「资料与设置」可以导出课程备份（.json），在另一台电脑「导入课程备份」即可。</dd>
          <dt>Windows 提示"已保护你的电脑"？</dt>
          <dd>软件没有做数字签名。点「更多信息」→「仍要运行」即可。</dd>
        </dl>
      </section>

      <div className="row">
        <button className="btn primary" onClick={() => setShow(true)}>重新看新手引导</button>
        <button className="btn ghost" onClick={() => { resetSeen(); alert('已恢复所有页面提示。'); }}>恢复所有页面提示</button>
      </div>
      {show && <Onboarding onClose={() => setShow(false)} />}
    </div>
  );
}
