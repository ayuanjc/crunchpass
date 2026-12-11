// SVG → PNG：图解和思维导图共用。用 canvas 重新栅格化，导出 2 倍图便于贴进笔记。
export async function svgToPng(src: string, filename: string, scale = 2): Promise<void> {
  const text = (src || '').trim();
  if (!text) throw new Error('这张图还没画出来');

  // 用 DOM 解析，避免手改字符串造成重复属性（SVG 是严格 XML）
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const el = doc.documentElement;
  if (!el || el.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
    throw new Error('图形数据不完整，无法转成图片');
  }

  // 尺寸兜底：优先 width/height，其次 viewBox，最后给个默认值
  const vb = (el.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  let w = parseFloat(el.getAttribute('width') || '') || 0;
  let h = parseFloat(el.getAttribute('height') || '') || 0;
  if (!(w > 0) && vb.length === 4 && vb[2] > 0) w = vb[2];
  if (!(h > 0) && vb.length === 4 && vb[3] > 0) h = vb[3];
  if (!(w > 0)) w = 1200;
  if (!(h > 0)) h = 800;

  el.setAttribute('width', String(Math.round(w)));
  el.setAttribute('height', String(Math.round(h)));
  if (!el.getAttribute('xmlns')) el.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const out = new XMLSerializer().serializeToString(el);

  const url = URL.createObjectURL(new Blob([out], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('图形转图片失败（含外部图片或字体时可能发生）'));
      img.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前环境不支持画布导出');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = filename;
    a.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
