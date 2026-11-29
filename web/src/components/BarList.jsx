import { useState } from 'react';
import { formatVND } from '../utils/format';

/**
 * Biểu đồ thanh ngang 1 chuỗi, phong cách gọn (nhãn + giá trị + % + thanh mảnh bo tròn).
 */
export default function BarList({ title, items, valueFormatter = formatVND, maxItems = 8, showPercent = true }) {
  const [hover, setHover] = useState(null);
  const data = (items || []).slice(0, maxItems);
  const max = Math.max(...data.map((d) => Math.abs(d.value)), 1);
  const total = data.reduce((a, d) => a + Math.abs(d.value), 0) || 1;
  const dropped = (items?.length || 0) - data.length;

  return (
    <div className="card p-5">
      <h3 className="card-title mb-4">{title}</h3>
      <div className="space-y-3.5">
        {data.map((d, i) => {
          const pct = (Math.abs(d.value) / total) * 100;
          const w = (Math.abs(d.value) / max) * 100;
          return (
            <div key={d.name} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <div className="flex items-baseline justify-between mb-1.5 gap-3">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-[3px] bg-brand-500 shrink-0" />
                  <span className="text-[13px] text-ink font-medium truncate">{d.name}</span>
                </span>
                <span className="flex items-baseline gap-2 whitespace-nowrap">
                  <span className="text-[13px] font-bold tabular-nums text-ink">{valueFormatter(d.value)}</span>
                  {showPercent && <span className="text-[11px] font-medium text-muted tabular-nums w-10 text-right">{pct.toFixed(1)}%</span>}
                </span>
              </div>
              <div className="h-2 rounded-full bg-brand-50 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${w}%`,
                    background: hover === i
                      ? 'linear-gradient(90deg,var(--color-brand-500),var(--color-brand-700))'
                      : 'linear-gradient(90deg,var(--color-brand-400),var(--color-brand-500))',
                  }}
                />
              </div>
            </div>
          );
        })}
        {dropped > 0 && <div className="text-[11px] text-muted pt-1">+ {dropped} mục khác</div>}
        {!data.length && <div className="text-sm text-muted py-6 text-center">Chưa có dữ liệu</div>}
      </div>
    </div>
  );
}
