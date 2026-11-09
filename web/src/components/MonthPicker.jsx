import { useEffect, useRef, useState } from 'react';

// Bộ chọn THÁNG tiếng Việt (thay cho <input type="month"> vốn hiện tiếng Anh).
// value: "YYYY-MM"  ·  onChange(nextValue)
export default function MonthPicker({ value, onChange, allowClear = false, placeholder = 'Chọn tháng', disabled = false }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const now = new Date();
  const [y, m] = (value || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
    .split('-').map(Number);
  const [viewYear, setViewYear] = useState(y || now.getFullYear());

  useEffect(() => {
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => { if (open) setViewYear(y || now.getFullYear()); /* eslint-disable-next-line */ }, [open]);

  const label = value ? `Tháng ${String(m).padStart(2, '0')}/${y}` : placeholder;
  const pick = (mm) => { onChange(`${viewYear}-${String(mm).padStart(2, '0')}`); setOpen(false); };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        className={`input flex items-center gap-2 min-w-[160px] justify-between ${disabled ? 'opacity-50' : ''}`}
      >
        <span className="flex items-center gap-2"><span>🗓️</span><span className="font-medium">{label}</span></span>
        <span className={`text-[10px] text-muted transition-transform ${open ? 'rotate-180' : ''}`}>▼</span>
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-64 bg-surface border border-grid rounded-xl shadow-lg p-3">
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={() => setViewYear((v) => v - 1)}
              className="px-2 py-1 rounded hover:bg-brand-50 text-ink-2">◀</button>
            <span className="font-semibold text-sm">Năm {viewYear}</span>
            <button type="button" onClick={() => setViewYear((v) => v + 1)}
              className="px-2 py-1 rounded hover:bg-brand-50 text-ink-2">▶</button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((mm) => {
              const selected = viewYear === y && mm === m;
              return (
                <button
                  key={mm}
                  type="button"
                  onClick={() => pick(mm)}
                  className={`py-1.5 rounded-lg text-sm transition-colors ${
                    selected ? 'bg-brand-600 text-white font-semibold' : 'text-ink-2 hover:bg-brand-50'}`}
                >
                  Th {mm}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between mt-3 pt-2 border-t border-grid text-sm">
            {allowClear
              ? <button type="button" onClick={() => { onChange(''); setOpen(false); }}
                  className="text-muted hover:text-ink">Xóa</button>
              : <span />}
            <button type="button"
              onClick={() => { onChange(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`); setOpen(false); }}
              className="text-brand-600 hover:underline font-medium">Tháng này</button>
          </div>
        </div>
      )}
    </div>
  );
}
