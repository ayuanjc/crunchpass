import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

// pdf.js 的中文字符映射表（cmaps）和标准字体不在 src 里，vite 不会处理，必须拷进 public/。
// 这里用 pdfjs-dist 的版本号做版本戳：升级依赖后自动重拷。
// 旧实现是「目标已存在就跳过」，于是升级 pdfjs-dist 后仍在用旧 cmaps，中文 PDF 抽不出字却不报错。
const pdfjsPkg = JSON.parse(fs.readFileSync('node_modules/pdfjs-dist/package.json', 'utf8')) as { version: string };
const stage = path.join('public', 'pdfjs');
const stamp = path.join(stage, '.version');
let staged = '';
try {
  staged = fs.readFileSync(stamp, 'utf8').trim();
} catch {
  /* 没有版本戳就当作需要重拷 */
}
if (staged !== pdfjsPkg.version) {
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  for (const dir of ['cmaps', 'standard_fonts']) {
    const src = path.join('node_modules', 'pdfjs-dist', dir);
    if (fs.existsSync(src)) fs.cpSync(src, path.join(stage, dir), { recursive: true });
  }
  fs.writeFileSync(stamp, pdfjsPkg.version);
}

// 生产构建注入 CSP：桌面版是 file:// 载入本地资源，不设 CSP 时任何注入点都能直接外连。
// 必须保留 style-src 'unsafe-inline'（KaTeX/Mermaid 与内联样式）和 worker-src blob:（mermaid 用 blob worker）。
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function cspPlugin() {
  return {
    name: 'crunchpass-csp',
    apply: 'build' as const,
    transformIndexHtml(html: string) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

// base: './' 让打包产物在 Electron 的 file:// 下也能正常加载
export default defineConfig({
  base: './',
  plugins: [react(), cspPlugin()],
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // 把重依赖拆开：首屏只需要 react + 应用代码，mermaid / pdfjs / mammoth 用到才加载
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('pdfjs-dist')) return 'pdfjs';
          if (id.includes('mermaid') || id.includes('/d3-') || id.includes('dagre') || id.includes('cytoscape')) return 'mermaid';
          if (id.includes('katex')) return 'katex';
          if (id.includes('mammoth')) return 'mammoth';
          if (id.includes('react')) return 'react';
          return 'vendor';
        },
      },
    },
  },
});
