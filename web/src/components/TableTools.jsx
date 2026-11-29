import Icon from './Icon';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EMPTY, norm, textOf } from '../utils/useTableView';

// Ô tìm kiếm chung cho bảng: gõ là lọc ngay, kèm số dòng + nút xoá lọc
export function TableSearch({ t, placeholder = 'Tìm theo mọi cột…', className = '' }) {
  const nFilters = Object.keys(t.filters).length;
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div className="relative w-[260px] shrink-0">
        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted text-xs"><Icon name="search" size={16} /></span>
        <input
          value={t.q}
          onChange={(e) => t.setQ(e.target.value)}
          placeholder={placeholder}
          className="input w-full !pl-8 !pr-7"
        />
        {t.q && (
          <button type="button" onClick={() => t.setQ('')} title="Xoá tìm kiếm"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink text-sm">×</button>
        )}
      </div>
      <span className="text-xs text-muted whitespace-nowrap tabular-nums">
        {t.rows.length === t.total ? `${t.total} dòng` : `Đang hiện ${t.rows.length} / ${t.total} dòng`}
        {nFilters > 0 && ` · lọc ${nFilters} cột`}
      </span>
      {t.active && (
        <button type="button" onClick={t.clear} className="text-xs text-brand-600 hover:underline whitespace-nowrap">
          Xoá lọc & sắp xếp
        </button>
      )}
    </div>
  );
}

// Tiêu đề cột: bấm tên để sắp xếp (tăng → giảm → bỏ), nút ▾ để lọc như Excel
export function Th({ t, k, children, className = '', ...rest }) {
  const c = t.cols[k];
  const [open, setOpen] = useState(null); // {top, left}
  const btn = useRef(null);
  if (!c) return <th className={className} {...rest}>{children}</th>;
  const sorted = t.sort?.key === k ? t.sort.dir : 0;
  const filtered = !!t.filters[k];
  const canSort = c.sort !== false;
  const canFilter = c.filter !== false;
  const right = /text-right/.test(className);
  const openMenu = (e) => {
    e.stopPropagation();
    const r = btn.current.getBoundingClientRect();
    const w = 260;
    setOpen(open ? null : { top: r.bottom + 4, left: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) });
  };
  return (
    <th className={className} {...rest}>
      <span className={`inline-flex items-center gap-1 ${right ? 'flex-row-reverse' : ''}`}>
        <span
          className={canSort ? 'cursor-pointer select-none hover:text-ink' : ''}
          onClick={canSort ? () => t.sortBy(k) : undefined}
          title={canSort ? 'Bấm để sắp xếp' : undefined}
        >
          {children}
        </span>
        {sorted !== 0 && <span className="text-brand-600">{sorted === 1 ? '▲' : '▼'}</span>}
        {canFilter && (
          <button ref={btn} type="button" onClick={openMenu} title="Lọc cột"
            className={`px-1 rounded leading-none ${filtered ? 'bg-brand-600 text-white' : 'text-muted hover:bg-grid'}`}>
            ▾
          </button>
        )}
      </span>
      {open && createPortal(
        <FilterMenu t={t} c={c} pos={open} onClose={() => setOpen(null)} />,
        document.body,
      )}
    </th>
  );
}

function FilterMenu({ t, c, pos, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);
  const isRange = c.type === 'num' || c.type === 'date';
  const numText = c.type === 'num';
  return (
    <div ref={ref} style={{ position: 'fixed', top: pos.top, left: pos.left, width: 260, zIndex: 60 }}
      className="card shadow-lg p-3 text-[13px] normal-case tracking-normal font-normal text-ink space-y-2">
      {c.sort !== false && (
        <div className="flex gap-1.5">
          <button type="button" className="btn btn-outline !py-1 !px-2 flex-1 text-xs" onClick={() => { t.sortBy(c.key, 1); onClose(); }}>
            {numText ? '↑ Nhỏ → lớn' : c.type === 'date' ? '↑ Cũ → mới' : '↑ A → Z'}
          </button>
          <button type="button" className="btn btn-outline !py-1 !px-2 flex-1 text-xs" onClick={() => { t.sortBy(c.key, -1); onClose(); }}>
            {numText ? '↓ Lớn → nhỏ' : c.type === 'date' ? '↓ Mới → cũ' : '↓ Z → A'}
          </button>
        </div>
      )}
      {isRange ? <RangeFilter t={t} c={c} onClose={onClose} /> : <ValueFilter t={t} c={c} onClose={onClose} />}
    </div>
  );
}

