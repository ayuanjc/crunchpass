// 页面顶部的一次性说明：第一次进入某个页面时告诉用户这页是干什么的，点「知道了」后不再显示
// 文字超过两行时默认折叠，并显示「展开 / 收起」；两行以内不显示这个按钮
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { hasSeen, markSeen } from '../lib/ui';

export default function PageHint({ id, children }: { id: string; children: ReactNode }) {
  const [hidden, setHidden] = useState(() => hasSeen('hint:' + id));
  const [open, setOpen] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = body.current;
    if (!el) return;
    // 只在折叠状态下测量：内容高度超过折叠高度才需要按钮
    const measure = () => {
      if (!el.parentElement?.classList.contains('open')) setOverflow(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hidden]);

  if (hidden) return null;
  return (
    <div className={'page-hint' + (open ? ' open' : '')}>
      <span className="page-hint-icon">i</span>
      <div className="grow" ref={body}>{children}</div>
      {(overflow || open) && (
        <button className="link small" onClick={() => setOpen(!open)}>{open ? '收起' : '展开'}</button>
      )}
      <button
        className="link small"
        onClick={() => {
          markSeen('hint:' + id);
          setHidden(true);
        }}
      >
        知道了
      </button>
    </div>
  );
}
