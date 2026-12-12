import { useEffect, useState } from 'react';
import Home from './pages/Home';
import NewCourse from './pages/NewCourse';
import SettingsPage from './pages/Settings';
import CoursePage from './pages/Course';
import Help from './pages/Help';
import Diag from './pages/Diag';
import Onboarding from './components/Onboarding';
import ErrorBoundary from './components/ErrorBoundary';
import { hasSeen } from './lib/ui';
import { useSettings } from './lib/store';
import { applyTheme } from './lib/theme';

export function navigate(path: string) {
  location.hash = '#' + path;
}

function useHash() {
  const [h, setH] = useState(location.hash.slice(1) || '/');
  useEffect(() => {
    const f = () => setH(location.hash.slice(1) || '/');
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return h;
}

/** hash 里可能有不合法（或被人手改坏）的百分号编码，单段解码失败不能拖垮整页 */
function safeDecode(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

export default function App() {
  const path = useHash();
  const settings = useSettings();
  useEffect(() => applyTheme(settings.theme), [settings.theme]);
  const [welcome, setWelcome] = useState(() => !hasSeen('welcome'));
  const parts = path.split('/').filter(Boolean).map(safeDecode);

  let page;
  if (parts[0] === 'settings') page = <SettingsPage section={parts[1]} />;
  else if (parts[0] === 'help') page = <Help mode={parts[1]} />;
  else if (parts[0] === 'diag') page = <Diag />;
  else if (parts[0] === 'new') page = <NewCourse />;
  else if (parts[0] === 'c' && parts[1]) page = <CoursePage id={parts[1]} tab={parts[2] || ''} arg={parts[3]} />;
  else page = <Home />;

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/">
          <img src="./favicon.png" alt="" />
          <span>知舍 AI</span>
          <small>CrunchPass · 考前运筹取舍复习</small>
        </a>
        <div className="grow" />
        {settings.provider === 'demo' && (
          <a className="demo-pill" href="#/settings" title="当前为演示模式，内容为内置示例">演示模式<span className="hide-sm"> · 去填 API Key</span></a>
        )}
        <a className={'nav ' + (!parts[0] ? 'on' : '')} href="#/">我的课程</a>
        <a className={'nav ' + (parts[0] === 'help' ? 'on' : '')} href="#/help">使用文档</a>
        <a className={'nav ' + (parts[0] === 'settings' ? 'on' : '')} href="#/settings">设置</a>
      </header>
      <main>
        <ErrorBoundary resetKey={path}>{page}</ErrorBoundary>
      </main>
      {welcome && <Onboarding onClose={() => setWelcome(false)} />}
    </div>
  );
}
