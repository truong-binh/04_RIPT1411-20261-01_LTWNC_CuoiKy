import { useEffect, useRef, useState } from 'react';

const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Các preset trả về { from, to, label }
export function presetRange(key) {
  const now = new Date();
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const minus = (n) => { const x = new Date(d0); x.setDate(x.getDate() - n); return x; };
  switch (key) {
    case 'today': return { from: iso(d0), to: iso(d0), label: 'Hôm nay' };
    case 'yesterday': { const y = minus(1); return { from: iso(y), to: iso(y), label: 'Hôm qua' }; }
    case 'last7': return { from: iso(minus(6)), to: iso(d0), label: '7 ngày qua' };
    case 'last30': return { from: iso(minus(29)), to: iso(d0), label: '30 ngày qua' };
    case 'last90': return { from: iso(minus(89)), to: iso(d0), label: '90 ngày qua' };
    case 'lastMonth': {
      const f = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const l = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: iso(f), to: iso(l), label: 'Tháng trước' };
    }
    case 'thisMonth':
    default: {
      const f = new Date(now.getFullYear(), now.getMonth(), 1);
      const l = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { from: iso(f), to: iso(l), label: 'Tháng này' };
    }
  }
}

const PRESETS = [
  ['today', 'Hôm nay'], ['yesterday', 'Hôm qua'],
  ['last7', '7 ngày qua'], ['last30', '30 ngày qua'], ['last90', '90 ngày qua'],
  ['thisMonth', 'Tháng này'], ['lastMonth', 'Tháng trước'],
];

const fmtVN = (s) => (s ? s.split('-').reverse().join('/') : '');

export default function DateRangePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const label = value.label || `${fmtVN(value.from)} – ${fmtVN(value.to)}`;

  const pick = (key) => { onChange(presetRange(key)); setOpen(false); };
  const setCustom = (field, v) => onChange({ ...value, [field]: v, label: null });

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="input flex items-center gap-2 min-w-[180px] justify-between"
      >
        <span className="flex items-center gap-2">
          <span>🗓️</span>
          <span className="font-medium">{label}</span>
        </span>
        <span className={`text-[10px] text-muted transition-transform ${open ? 'rotate-180' : ''}`}>▼</span>
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-64 bg-surface border border-grid rounded-xl shadow-lg overflow-hidden">
          <div className="py-1">
            {PRESETS.map(([key, text]) => (
              <button
                key={key}
                onClick={() => pick(key)}
                className={`w-full text-left px-4 py-2 text-sm hover:bg-brand-50 transition-colors ${
                  value.label === text ? 'text-brand-600 font-medium bg-brand-50/60' : 'text-ink-2'
                }`}
              >
                {text}
              </button>
            ))}
          </div>
          <div className="border-t border-grid p-3 space-y-2">
            <div className="section-label">Khoảng tuỳ chọn</div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted w-7">Từ</span>
              <input type="date" value={value.from} max={value.to}
                onChange={(e) => setCustom('from', e.target.value)} className="input !py-1.5 flex-1" />
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted w-7">Đến</span>
              <input type="date" value={value.to} min={value.from}
                onChange={(e) => setCustom('to', e.target.value)} className="input !py-1.5 flex-1" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
