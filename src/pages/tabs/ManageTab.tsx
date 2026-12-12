import { useState } from 'react';
import type { TabProps } from '../Course';
import { navigate } from '../../App';
import { genOutline } from '../../lib/ai';
import { ACCEPT, parseFile } from '../../lib/materials';
import { deleteCourse, exportCourse, getChunks, getSettings, setChunks as persistChunks, updateCourse } from '../../lib/store';
import { errMsg, readTextFile } from '../../lib/util';
import { pointsFromCsv, pointsToCsv } from '../../lib/pointsCsv';
import { logToCsv } from '../../lib/logCsv';
import { asLocal, courseKey, fetchShared, listShared, publishShared } from '../../lib/share';
import { courseToFiles, courseToMarkdown, matchPointTitle, parseMarkdownNotes } from '../../lib/obsidian';
import { remeRemember } from '../../lib/reme';
import type { Material, Note, SharedItem } from '../../lib/types';

export default function ManageTab({ course, chunks, setChunks, chunksReady }: TabProps) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [name, setName] = useState(course.name);
  const [desc, setDesc] = useState(course.description);
  const [shared, setShared] = useState<SharedItem[]>([]);
  const [sharedLoaded, setSharedLoaded] = useState(false);
  const [busyShare, setBusyShare] = useState('');
  const [shareErr, setShareErr] = useState('');
  const [noteMsg, setNoteMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const addFiles = async (files: File[]) => {
    if (!files.length) return;
    // 片段还没读完就 concat，会把库里已有的片段整体覆盖成新的一批
    if (!chunksReady) return setErr('资料片段还在读取，等一秒再操作');
    setErr('');
    let all = [...chunks];
    const mats = [...course.materials];
    const failed: string[] = [];
    try {
      for (const f of files) {
        setBusy('正在读取 ' + f.name);
        try {
          const r = await parseFile(f);
          mats.push(r.material);
          all = all.concat(r.chunks);
        } catch (e) {
          // 单个文件失败不影响其它文件，最后一起报
          failed.push(`${f.name}：${errMsg(e)}`);
        }
      }
      if (mats.length > course.materials.length) {
        await persistChunks(course.id, all);
        setChunks(all);
        await updateCourse(course.id, (c) => ({ ...c, materials: mats }));
      }
      if (failed.length) setErr('这些文件没能读进来：' + failed.join('；'));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  const removeMaterial = async (id: string) => {
    if (!chunksReady) return setErr('资料片段还在读取，等一秒再操作');
    try {
      // 以库里的最新片段为准，不信内存里可能还没加载完的那份
      const latest = await getChunks(course.id);
      const all = latest.filter((c) => c.materialId !== id);
      await persistChunks(course.id, all);
      setChunks(all);
      await updateCourse(course.id, (c) => ({ ...c, materials: c.materials.filter((m) => m.id !== id) }));
    } catch (e) {
      setErr(errMsg(e));
    }
  };

  const reOutline = async () => {
    if (!confirm('重新梳理会替换现有考点清单，已有的掌握度、讲义和计划都会清空（错题本和笔记保留）。继续吗？')) return;
    setBusy('AI 正在重新梳理考点…');
    setErr('');
    try {
      const points = await genOutline(getSettings(), { name: course.name, description: course.description }, chunks);
      await updateCourse(course.id, (c) => {
        // 笔记按「考点标题」重新挂载；对不上的挂到空 id，导出里会进入「未归类笔记」，不会凭空消失
        const titleOf = new Map((c.points || []).map((p) => [p.id, p.title]));
        const idOfTitle = new Map(points.map((p) => [p.title, p.id]));
        const notes = (c.notes || []).map((n) => {
          const oldTitle = titleOf.get(n.pointId);
          const newId = oldTitle ? idOfTitle.get(oldTitle) : undefined;
          return newId ? { ...n, pointId: newId } : { ...n, pointId: '' };
        });
        return { ...c, points, lessons: {}, plan: undefined, diagnosed: false, notes };
      });
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  const shareOpt = () => {
    const st = getSettings();
    return { baseUrl: st.shareUrl, token: st.shareToken };
  };

  const loadShared = async () => {
    setShareErr("");
    setBusyShare("list");
    try {
      setShared(await listShared(shareOpt(), courseKey(course)));
      setSharedLoaded(true);
    } catch (e) {
      setShareErr("读取共享资料失败：" + errMsg(e));
    } finally {
      setBusyShare("");
    }
  };

  const publish = async (m: Material) => {
    setShareErr("");
    const mine = chunks.filter((c) => c.materialId === m.id);
    if (!mine.length) return setShareErr("这份资料还没有可共享的文本片段");
    if (!confirm(`把「${m.name}」（${mine.length} 段）发布到共享服务？发布后同课程的同学可以看到并引用。`)) return;
    setBusyShare("publish");
    try {
      const st = getSettings();
      await publishShared(shareOpt(), courseKey(course), m, mine, st.shareName || "匿名同学");
      setNoteMsg({ ok: true, text: `已发布「${m.name}」，共 ${mine.length} 段。` });
      await loadShared();
    } catch (e) {
      setShareErr("发布失败：" + errMsg(e));
    } finally {
      setBusyShare("");
    }
  };

  const importOne = async (it: SharedItem) => {
    setShareErr("");
    setBusyShare("import:" + it.id);
    try {
      const got = await fetchShared(shareOpt(), courseKey(course), it.id);
      const local = asLocal(got.material, got.chunks, course.id, Date.now());
      const all = [...chunks, ...local.chunks];
      await persistChunks(course.id, all);
      setChunks(all);
      await updateCourse(course.id, (c) => ({
        ...c,
        materials: [...c.materials, local.material],
        sharedFrom: [...new Set([...(c.sharedFrom || []), it.id])],
      }));
      setNoteMsg({ ok: true, text: `已引用「${it.name}」，${local.chunks.length} 段已加入本课程资料。` });
      setShared((list) => list.map((x) => (x.id === it.id ? { ...x, imported: true } : x)));
    } catch (e) {
      setShareErr("引用失败：" + errMsg(e));
    } finally {
      setBusyShare("");
    }
  };

  const download = (name: string, text: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const exportMd = () => {
    const author = getSettings().noteAuthor || "";
    download(`${course.name}-复习笔记.md`, courseToMarkdown(course, author));
    setNoteMsg({ ok: true, text: "已导出单文件 Markdown，可直接拖进 Obsidian 库。" });
  };

  const exportFiles = async () => {
    const author = getSettings().noteAuthor || "";
    const files = courseToFiles(course, author);
    const picker = (window as unknown as {
      showDirectoryPicker?: (o?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
    }).showDirectoryPicker;
    if (!picker) {
      download(`${course.name}-复习笔记.md`, courseToMarkdown(course, author));
      setNoteMsg({ ok: true, text: "这个浏览器不支持直接写文件夹，已合并成一个 md 文件导出。" });
      return;
    }
    try {
      // 默认只给读权限，不显式要 readwrite 的话后面 createWritable 一定 NotAllowedError
      const dir = await picker({ mode: 'readwrite' });
      const anyDir = dir as unknown as { queryPermission?: (d: { mode: string }) => Promise<string>; requestPermission?: (d: { mode: string }) => Promise<string> };
      if (anyDir.queryPermission) {
        const state = await anyDir.queryPermission({ mode: 'readwrite' });
        if (state !== 'granted' && anyDir.requestPermission) await anyDir.requestPermission({ mode: 'readwrite' });
      }
      for (const f of files) {
        const h = await dir.getFileHandle(f.name, { create: true });
        const w = await h.createWritable();
        await w.write(f.content);
        await w.close();
      }
      setNoteMsg({ ok: true, text: `已写入 ${files.length} 个 md 文件。` });
    } catch (e) {
      setNoteMsg({ ok: false, text: "写文件被取消或失败：" + errMsg(e) });
    }
  };

  const pushReme = async () => {
    const st = getSettings();
    const list = course.notes || [];
    if (!list.length) return setNoteMsg({ ok: false, text: "这门课还没有笔记。" });
    // 串行最多 50 条，每条 15 秒超时；必须有进度和失败原因，否则用户只能干等
    const target = list.slice(-50);
    let ok = 0;
    const fails: string[] = [];
    setNoteMsg(null);
    setBusy('正在写入 ReMe…');
    try {
      for (let i = 0; i < target.length; i++) {
        const n = target[i];
        setBusy(`正在写入 ReMe…（${i + 1}/${target.length}）`);
        const r = await remeRemember(st, {
          text: `${course.name} · ${n.quote ? "「" + n.quote + "」" : ""}${n.body}`.slice(0, 1000),
          source: "crunchpass:note",
          tags: ["复习笔记", course.name],
          course: course.name,
        });
        if (r.ok) ok += 1;
        else if (r.error) fails.push(String(r.error));
        // 连续两条都失败说明地址或口令不对，别让用户等满 12 分钟
        if (!ok && fails.length >= 2) break;
      }
    } finally {
      setBusy('');
    }
    const why = [...new Set(fails)].slice(0, 2).join('；');
    setNoteMsg(
      ok
        ? { ok: true, text: `已写入 ${ok}/${target.length} 条笔记到 ReMe。${why ? ' 部分失败：' + why : ''}` }
        : { ok: false, text: why ? '写入失败：' + why : '写入失败，检查「设置 → ReMe 记忆」是否已启用。' },
    );
  };

  const importNotes = async (files: File[]) => {
    setNoteMsg(null);
    if (!files.length) return;
    const titles = course.points.map((p) => p.title);
    const out: Note[] = [];
    const now = Date.now();
    const push = (pid: string, parsed: ReturnType<typeof parseMarkdownNotes>) => {
      for (const n of parsed) {
        out.push({ id: "n_" + now.toString(36) + "_" + out.length, pointId: pid, createdAt: now + out.length, quote: n.quote, body: n.body, color: n.color, source: "import", tags: n.tags });
      }
    };
    try {
      for (const f of files) {
        const text = await readTextFile(f);
        // 单文件导出用「## 考点」，每考点一页用「# 考点」，两种都要认
        let sections = text.split(/^## /m);
        if (sections.length <= 1) sections = text.split(/^# /m);
        if (sections.length > 1) {
          for (const sec of sections.slice(1)) {
            const head = sec.split("\n")[0].trim();
            const title = matchPointTitle(titles, head);
            const hit = title ? course.points.find((p) => p.title === title) : undefined;
            const pid = hit ? hit.id : course.points[0] && course.points[0].id;
            if (pid) push(pid, parseMarkdownNotes(sec));
          }
        } else if (course.points[0]) {
          push(course.points[0].id, parseMarkdownNotes(text));
        }
      }
      if (!out.length) return setNoteMsg({ ok: false, text: "没读到批注。批注要写成 Callout（> [!note]）或 ==高亮==。" });
      // 同一份文件导两次不该翻倍：按「考点 + 原文 + 正文」去重
      let added = 0;
      await updateCourse(course.id, (c) => {
        const seen = new Set((c.notes || []).map((n) => n.pointId + "|" + (n.quote || "") + "|" + n.body));
        const fresh = out.filter((n) => !seen.has(n.pointId + "|" + (n.quote || "") + "|" + n.body));
        added = fresh.length;
        return { ...c, notes: [...(c.notes || []), ...fresh] };
      });
      setNoteMsg({ ok: true, text: `导入了 ${added} 条笔记${added < out.length ? `（${out.length - added} 条重复已跳过）` : ""}。` });
    } catch (e) {
      setNoteMsg({ ok: false, text: "导入失败：" + errMsg(e) });
    }
  };

  const saveFile = (text: string, filename: string, type: string) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const infoDirty = name.trim() !== course.name || desc !== course.description;

  return (
    <div className="manage">
      <section className="card">
        <h2>课程信息</h2>
        <div className="m-grid">
          <div>
            <label>课程名称</label>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="m-span">
            <label>考试范围 / 重点说明</label>
            <textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="例如：考第 1～8 章，题型有选择、填空、算法设计" />
          </div>
        </div>
        {infoDirty && (
          <div className="row end">
            <button className="btn ghost" onClick={() => { setName(course.name); setDesc(course.description); }}>放弃</button>
            <button className="btn primary" onClick={() => updateCourse(course.id, (c) => ({ ...c, name: name.trim() || c.name, description: desc }))}>保存</button>
          </div>
        )}
      </section>

      <section className="card">
        <div className="m-head">
          <div className="grow">
            <h2>课程资料</h2>
            <p className="muted small">上传课件、提纲或往年题后，讲解和出题会以资料为准，并标注出处。当前共 {course.materials.length} 份、{chunks.length} 个检索片段。</p>
          </div>
          <label className="btn primary">
            ＋ 添加资料
            <input
              type="file"
              multiple
              accept={ACCEPT}
              hidden
              onChange={(e) => {
                const fs = Array.from(e.target.files || []);
                e.target.value = ''; // 不清空就选不到同一个文件第二次
                void addFiles(fs);
              }}
            />
          </label>
        </div>
        {course.materials.length > 0 ? (
          <ul className="files m-files">
            {course.materials.map((m) => (
              <li key={m.id}>
                <span className="grow">{m.name}</span>
                <span className="muted small">{(m.chars / 1000).toFixed(1)} 千字</span>
                <button className="link danger" onClick={() => removeMaterial(m.id)}>移除</button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="m-empty">还没有资料。支持 PDF、Word(.docx)、Markdown、TXT，只在本机解析。</div>
        )}
        {busy && <div className="working"><span className="spinner" />{busy}</div>}
        {err && <div className="alert">{err}</div>}
        <div className="mrow">
          <div className="grow">
            <b>重新梳理考点</b>
            <small>加了新资料后，让 AI 按全部资料重新整理考点清单。</small>
          </div>
          <button className="btn" onClick={reOutline} disabled={!!busy}>重新梳理</button>
        </div>
        <div className="mrow">
          <div className="grow">
            <b>考点表（人工校对）</b>
            <small>导出成 CSV，用 Excel 改章节、占分、学习分钟和前置依赖后再导回。同名考点的掌握度会保留，复习计划需要重新生成。</small>
          </div>
          <div className="row">
            <button className="btn" onClick={() => saveFile(pointsToCsv(course.points), `${course.name}-考点表.csv`, 'text/csv;charset=utf-8')}>导出</button>
            <label className="btn">
              导入
              <input
                type="file"
                accept=".csv,.txt"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setErr('');
                  try {
                    const points = pointsFromCsv(await readTextFile(f), course.points);
                    if (!confirm(`读到 ${points.length} 个考点，替换当前的 ${course.points.length} 个？`)) return;
                    await updateCourse(course.id, (c) => ({ ...c, points, plan: undefined }));
                  } catch (er) {
                    setErr('考点表导入失败：' + errMsg(er));
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>备份与导出</h2>
        <div className="mrow">
          <div className="grow">
            <b>课程备份</b>
            <small>一个 .json 文件，可在另一台电脑或网页版「导入课程备份」，也可以发给同学共享考点和题目。</small>
          </div>
          <button className="btn" onClick={() => exportCourse(course)}>导出备份</button>
        </div>
        <div className="mrow">
          <div className="grow">
            <b>学习记录</b>
            <small>每一次作答（时间、考点、题型、对错、得分）导出成 CSV，可用于统计，不含身份信息。</small>
          </div>
          <button className="btn" onClick={() => saveFile(logToCsv(course), `${course.name}-学习记录.csv`, 'text/csv;charset=utf-8')}>导出 CSV</button>
        </div>
        <div className="mrow">
          <div className="grow">
            <b>笔记（{(course.notes || []).length} 条）</b>
            <small>笔记在学习页写：选中讲义里的一段话就能批注。这里导出成 Obsidian 能直接打开的 Markdown，也能把带批注的 Markdown 导回来。</small>
          </div>
          <div className="row wrap">
            <button className="btn" onClick={exportMd}>导出单文件</button>
            <button className="btn" onClick={exportFiles}>每个考点一个</button>
            <label className="btn">
              导入
              <input
                type="file"
                accept=".md,.markdown,.txt"
                multiple
                hidden
                onChange={(e) => {
                  const fs = Array.from(e.target.files || []);
                  e.target.value = '';
                  if (fs.length) void importNotes(fs);
                }}
              />
            </label>
            {getSettings().remeEnabled && <button className="btn" onClick={pushReme}>写入 ReMe</button>}
          </div>
        </div>
        {noteMsg && <div className={noteMsg.ok ? 'ok' : 'alert'}>{noteMsg.text}</div>}
      </section>

      <section className="card">
        <div className="m-head">
          <div className="grow">
            <h2>共享资料</h2>
            <p className="muted small">
              {getSettings().shareEnabled
                ? '发布时带上资料原文和检索片段，同名课程的人自动归到一起；不会上传笔记、答题记录和掌握度。'
                : '还没开启共享。到「设置 → 共享资料」打开开关、填上服务地址，就能发布本课程资料，也能引用同学共享的资料。'}
            </p>
          </div>
          <button className="btn" onClick={loadShared} disabled={!!busyShare}>{busyShare === 'list' ? '读取中…' : '看同学共享的资料'}</button>
        </div>
        {getSettings().shareEnabled && (
          <ul className="files m-files">
            {course.materials.map((m) => (
              <li key={m.id}>
                <span className="grow">{m.name}</span>
                <button className="link" disabled={!!busyShare} onClick={() => publish(m)}>发布到共享服务</button>
              </li>
            ))}
            {!course.materials.length && <li className="muted">还没有本地资料，先在上面的「课程资料」里添加文件。</li>}
          </ul>
        )}
        {shareErr && <div className="alert">{shareErr}</div>}
        {shared.length > 0 && (
          <ul className="files m-files">
            {shared.map((it) => (
              <li key={it.id}>
                <span className="grow">{it.name} <span className="muted small">{it.chunks} 段 · {it.owner} · {new Date(it.createdAt).toLocaleDateString()}</span></span>
                {it.imported || (course.sharedFrom || []).includes(it.id) ? (
                  <span className="muted small">已引用</span>
                ) : (
                  <button className="link" disabled={!!busyShare} onClick={() => importOne(it)}>引用到本课程</button>
                )}
              </li>
            ))}
          </ul>
        )}
        {sharedLoaded && !shared.length && <p className="muted small">这门课还没有人共享资料，你可以做第一个。</p>}
      </section>

      <section className="card m-danger">
        <div className="mrow">
          <div className="grow">
            <b>删除这门课程</b>
            <small>课程、资料、笔记和答题记录全部删除，无法撤销。需要的话先导出备份。</small>
          </div>
          <button className="btn danger" onClick={async () => { if (confirm(`删除课程「${course.name}」及其全部数据？此操作无法撤销。`)) { await deleteCourse(course.id); navigate('/'); } }}>删除课程</button>
        </div>
      </section>
    </div>
  );
}
