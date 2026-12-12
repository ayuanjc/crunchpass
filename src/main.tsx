import { createRoot } from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { getSettings, loadAll } from './lib/store';
import { applyTheme } from './lib/theme';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

// 读取本地数据失败也要把界面渲染出来，不能停在白屏
loadAll()
  .catch((e) => {
    console.error('读取本地数据失败：', e);
  })
  .finally(() => {
    applyTheme(getSettings().theme); // 先定主题再渲染，避免深色模式下闪一下白屏
    root.render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    );
  });
