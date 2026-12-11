import { createRoot } from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { loadAll } from './lib/store';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

// 读取本地数据失败也要把界面渲染出来，不能停在白屏
loadAll()
  .catch((e) => {
    console.error('读取本地数据失败：', e);
  })
  .finally(() => {
    root.render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    );
  });
