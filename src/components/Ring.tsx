export default function Ring({ value, label, size = 72 }: { value: number; label?: string; size?: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  const color = v < 40 ? 'var(--bad)' : v < 70 ? 'var(--warn)' : 'var(--good)';
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 72 72" width={size} height={size}>
        <circle cx="36" cy="36" r={r} fill="none" stroke="var(--line)" strokeWidth="7" />
        <circle className="ring-arc" cx="36" cy="36" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(c * v) / 100} ${c}`} transform="rotate(-90 36 36)" />
      </svg>
      <div className="ring-text">
        <b>{v}</b>
        {label && <small>{label}</small>}
      </div>
    </div>
  );
}
