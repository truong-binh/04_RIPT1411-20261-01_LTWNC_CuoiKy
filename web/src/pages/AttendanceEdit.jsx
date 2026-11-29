import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import MenuButton from '../components/MenuButton';
import { EditDayModal, MatchPanel } from '../components/DeviceTools';
import MonthPicker from '../components/MonthPicker';
import { exportExcel } from '../utils/exportExcel';
import { creditOf, congOfDay } from '../utils/attendanceCredit';
import usePersistentState from '../utils/usePersistentState';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

// Click ô -> hộp chọn mã giữa màn hình. LB (làm bù) chỉ hiện khi nhân sự đang nợ công.
const CODE_GROUPS = [
  ['Đi làm', [['X', 'Đi làm cả ngày'], ['X/2', 'Nửa công'], ['CT', 'Công tác'], ['CT/2+X/2', 'Nửa công tác, nửa làm']]],
  ['Nghỉ có lương', [['P', 'Phép'], ['P/2', 'Nửa phép'], ['P/2+X/2', 'Nửa phép, nửa làm'], ['NL', 'Nghỉ lễ']]],
  ['Nghỉ nợ / làm bù', [['NB', 'Nghỉ nợ — có lương, không phụ cấp, tháng sau làm bù'], ['NB/2', 'Nửa ngày nghỉ nợ'], ['NB/2+X/2', 'Nửa nghỉ nợ, nửa làm'], ['LB', 'Làm bù 1 công nợ'], ['LB/2', 'Làm bù nửa công']]],
  ['Khác', [['KL', 'Không lương'], ['KL/2+X/2', 'Nửa KL, nửa làm'], ['T', 'Thiếu quẹt'], ['', 'Để trống']]],
];

const CODE_STYLE = {
  X: 'bg-brand-500 text-white',
  'X/2': 'bg-brand-200 text-brand-800',
  P: 'bg-[#e0a400] text-white',
  'P/2': 'bg-warning-wash text-warning',
  KL: 'bg-critical text-white',
  'KL/2': 'bg-critical-wash text-critical',
  CT: 'bg-sky-600 text-white',
  'CT/2': 'bg-sky-100 text-sky-700',
  NL: 'bg-rose-500 text-white',
  NB: 'bg-violet-600 text-white',
  'NB/2': 'bg-violet-100 text-violet-700',
  LB: 'bg-teal-600 text-white',
  'LB/2': 'bg-teal-100 text-teal-700',
  L: 'bg-good text-white',
  T: 'bg-[#FADADD] text-pink-800',
  '': 'bg-page text-muted',
};
// Mã ghép nửa buổi (vd P/2+X/2) -> kiểu nền nhạt
const styleOf = (v) => CODE_STYLE[v] || (String(v).includes('+') ? 'bg-brand-100 text-brand-800' : 'bg-page text-ink-2');
// Nhãn gọn cho ô (mã ghép 'P/2+X/2' -> 'P/X', 'CT/2+X/2' -> 'C/X')
function cellLabel(v) {
  if (!v) return '·';
  if (v.includes('+')) {
    return v.split('+').map((p) => p.trim().toUpperCase().replace('/2', '')[0]).join('/');
  }
  return v;
}

const DOW_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
// Tổng công hưởng lương trong tháng (gồm cả mã ghép 'P/2+X/2', công tác CT)
function congOf(days) {
  return Object.values(days || {}).reduce((a, v) => a + congOfDay(v), 0);
}

// Công chuẩn của tháng: T2–T6 = 1, T7 = 0,5, CN = 0
function standardCong(month) {
  if (!/^\d{4}-\d{2}$/.test(month || '')) return 0;
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  let n = 0;
  for (let d = 1; d <= days; d++) {
    const dow = new Date(y, m - 1, d).getDay();
    if (dow === 0) continue;
    n += dow === 6 ? 0.5 : 1;
  }
  return n;
}

