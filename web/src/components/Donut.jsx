/**
 * Biểu đồ donut SVG. segments = [{ label, value, color }]. Hiện tổng ở giữa.
 */
export default function Donut({ segments = [], centerLabel = '', size = 170, thickness = 22 }) {
  const total = segments.reduce((a, s) => a + (s.value || 0), 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const cx = size / 2;
  let offset = 0;

  return (
    <div className="flex items-center justify-center">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--color-brand-50)" strokeWidth={thickness} />
        {total > 0 && segments.map((s) => {
          const frac = (s.value || 0) / total;
          const len = frac * c;
          const el = (
            <circle
              key={s.label}
              cx={cx} cy={cx} r={r} fill="none"
              stroke={s.color} strokeWidth={thickness}
              strokeDasharray={`${len} ${c - len}`}
              strokeDashoffset={-offset}
              strokeLinecap="butt"
            />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="absolute text-center">
        <div className="text-2xl font-bold text-ink tabular-nums leading-none">{total}</div>
        {centerLabel && <div className="text-[11px] text-muted mt-1">{centerLabel}</div>}
      </div>
    </div>
  );
}
