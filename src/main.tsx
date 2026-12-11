import { createRoot } from 'react-dom/client';
import App from './App';
import { loadAll } from './lib/store';
import './styles.css';

loadAll().finally(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});
