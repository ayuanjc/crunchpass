import { useState } from 'react';
import { PROVIDERS, chat } from '../lib/llm';
import { saveSettings, useSettings } from '../lib/store';
import type { Settings } from '../lib/types';
import { errMsg } from '../lib/util';

export default function SettingsPage() {
  const cur = useSettings();
  const [s, setS] = useState<Settings>(cur);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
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
        <h2>关于</h2>
        <p className="muted">
          知舍 AI（CrunchPass）考前突击复习助手 v0.2.0 · Apache-2.0 开源许可。
          <br />
          产品设计参考了香港大学数据智能实验室（HKUDS）的开源项目 DeepTutor（Apache-2.0）；本项目代码为独立实现，未包含 DeepTutor 源码。
          <br />
          AI 生成的讲解和题目可能有错误，重要结论请以教材和老师讲授为准。
        </p>
      </section>
    </div>
  );
}
