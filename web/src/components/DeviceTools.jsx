// Công cụ máy chấm công dùng trong trang Chấm công: sửa giờ vào/ra 1 ngày, đối soát mã máy ↔ nhân viên
import { useEffect, useState } from 'react';
import { api } from '../api';
import Spinner from './Spinner';
import ErrorBox from './ErrorBox';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from './TableTools';

const MATCH_COLS = [
  { key: 'enroll_id', label: 'Badge máy', type: 'num' },
  { key: 'machine_name', label: 'Tên trên máy' },
  { key: 'punch_count', label: 'Lượt quẹt', type: 'num' },
  { key: 'last_seen', label: 'Lần cuối', get: (r) => (r.last_seen ? String(r.last_seen).slice(0, 16) : '') },
  { key: 'match', label: 'Ghép', sort: false,
    get: (r) => (r.matched_code ? 'Đã ghép' : r.suggestion ? 'Gợi ý tự động' : 'Chưa ghép') },
];

const STATUS_OPTS = [
  ['X', 'X — đi làm'], ['X/2', 'X/2 — nửa công'], ['P', 'P — phép'], ['P/2', 'P/2 — nửa phép'],
  ['P/2+X/2', 'P/2+X/2 — nửa phép, nửa làm'], ['KL', 'KL — không lương'], ['KL/2+X/2', 'KL/2+X/2 — nửa KL, nửa làm'],
  ['CT', 'CT — công tác'], ['NL', 'NL — nghỉ lễ'], ['NB', 'NB — nghỉ nợ (làm bù tháng sau)'], ['NB/2+X/2', 'NB/2+X/2 — nửa nghỉ nợ, nửa làm'],
  ['LB', 'LB — làm bù công nợ'], ['T', 'T — thiếu quẹt'],
];

