import { useMemo } from 'react';
import usePersistentState from './usePersistentState';

/**
 * Tìm kiếm + lọc theo cột + sắp xếp kiểu Excel cho bảng (xử lý trên máy).
 *
 * const t = useTableView('emp', rows, [
 *   { key: 'full_name', label: 'Họ tên' },                      // text: lọc tích chọn giá trị
 *   { key: 'join_date', label: 'Ngày vào', type: 'date' },       // date/num: lọc từ – đến
 *   { key: 'net', label: 'Thực nhận', type: 'num', get: (r) => r.net_salary },
 *   { key: 'actions', filter: false, sort: false },
 * ]);
 * t.rows → dòng đã lọc + sắp xếp; <TableSearch t={t} />; <Th t={t} k="full_name">Họ tên</Th>
 *
 * Ô tìm kiếm: khớp mọi cột + mọi trường chữ/số của dòng, không phân biệt dấu.
 */

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/đ/gi, 'd').toLowerCase().trim();

export const EMPTY = '(Trống)';

const getter = (c) => c.get || ((r) => r[c.key]);

// Giá trị hiển thị trong danh sách lọc (chữ)
export function textOf(c, r) {
  const v = getter(c)(r);
  if (v === null || v === undefined || v === '') return EMPTY;
  return String(v);
}

function numOf(c, r) {
  const v = getter(c)(r);
  if (v === null || v === undefined || v === '') return null;
  if (c.type === 'date') {
    const t = new Date(String(v).slice(0, 10)).getTime();
    return Number.isNaN(t) ? null : t;
  }
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

export default function useTableView(id, rows, columns) {
  const [q, setQ] = usePersistentState(`tv_${id}_q`, '');
  const [sort, setSort] = usePersistentState(`tv_${id}_sort`, null); // { key, dir: 1|-1 }
  const [filters, setFilters] = usePersistentState(`tv_${id}_f`, {}); // { key: {in:[...]} | {min,max} }

  const cols = useMemo(() => Object.fromEntries(columns.map((c) => [c.key, c])), [columns]);

  const view = useMemo(() => {
    let out = rows || [];
    const nq = norm(q);
    if (nq) {
      const words = nq.split(/\s+/);
      out = out.filter((r) => {
        const hay = norm([
          ...columns.map((c) => getter(c)(r)),
          ...Object.values(r).filter((v) => typeof v === 'string' || typeof v === 'number'),
        ].join(' | '));
        return words.every((w) => hay.includes(w));
      });
    }
    for (const [k, f] of Object.entries(filters)) {
      const c = cols[k];
      if (!c || !f) continue;
      if (f.in) {
        const set = new Set(f.in);
        out = out.filter((r) => set.has(textOf(c, r)));
      } else {
        const lo = f.min === '' || f.min == null ? null : c.type === 'date' ? new Date(f.min).getTime() : Number(f.min);
        const hi = f.max === '' || f.max == null ? null : c.type === 'date' ? new Date(f.max).getTime() : Number(f.max);
        out = out.filter((r) => {
          const v = numOf(c, r);
          if (lo === null && hi === null) return true;
          if (v === null) return false;
          return (lo === null || v >= lo) && (hi === null || v <= hi);
        });
      }
    }
    if (sort && cols[sort.key]) {
      const c = cols[sort.key];
      const isNum = c.type === 'num' || c.type === 'date';
      out = [...out].sort((a, b) => {
        if (isNum) {
          const x = numOf(c, a);
          const y = numOf(c, b);
          if (x === null && y === null) return 0;
          if (x === null) return 1; // ô trống luôn xuống cuối
          if (y === null) return -1;
          return (x - y) * sort.dir;
        }
        const x = getter(c)(a);
        const y = getter(c)(b);
        const ex = x === null || x === undefined || x === '';
        const ey = y === null || y === undefined || y === '';
        if (ex && ey) return 0;
        if (ex) return 1;
        if (ey) return -1;
        return collator.compare(String(x), String(y)) * sort.dir;
      });
    }
    return out;
  }, [rows, columns, cols, q, filters, sort]);

  const setFilter = (key, f) => setFilters((all) => {
    const next = { ...all };
    if (f) next[key] = f; else delete next[key];
    return next;
  });
  const sortBy = (key, dir) => setSort((s) => {
    if (dir) return { key, dir };
    if (!s || s.key !== key) return { key, dir: 1 };
    return s.dir === 1 ? { key, dir: -1 } : null; // tăng → giảm → bỏ sắp xếp
  });
  const active = !!q || Object.keys(filters).length > 0 || !!sort;
  const clear = () => { setQ(''); setFilters({}); setSort(null); };

  return { id, rows: view, all: rows || [], total: rows?.length || 0, q, setQ, sort, sortBy, filters, setFilter, cols, active, clear };
}
