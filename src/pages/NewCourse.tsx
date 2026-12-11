import { useState } from 'react';
import { navigate } from '../App';
import { genOutline } from '../lib/ai';
import { ACCEPT, parseFile } from '../lib/materials';
import { getSettings, saveCourse, setChunks } from '../lib/store';
import type { Chunk, Course, Material } from '../lib/types';
import { attachToPoints, parsePack, type PackResult } from '../lib/pack';
import { addDays, errMsg, todayStr, uid } from '../lib/util';

const EXAMPLES = ['数据结构', '高等数学（上）', '线性代数', '大学物理', '计算机组成原理', '概率论与数理统计', '马克思主义基本原理'];

export default function NewCourse() {
  const [name, setName] = useState('');
  const [examDate, setExamDate] = useState(addDays(todayStr(), 7));
  const [daily, setDaily] = useState(120);
  const [weekend, setWeekend] = useState(240);
  const [desc, setDesc] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [step, setStep] = useState('');
  const [err, setErr] = useState('');
  const [pack, setPack] = useState<PackResult | null>(null);
  const [goal, setGoal] = useState<'pass' | 'high'>('pass');
  const [consent, setConsent] = useState(false);
  const [creating, setCreating] = useState(false);

  const loadPack = async (f?: File) => {
    if (!f) return;
    setErr('');
    try {
      const p = parsePack(await f.text());
      setPack(p);
      setName(p.name);
      if (p.description) setDesc(p.description);
      if (p.examDate) setExamDate(p.examDate);
    } catch (e) {
      setErr('课程包读取失败：' + errMsg(e));
    }
  };

  const create = async () => {
    if (creating) return; // 连点两次会建出两门同名课
    if (!name.trim()) return setErr('请填写课程名称');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) return setErr('请选择考试日期');
    if (examDate < todayStr()) return setErr('考试日期已经过去了，请选今天或以后的日期');
    if ((files.length || pack) && !consent) return setErr('请先勾选资料使用确认');
    setErr('');
    setCreating(true);
    const id = uid('course_');
    const materials: Material[] = [...(pack?.materials || [])];
    let chunks: Chunk[] = [...(pack?.chunks || [])];
    try {
      for (let i = 0; i < files.length; i++) {
        setStep(`正在读取资料 ${i + 1}/${files.length}：${files[i].name}`);
        const r = await parseFile(files[i]);
        materials.push(r.material);
        chunks = chunks.concat(r.chunks);
      }
      setStep(files.length ? 'AI 正在阅读资料、梳理考点（约 30～60 秒）…' : 'AI 正在按常见教学大纲梳理考点…');
      const fullDesc = [desc.trim(), pack?.progressNote ? '课程进度：' + pack.progressNote : ''].filter(Boolean).join('\n');
      const points = pack?.points?.length ? pack.points : await genOutline(getSettings(), { name: name.trim(), description: fullDesc }, chunks);
      const course: Course = {
        id,
        name: name.trim(),
        description: desc.trim(),
        examDate,
        dailyMinutes: daily,
        weekendMinutes: weekend,
        goal,
        createdAt: Date.now(),
        materials,
        points,
        lessons: {},
        papers: [],
        wrong: [],
        chat: [],
        diagnosed: false,
        styleBank: pack?.questions.length ? attachToPoints(pack.questions, points) : undefined,
        progressNote: pack?.progressNote,
      };
      await setChunks(id, chunks);
      await saveCourse(course);
      navigate('/c/' + id + '/map');
    } catch (e) {
      setErr(errMsg(e));
      setStep('');
      setCreating(false);
    }
  };

  return (
    <div className="page narrow">
      <h1>新建突击课程</h1>
      <section className="card pack-card">
        <div className="row between">
          <div>
            <b>有课程包？</b>
            <span className="muted small">　从课堂平台导出的课件文字 + 随堂小测，一键带进来（格式见使用说明）</span>
          </div>
          <label className="btn ghost">
            导入课程包
            <input
              type="file"
              accept=".json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                void loadPack(f);
              }}
            />
          </label>
        </div>
        {pack && (
          <div className="ok">
            已读取课程包「{pack.name}」：{pack.points?.length ? `${pack.points.length} 个精标考点、` : ''}{pack.materials.length} 份课件（{pack.chunks.length} 个片段）、{pack.questions.length} 道校本真题{pack.progressNote ? `，进度：${pack.progressNote}` : ''}。真题会用来锚定 AI 的出题风格。
          </div>
        )}
      </section>
      <section className="card">
        <label>课程名称 *</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：数据结构" />
        <div className="chips">
          {EXAMPLES.map((x) => (
            <button key={x} className="chip" onClick={() => setName(x)}>{x}</button>
          ))}
        </div>

        <div className="row two">
          <div>
            <label>考试日期 *</label>
            <input type="date" value={examDate} min={todayStr()} onChange={(e) => setExamDate(e.target.value)} />
          </div>
          <div>
            <label>工作日每天可复习：{daily} 分钟</label>
            <input type="range" min={30} max={600} step={15} value={daily} onChange={(e) => setDaily(Number(e.target.value))} />
            <label>周末每天可复习：{weekend} 分钟</label>
            <input type="range" min={30} max={720} step={15} value={weekend} onChange={(e) => setWeekend(Number(e.target.value))} />
          </div>
        </div>

        <label>目标档位</label>
        <div className="seg">
          <button className={goal === 'pass' ? 'on' : ''} onClick={() => setGoal('pass')}>稳过保底</button>
          <button className={goal === 'high' ? 'on' : ''} onClick={() => setGoal('high')}>高分冲刺</button>
        </div>

        <label>考试范围 / 老师划的重点（选填，写得越具体越准）</label>
        <textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="例如：考第 1～8 章，第 4 章串不考；题型有选择、填空、算法设计；老师说哈夫曼树和最短路径必考。" />

        <label>课程资料（选填）：课件、讲义、复习提纲、往年题</label>
        <div
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            setFiles([...files, ...Array.from(e.dataTransfer.files)]);
          }}
        >
          <p>把文件拖到这里，或</p>
          <label className="btn ghost">
            选择文件
            <input
              type="file"
              multiple
              accept={ACCEPT}
              hidden
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                e.target.value = '';
                if (picked.length) setFiles([...files, ...picked]);
              }}
            />
          </label>
          <p className="muted small">支持 PDF、Word(.docx)、Markdown、TXT。文件只在本机解析，不会上传到任何服务器；出题和讲解时只会把相关片段发给你配置的大模型。</p>
        </div>
        {!!files.length && (
          <ul className="files">
            {files.map((f, i) => (
              <li key={i}>
                {f.name} <span className="muted">{(f.size / 1024).toFixed(0)} KB</span>
                <button className="link" onClick={() => setFiles(files.filter((_, j) => j !== i))}>移除</button>
              </li>
            ))}
          </ul>
        )}

        {(files.length > 0 || pack) && (
          <label className="check consent">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>本人确认对上传/导入的资料拥有合法的个人学习使用权；资料只保存在本机，不对外共享，也不用于公共题库。</span>
          </label>
        )}
        {err && <div className="alert">{err}</div>}
        {step ? (
          <div className="working"><span className="spinner" />{step}</div>
        ) : (
          <div className="row end">
            <button className="btn ghost" onClick={() => navigate('/')}>取消</button>
            <button className="btn primary" onClick={create} disabled={creating}>{creating ? '正在创建…' : '创建并梳理考点'}</button>
          </div>
        )}
      </section>
    </div>
  );
}