export function EditDayModal({ row, onClose, onSaved }) {
  const [f, setF] = useState({
    check_in: row.check_in?.slice(0, 5) || '',
    check_out: row.check_out?.slice(0, 5) || '',
    status: row.status || 'X',
    diff_minutes: row.diff_minutes == null ? '' : String(row.diff_minutes),
    note: row.note || '',
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF((o) => ({ ...o, [k]: e.target.value }));

  const save = async () => {
    setSaving(true); setErr('');
    try {
      await api.deviceEditDay({
        employee_code: row.employee_code,
        work_date: String(row.work_date).slice(0, 10),
        check_in: f.check_in, check_out: f.check_out,
        status: f.status, diff_minutes: f.diff_minutes, note: f.note,
      });
      onSaved();
    } catch (e) { setErr(e.message); setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4" onMouseDown={onClose}>
      <div className="card p-5 w-full max-w-md space-y-4" onMouseDown={(e) => e.stopPropagation()}>
        <div>
          <h3 className="card-title">Giờ vào/ra & mã ngày</h3>
          <p className="text-sm text-muted mt-0.5">{row.full_name} · {new Date(row.work_date).toLocaleDateString('vi-VN')}</p>
        </div>
        {err && <div className="bg-critical-wash text-critical rounded-lg px-3 py-2 text-sm">{err}</div>}
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="text-xs text-muted">Giờ vào</span>
            <input type="time" value={f.check_in} onChange={set('check_in')} className="input mt-1 w-full" /></label>
          <label className="block"><span className="text-xs text-muted">Giờ ra</span>
            <input type="time" value={f.check_out} onChange={set('check_out')} className="input mt-1 w-full" /></label>
          <label className="block"><span className="text-xs text-muted">Trạng thái</span>
            <select value={f.status} onChange={set('status')} className="input mt-1 w-full">
              {!STATUS_OPTS.some(([v]) => v === f.status) && <option value={f.status}>{f.status}</option>}
              {STATUS_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select></label>
          <label className="block"><span className="text-xs text-muted">Thừa/thiếu (phút)</span>
            <input type="number" value={f.diff_minutes} onChange={set('diff_minutes')} placeholder="+/- phút" className="input mt-1 w-full" /></label>
        </div>
        <label className="block"><span className="text-xs text-muted">Ghi chú</span>
          <input value={f.note} onChange={set('note')} className="input mt-1 w-full" /></label>
        <div className="flex items-center gap-2 justify-end">
          <button onClick={onClose} className="btn btn-outline">Hủy</button>
          <button onClick={save} disabled={saving} className="btn btn-primary">{saving ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
        <p className="text-[11px] text-muted">Ngày sửa tay sẽ không bị đồng bộ máy ghi đè.</p>
      </div>
    </div>
  );
}

// Ghép mã trên máy chấm công với nhân viên web
export function MatchPanel() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');
  const [picks, setPicks] = useState({}); // enroll_id -> employee_code

  const load = () => {
    setLoading(true);
    api.deviceMatch().then((d) => {
      setData(d);
      // khởi tạo theo matched + suggestion
      const init = {};
      for (const r of d.rows) init[r.enroll_id] = r.matched_code || r.suggestion?.employee_code || '';
      setPicks(init);
    }).catch(setError).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const save = async () => {
    setSaving(true); setError(null); setMessage('');
    try {
      const pairs = Object.entries(picks)
        .filter(([, code]) => code)
        .map(([enroll_id, employee_code]) => ({ enroll_id, employee_code }));
      const r = await api.saveDeviceMatch(pairs);
      setMessage(`Đã lưu ${r.saved} liên kết. Giờ có thể đồng bộ chấm công.`);
      load();
    } catch (e) { setError(e); }
    setSaving(false);
  };

  const t = useTableView('device-match', data?.rows, MATCH_COLS);
  const rows = t.rows;

  return (
    <div className="space-y-4">
      <EmployeePicker>
        {(employees) => (
          <>
            <div className="flex flex-wrap items-center gap-3">
              {data && (
                <div className="text-sm text-ink-2">
                  Badge đang quẹt máy: <b>{data.machine_count}</b> · Nhân sự web: <b>{data.web_count}</b> · Đã gắn mã: <b className="text-brand-600">{data.mapped}</b>
                </div>
              )}
              <TableSearch t={t} placeholder="Lọc theo tên máy / mã…" />
              <button onClick={save} disabled={saving} className="btn btn-success ml-auto shrink-0">
                {saving ? 'Đang lưu…' : 'Lưu liên kết'}
              </button>
            </div>

            {message && <div className="bg-good-wash border border-good/40 text-good rounded-lg px-4 py-2.5 text-sm">{message}</div>}
            {error && <ErrorBox error={error} />}

            {loading ? <><Spinner /><p className="text-center text-xs text-muted">Đang đọc log quẹt 75 ngày từ máy chấm công (khoảng 30 giây)…</p></> : (
              <div className="card overflow-hidden">
                <div className="tbl-wrap max-h-[70vh] overflow-y-auto scroll-thin">
                  <table className="tbl">
                    <thead>
                      <tr><Th t={t} k="enroll_id" className="num">Badge máy</Th><Th t={t} k="machine_name">Tên trên máy</Th><Th t={t} k="punch_count" className="num">Lượt quẹt</Th><Th t={t} k="last_seen">Lần cuối</Th><Th t={t} k="match">Ghép với nhân viên web</Th></tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.enroll_id}>
                          <td className="num font-mono">{r.enroll_id}</td>
                          <td className="cell-main">{r.machine_name || <span className="text-muted">(không tên)</span>}</td>
                          <td className="num">{r.punch_count}</td>
                          <td className="text-ink-2 text-xs">{r.last_seen ? String(r.last_seen).slice(0, 16) : '—'}</td>
                          <td>
                            <select
                              value={picks[r.enroll_id] || ''}
                              onChange={(e) => setPicks({ ...picks, [r.enroll_id]: e.target.value })}
                              className={`input !py-1 min-w-64 ${!picks[r.enroll_id] && r.suggestion ? 'border-amber-400' : ''}`}
                            >
                              <option value="">— Chưa ghép —</option>
                              {employees.map((e) => (
                                <option key={e.employee_code} value={e.employee_code}>
                                  {e.full_name} ({e.employee_code})
                                </option>
                              ))}
                            </select>
                            {!r.matched_code && r.suggestion && (
                              <span className="ml-2 text-[11px] text-amber-600">gợi ý tự động</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </EmployeePicker>
    </div>
  );
}

// Nạp sẵn danh sách nhân viên để chọn trong dropdown ghép
function EmployeePicker({ children }) {
  const [employees, setEmployees] = useState([]);
  useEffect(() => {
    api.employees({ page: 1, limit: 2000 }).then((d) => setEmployees(d.data || [])).catch(() => {});
  }, []);
  return children(employees);
}