// Tổng công = công theo mã ngày + thừa/thiếu ròng (÷480'), KHÔNG vượt công chuẩn tháng.
// Phòng ban INPUT (Kho/CSKH): lấy THEO EXCEL — chỉ cộng mã ngày, không thừa/thiếu, không cap.
function congTotal(r, month) {
  const base = congOf(r.days);
  if (r.input_based) return Math.round(base * 100) / 100;
  const adj = base + (Number(r.diff_minutes) || 0) / 480;
  const std = standardCong(month);
  const v = Math.max(0, std ? Math.min(adj, std) : adj);
  return Math.round(v * 100) / 100;
}

// Net phút thừa/thiếu cả tháng (dương = thừa, âm = thiếu) -> chuỗi +1h20 / −0h45 / 0
function fmtDiff(min) {
  const m = Math.round(Number(min) || 0);
  if (m === 0) return { txt: '0', cls: 'text-muted' };
  const a = Math.abs(m);
  const txt = `${m > 0 ? '+' : '−'}${Math.floor(a / 60)}h${String(a % 60).padStart(2, '0')}`;
  return { txt, cls: m > 0 ? 'text-good' : 'text-critical' };
}

// Số liệu tổng hợp 1 dòng (thay trang Tổng hợp công cũ): tính từ mã ngày + log máy
function summaryOf(r, dailyByDate) {
  const s = { work: 0, leave: 0, unpaid: 0, holiday: 0, nb: 0, lb: 0 };
  for (const v of Object.values(r.days || {})) {
    const c = creditOf(v);
    s.work += c.work + c.trip + c.makeup; s.leave += c.leave; s.unpaid += c.unpaid; s.holiday += c.holiday;
    s.nb += c.debt; s.lb += c.makeup;
  }
  // Công nợ còn lại tới hết tháng = nợ các tháng trước + NB tháng này − LB tháng này
  s.debt = Math.round(((Number(r.debt_before) || 0) + s.nb - s.lb) * 100) / 100;
  s.late = Object.values(dailyByDate || {}).filter((d) => d.late).length;
  return s;
}
const hm = (t) => (t ? String(t).slice(0, 5) : '');

function defaultMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function AttendanceEdit() {
  const [month, setMonth] = usePersistentState('attedit_month', defaultMonth());
  const [rows, setRows] = useState(null);
  const [dirty, setDirty] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');
  const [holidays, setHolidays] = useState({}); // date -> tên ngày lễ
  const [mode, setMode] = usePersistentState('att_mode', 'code'); // 'code' mã công | 'time' giờ vào-ra
  const [daily, setDaily] = useState({}); // mã NV -> ngày -> bản ghi máy (giờ vào/ra, đi muộn…)
  const [editDay, setEditDay] = useState(null);
  const [showMatch, setShowMatch] = useState(false);
  const [pick, setPick] = useState(null); // { i, date } ô đang chọn mã
  const [syncing, setSyncing] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    api.holidays(month.slice(0, 4))
      .then((list) => setHolidays(Object.fromEntries((list || []).map((h) => [h.date, h.name]))))
      .catch(() => setHolidays({}));
  }, [month]);

  const doImport = async (file) => {
    if (!file) return;
    setSaving(true); setError(null); setMessage('');
    try {
      const r = await api.importTimesheet(month, file);
      let msg = `Import xong: cập nhật ${r.imported} nhân viên không dùng máy chấm công (${r.totalDays} ô công).`;
      if (r.hasDevice?.length) msg += ` ⏭ ${r.hasDevice.length} người CÓ máy chấm công đã bỏ qua (lấy dữ liệu từ máy).`;
      if (r.unmatched?.length) msg += ` ⚠ ${r.unmatched.length} mã không khớp: ${r.unmatched.slice(0, 8).join(', ')}${r.unmatched.length > 8 ? '…' : ''}`;
      setMessage(msg);
      load();
    } catch (e) { setError(e); }
    setSaving(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const dates = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const n = new Date(y, m, 0).getDate();
    return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  }, [month]);

  const load = () => {
    setLoading(true);
    setError(null);
    const last = dates[dates.length - 1];
    Promise.all([api.attendanceMatrix(month), api.deviceDaily({ from: dates[0], to: last }).catch(() => [])])
      .then(([data, logs]) => {
        const by = {};
        for (const d of logs || []) (by[d.employee_code] ||= {})[String(d.work_date).slice(0, 10)] = d;
        setDaily(by);
        setRows(data.map((r) => ({ ...r, sum: summaryOf(r, by[r.employee_code]) })));
        setDirty(new Set());
      })
      .catch(setError)
      .finally(() => setLoading(false));
  };

  const doSync = async () => {
    if (dirty.size && !window.confirm('Có thay đổi chưa lưu sẽ bị bỏ khi tải lại. Vẫn đồng bộ?')) return;
    setSyncing(true); setError(null); setMessage('');
    try {
      const r = await api.deviceSync(month);
      let msg = `Đồng bộ xong: ${r.newLogs} lượt chấm mới, cập nhật ${r.days} ngày công.`;
      if (r.unmatched?.length) msg += ` ⚠ ${r.unmatched.length} mã máy chưa ghép — bấm "Đối soát".`;
      setMessage(msg);
      load();
    } catch (e) { setError(e); }
    setSyncing(false);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [month]);

  // Cột bảng: tìm kiếm / lọc / sắp xếp trên máy (cột ngày không lọc để tiêu đề gọn)
  const cols = useMemo(() => [
    { key: 'full_name', label: 'Nhân viên', get: (r) => r.full_name || r.employee_code },
    { key: 'department', label: 'Phòng ban' },
    { key: 'work', label: 'Công tính phụ cấp', type: 'num', get: (r) => r.sum.work },
    { key: 'leave', label: 'Phép', type: 'num', get: (r) => r.sum.leave },
    { key: 'holiday', label: 'Lễ', type: 'num', get: (r) => r.sum.holiday },
    { key: 'unpaid', label: 'Không lương', type: 'num', get: (r) => r.sum.unpaid },
    { key: 'late', label: 'Đi muộn (lần)', type: 'num', get: (r) => r.sum.late },
    { key: 'debt', label: 'Nợ công (NB chưa làm bù)', type: 'num', get: (r) => r.sum.debt },
    { key: 'diff_minutes', label: 'Thừa thiếu (phút)', type: 'num' },
    { key: 'total', label: 'Tổng công', type: 'num', get: (r) => congTotal(r, month) },
  ], [month]);
  const t = useTableView('attendance-edit', rows, cols);

  const hasData = rows?.some((r) => Object.keys(r.days).length > 0);

  const initMonth = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await api.attendanceInit(month);
      setMessage(`Đã khởi tạo chấm công cho ${res.created} nhân viên (mặc định X, Chủ nhật trống)`);
      load();
    } catch (e) { setError(e); }
    setSaving(false);
  };

  const clickCell = (empIdx, date) => {
    if (mode === 'time') {
      if (dirty.size) { window.alert('Bấm "Lưu thay đổi" trước khi sửa giờ vào/ra.'); return; }
      const r = rows[empIdx];
      setEditDay(daily[r.employee_code]?.[date] || { employee_code: r.employee_code, full_name: r.full_name, work_date: date, status: r.days[date] || 'X' });
      return;
    }
    setPick({ i: empIdx, date });
  };

  const setCell = (empIdx, date, val) => {
    setRows((prev) => {
      const next = [...prev];
      const row = { ...next[empIdx], days: { ...next[empIdx].days } };
      if (!val) delete row.days[date];
      else row.days[date] = val;
      row.sum = summaryOf(row, daily[row.employee_code]);
      next[empIdx] = row;
      return next;
    });
    setDirty((prev) => new Set(prev).add(empIdx));
    setPick(null);
  };

  const exportSummary = () => exportExcel({
    fileName: `tong-hop-cong-${month}`,
    sheets: [{
      name: 'Tổng hợp công',
      title: `TỔNG HỢP CÔNG THÁNG ${month.split('-').reverse().join('/')}`,
      columns: [
        { header: 'Mã NV', key: 'employee_code', width: 18 },
        { header: 'Họ tên', key: 'full_name', width: 26 },
        { header: 'Phòng ban', key: 'department', width: 20 },
        { header: 'Công tính phụ cấp', key: 'work', width: 12, fmt: 'num' },
        { header: 'Phép', key: 'leave', width: 9, fmt: 'num' },
        { header: 'Lễ', key: 'holiday', width: 8, fmt: 'num' },
        { header: 'Không lương', key: 'unpaid', width: 12, fmt: 'num' },
        { header: 'Đi muộn (lần)', key: 'late', width: 12, fmt: 'num' },
        { header: 'Nợ công', key: 'debt', width: 10, fmt: 'num' },
        { header: 'Thừa/thiếu (phút)', key: 'diff_minutes', width: 15, fmt: 'num' },
        { header: 'Tổng công', key: 'total', width: 11, fmt: 'num' },
      ],
      rows: t.rows.map((r) => ({ ...r, ...r.sum, total: congTotal(r, month) })),
      totals: ['work', 'leave', 'holiday', 'unpaid', 'total'],
    }],
  }).catch((e) => alert('Xuất Excel thất bại: ' + e.message));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const changed = [...dirty].map((i) => ({
        employee_code: rows[i].employee_code,
        days: rows[i].days,
      }));
      const res = await api.attendanceBulkSave(month, changed);
      setMessage(`Đã lưu chấm công cho ${res.saved} nhân viên`);
      setDirty(new Set());
    } catch (e) { setError(e); }
    setSaving(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <MonthPicker value={month} onChange={setMonth} />
        <TableSearch t={t} placeholder="Tìm tên, mã NV, phòng ban…" />
        <div className="inline-flex rounded-lg border border-grid overflow-hidden text-sm" title="Đổi nội dung ô ngày">
          {[['code', 'Mã công'], ['time', 'Giờ vào-ra']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setMode(k)}
              className={`px-3 py-1.5 ${mode === k ? 'bg-brand-600 text-white' : 'bg-surface text-ink-2 hover:bg-page'}`}>{l}</button>
          ))}
        </div>
        {!hasData && !loading && (
          <button onClick={initMonth} disabled={saving} className="btn btn-primary">
            + Khởi tạo chấm công tháng này
          </button>
        )}
        {dirty.size > 0 && (
          <button onClick={save} disabled={saving} className="btn btn-success">
            {saving ? 'Đang lưu…' : `Lưu thay đổi (${dirty.size} NV)`}
          </button>
        )}
        <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden"
          onChange={(e) => doImport(e.target.files?.[0])} />
        <MenuButton
          label={syncing ? 'Đang đồng bộ…' : '📥 Cập nhật dữ liệu'}
          className="btn btn-primary"
          busy={syncing || saving}
          items={[
            { icon: '🔄', label: 'Đồng bộ máy chấm công', desc: 'Kéo lượt quẹt mới từ máy về (tự chạy mỗi 15 phút)', onClick: doSync },
            { icon: '⬆', label: 'Import Excel chấm công', desc: 'Cho người không dùng máy chấm công, map theo Mã NV', onClick: () => fileRef.current?.click() },
            { icon: '🔗', label: 'Đối soát mã máy ↔ nhân viên', desc: 'Ghép mã trên máy với nhân viên web (mã mới chưa ghép)', onClick: () => setShowMatch(true) },
          ]}
        />
        <MenuButton
          label="⬇ Xuất Excel"
          items={[
            { icon: '🧮', label: 'Excel tính lương', desc: '3 sheet: Chấm công, Đi muộn, Dữ liệu máy', onClick: () => api.downloadPayrollReport(month).catch((e) => alert('Lỗi tải file: ' + e.message)) },
            { icon: '📤', label: 'Excel đẩy Lark Timesheet', desc: 'Đúng template để up lên Lark', onClick: () => api.downloadTimesheetReport(month).catch((e) => alert('Lỗi tải file: ' + e.message)) },
            { icon: '📋', label: 'Tổng hợp công tháng', desc: 'Mỗi người 1 dòng: đi làm, phép, lễ, KL, đi muộn, tổng công (theo bộ lọc đang chọn)', onClick: exportSummary },
          ]}
        />
        <div className="flex flex-wrap gap-3 text-xs text-ink-2 ml-auto">
          {[['X', 'đi làm'], ['X/2', 'nửa công'], ['P', 'phép'], ['P/2', 'nửa phép'], ['KL', 'không lương'], ['NL', 'nghỉ lễ'], ['NB', 'nghỉ nợ'], ['LB', 'làm bù'], ['T', 'thiếu quẹt']].map(([c, lb]) => (
            <span key={c} className="flex items-center gap-1">
              <span className={`inline-block px-1 h-4 rounded text-[9px] font-bold text-center leading-4 ${styleOf(c)}`}>{c}</span>
              {lb}
            </span>
          ))}
          <span className="flex items-center gap-1">
            <span className="inline-block px-1 h-4 rounded text-[8px] font-bold text-center leading-4 text-ink border border-grid" style={{ background: 'linear-gradient(135deg, var(--color-warning-wash) 0 49%, var(--color-brand-100) 51% 100%)' }}>P/2+X/2</span>
