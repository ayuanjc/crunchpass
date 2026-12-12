// 设置页：左侧分组导航，右侧一次只显示一组；改动后底部出现统一的「保存」条
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PROVIDERS, chat } from '../lib/llm';
import { getSettings, saveSettings, useSettings } from '../lib/store';
import type { Settings } from '../lib/types';
import { errMsg } from '../lib/util';
import { pingAgent } from '../lib/agent';
import { pingReme } from '../lib/reme';
import { listVideoProviders } from '../lib/video';
import { applyTheme } from '../lib/theme';
import { navigate } from '../App';

type Msg = { ok: boolean; text: string } | null;

const SECTIONS: { id: string; label: string; desc: string }[] = [
  { id: 'model', label: 'AI 模型', desc: '服务商与 API Key' },
  { id: 'look', label: '外观', desc: '浅色 / 深色' },
  { id: 'roster', label: '课表', desc: '一键读本人课表' },
  { id: 'share', label: '共享资料', desc: '和同学共用资料' },
  { id: 'ext', label: '扩展', desc: 'Agent、记忆、视频与笔记' },
  { id: 'about', label: '关于', desc: '版本与许可' },
];

function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className={'switch' + (checked ? ' on' : '')} onClick={() => onChange(!checked)} title={label}>
      <span />
    </button>
  );
}

