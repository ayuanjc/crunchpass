import { useRef, useState } from 'react';
import { navigate } from '../App';
import { courseStats } from '../lib/engine';
import { importCourse, loadError, useCourses, useSettings } from '../lib/store';
import { errMsg, fmtDay } from '../lib/util';
import Ring from '../components/Ring';
import { createDemoCourse } from '../lib/demoCourse';

export default function Home() {
  const courses = useCourses();
  const settings = useSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState('');
  const [demoBusy, setDemoBusy] = useState(false);

  const onImport = async (f?: File) => {
    if (!f) return;
    try {
      const c = await importCourse(f);
      navigate('/c/' + c.id);
    } catch (e) {
      setErr(errMsg(e));
    }
  };

  const startDemo = async () => {
    if (demoBusy) return;
    setDemoBusy(true);
    setErr('');
    try {
      const c = await createDemoCourse();
      navigate('/c/' + c.id);
    } catch (e) {
      setErr('创建示例课程失败：' + errMsg(e));
    } finally {
      setDemoBusy(false);
    }
  };

  // 缺 examDate 的旧数据不能让首页崩，排到最后
  const sorted = [...courses].sort((a, b) => (a.examDate || '9999-12-31').localeCompare(b.examDate || '9999-12-31'));

  return (
    <div className="page">
      {loadError && <div className="alert">{loadError}</div>}
      <section className="hero">
        <div>
          <h1>离考试还剩几天？先算清楚学哪些、放弃哪些</h1>
          <p>
            知舍 AI 不只教你怎么学，更帮你在有限时间里做取舍：摸底测出掌握度，按「占分 ÷ 耗时」排出每天的复习计划和放弃清单，再用讲义、图解和模拟卷把分数拿到手。
          </p>
          <div className="row">
            <button className="btn primary lg" onClick={startDemo} disabled={demoBusy}>
              {demoBusy ? '正在准备…' : settings.provider === 'demo' ? '一键体验（不用 Key）' : '体验示例课程'}
            </button>
            <button className={settings.provider === 'demo' ? 'btn lg' : 'btn primary lg'} onClick={() => navigate('/new')}>＋ 新建突击课程</button>
            <button className="btn ghost lg" onClick={() => fileRef.current?.click()}>导入课程备份</button>
            <input
              ref={fileRef}
              type="file"
              accept=".json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                // 先清空再导入：否则取消一次后，再选同一个文件不会再触发 change
                e.target.value = '';
                void onImport(f);
              }}
            />
          </div>
          {settings.provider === 'demo' && (
            <p className="note">
              当前为<b>演示模式</b>：可以直接新建一门课体验全流程（内容为内置示例）。要用真实 AI，请先到 <a href="#/settings">设置</a> 填写 API Key。
            </p>
          )}
          {err && <div className="alert">{err}</div>}
        </div>
        <ol className="steps-mini">
          <li><b>1</b>梳理考点</li>
          <li><b>2</b>摸底诊断</li>
          <li><b>3</b>复习计划</li>
          <li><b>4</b>引导学习</li>
          <li><b>5</b>模拟考试</li>
        </ol>
      </section>

      <h2 className="section-title">我的课程</h2>
      {!sorted.length && (
        <div className="empty">
          <p>还没有课程。</p>
          <p className="muted small">第一次用？先点上面的「一键体验」，不用 API Key 就能把五步流程走一遍。</p>
        </div>
      )}
      <div className="grid">
        {sorted.map((c) => {
          const st = courseStats(c);
          return (
            <a key={c.id} className="course-card" href={'#/c/' + c.id}>
              <Ring value={st.stablePct} label="已稳固分值" />
              <div className="grow">
                <h3>{c.name}</h3>
                <div className="muted">考试：{fmtDay(c.examDate)}</div>
                <div className={'countdown ' + (st.daysLeft <= 3 ? 'urgent' : '')}>
                  {st.daysLeft > 0 ? `还剩 ${st.daysLeft} 天` : st.daysLeft === 0 ? '今天考试' : '已考完'}
                </div>
                <div className="muted small">
                  {st.total} 个考点 · 已测 {st.tested} · 薄弱 {st.weak} · 已稳固 {st.mastered}
                </div>
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
}
