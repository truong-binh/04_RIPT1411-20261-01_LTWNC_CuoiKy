import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import Avatar from '../components/Avatar';
import ExportButton from '../components/ExportButton';
import { exportExcel } from '../utils/exportExcel';
import usePersistentState from '../utils/usePersistentState';
import { formatNumber } from '../utils/format';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

const remainOf = (r) =>
  (Number(r.entitled) || 0) + (Number(r.adjusted) || 0) - (Number(r.used) || 0);

const COLS = [
  { key: 'full_name', label: 'Nhân sự' },
  { key: 'department', label: 'Phòng ban' },
  { key: 'entitled', label: 'Phép năm', type: 'num', get: (r) => r.entitled ?? 12 },
  { key: 'adjusted', label: 'Điều chỉnh ±', type: 'num', get: (r) => r.adjusted ?? 0 },
  { key: 'used', label: 'Đã dùng', type: 'num' },
  { key: 'remain', label: 'Còn lại', type: 'num', get: remainOf },
  { key: 'note', label: 'Ghi chú' },
];

export default function Leave() {
  const [year, setYear] = usePersistentState('leave_year', new Date().getFullYear());
  const [rows, setRows] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');
  const fileRef = useRef(null);

  const doImport = async (file) => {
    if (!file) return;
    setSaving(true); setError(null); setMessage('');
    try {
      const r = await api.leaveImportBalance(year, file);
      let msg = `Đồng bộ quỹ phép từ Lark: cập nhật ${r.imported} nhân viên.`;
      if (r.unmatched?.length) msg += ` ⚠ ${r.unmatched.length} Lark ID không khớp (đã nghỉ/chưa map).`;
      setMessage(msg);
      load();
    } catch (e) { setError(e); }
    setSaving(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const load = () => {
    setLoading(true);
    setError(null);
    api.leaveList(year)
      .then((d) => { setRows(d); setDirty(false); })
      .catch(setError)
      .finally(() => setLoading(false));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [year]);

  const edit = (code, field, value) => {
    setRows((prev) => prev.map((r) =>
      r.employee_code === code
        ? { ...r, [field]: value, remaining: null }
        : r
    ));
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.leaveSave(year, rows.map((r) => ({
        employee_code: r.employee_code,
        entitled: Number(r.entitled) || 0,
        adjusted: Number(r.adjusted) || 0,
        note: r.note,
      })));
      setMessage(`Đã lưu quỹ phép năm ${year}`);
      load();
    } catch (e) { setError(e); }
    setSaving(false);
  };

  const t = useTableView('leave', rows, COLS);
  const visible = t.rows;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="input">
          {[0, 1, 2].map((i) => {
            const y = new Date().getFullYear() - i;
            return <option key={y} value={y}>Năm {y}</option>;
          })}
        </select>
        <TableSearch t={t} placeholder="Tìm tên, mã, phòng ban…" />
        <div className="ml-auto flex items-center gap-2 shrink-0">
        <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden"
          onChange={(e) => doImport(e.target.files?.[0])} />
        <button onClick={() => fileRef.current?.click()} disabled={saving} className="btn btn-success"
          title="Nhập file quỹ phép export từ Lark (map theo User ID)">
          ⬆ Đồng bộ quỹ phép Lark
        </button>
        {dirty && (
          <button onClick={save} disabled={saving} className="btn btn-primary">
            {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
          </button>
        )}
        <ExportButton
          onExport={() =>
            exportExcel({
              fileName: `quy-phep-${year}`,
              sheets: [{
                name: `Quỹ phép ${year}`,
                title: `QUỸ PHÉP NĂM ${year}`,
                columns: [
                  { header: 'Mã NV', key: 'employee_code', width: 18 },
                  { header: 'Họ tên', key: 'full_name', width: 24 },
                  { header: 'Phòng ban', key: 'department', width: 18 },
                  { header: 'Phép năm', key: 'entitled', width: 10, fmt: 'num' },
                  { header: 'Điều chỉnh ±', key: 'adjusted', width: 11, fmt: 'num' },
                  { header: 'Đã dùng', key: 'used', width: 10, fmt: 'num' },
                  { header: 'Còn lại', key: '_remain', width: 10, fmt: 'num', value: remainOf },
                  { header: 'Ghi chú', key: 'note', width: 30, wrap: true },
                ],
                rows: visible,
              }],
            })
          }
        />
        </div>
      </div>

      {message && (
        <div className="bg-good-wash border border-good/40 text-good rounded-lg px-4 py-2.5 text-sm">{message}</div>
      )}
      {error && <ErrorBox error={error} />}

      {loading ? (
        <Spinner />
      ) : (
        <div className="card overflow-hidden">
          <div className="tbl-wrap max-h-[70vh] overflow-y-auto scroll-thin">
            <table className="tbl">
              <thead>
                <tr>
                  <Th t={t} k="full_name">Nhân sự</Th>
                  <Th t={t} k="department">Phòng ban</Th>
                  <Th t={t} k="entitled" className="num">Phép năm ✎</Th>
                  <Th t={t} k="adjusted" className="num">Điều chỉnh ± ✎</Th>
                  <Th t={t} k="used" className="num">Đã dùng (tự tính)</Th>
                  <Th t={t} k="remain" className="num">Còn lại</Th>
                  <Th t={t} k="note">Ghi chú ✎</Th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const remain = remainOf(r);
                  return (
                    <tr key={r.employee_code}>
                      <td>
                        <Link to={`/employees/${encodeURIComponent(r.employee_code)}`} className="flex items-center gap-2.5 group">
                          <Avatar name={r.full_name} src={r.avatar_url} />
                          <span className="min-w-0">
                          <span className="block cell-main group-hover:text-brand-600 truncate">{r.full_name}</span>
                          <span className="block cell-sub">{r.employee_code}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="text-ink-2">{r.department || '—'}</td>
                      <td className="num bg-brand-50/40">
                        <input type="number" step="0.5" value={r.entitled ?? 12}
                          onChange={(e) => edit(r.employee_code, 'entitled', e.target.value)}
                          className="input w-20 !px-1.5 !py-1 text-right !text-xs" />
                      </td>
                      <td className="num bg-brand-50/40">
                        <input type="number" step="0.5" value={r.adjusted ?? 0}
                          onChange={(e) => edit(r.employee_code, 'adjusted', e.target.value)}
                          className="input w-20 !px-1.5 !py-1 text-right !text-xs" />
                      </td>
                      <td className="num">{formatNumber(r.used)}</td>
                      <td className={`num font-bold ${remain < 0 ? 'text-critical' : 'text-brand-700'}`}>
                        {formatNumber(remain)}
                      </td>
                      <td className="bg-brand-50/40">
                        <input value={r.note ?? ''}
                          onChange={(e) => edit(r.employee_code, 'note', e.target.value)}
                          placeholder="…"
                          className="input w-44 !px-1.5 !py-1 !text-xs" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t border-grid text-[11px] text-muted">
            "Đã dùng" tự tính từ chấm công năm {year} (P = 1, P/2 = 0.5), tự cập nhật theo bot Lark.
          </div>
        </div>
      )}
    </div>
  );
}