ghép nửa buổi = 1 công
          </span>
        </div>
      </div>

      {message && (
        <div className="bg-good-wash border border-good/40 text-good rounded-lg px-4 py-2.5 text-sm">
          {message}
        </div>
      )}
      {error && <ErrorBox error={error} />}

      {loading ? (
        <Spinner />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto max-h-[70vh] overflow-y-auto scroll-thin">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr>
                  <Th t={t} k="full_name" className="sticky left-0 top-0 z-30 bg-page px-3 py-2 text-left font-semibold text-ink-2 border-b border-r border-grid min-w-[180px]">
                    Nhân viên
                  </Th>
                  {dates.map((d) => {
                    const day = new Date(d).getDay();
                    const weekend = day === 0 || day === 6;
                    return (
                      <th
                        key={d}
                        className={`sticky top-0 z-10 px-1 py-1.5 border-b border-grid leading-tight ${
                          day === 0 ? 'text-critical' : weekend ? 'text-brand-500' : 'text-ink-2'
                        } ${weekend ? 'bg-brand-100' : 'bg-page'}`}
                      >
                        <div className="text-[11px] font-bold">{d.slice(8)}</div>
                        <div className="text-[9px] font-medium opacity-70">{DOW_SHORT[day]}</div>
                      </th>
                    );
                  })}
                  {[['work', 'Công', 'tính PC'], ['leave', 'Phép', ''], ['holiday', 'Lễ', ''], ['unpaid', 'Không', 'lương'], ['late', 'Đi', 'muộn'], ['debt', 'Nợ', 'công']].map(([k, a, b]) => (
                    <Th key={k} t={t} k={k} className="sticky top-0 z-20 bg-page px-1.5 py-1.5 border-b border-l border-grid text-[11px] font-semibold text-ink-2 leading-tight">
                      {a}{b && <br />}{b}
                    </Th>
                  ))}
                  <Th t={t} k="diff_minutes" className="sticky right-[52px] top-0 z-30 bg-page px-2 py-1.5 border-b border-l border-grid text-[11px] font-semibold text-ink-2 min-w-[62px] leading-tight">
                    Thừa<br />thiếu
                  </Th>
                  <Th t={t} k="total" className="sticky right-0 top-0 z-30 bg-page px-2 py-1.5 border-b border-l border-grid text-[11px] font-semibold text-ink-2 min-w-[52px] leading-tight">
                    Tổng<br />công
                  </Th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map((r) => ({ r, i: rows.indexOf(r) })) // i = chỉ số trong rows gốc (clickCell/dirty dùng)
                  .map(({ r, i }) => (
                  <tr key={r.employee_code} className="group">
                    <td className="sticky left-0 z-10 bg-surface group-hover:bg-brand-50 px-3 py-1.5 border-b border-r border-grid whitespace-nowrap transition-colors">
                      <Link
                        to={`/employees/${encodeURIComponent(r.employee_code)}`}
                        className="block hover:text-brand-600"
                        title="Mở hồ sơ nhân viên"
                      >
                        <div className="font-semibold text-ink">{r.full_name}</div>
                        <div className="text-[10px] text-muted">{r.employee_code}</div>
                      </Link>
                    </td>
                    {dates.map((d) => {
                      const v = (r.days[d] || '').toUpperCase();
                      const day = new Date(d).getDay();
                      const weekend = day === 0 || day === 6;
                      const log = daily[r.employee_code]?.[d];
                      const times = log && (log.check_in || log.check_out) ? `${hm(log.check_in) || '—'}–${hm(log.check_out) || '—'}` : '';
                      if (mode === 'time') {
                        return (
                          <td key={d} className={`text-center border-b border-grid px-0.5 py-1 group-hover:bg-brand-50/40 ${weekend ? 'bg-brand-50/30' : ''}`}>
                            <button onClick={() => clickCell(i, d)}
                              title={`${r.full_name} — ${d.slice(8)}/${month.slice(5)}: ${times || 'không có giờ quẹt'} · mã ${v || 'trống'}${log?.late ? ' · đi muộn' : ''} (click để sửa giờ)`}
                              className={`w-10 min-h-6 rounded-md text-[9px] leading-[1.15] tabular-nums hover:bg-page ${log?.late ? 'text-critical font-bold' : 'text-ink-2'}`}>
                              {times
                                ? <>{hm(log.check_in) || '—'}<br />{hm(log.check_out) || '—'}</>
                                : <span className="text-muted">{v || '·'}</span>}
                            </button>
                          </td>
                        );
                      }
                      return (
                        <td key={d} className={`text-center border-b border-grid px-0.5 py-1 group-hover:bg-brand-50/40 transition-colors ${weekend && !v ? 'bg-brand-50/30' : ''}`}>
                          <button
                            onClick={() => clickCell(i, d)}
                            title={`${r.full_name} — ${d.slice(8)}/${month.slice(5)}: ${v || 'trống'}${times ? ` · ${times}` : ''}${log?.late ? ' · đi muộn' : ''}${holidays[d] ? ` · 🎌 ${holidays[d]}` : ''} (click để đổi)`}
                            style={v.includes('+') ? { background: 'linear-gradient(135deg, var(--color-warning-wash) 0 49%, var(--color-brand-100) 51% 100%)' } : undefined}
                            className={`w-6 h-6 rounded-md text-[9px] font-bold transition-colors ${v ? (v.includes('+') ? 'text-ink border border-grid' : styleOf(v)) : 'text-grid hover:bg-page hover:text-muted'}`}
                          >
                            {v.includes('+')
                              ? <span className="flex flex-col items-center justify-center leading-[1.05] text-[7px]">{v.split('+').map((p, idx) => <span key={idx}>{p}</span>)}</span>
                              : (v || '·')}
                          </button>
                        </td>
                      );
                    })}
                    {['work', 'leave', 'holiday', 'unpaid', 'late'].map((k) => (
                      <td key={k} className={`text-center border-b border-l border-grid tabular-nums text-[11px] ${k === 'unpaid' || k === 'late' ? 'text-critical' : 'text-ink-2'}`}>
                        {r.sum[k] ? +r.sum[k].toFixed(2) : ''}
                      </td>
                    ))}
                    <td className="text-center border-b border-l border-grid tabular-nums text-[11px]"
                      title={r.sum.debt > 0 ? `Còn nợ ${r.sum.debt} công (nghỉ NB chưa làm bù LB) — tháng trước chuyển sang: ${Number(r.debt_before) || 0}` : undefined}>
                      {r.sum.debt > 0 ? <span className="chip chip-critical !px-1.5">{r.sum.debt}</span> : ''}
                    </td>
                    <td className="sticky right-[52px] z-10 bg-surface group-hover:bg-brand-50 text-center border-b border-l border-grid transition-colors">
                      {(() => { const d = fmtDiff(r.diff_minutes); return <span className={`text-[11px] font-bold tabular-nums ${d.cls}`}>{d.txt}</span>; })()}
                    </td>
                    <td className="sticky right-0 z-10 bg-surface group-hover:bg-brand-50 text-center border-b border-l border-grid font-bold text-brand-700 transition-colors">
                      {congTotal(r, month) || ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pick && rows[pick.i] && (() => {
        const r = rows[pick.i];
        const cur = (r.days[pick.date] || '').toUpperCase();
        const c = creditOf(cur);
        const owed = r.sum.debt - c.debt + c.makeup; // nợ khi chưa tính ô này
        const [y, m, d] = pick.date.split('-');
        return (
          <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4" onMouseDown={() => setPick(null)}>
            <div className="card p-5 w-full max-w-xl space-y-4" onMouseDown={(e) => e.stopPropagation()}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="card-title">{r.full_name} · {d}/{m}/{y} ({DOW_SHORT[new Date(pick.date).getDay()]})</h3>
                  <p className="text-sm text-muted mt-0.5">
                    Đang chấm: <b className="text-ink">{cur || 'trống'}</b>
                    {owed > 0 && <> · <span className="text-critical font-semibold">đang nợ {owed} công</span></>}
                    {holidays[pick.date] && <> · 🎌 {holidays[pick.date]}</>}
                  </p>
                </div>
                <button type="button" className="btn btn-outline !py-1" onClick={() => setPick(null)}>Đóng</button>
              </div>
              {CODE_GROUPS.map(([g, opts]) => {
                const list = opts.filter(([v]) => !v.startsWith('LB') || owed > 0 || cur.startsWith('LB'));
                if (!list.length) return null;
                return (
                  <div key={g}>
                    <div className="text-[11px] font-semibold text-muted uppercase mb-1.5">{g}</div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {list.map(([v, label]) => (
                        <button key={v || 'empty'} type="button" onClick={() => setCell(pick.i, pick.date, v)}
                          className={`flex items-center gap-2 text-left rounded-lg border px-2.5 py-2 hover:border-brand-400 hover:bg-brand-50/40 ${cur === v ? 'border-brand-600 ring-2 ring-brand-200' : 'border-grid'}`}>
                          <span className={`shrink-0 min-w-9 h-6 px-1 rounded-md text-[10px] font-bold flex items-center justify-center ${v ? (v.includes('+') ? 'text-ink border border-grid bg-brand-100' : styleOf(v)) : 'bg-page text-muted border border-grid'}`}>{v || '·'}</span>
                          <span className="text-[12px] leading-tight text-ink-2">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              {owed <= 0 && !cur.startsWith('LB') && <p className="text-[11px] text-muted">Mã LB (làm bù) chỉ hiện khi nhân sự đang nợ công (có ngày NB chưa làm bù).</p>}
            </div>
          </div>
        );
      })()}

      {editDay && (
        <EditDayModal row={editDay} onClose={() => setEditDay(null)}
          onSaved={() => { setEditDay(null); load(); }} />
      )}
      {showMatch && (
        <div className="fixed inset-0 z-50 bg-ink/40 flex items-start justify-center p-4 overflow-y-auto" onMouseDown={() => setShowMatch(false)}>
          <div className="card p-5 w-full max-w-5xl space-y-3 my-8" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="card-title">Đối soát mã máy chấm công ↔ nhân viên</h3>
              <button className="btn btn-outline" onClick={() => setShowMatch(false)}>Đóng</button>
            </div>
            <MatchPanel />
          </div>
        </div>
      )}
    </div>
  );
}
