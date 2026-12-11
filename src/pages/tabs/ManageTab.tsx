import { useState } from 'react';
import type { TabProps } from '../Course';
import { navigate } from '../../App';
import { genOutline } from '../../lib/ai';
import { ACCEPT, parseFile } from '../../lib/materials';
import { deleteCourse, exportCourse, getSettings, setChunks as persistChunks, updateCourse } from '../../lib/store';
import { errMsg } from '../../lib/util';
import { pointsFromCsv, pointsToCsv } from '../../lib/pointsCsv';
import { logToCsv } from '../../lib/logCsv';

export default function ManageTab({ course, chunks, setChunks }: TabProps) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [name, setName] = useState(course.name);
  const [desc, setDesc] = useState(course.description);

  const addFiles = async (files: File[]) => {
    if (!files.length) return;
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
    try {
      const all = chunks.filter((c) => c.materialId !== id);
      await persistChunks(course.id, all);
      setChunks(all);
      await updateCourse(course.id, (c) => ({ ...c, materials: c.materials.filter((m) => m.id !== id) }));
    } catch (e) {
      setErr(errMsg(e));
    }
  };

  const reOutline = async () => {
    if (!confirm('重新梳理会替换现有考点清单，已有的掌握度、讲义和计划都会清空（错题本保留）。继续吗？')) return;
    setBusy('AI 正在重新梳理考点…');
    setErr('');
    try {
      const points = await genOutline(getSettings(), { name: course.name, description: course.description }, chunks);
      await updateCourse(course.id, (c) => ({ ...c, points, lessons: {}, plan: undefined, diagnosed: false }));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="cols">
      <section className="card">
        <h2>课程资料</h2>
        {!course.materials.length && <p className="muted">还没有上传资料。上传课件、提纲或往年题后，讲解和出题会以资料为准，并标注出处。</p>}
        <ul className="files">
          {course.materials.map((m) => (
            <li key={m.id}>
              {m.name} <span className="muted small">{(m.chars / 1000).toFixed(1)} 千字</span>
              <button className="link danger" onClick={() => removeMaterial(m.id)}>移除</button>
            </li>
          ))}
        </ul>
        <label className="btn">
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
        <p className="muted small">共 {chunks.length} 个检索片段。添加资料后，如果想让考点清单也按新资料调整，点下面的「重新梳理考点」。</p>
        {busy && <div className="working"><span className="spinner" />{busy}</div>}
        {err && <div className="alert">{err}</div>}
      </section>

      <section className="card">
        <h2>课程信息</h2>
        <label>课程名称</label>
        <input value={name} onChange={(e) => setName(e.target.value)} />
        <label>考试范围 / 重点说明</label>
        <textarea rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} />
        <div className="row end">
          <button className="btn primary" onClick={() => updateCourse(course.id, (c) => ({ ...c, name: name.trim() || c.name, description: desc }))}>保存</button>
        </div>
        <hr />
        <div className="row wrap">
          <button className="btn" onClick={reOutline} disabled={!!busy}>重新梳理考点</button>
          <button className="btn" onClick={() => exportCourse(course)}>导出课程备份</button>
          <button
            className="btn"
            onClick={() => {
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([logToCsv(course)], { type: 'text/csv;charset=utf-8' }));
              a.download = `${course.name}-学习记录.csv`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 2000);
            }}
          >
            导出学习记录
          </button>
          <button className="btn danger" onClick={async () => { if (confirm(`删除课程「${course.name}」及其全部数据？此操作无法撤销。`)) { await deleteCourse(course.id); navigate('/'); } }}>删除课程</button>
        </div>
        <hr />
        <b>考点表（人工校对用）</b>
        <p className="muted small">导出成 CSV，用 Excel 校对章节、占分、学习分钟和前置依赖后再导回来。导回时同名考点的掌握度会保留；复习计划需要重新生成。</p>
        <p className="muted small">「导出学习记录」会把这门课每一次作答（时间、考点、题型、对错、得分）导出成 CSV，可用于实验统计和材料举证，不含任何身份信息。</p>
        <div className="row wrap">
          <button
            className="btn"
            onClick={() => {
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([pointsToCsv(course.points)], { type: 'text/csv;charset=utf-8' }));
              a.download = `${course.name}-考点表.csv`;
              a.click();
            }}
          >
            导出考点表
          </button>
          <label className="btn">
            导入校对后的考点表
            <input
              type="file"
              accept=".csv,.txt"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setErr('');
                try {
                  const points = pointsFromCsv(await f.text(), course.points);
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
        <p className="muted small">课程备份是一个 .json 文件，可以在另一台电脑或网页版里「导入课程备份」，也可以发给同学共享考点和题目。</p>
      </section>
    </div>
  );
}
