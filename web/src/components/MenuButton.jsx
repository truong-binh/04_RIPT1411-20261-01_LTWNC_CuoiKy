import Icon from './Icon';
import { useEffect, useRef, useState } from 'react';

// Nút gộp nhiều thao tác cùng loại: bấm mở danh sách lựa chọn (có mô tả), chọn 1 mục để chạy
// items: [{ icon, label, desc, onClick, disabled }]
export default function MenuButton({ label, items, className = 'btn btn-outline', busy = false }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" className={className} disabled={busy} onClick={() => setOpen((o) => !o)}>
        {label} <span className="text-[10px] opacity-70">▾</span>
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-80 card shadow-lg p-1.5">
          {items.map((it) => (
            <button key={it.label} type="button" disabled={it.disabled}
              onClick={() => { setOpen(false); it.onClick(); }}
              className="w-full text-left flex gap-3 px-3 py-2 rounded-lg hover:bg-page disabled:opacity-50">
              <span className="text-base leading-5"><Icon name={it.icon} /></span>
              <span>
                <span className="block text-[13px] font-semibold text-ink">{it.label}</span>
                {it.desc && <span className="block text-[11px] text-muted leading-snug">{it.desc}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
