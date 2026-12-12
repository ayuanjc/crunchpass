// 页面顶部的一次性说明：第一次进入某个页面时告诉用户这页是干什么的，点「知道了」后不再显示
import { useState, type ReactNode } from 'react';
import { hasSeen, markSeen } from '../lib/ui';

export default function PageHint({ id, children }: { id: string; children: ReactNode }) {
  const [hidden, setHidden] = useState(() => hasSeen('hint:' + id));
  const [open, setOpen] = useState(false);
  if (hidden) return null;
  return (
    <div className={'page-hint' + (open ? ' open' : '')}>
      <span className="page-hint-icon">i</span>
      <div className="grow">{children}</div>
      <button className="link small" onClick={() => setOpen(!open)}>{open ? '收起' : '展开'}</button>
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