function RangeFilter({ t, c, onClose }) {
  const cur = t.filters[c.key] || {};
  const [min, setMin] = useState(cur.min ?? '');
  const [max, setMax] = useState(cur.max ?? '');
  const type = c.type === 'date' ? 'date' : 'number';
  const apply = () => { t.setFilter(c.key, min === '' && max === '' ? null : { min, max }); onClose(); };
  return (
    <>
      <div className="grid grid-cols-2 gap-1.5">
        <label className="text-xs text-muted">Từ<input type={type} value={min} onChange={(e) => setMin(e.target.value)} className="input w-full !py-1" /></label>
        <label className="text-xs text-muted">Đến<input type={type} value={max} onChange={(e) => setMax(e.target.value)} className="input w-full !py-1" /></label>
      </div>
      <div className="flex justify-between pt-1">
        <button type="button" className="text-xs text-brand-600 hover:underline" onClick={() => { t.setFilter(c.key, null); onClose(); }}>Bỏ lọc cột</button>
        <button type="button" className="btn btn-primary !py-1 !px-3 text-xs" onClick={apply}>Áp dụng</button>
      </div>
    </>
  );
}

function ValueFilter({ t, c, onClose }) {
  // Giá trị lấy từ toàn bộ dữ liệu của bảng (không chỉ dòng đang hiện) kèm số lần xuất hiện
  const values = useMemo(() => {
    const m = new Map();
    for (const r of t.all) { const v = textOf(c, r); m.set(v, (m.get(v) || 0) + 1); }
    return [...m.entries()].sort((a, b) => (a[0] === EMPTY) - (b[0] === EMPTY) || a[0].localeCompare(b[0], 'vi', { numeric: true }));
  }, [t.all, c]);
  const cur = t.filters[c.key]?.in;
  const [sel, setSel] = useState(() => new Set(cur || values.map(([v]) => v)));
  const [s, setS] = useState('');
  const shown = values.filter(([v]) => !s || norm(v).includes(norm(s)));
  const toggle = (v) => setSel((x) => { const n = new Set(x); n.has(v) ? n.delete(v) : n.add(v); return n; });
  const allShown = shown.every(([v]) => sel.has(v));
  const toggleAll = () => setSel((x) => {
    const n = new Set(x);
    shown.forEach(([v]) => (allShown ? n.delete(v) : n.add(v)));
    return n;
  });
  const apply = () => {
    t.setFilter(c.key, sel.size === values.length ? null : { in: [...sel] });
    onClose();
  };
  return (
    <>
      <input autoFocus value={s} onChange={(e) => setS(e.target.value)} placeholder="Tìm giá trị…" className="input w-full !py-1" />
      <label className="flex items-center gap-2 px-1 font-medium cursor-pointer">
        <input type="checkbox" checked={allShown} onChange={toggleAll} />
        {s ? 'Chọn tất cả kết quả' : 'Chọn tất cả'}
      </label>
      <div className="max-h-56 overflow-y-auto scroll-thin border-t border-grid pt-1">
        {shown.map(([v, n]) => (
          <label key={v} className="flex items-center gap-2 px-1 py-0.5 rounded hover:bg-page cursor-pointer">
            <input type="checkbox" checked={sel.has(v)} onChange={() => toggle(v)} />
            <span className={`flex-1 truncate ${v === EMPTY ? 'text-muted italic' : ''}`} title={v}>{v}</span>
            <span className="text-[11px] text-muted tabular-nums">{n}</span>
          </label>
        ))}
        {!shown.length && <div className="text-xs text-muted px-1 py-2">Không có giá trị khớp</div>}
      </div>
      <div className="flex justify-between pt-1 border-t border-grid">
        <button type="button" className="text-xs text-brand-600 hover:underline" onClick={() => { t.setFilter(c.key, null); onClose(); }}>Bỏ lọc cột</button>
        <button type="button" disabled={!sel.size} className="btn btn-primary !py-1 !px-3 text-xs" onClick={apply}>Áp dụng</button>
      </div>
    </>
  );
}
