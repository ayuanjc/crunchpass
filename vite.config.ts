import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';

// 把 pdf.js 的中文字符映射表（cmaps）和标准字体复制到 public/，否则部分中文 PDF 抽不出文字
for (const dir of ['cmaps', 'standard_fonts']) {
  const src = `node_modules/pdfjs-dist/${dir}`;
  const dst = `public/pdfjs/${dir}`;
  if (fs.existsSync(src) && !fs.existsSync(dst)) fs.cpSync(src, dst, { recursive: true });
}

// base: './' 让打包产物在 Electron 的 file:// 下也能正常加载
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', chunkSizeWarningLimit: 4000 },
});