export default function SettingsPage({ section = 'model' }: { section?: string }) {
  const cur = useSettings();
  const [s, setS] = useState<Settings>(cur);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [agentMsg, setAgentMsg] = useState<Msg>(null);
  const [remeMsg, setRemeMsg] = useState<Msg>(null);
  const [openExt, setOpenExt] = useState<string>('');
  const preset = PROVIDERS.find((p) => p.id === s.provider);
  const sec = SECTIONS.some((x) => x.id === section) ? section : 'model';
  const dirty = JSON.stringify({ ...s, theme: undefined }) !== JSON.stringify({ ...cur, theme: undefined });

  useEffect(() => setMsg(null), [sec]);

  // 新手常见：粘贴完 Key 没点保存就去别的页面了。离开设置页时自动把改动存上
  const pending = useRef<Settings | null>(null);
  pending.current = dirty ? s : null;
  useEffect(
    () => () => {
      if (pending.current) void saveSettings({ ...pending.current, theme: getSettings().theme });
    },
    []
  );

  const set = (patch: Partial<Settings>) => setS((x) => ({ ...x, ...patch }));
  const trim = (k: keyof Settings) => (e: { target: { value: string } }) => set({ [k]: e.target.value.trim() } as Partial<Settings>);

  const pick = (id: string) => {
    const p = PROVIDERS.find((x) => x.id === id)!;
    const same = id === s.provider;
    set({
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
      await saveSettings({ ...s, theme: cur.theme });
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
      await saveSettings({ ...s, theme: cur.theme });
      setMsg({ ok: true, text: '连接成功，已保存。模型回复：' + out.slice(0, 40) });
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  // 主题即点即生效、立即保存，不用等保存条
  const setTheme = async (theme: Settings['theme']) => {
    set({ theme });
    applyTheme(theme);
    await saveSettings({ ...cur, theme });
  };

  const ping = async (fn: (s: Settings) => Promise<string>, setter: (m: Msg) => void) => {
    setter(null);
    setBusy(true);
    try {
      setter({ ok: true, text: await fn(s) });
    } catch (e) {
      setter({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const status = (id: string) => {
    if (id === 'model') return s.provider === 'demo' ? '演示模式' : s.apiKey ? '已配置' : '未填 Key';
    if (id === 'look') return { system: '跟随系统', light: '浅色', dark: '深色' }[cur.theme || 'system'];
    if (id === 'roster') return s.rosterUrl ? '已配置' : '未配置';
    if (id === 'share') return s.shareEnabled ? '已开启' : '关闭';
    if (id === 'ext') {
      const n = [s.agentEnabled, s.remeEnabled, s.videoProvider && s.videoProvider !== 'none'].filter(Boolean).length;
      return n ? `已开 ${n} 项` : '全部关闭';
    }
    return 'v0.2.5';
  };

  return (
    <div className="page settings-page">
      <h1>设置</h1>
      <div className="settings-layout">
        <nav className="settings-nav">
          {SECTIONS.map((x) => (
            <button key={x.id} className={sec === x.id ? 'on' : ''} onClick={() => navigate('/settings/' + x.id)}>
              <span className="grow">
                <b>{x.label}</b>
                <small>{x.desc}</small>
              </span>
              <em className={'st st-' + x.id}>{status(x.id)}</em>
            </button>
          ))}
        </nav>

        <div className="settings-body" key={sec}>
          {sec === 'model' && (
            <section className="card">
              <h2>AI 模型</h2>
              <p className="muted small">
                支持所有兼容 OpenAI 格式的接口。Key 只保存在这台设备上
                {window.cramDesktop ? '（系统加密存储）' : '（浏览器本地存储）'}，请求直接发往你选的服务商。
              </p>
              <Field label="服务商">
                <select value={s.provider} onChange={(e) => pick(e.target.value)}>
                  {PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </Field>

              {s.provider === 'demo' ? (
                <p className="note">演示模式不联网，内容来自内置的《数据结构》示例，适合路演或先体验流程。要复习自己的课，请换一个服务商并填 Key。</p>
              ) : (
                <>
                  <Field
                    label={
                      <>
                        API Key
                        {preset?.keyUrl && (
                          <a className="link small" href={preset.keyUrl} target="_blank" rel="noreferrer">　去获取 →</a>
                        )}
                      </>
                    }
                    hint={!s.apiKey ? '还没有 Key：打开「去获取」→ 注册登录 → 充值几块钱 → 创建 Key 并复制 → 粘贴到这里，点「测试连接并保存」。' : undefined}
                  >
                    <div className="row">
                      <input className="grow" type={show ? 'text' : 'password'} value={s.apiKey} onChange={(e) => set({ apiKey: e.target.value })} onBlur={trim('apiKey')} placeholder="sk-..." autoComplete="off" />
                      <button className="btn ghost" onClick={() => setShow(!show)}>{show ? '隐藏' : '显示'}</button>
                    </div>
                  </Field>
                  <details className="adv">
                    <summary>高级：接口地址、模型名、创造性</summary>
                    <Field label="接口地址（Base URL）">
                      <input value={s.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} onBlur={trim('baseUrl')} placeholder="https://.../v1" />
                    </Field>
                    <Field label="模型名称">
                      <input value={s.model} onChange={(e) => set({ model: e.target.value })} onBlur={trim('model')} placeholder="例如 deepseek-chat" />
                    </Field>
                    <Field label={`创造性（temperature）：${s.temperature}`} hint="越低越稳定，出题和批改建议保持 0.3～0.5。">
                      <input type="range" min={0} max={1} step={0.1} value={s.temperature} onChange={(e) => set({ temperature: Number(e.target.value) })} />
                    </Field>
                  </details>
                </>
              )}
              {msg && <div className={msg.ok ? 'ok' : 'alert'}>{msg.text}</div>}
              {s.provider !== 'demo' && (
                <div className="row end">
                  <button className="btn primary" onClick={test} disabled={busy}>{busy ? '测试中…' : '测试连接并保存'}</button>
                </div>
              )}
            </section>
          )}

          {sec === 'look' && (
            <section className="card">
              <h2>外观</h2>
              <p className="muted small">选好立即生效。「跟随系统」会随 Windows 的深浅色设置自动切换。</p>
              <div className="theme-pick">
                {([
                  ['system', '跟随系统'],
                  ['light', '浅色'],
                  ['dark', '深色'],
                ] as const).map(([v, l]) => (
                  <button key={v} className={'theme-card t-' + v + ((cur.theme || 'system') === v ? ' on' : '')} onClick={() => setTheme(v)}>
                    <span className="theme-prev"><i /><i /><i /></span>
                    {l}
                  </button>
                ))}
              </div>
            </section>
          )}

          {sec === 'roster' && (
            <section className="card">
              <h2>课表（选填）</h2>
              <p className="muted small">填了自己部署的课表服务，新建课程时就能一键读出本学期的课；不填也可以在新建课程时直接粘贴课表。</p>
              <Field label="服务地址" hint="服务端只需提供 GET /api/roster，返回 courses 数组，每项至少有 name。">
                <input value={s.rosterUrl || ''} onChange={(e) => set({ rosterUrl: e.target.value })} onBlur={trim('rosterUrl')} placeholder="https://your.host/ykt" />
              </Field>
              <Field label="口令" hint="只存在本机，随请求发给你自己的服务器。">
                <input type="password" value={s.rosterToken || ''} onChange={(e) => set({ rosterToken: e.target.value })} onBlur={trim('rosterToken')} placeholder="与服务端配置一致" autoComplete="off" />
              </Field>
            </section>
          )}

          {sec === 'share' && (
            <section className="card">
              <div className="row between">
                <h2>共享资料（选填）</h2>
                <Switch checked={!!s.shareEnabled} onChange={(v) => set({ shareEnabled: v })} label="允许共享本课程资料" />
              </div>
              <p className="muted small">开启后，可以把课程资料发布到你们自己搭的共享服务，学同一门课的同学一键引用。只上传资料原文和检索片段，不上传笔记、答题记录和掌握度。请只共享你有权分享的资料。</p>
              {s.shareEnabled && (
                <>
                  <Field label="共享服务地址">
                    <input value={s.shareUrl || ''} onChange={(e) => set({ shareUrl: e.target.value })} onBlur={trim('shareUrl')} placeholder="https://your.host/share" />
                  </Field>
                  <Field label="对外显示的昵称">
                    <input value={s.shareName || ''} onChange={(e) => set({ shareName: e.target.value })} onBlur={trim('shareName')} placeholder="匿名同学" />
                  </Field>
                  <Field label="写入口令（可选）" hint="关掉开关不会删除已发布的内容，删除需要到服务端处理。">
                    <input type="password" value={s.shareToken || ''} onChange={(e) => set({ shareToken: e.target.value })} onBlur={trim('shareToken')} placeholder="与服务端 SHARE_TOKEN 一致" autoComplete="off" />
                  </Field>
                </>
              )}
            </section>
          )}

          {sec === 'ext' && (
            <section className="card">
              <h2>扩展（选填）</h2>
              <p className="muted small">给有自己工具链的同学用。都不开也不影响任何主要功能。</p>

              <div className={'ext' + (openExt === 'agent' ? ' open' : '')}>
                <div className="ext-head" onClick={() => setOpenExt(openExt === 'agent' ? '' : 'agent')}>
                  <div className="grow">
                    <b>个人 Agent</b>
                    <small>把课程、考点和正文发给你自己的 Agent，拿回文字或批注</small>
                  </div>
                  <span onClick={(e) => e.stopPropagation()}>
                    <Switch checked={!!s.agentEnabled} onChange={(v) => { set({ agentEnabled: v }); if (v) setOpenExt('agent'); }} label="启用个人 Agent" />
                  </span>
                </div>
                {openExt === 'agent' && (
                  <div className="ext-body">
                    <Field label="Agent 端点"><input value={s.agentUrl || ''} onChange={(e) => set({ agentUrl: e.target.value })} onBlur={trim('agentUrl')} placeholder="http://127.0.0.1:8790/agent" /></Field>
                    <Field label="口令（可选）"><input type="password" value={s.agentToken || ''} onChange={(e) => set({ agentToken: e.target.value })} onBlur={trim('agentToken')} placeholder="留空则不发送" autoComplete="off" /></Field>
                    {agentMsg && <div className={agentMsg.ok ? 'ok' : 'alert'}>{agentMsg.text}</div>}
                    <div className="row end"><button className="btn" disabled={busy} onClick={() => ping(pingAgent, setAgentMsg)}>测试连接</button></div>
                  </div>
                )}
              </div>

              <div className={'ext' + (openExt === 'reme' ? ' open' : '')}>
                <div className="ext-head" onClick={() => setOpenExt(openExt === 'reme' ? '' : 'reme')}>
                  <div className="grow">
                    <b>长期记忆（ReMe）</b>
                    <small>提问前检索你记过的内容，保存笔记时顺手写进记忆</small>
                  </div>
                  <span onClick={(e) => e.stopPropagation()}>
                    <Switch checked={!!s.remeEnabled} onChange={(v) => { set({ remeEnabled: v }); if (v) setOpenExt('reme'); }} label="启用长期记忆" />
                  </span>
                </div>
                {openExt === 'reme' && (
                  <div className="ext-body">
                    <Field label="适配器地址"><input value={s.remeUrl || ''} onChange={(e) => set({ remeUrl: e.target.value })} onBlur={trim('remeUrl')} placeholder="http://127.0.0.1:8795" /></Field>
                    <Field label="口令（可选）"><input type="password" value={s.remeToken || ''} onChange={(e) => set({ remeToken: e.target.value })} onBlur={trim('remeToken')} placeholder="留空则不发送" autoComplete="off" /></Field>
                    <label className="check">
                      <input type="checkbox" checked={!!s.remeAutoRemember} onChange={(e) => set({ remeAutoRemember: e.target.checked })} />
                      <span>保存笔记时自动写入记忆</span>
                    </label>
                    {remeMsg && <div className={remeMsg.ok ? 'ok' : 'alert'}>{remeMsg.text}</div>}
                    <div className="row end"><button className="btn" disabled={busy} onClick={() => ping(pingReme, setRemeMsg)}>测试连接</button></div>
                  </div>
                )}
              </div>

              <div className={'ext' + (openExt === 'video' ? ' open' : '')}>
                <div className="ext-head" onClick={() => setOpenExt(openExt === 'video' ? '' : 'video')}>
                  <div className="grow">
                    <b>视频与笔记导出</b>
                    <small>接入视频源；笔记导出成 Obsidian 能直接打开的 Markdown</small>
                  </div>
                  <span className="muted small">{openExt === 'video' ? '收起' : '展开'}</span>
                </div>
                {openExt === 'video' && (
                  <div className="ext-body">
                    <Field label="视频源">
                      <select value={s.videoProvider || 'none'} onChange={(e) => set({ videoProvider: e.target.value })}>
                        {listVideoProviders().map((v) => (
                          <option key={v.id} value={v.id}>{v.label}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="视频服务地址（填了优先于上面的内置源）"><input value={s.videoUrl || ''} onChange={(e) => set({ videoUrl: e.target.value })} onBlur={trim('videoUrl')} placeholder="https://your.host/video" /></Field>
                    <Field label="笔记作者名" hint="导出 Markdown 时写进文件头，留空则不写。"><input value={s.noteAuthor || ''} onChange={(e) => set({ noteAuthor: e.target.value })} onBlur={trim('noteAuthor')} placeholder="留空则不写" /></Field>
                  </div>
                )}
              </div>
            </section>
          )}

          {sec === 'about' && (
            <section className="card about">
              <img src="./favicon.png" alt="" />
              <h2>知舍 AI · CrunchPass</h2>
              <p className="muted">考前突击复习助手 v0.2.5 · Apache-2.0 开源许可</p>
              <p className="muted small">
                产品设计参考了香港大学数据智能实验室（HKUDS）的开源项目 DeepTutor（Apache-2.0）；本项目代码为独立实现，未包含 DeepTutor 源码。
                <br />
                AI 生成的讲解和题目可能有错误，重要结论请以教材和老师讲授为准。
              </p>
              <div className="row">
                <a className="btn ghost" href="#/help">使用文档</a>
                <a className="btn ghost" href="#/diag">全量测试</a>
              </div>
            </section>
          )}
        </div>
      </div>

      {dirty && sec !== 'look' && sec !== 'about' && (
        <div className="save-bar">
          <span className="grow">有未保存的修改（离开设置页时会自动保存）</span>
          <button className="btn ghost" onClick={() => { setS(cur); setMsg(null); }} disabled={busy}>放弃</button>
          <button className="btn primary" onClick={save} disabled={busy}>{busy ? '保存中…' : '保存'}</button>
        </div>
      )}
      {msg && sec !== 'model' && <div className={(msg.ok ? 'ok' : 'alert') + ' save-msg'}>{msg.text}</div>}
    </div>
  );
}
