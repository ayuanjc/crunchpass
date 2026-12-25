// 首次打开时的新手引导（4 页），之后可以在「使用文档」里重新打开
import { useState } from 'react';
import { navigate } from '../App';
import { createDemoCourse } from '../lib/demoCourse';
import { markSeen } from '../lib/ui';

export const FLOW = [
  { n: 1, t: '梳理考点', d: '导入课件或只写课程名，AI 列出全部考点、占分和先后关系' },
  { n: 2, t: '10 题诊断', d: '3～5 分钟测出每个考点的掌握度' },
  { n: 3, t: '复习计划', d: '按剩余天数排好每天学什么，并给出放弃清单' },
  { n: 4, t: '跟着学', d: '讲义 + 图解 + 过关题，学完自动勾掉计划' },
  { n: 5, t: '模拟考试', d: '自动出卷、批改、点评，错题进错题本' },
];

export default function Onboarding({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const done = () => {
    markSeen('welcome');
    onClose();
  };
  const [err, setErr] = useState('');
  const demo = async () => {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      const c = await createDemoCourse();
      done();
      navigate('/c/' + c.id);
    } catch (e) {
      setErr('创建示例课程失败：' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-mask">
      <div className="modal onboarding">
        <button className="x" onClick={done} title="跳过">×</button>
        <div className="dots">
          {[0, 1, 2, 3].map((i) => <span key={i} className={i === page ? 'on' : ''} />)}
        </div>

        {page === 0 && (
          <>
            <div className="ob-hero">
              <img src="./favicon.png" alt="" />
              <h2>欢迎使用知舍 AI</h2>
              <p>离考试只剩几天？它帮你算清楚<b>先学什么、放弃什么</b>，再陪你把分拿到手。</p>
            </div>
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
          </>
        )}

        {page === 1 && (
          <>
            <h2>两种用法</h2>
            <div className="ob-cards">
              <div className="ob-card">
                <h3>① 先体验示例课程</h3>
                <p>内置一门《数据结构》，<b>不用注册、不用 API Key</b>，所有功能都能点一遍。</p>
                <p className="muted small">演示模式下的讲解和题目是固定示例。</p>
              </div>
              <div className="ob-card">
                <h3>② 接上大模型，复习自己的课</h3>
                <p>到右上角「设置」选一个服务商、填 API Key（推荐 DeepSeek，几块钱能用很久）：</p>
                <ol className="small">
                  <li>在服务商官网注册并创建 API Key</li>
                  <li>设置里粘贴 Key，点「测试连接并保存」</li>
                  <li>新建课程，导入课件或只写课程名</li>
                </ol>
              </div>
            </div>
          </>
        )}

        {page === 2 && (
          <>
            <h2>如何填入 API Key（以 DeepSeek 为例）</h2>
            <ol className="ob-flow">
              <li><b>1</b><div><strong>打开「API 开放平台」</strong><span>DeepSeek 官网首页点「API 开放平台」，注册并登录（不是点「开始对话」）。</span></div></li>
              <li><b>2</b><div><strong>先充值，再创建 Key</strong><span>左侧「API keys」→ 右上角「创建 API key」；没有余额先去「充值」充几块钱。</span></div></li>
              <li><b>3</b><div><strong>复制 Key（只显示一次）</strong><span>创建成功后点弹窗里的「复制」，得到一串 sk- 开头的字符；关掉弹窗就再也看不到。</span></div></li>
              <li><b>4</b><div><strong>回到知舍 AI 填 Key</strong><span>右上角「设置」→「AI 模型」→ 服务商选 DeepSeek → 粘贴 Key → 点「测试连接并保存」。</span></div></li>
            </ol>
            <p className="muted small">没有 Key 也能先用「体验示例课程」把全流程走一遍（演示模式不联网、不消耗额度）。桌面版用系统加密保存 Key；网页版只存在当前标签页的会话里。</p>
          </>
        )}

        {page === 3 && (
          <>
            <h2>三个小技巧</h2>
            <ul className="ob-tips">
              <li><span className="ask-fab-icon">?</span><div><b>随时问 AI</b>：课程页右下角的「问 AI」按钮。先选中页面上看不懂的文字再点，会自动带上这段话。</div></li>
              <li><span className="tip-ic">✓</span><div><b>跟着「下一步」走</b>：每个页面顶部都会提示现在该做什么，照着点就行。</div></li>
              <li><span className="tip-ic">⚑</span><div><b>AI 也会出错</b>：觉得题目答案不对，点题目下面的「报错」，它就不会算进你的掌握度。</div></li>
            </ul>
            <p className="muted small">所有课程和资料都只保存在这台电脑上。</p>
          </>
        )}

        {err && <div className="alert">{err}</div>}
        <div className="row between ob-actions">
          {page > 0 ? <button className="btn ghost" onClick={() => setPage(page - 1)}>上一步</button> : <span />}
          {page === 2 ? (
            <div className="row">
              <button className="btn" onClick={demo} disabled={busy}>{busy ? '正在准备…' : '先体验示例课程'}</button>
              <button className="btn" onClick={() => setPage(3)}>下一步</button>
              <button className="btn primary" onClick={() => { done(); navigate('/settings/model'); }}>去填 API Key</button>
            </div>
          ) : page < 2 ? (
            <button className="btn primary" onClick={() => setPage(page + 1)}>下一步</button>
          ) : (
            <div className="row">
              <button className="btn" onClick={() => { done(); navigate('/new'); }}>新建我的课程</button>
              <button className="btn primary" onClick={demo} disabled={busy}>{busy ? '正在准备…' : '体验示例课程'}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
