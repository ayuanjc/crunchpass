import { useEffect, useState } from 'react';
import { navigate } from '../App';
import { genOutline } from '../lib/ai';
import { ACCEPT, parseFile } from '../lib/materials';
import { getSettings, saveCourse, setChunks, useSettings } from '../lib/store';
import type { Chunk, Course, Material } from '../lib/types';
import { attachToPoints, parsePack, type PackResult } from '../lib/pack';
import { addDays, errMsg, todayStr, uid } from '../lib/util';
import { COLLEGES, contextOf, findMajor, majorsOf } from '../lib/catalog';
import { builtCourseNames, findSyllabus, loadSyllabus, looseCourseName, syllabusToPoints } from '../lib/syllabus';
import { parseTimetable, rankParsed, type ParsedCourse } from '../lib/timetable';
import { fetchRoster } from '../lib/roster';

const EXAMPLES = ['数据结构', '高等数学（上）', '线性代数', '大学物理', '计算机组成原理', '概率论与数理统计', '马克思主义基本原理'];

export default function NewCourse() {
  const settings = useSettings();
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
  const [college, setCollege] = useState('');
  const [major, setMajor] = useState('');
  const [builtSet, setBuiltSet] = useState<Set<string>>(new Set());
  const [showPaste, setShowPaste] = useState(false);
  const [tt, setTt] = useState('');
  const [parsed, setParsed] = useState<ParsedCourse[]>([]);
  const [parseTried, setParseTried] = useState(false);
  const [rosterBusy, setRosterBusy] = useState(false);

  const doParse = () => {
    const list = rankParsed(parseTimetable(tt));
    setParsed(list);
    setParseTried(true);
  };

  // 从用户自建课表服务直接拉本人本学期课程（设置里填了地址才可用）
  const pullRoster = async () => {
    if (rosterBusy) return;
    const st = getSettings();
    if (!st.rosterUrl) {
      setShowPaste(true);
      setErr('还没填课表服务地址：到「设置 → 课表服务」填上你自己的服务地址，就能一键读出本人本学期课程。没有服务也行，把课表文字粘进来一样能识别。');
      return;
    }
    setRosterBusy(true);
    setErr('');
    try {
      const list = await fetchRoster({ baseUrl: st.rosterUrl, token: st.rosterToken });
      setParsed(list);
      setParseTried(true);
      setShowPaste(true);
      if (list.length === 1) setName(list[0].name);
    } catch (e) {
      setErr(errMsg(e) + '（也可以直接把课表文字粘进来）');
    } finally {
      setRosterBusy(false);
    }
  };

  // 挂载时就预热考点库：用户选学院/专业时数据已在内存，点课程不用等下载
  useEffect(() => {
    void loadSyllabus();
  }, []);

  // 选定专业后标出哪些课已经内置考点（选中即秒建，不用等 AI、不用填 Key）
  useEffect(() => {
    let alive = true;
    if (!college || !major) {
      setBuiltSet(new Set());
      return;
    }
    builtCourseNames(college, major)
      .then((s) => { if (alive) setBuiltSet(s); })
      .catch(() => {});
    return () => { alive = false; };
  }, [college, major]);

  // 选了学院+专业后：课程推荐换成该专业真实课程，考点梳理带上课程体系语境
  const majorInfo = college && major ? findMajor(college, major) : undefined;
  const majorCourses = majorInfo ? Array.from(new Set([...majorInfo.core, ...majorInfo.elective])).slice(0, 24) : [];
  // 内置判定走宽松名：catalog 里的「机械制图Ⅰ」「机械制图Ⅱ」与考点库里的「机械制图Ⅰ/Ⅱ」应视为同一门
  const hasBuilt = (name: string) => builtSet.has(name) || builtSet.has(looseCourseName(name));
  const majorMeta = majorInfo ? majorInfo.meta + ' · ' + majorInfo.core.length + ' 门核心课程' : '';

  const loadPack = async (f?: File) => {
    if (!f) return;
    setErr('');
    // 40MB 是字符上限，中文 3 字节/字，文件本身超过 20MB 时 JSON.parse 会先吃掉几百 MB 内存
    if (f.size > 20 * 1024 * 1024) return setErr('课程包文件超过 20MB，请拆分后再导入');
    try {
      const p = await parsePack(await f.text());
      if (p.truncated) {
        setErr('已导入，但课程包偏大：丢掉 ' + p.truncated.chunks + ' 个文本块' + (p.truncated.pages ? '、' + p.truncated.pages + ' 页' : '') + '。要完整内容请拆成多个课程包。');
      }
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
      // 优先级：课程包自带精标考点 > 内置考点骨架（零等待、零 Key） > AI 现场梳理
      const built = pack?.points?.length ? null : await findSyllabus(college, major, name.trim());
      setStep(built ? '正在装载这门课的内置考点…' : files.length ? 'AI 正在阅读资料、梳理考点（约 30～60 秒）…' : 'AI 正在按常见教学大纲梳理考点…');
      const ctx = majorInfo ? contextOf(majorInfo, name.trim() || undefined) : '';
      const fullDesc = [ctx, desc.trim(), pack?.progressNote ? '课程进度：' + pack.progressNote : ''].filter(Boolean).join('\n');
      const points = pack?.points?.length ? pack.points : built ? syllabusToPoints(built) : await genOutline(getSettings(), { name: name.trim(), description: fullDesc }, chunks);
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

  const noAi = settings.provider === 'demo' ? 'demo' : !settings.apiKey && !/localhost|127\.0\.0\.1/.test(settings.baseUrl) ? 'nokey' : '';

  return (
    <div className="page narrow">
      <h1>新建突击课程</h1>
      {noAi && (
        <div className="next-bar warn">
          <span className="next-tag">注意</span>
          <span className="grow">
            {noAi === 'demo'
              ? '现在是演示模式：能建课，但讲义和题目都是固定的占位示例，不能真正复习这门课。'
              : '还没填 API Key：课程能建，但之后出题、讲解都会失败。'}
          </span>
          <button className="btn sm primary" onClick={() => navigate('/settings/model')}>去填 Key →</button>
        </div>
      )}
      <section className="card pack-card shortcuts">
        <div className="sc-title">选填 · 更快的建课方式，没有就直接跳到下面填课程名</div>
        <div className="row between">
          <div>
            <b>有课程包？</b>
            <span className="muted small">　从课堂平台导出的课件文字 + 随堂小测，一键带进来（格式见使用文档）</span>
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
        <div className="sc-sep" />
        <div className="row between">
          <div>
            <b>不知道课叫什么？粘贴课表自动识别</b>
            <p className="muted small">从教务系统或课表 App 里把课程列表整段复制进来，一行一门、或者直接贴表格都行。</p>
          </div>
          <div className="row">
            <button className="btn sm ghost" onClick={pullRoster} disabled={rosterBusy}>
              {rosterBusy ? '读取中…' : '读取我的课表'}
            </button>
            <button className="btn sm ghost" onClick={() => setShowPaste(!showPaste)}>{showPaste ? '收起' : '粘贴课表'}</button>
          </div>
        </div>
        {showPaste && (
          <>
            <textarea
              rows={5}
              value={tt}
              onChange={(e) => setTt(e.target.value)}
              placeholder={'例如：\n数据结构与算法\n离散数学\n计算机组成与系统结构\n大学英语（张老师）'}
            />
            <div className="row">
              <button className="btn primary sm" onClick={doParse} disabled={!tt.trim()}>识别课程</button>
              {parsed.length > 0 && <span className="muted small">识别到 {parsed.length} 门，点一门就填进课程名称</span>}
            </div>
            {parsed.length > 0 && (
              <div className="chips">
                {parsed.map((c) => (
                  <button key={c.name} className="chip" onClick={() => { setName(c.name); setShowPaste(false); }}>
                    {hasBuilt(c.name) ? '✓ ' : ''}{c.name}
                    {c.teacher ? <span className="muted small">（{c.teacher}）</span> : null}
                  </button>
                ))}
              </div>
            )}
            {parseTried && !parsed.length && <p className="muted small">没识别出课程名。可以先试试一行只贴一个课程名。</p>}
          </>
        )}
      </section>

      <section className="card">
        <div className="row between">
          <b>我是本校学生：先选学院专业</b>
          {(college || major) && <button className="link" onClick={() => { setCollege(''); setMajor(''); }}>清除</button>}
        </div>
        <p className="muted small">选了专业，下面的推荐课程会变成这个专业的真实课程，点一门就能开始；梳理考点时会带上该专业的课程体系，比只填课名准得多。</p>
        <div className="row two">
          <div>
            <label>学院</label>
            <select value={college} onChange={(e) => { setCollege(e.target.value); setMajor(''); }}>
              <option value="">请选择学院</option>
              {COLLEGES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label>专业</label>
            <select value={major} onChange={(e) => setMajor(e.target.value)} disabled={!college}>
              <option value="">{college ? '请选择专业' : '先选学院'}</option>
              {majorsOf(college).map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}
            </select>
          </div>
        </div>
        {majorMeta && <p className="muted small">已选：{major}（{majorMeta}）</p>}
      </section>

      <section className="card">
        <label>课程名称 *</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：数据结构" />
        <div className="chips">
          {(majorCourses.length ? majorCourses : EXAMPLES).map((x) => (
            <button key={x} className="chip" onClick={() => setName(x)}>{hasBuilt(x) ? '✓ ' : ''}{x}</button>
          ))}
        </div>
        {builtSet.size > 0 && (
          <p className="muted small">打 ✓ 的 {builtSet.size} 门课已内置考点骨架，选中后创建只需几秒，也不消耗模型额度；其余课程由 AI 现场梳理（约 30～60 秒）。</p>
        )}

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
