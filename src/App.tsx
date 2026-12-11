import { useEffect, useState } from 'react';
import Home from './pages/Home';
import NewCourse from './pages/NewCourse';
import SettingsPage from './pages/Settings';
import CoursePage from './pages/Course';
import Help from './pages/Help';
import Onboarding from './components/Onboarding';
import { hasSeen } from './lib/ui';
import { useSettings } from './lib/store';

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

export default function App() {
  const path = useHash();
  const settings = useSettings();
  const [welcome, setWelcome] = useState(() => !hasSeen('welcome'));
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);

  let page;
  if (parts[0] === 'settings') page = <SettingsPage />;
  else if (parts[0] === 'help') page = <Help />;
  else if (parts[0] === 'new') page = <NewCourse />;
  else if (parts[0] === 'c' && parts[1]) page = <CoursePage id={parts[1]} tab={parts[2] || 'overview'} arg={parts[3]} />;
  else page = <Home />;

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/">
          <img src="./favicon.svg" alt="" />
          <span>知舍 AI</span>
          <small>CrunchPass · 考前运筹取舍复习</small>
        </a>
        <div className="grow" />
        {settings.provider === 'demo' && (
          <a className="demo-pill" href="#/settings" title="当前为演示模式，内容为内置示例">演示模式<span className="hide-sm"> · 去填 API Key</span></a>
        )}
        <a className={'nav ' + (!parts[0] ? 'on' : '')} href="#/">我的课程</a>
        <a className={'nav ' + (parts[0] === 'help' ? 'on' : '')} href="#/help">使用说明</a>
        <a className={'nav ' + (parts[0] === 'settings' ? 'on' : '')} href="#/settings">设置</a>
      </header>
      <main>{page}</main>
      {welcome && <Onboarding onClose={() => setWelcome(false)} />}
    </div>
  );
}
