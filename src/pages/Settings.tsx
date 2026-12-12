import { useState } from 'react';
import { PROVIDERS, chat } from '../lib/llm';
import { saveSettings, useSettings } from '../lib/store';
import type { Settings } from '../lib/types';
import { errMsg } from '../lib/util';
import { pingAgent } from '../lib/agent';
import { pingReme } from '../lib/reme';
import { listVideoProviders } from '../lib/video';

export default function SettingsPage() {
  const cur = useSettings();
  const [s, setS] = useState<Settings>(cur);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [agentMsg, setAgentMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [remeMsg, setRemeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const preset = PROVIDERS.find((p) => p.id === s.provider);

  const pick = (id: string) => {
    const p = PROVIDERS.find((x) => x.id === id)!;
    const same = id === s.provider;
    setS({
      ...s,
      provider: id,
      baseUrl: p.baseUrl || (id === 'custom' ? s.baseUrl : ''),
      model: p.model || (id === 'custom' ? s.model : ''),
      // 换了服务商就清掉 Key：不同服务商的 Key 不通用，留着只会在下次请求时 401
      apiKey: id === 'demo' ? '' : same ? s.apiKey : '',
    });
    setMsg(null);
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await saveSettings(s);
      setMsg({ ok: true, text: '已保存。' });
    } catch (e) {
      setMsg({ ok: false, text: '保存失败：' + errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const out = await chat(s, [{ role: 'user', content: '只回复两个字：收到' }], { task: 'ping', maxTokens: 20 });
      await saveSettings(s);
      setMsg({ ok: true, text: '连接成功，已保存。模型回复：' + out.slice(0, 40) });
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page narrow">
      <h1>设置</h1>
      <section className="card">
        <h2>模型接口</h2>
        <p className="muted">
          知舍 AI 支持所有兼容 OpenAI 格式的大模型接口。API Key 只保存在你自己的设备上
          {window.cramDesktop ? '（桌面版使用系统加密存储）' : '（浏览器本地存储）'}，请求直接发往你选择的服务商。
        </p>
        <label>服务商</label>
        <select value={s.provider} onChange={(e) => pick(e.target.value)}>
          {PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>

        {s.provider !== 'demo' && (
          <>
            <label>接口地址（Base URL）</label>
            <input value={s.baseUrl} onChange={(e) => setS({ ...s, baseUrl: e.target.value })} onBlur={(e) => setS({ ...s, baseUrl: e.target.value.trim() })} placeholder="https://.../v1" />
            <label>模型名称</label>
            <input value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })} onBlur={(e) => setS({ ...s, model: e.target.value.trim() })} placeholder="例如 deepseek-chat" />
            <label>
              API Key
              {preset?.keyUrl && (
                <a className="link small" href={preset.keyUrl} target="_blank" rel="noreferrer">　去获取 →</a>
              )}
            </label>
            <div className="row">
              <input className="grow" type={show ? 'text' : 'password'} value={s.apiKey} onChange={(e) => setS({ ...s, apiKey: e.target.value })} onBlur={(e) => setS({ ...s, apiKey: e.target.value.trim() })} placeholder="sk-..." autoComplete="off" />
              <button className="btn ghost" onClick={() => setShow(!show)}>{show ? '隐藏' : '显示'}</button>
            </div>
            <label>创造性（temperature）：{s.temperature}</label>
            <input type="range" min={0} max={1} step={0.1} value={s.temperature} onChange={(e) => setS({ ...s, temperature: Number(e.target.value) })} />
          </>
        )}
        {s.provider !== 'demo' && !s.apiKey && (
          <div className="note small">
            还没有 Key？以 DeepSeek 为例：① 打开上面的「去获取」链接，注册登录；② 充值几块钱；③ 创建 API Key 并复制；④ 粘贴到这里，点「测试连接并保存」。
          </div>
        )}
        {s.provider === 'demo' && <p className="note">演示模式不联网，所有内容来自内置的「数据结构」示例，适合路演展示或先体验流程。</p>}

        {msg && <div className={msg.ok ? 'ok' : 'alert'}>{msg.text}</div>}
        <div className="row end">
          <button className="btn" onClick={save} disabled={busy}>{busy ? '保存中…' : '保存'}</button>
          <button className="btn primary" onClick={test} disabled={busy}>{busy ? '测试中…' : '测试连接并保存'}</button>
        </div>
      </section>

      <section className="card">
        <h2>课表服务（选填）</h2>
        <p className="muted small">
          填了自己搭的课表服务，新建课程时就能一键读出你本学期的课，不用手动粘贴。
          服务端只要提供一个 GET /api/roster 接口，返回 courses 数组、每项至少有 name 字段即可。
          不填也不影响其它任何功能。
        </p>
        <label>服务地址</label>
        <input
          value={s.rosterUrl || ''}
          onChange={(e) => setS({ ...s, rosterUrl: e.target.value })}
          onBlur={(e) => setS({ ...s, rosterUrl: e.target.value.trim() })}
          placeholder="https://your.host/ykt"
        />
        <label>口令</label>
        <input
          type="password"
          value={s.rosterToken || ''}
          onChange={(e) => setS({ ...s, rosterToken: e.target.value })}
          onBlur={(e) => setS({ ...s, rosterToken: e.target.value.trim() })}
          placeholder="与服务端配置的一致"
          autoComplete="off"
        />
        <div className="note small">口令只存在本机，随请求发给你自己的服务器；课表拉回来只用于填课程名，不会上传到别处。</div>
      </section>

      <section className="card">
        <h2>共享资料（选填）</h2>
        <p className="muted small">
          打开后可以把本课程的资料发布到自己搭的共享服务，学同一门课的同学在「资料与设置」里一键引用。
          只上传资料原文和检索片段，不上传笔记、答题记录和掌握度；服务端接口见 docs/share-service.md。
        </p>
        <label className="row between">
          <span>允许共享本课程资料</span>
          <input type="checkbox" checked={!!s.shareEnabled} onChange={(e) => setS({ ...s, shareEnabled: e.target.checked })} />
        </label>
        <label>共享服务地址</label>
        <input value={s.shareUrl || ''} onChange={(e) => setS({ ...s, shareUrl: e.target.value })} onBlur={(e) => setS({ ...s, shareUrl: e.target.value.trim() })} placeholder="https://your.host/share" />
        <label>写入口令（可选）</label>
        <input type="password" value={s.shareToken || ''} onChange={(e) => setS({ ...s, shareToken: e.target.value })} onBlur={(e) => setS({ ...s, shareToken: e.target.value.trim() })} placeholder="与服务端 SHARE_TOKEN 一致" autoComplete="off" />
        <label>对外显示的昵称</label>
        <input value={s.shareName || ''} onChange={(e) => setS({ ...s, shareName: e.target.value })} onBlur={(e) => setS({ ...s, shareName: e.target.value.trim() })} placeholder="匿名同学" />
        <div className="note small">共享是单向的：你发布别人才能引用；关掉开关不会删掉已经发布的内容，需要删除请到服务端数据目录。</div>
        <div className="row end"><button className="btn" onClick={save} disabled={busy}>保存</button></div>
      </section>

      <section className="card">
        <h2>个人 Agent（选填）</h2>
        <p className="muted small">
          接自己的 Agent（WorkBuddy、DSH 或任意 HTTP 服务）：知舍 AI 把课程、考点、正文按固定协议 POST 过去，
          拿回文字或结构化批注。协议只有 8 个字段，接入方法见 docs/agent-bridge.md。
        </p>
        <label className="row between">
          <span>启用个人 Agent</span>
          <input type="checkbox" checked={!!s.agentEnabled} onChange={(e) => setS({ ...s, agentEnabled: e.target.checked })} />
        </label>
        <label>Agent 端点</label>
        <input value={s.agentUrl || ''} onChange={(e) => setS({ ...s, agentUrl: e.target.value })} onBlur={(e) => setS({ ...s, agentUrl: e.target.value.trim() })} placeholder="http://127.0.0.1:8790/agent" />
        <label>口令（可选，作为 Bearer 发送）</label>
        <input type="password" value={s.agentToken || ''} onChange={(e) => setS({ ...s, agentToken: e.target.value })} onBlur={(e) => setS({ ...s, agentToken: e.target.value.trim() })} placeholder="留空则不发送" autoComplete="off" />
        {agentMsg && <div className={agentMsg.ok ? 'ok' : 'alert'}>{agentMsg.text}</div>}
        <div className="row end">
          <button
            className="btn"
            disabled={busy}
            onClick={async () => {
              setAgentMsg(null);
              setBusy(true);
              try {
                setAgentMsg({ ok: true, text: await pingAgent(s) });
              } catch (e) {
                setAgentMsg({ ok: false, text: errMsg(e) });
              } finally {
                setBusy(false);
              }
            }}
          >
            测试 Agent
          </button>
          <button className="btn primary" onClick={save} disabled={busy}>保存</button>
        </div>
      </section>

      <section className="card">
        <h2>ReMe 记忆（选填）</h2>
        <p className="muted small">
          接上 ReMe 以后，提问会先检索你在别处记过的内容，保存笔记时也能顺手写进记忆。
          这里只认两个接口：POST /search 与 POST /remember；MCP 版 ReMe 用一个三十行适配器就能转成 HTTP，见 docs/reme.md。
        </p>
        <label className="row between">
          <span>启用 ReMe 记忆</span>
          <input type="checkbox" checked={!!s.remeEnabled} onChange={(e) => setS({ ...s, remeEnabled: e.target.checked })} />
        </label>
        <label>ReMe 适配器地址</label>
        <input value={s.remeUrl || ''} onChange={(e) => setS({ ...s, remeUrl: e.target.value })} onBlur={(e) => setS({ ...s, remeUrl: e.target.value.trim() })} placeholder="http://127.0.0.1:8795" />
        <label>口令（可选）</label>
        <input type="password" value={s.remeToken || ''} onChange={(e) => setS({ ...s, remeToken: e.target.value })} onBlur={(e) => setS({ ...s, remeToken: e.target.value.trim() })} placeholder="留空则不发送" autoComplete="off" />
        <label className="row between">
          <span>保存笔记时自动写入记忆</span>
          <input type="checkbox" checked={!!s.remeAutoRemember} onChange={(e) => setS({ ...s, remeAutoRemember: e.target.checked })} />
        </label>
        {remeMsg && <div className={remeMsg.ok ? 'ok' : 'alert'}>{remeMsg.text}</div>}
        <div className="row end">
          <button
            className="btn"
            disabled={busy}
            onClick={async () => {
              setRemeMsg(null);
              setBusy(true);
              try {
                setRemeMsg({ ok: true, text: await pingReme(s) });
              } catch (e) {
                setRemeMsg({ ok: false, text: errMsg(e) });
              } finally {
                setBusy(false);
              }
            }}
          >
            测试 ReMe
          </button>
          <button className="btn primary" onClick={save} disabled={busy}>保存</button>
        </div>
      </section>

      <section className="card">
        <h2>视频与笔记（选填）</h2>
        <label>视频源</label>
        <select value={s.videoProvider || 'none'} onChange={(e) => setS({ ...s, videoProvider: e.target.value })}>
          {listVideoProviders().map((v) => (
            <option key={v.id} value={v.id}>{v.label}</option>
          ))}
        </select>
        <label>视频服务地址（填了优先于上面的内置源）</label>
        <input value={s.videoUrl || ''} onChange={(e) => setS({ ...s, videoUrl: e.target.value })} onBlur={(e) => setS({ ...s, videoUrl: e.target.value.trim() })} placeholder="https://your.host/video" />
        <label>笔记作者名（导出 Markdown 时写进 frontmatter）</label>
        <input value={s.noteAuthor || ''} onChange={(e) => setS({ ...s, noteAuthor: e.target.value })} onBlur={(e) => setS({ ...s, noteAuthor: e.target.value.trim() })} placeholder="留空则不写" />
        <div className="note small">
          笔记可以导出成 Obsidian 直接打开的 Markdown（一个考点一页，批注是 Callout，高亮写成 ==文字==），也能把带批注的 Markdown 导回来。接口约定见 docs/obsidian.md。
        </div>
        <div className="row end"><button className="btn primary" onClick={save} disabled={busy}>保存</button></div>
      </section>

      <section className="card">
        <h2>关于</h2>
        <p className="muted">
          知舍 AI（CrunchPass）考前突击复习助手 v0.2.3 · Apache-2.0 开源许可。
          <br />
          产品设计参考了香港大学数据智能实验室（HKUDS）的开源项目 DeepTutor（Apache-2.0）；本项目代码为独立实现，未包含 DeepTutor 源码。
          <br />
          AI 生成的讲解和题目可能有错误，重要结论请以教材和老师讲授为准。
        </p>
      </section>
    </div>
  );
}
