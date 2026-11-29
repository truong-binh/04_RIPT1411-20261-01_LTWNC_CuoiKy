import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import StatCard from '../components/StatCard';
import Avatar from '../components/Avatar';
import MenuButton from '../components/MenuButton';
import { exportPayrollSheet } from '../utils/payrollExcel';
import MonthPicker from '../components/MonthPicker';
import PayrollDetail, { WARNING_LABELS } from '../components/PayrollDetail';
import AdjustmentsModal from '../components/AdjustmentsModal';
import PayrollPeriodBar from '../components/PayrollPeriodBar';
import { exportExcel } from '../utils/exportExcel';
import { formatVND, formatNumber } from '../utils/format';
import usePersistentState from '../utils/usePersistentState';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

function defaultMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const KPI_GROUP_VN = { BO: 'BO', SALES: 'Ecom/TVBH', IMPORT: 'Kho/CSKH' };

// Cột bảng: tìm kiếm / lọc / sắp xếp trên máy. Cột KPI ✎ lọc/sắp theo nhóm KPI (ô nhập đổi liên tục)
const COLS = [
  { key: 'full_name', label: 'Nhân viên', get: (r) => r._extra.full_name },
  { key: 'paid_workdays', label: 'Công', type: 'num' },
  { key: 'allowance_days', label: 'Công tính PC', type: 'num', get: (r) => r._extra?.allowance_days },
  { key: 'salary_by_workdays', label: 'Lương cố định', type: 'num' },
  { key: 'total_allowance', label: 'Phụ cấp', type: 'num' },
  { key: 'kpi_group', label: 'Nhóm KPI', get: (r) => KPI_GROUP_VN[r._extra.kpi_group] },
  { key: 'kpi_salary_actual', label: 'Thưởng KPI', type: 'num' },
  { key: 'business_bonus', label: 'Thưởng khác', type: 'num' },
  { key: 'total_income', label: 'Tổng TN', type: 'num' },
  { key: 'social_insurance_employee', label: 'BHXH NLĐ', type: 'num' },
  { key: 'union_fee_employee', label: 'Công đoàn', type: 'num' },
  { key: 'personal_income_tax', label: 'Thuế', type: 'num' },
  { key: 'other_deduction', label: 'Khấu trừ', type: 'num' },
  { key: 'arrears', label: 'Truy thu ±', type: 'num' },
  { key: 'final_received', label: 'Thực nhận', type: 'num' },
];

// Ô nhập KPI theo nhóm: BO = điểm, Ecom/TVBH = % tỷ lệ, Kho/CSKH = tiền thưởng (import Excel)
function KpiInput({ row, disabled, onChange }) {
  const g = row._extra.kpi_group;
  const [field, value, step, width, unit] =
    g === 'IMPORT' ? ['import_bonus', row._extra.import_bonus, '1000', 'w-24', 'đ']
      : g === 'SALES' ? ['kpi_percent', row._extra.kpi_percent_input == null ? '' : +(row._extra.kpi_percent_input * 100).toFixed(2), '1', 'w-16', '%']
        : ['kpi_score', row._extra.kpi_score, '1', 'w-16', 'đ.'];
  return (
    <span className="inline-flex items-center gap-1">
      <input
        type="number" min="0" step={step} disabled={disabled}
        value={value ?? ''}
        placeholder="—"
        onChange={(e) => {
          const v = e.target.value === '' ? null : Number(e.target.value);
          onChange(field, field === 'kpi_percent' && v !== null ? v / 100 : v);
        }}
        className={`${width} input !px-1.5 !py-1 text-right !text-xs tabular-nums`}
      />
      <span className="text-[10px] text-muted w-4">{unit}</span>
    </span>
  );
}

export default function PayrollRun() {
  const { user } = useAuth();
  const canEditRole = ['admin', 'preparer'].includes(user?.role);
  const [month, setMonth] = usePersistentState('run_month', defaultMonth());
  const [rows, setRows] = useState(null);
  const [period, setPeriod] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');
  const [dirty, setDirty] = useState(false);
  const [standard, setStandard] = useState('');
  const [detail, setDetail] = useState(null);
  const [adjFor, setAdjFor] = useState(null);
  const fileRef = useRef(null);

  const locked = (period?.status || 'draft') !== 'draft';
  const editable = canEditRole && !locked;

  const loadPeriod = () =>
    api.payrollPeriod(month).then((p) => { setPeriod(p); setStandard(p.standard_workdays ?? ''); });

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([api.payrollPreview(month), loadPeriod()])
      .then(([data]) => { setRows(data); setDirty(false); })
      .catch(setError)
      .finally(() => setLoading(false));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setMessage(''); load(); }, [month]);

  const refresh = async () => setRows(await api.payrollPreview(month));

  // Công chuẩn của kỳ (mục 8: thiết lập kỳ lương) — trống = tự tính theo lịch (T2–T6 = 1, T7 = 0,5)
  const autoStandard = (() => {
    const [y, m] = month.split('-').map(Number);
    let n = 0;
    for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
      const dow = new Date(y, m - 1, d).getDay();
      if (dow) n += dow === 6 ? 0.5 : 1;
    }
    return n;
  })();
  const saveStandard = async () => {
    if (String(standard) === String(period?.standard_workdays ?? '')) return;
    // Lưu khi rời ô: chặn số lạ do gõ dở (vd "1") làm sai công chuẩn cả kỳ
    if (standard !== '' && Number(standard) < 15 && !window.confirm(
      `Công chuẩn kỳ = ${standard} công? (tự tính theo lịch tháng này là ${autoStandard}). Bấm Hủy để giữ như cũ.`)) {
      setStandard(period?.standard_workdays ?? '');
      return;
    }
    setError(null);
    try {
      await api.savePayrollPeriod(month, { standard_workdays: standard });
      load();
    } catch (e) { setError(e); }
  };

  // Sửa theo mã NV (bảng hiển thị đã lọc/sắp xếp nên không dùng chỉ số)
  const editKpi = (code, field, value) => {
    setRows((prev) => {
      const key = field === 'kpi_percent' ? 'kpi_percent_input' : field;
      return prev.map((r) => (r.employee_code === code ? { ...r, _extra: { ...r._extra, [key]: value } } : r));
    });
    setDirty(true);
  };

  const saveInputsAndRecalc = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.savePayrollInputs(month, rows.map((r) => ({
        employee_code: r.employee_code,
        kpi_score: r._extra.kpi_score,
        kpi_percent: r._extra.kpi_percent_input,
        import_bonus: r._extra.import_bonus,
      })));
      await refresh();
      setDirty(false);
      setMessage('Đã lưu KPI và tính lại bảng lương thử.');
    } catch (e) { setError(e); }
    setBusy(false);
  };

  const finalize = async () => {
    if (!window.confirm(`Chốt bảng lương tháng ${month}? Lương cũ của tháng sẽ bị ghi đè.`)) return;
    setBusy(true);
    setError(null);
    try {
      if (dirty) await saveInputsAndRecalc();
      const res = await api.payrollCompute(month);
      await loadPeriod();
      setMessage(`✔ Đã chốt lương ${res.saved} NV. Bấm "Gửi kiểm tra" để chuyển bước.`);
    } catch (e) { setError(e); }
    setBusy(false);
  };

  const importFile = async (file) => {
    if (!file) return;
    setBusy(true); setError(null); setMessage('');
    try {
      const res = await api.importKpi(month, file);
      await refresh();
      await loadPeriod();
      setMessage(`✔ Đã import ${res.imported} dòng KPI/thưởng từ ${file.name}.`);
      if (res.errors?.length) setError({ message: `Bỏ qua ${res.errors.length} dòng lỗi (các dòng khác đã ghi)`, errors: res.errors });
    } catch (e) { setError(e); }
    fileRef.current.value = '';
    setBusy(false);
  };

  const downloadTemplate = () =>
    exportExcel({
      fileName: `mau-import-kpi-${month}`,
      sheets: [{
        name: 'KPI',
        title: `MẪU IMPORT KPI / THƯỞNG THÁNG ${month.split('-').reverse().join('/')}`,
        subtitle: 'Giữ dòng tiêu đề. BO: Điểm KPI · Ecom/TVBH: Tỷ lệ KPI · Kho/CSKH: Thưởng (đ)',
        columns: [
          { header: 'Mã NV', key: 'employee_code', width: 18 },
          { header: 'Họ tên', key: 'name', width: 24, value: (r) => r._extra.full_name },
          { header: 'Phòng ban', key: 'dept', width: 20, value: (r) => r._extra.department },
          { header: 'Nhóm KPI', key: 'grp', width: 12, value: (r) => KPI_GROUP_VN[r._extra.kpi_group] },
          { header: 'Điểm KPI', key: 's', width: 10, value: (r) => r._extra.kpi_score ?? '' },
          { header: 'Tỷ lệ KPI', key: 'p', width: 12, value: (r) => (r._extra.kpi_percent_input == null ? '' : r._extra.kpi_percent_input * 100) },
          { header: 'Thưởng', key: 'b', width: 14, value: (r) => r._extra.import_bonus ?? '' },
        ],
        rows: rows || [],
      }],
    });

  const doAction = async (action, note) => {
    setError(null); setMessage('');
    try { setPeriod(await api.payrollPeriodAction(month, action, note)); } catch (e) { setError(e); }
  };

  const withAtt = rows?.filter((r) => r._extra.has_attendance) || [];
  // Bảng lương mẫu HCNS: công thức Excel tái tạo cách web tính; báo nếu có dòng lệch (không được xảy ra)
  const exportHcns = async () => {
    try {
      const emps = await api.employees({ page: 1, limit: 5000 });
      const { mismatches } = await exportPayrollSheet({ rows: viewAtt, month, employees: emps.data || emps || [] });
      if (mismatches.length) {
        window.alert(`Lưu ý: ${mismatches.length} dòng công thức Excel lệch với web:\n` +
          mismatches.slice(0, 10).map((m) => `${m.name}: ${m.diff.toLocaleString('vi-VN')}`).join('\n'));
      }
    } catch (e) { window.alert(`Xuất Excel thất bại: ${e.message}`); }
  };
  const noAtt = rows?.filter((r) => !r._extra.has_attendance) || [];
  const sum = (f) => withAtt.reduce((a, r) => a + (Number(r[f]) || 0), 0);
  const warnCount = (w) => withAtt.filter((r) => r.calc_detail?.warnings?.includes(w));
  const t = useTableView('payroll-run', rows, COLS);
  const viewAtt = t.rows.filter((r) => r._extra.has_attendance); // NV có chấm công đang hiện (tổng + xuất Excel)
  const viewSum = (f) => viewAtt.reduce((a, r) => a + (Number(r[f]) || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <MonthPicker value={month} onChange={setMonth} />
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted">Công chuẩn kỳ</span>
          <input type="number" min="1" max="31" step="0.5" value={standard} placeholder={`Tự tính: ${autoStandard}`} disabled={!editable}
            title="Để trống = tự tính theo lịch (T2–T6 = 1 công, T7 = 0,5)"
            onChange={(e) => setStandard(e.target.value)} onBlur={saveStandard}
            className="input w-32 text-right tabular-nums" />
        </label>
        <div className="ml-auto flex flex-wrap justify-end items-center gap-2 min-w-0">
          {editable && (
            <>
              <button type="button" onClick={downloadTemplate} disabled={!rows} className="btn btn-outline">Tải file mẫu KPI</button>
              <button type="button" onClick={() => fileRef.current.click()} disabled={busy} className="btn btn-outline">Import KPI / thưởng Excel</button>
              <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => importFile(e.target.files[0])} />
              <button onClick={saveInputsAndRecalc} disabled={busy || loading || !dirty} className="btn btn-primary">
                {busy ? 'Đang xử lý…' : 'Lưu KPI & tính lại'}
              </button>
              <button onClick={finalize} disabled={busy || loading || !withAtt.length} className="btn btn-success">
                Chốt bảng lương tháng
              </button>
            </>
          )}
          <MenuButton
            label="⬇ Xuất Excel"
            items={[
              { icon: '📑', label: 'Bảng lương mẫu HCNS (có công thức)', desc: 'Đủ cột như bảng lương HCNS; ô tính toán là công thức Excel giống web, cột cuối đối chiếu với web', onClick: exportHcns },
              { icon: '📋', label: 'Bảng tóm tắt', desc: 'Các khoản chính, mỗi người 1 dòng (giá trị)', onClick: () => exportExcel({
                fileName: `tinh-luong-${month}`,
                sheets: [{
                  name: `Tính lương ${month}`,
                  title: `BẢNG TÍNH LƯƠNG THÁNG ${month.split('-').reverse().join('/')}`,
                  subtitle: `${viewAtt.length} nhân viên có chấm công · Demo HCNS tự tính`,
                  columns: [
                    { header: 'Mã NV', key: 'employee_code', width: 18 },
                    { header: 'Họ tên', key: 'full_name', width: 24, value: (r) => r._extra.full_name },
                    { header: 'Nhóm KPI', key: '_grp', width: 11, value: (r) => KPI_GROUP_VN[r._extra.kpi_group] },
                    { header: 'Người PT', key: '_npt', width: 9, fmt: 'num', value: (r) => r._extra.num_dependents },
                    { header: 'Công', key: 'paid_workdays', width: 8, fmt: 'num' },
                    { header: 'Công tính phụ cấp', key: '_pc', width: 10, fmt: 'num', value: (r) => r._extra?.allowance_days },
                    { header: 'Công chuẩn', key: 'standard_workdays', width: 10, fmt: 'num' },
                    { header: 'Lương cố định', key: 'salary_by_workdays', width: 15, fmt: 'vnd' },
                    { header: 'Phụ cấp', key: 'total_allowance', width: 12, fmt: 'vnd' },
                    { header: 'Thưởng KPI', key: 'kpi_salary_actual', width: 13, fmt: 'vnd' },
                    { header: 'Thưởng khác', key: 'business_bonus', width: 13, fmt: 'vnd' },
                    { header: 'Tổng thu nhập', key: 'total_income', width: 15, fmt: 'vnd' },
                    { header: 'BHXH NLĐ', key: 'social_insurance_employee', width: 12, fmt: 'vnd' },
                    { header: 'Công đoàn', key: 'union_fee_employee', width: 11, fmt: 'vnd' },
                    { header: 'Thuế TNCN', key: 'personal_income_tax', width: 12, fmt: 'vnd' },
                    { header: 'Khấu trừ khác', key: 'other_deduction', width: 13, fmt: 'vnd' },
                    { header: 'Truy thu ±', key: 'arrears', width: 12, fmt: 'vnd' },
                    { header: 'Thực nhận', key: 'final_received', width: 15, fmt: 'vnd' },
                  ],
                  rows: viewAtt,
                  totals: ['salary_by_workdays', 'total_allowance', 'kpi_salary_actual', 'business_bonus',
                    'total_income', 'social_insurance_employee', 'union_fee_employee', 'personal_income_tax',
                    'other_deduction', 'arrears', 'final_received'],
                }],
              }) },
            ]}
          />
        </div>
        <span className="text-xs text-muted w-full">
          Chưa có chấm công?{' '}
          <Link to="/attendance" className="text-brand-600 hover:underline">Chấm công tháng này →</Link>
          {!canEditRole && ' · Bạn chỉ có quyền xem.'}
        </span>
      </div>

      {period && <PayrollPeriodBar period={period} onAction={doAction} />}

      {message && (
        <div className="rounded-lg px-4 py-2.5 text-sm border"
          style={{ background: 'var(--color-good-wash)', borderColor: 'var(--color-good)', color: 'var(--color-good)' }}>
          {message}
        </div>
      )}
      {error && <ErrorBox error={error} />}
      {error?.errors?.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-4 py-2.5 text-sm font-semibold border-b border-grid">Các dòng bị bỏ qua — sửa rồi import lại (chỉ cần các dòng này)</div>
          <div className="tbl-wrap max-h-60 overflow-y-auto scroll-thin">
            <table className="tbl">
              <thead><tr><th>Dòng</th><th>Mã NV</th><th>Lỗi</th></tr></thead>
              <tbody>
                {error.errors.map((e, i) => (
                  <tr key={i}><td>{e.row}</td><td>{e.code || '—'}</td><td className="text-critical">{e.error}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {loading ? (
        <Spinner />
      ) : rows && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon="👥" label="NV có chấm công" value={`${withAtt.length}/${rows.length}`} accent />
            <StatCard icon="💵" label="Tổng thu nhập" value={formatVND(sum('total_income'))} />
            <StatCard icon="🧾" label="Tổng thuế TNCN" value={formatVND(sum('personal_income_tax'))} />
            <StatCard icon="✅" label="Tổng thực nhận" value={formatVND(sum('final_received'))} />
          </div>

          {noAtt.length > 0 && (
            <div className="rounded-lg px-4 py-2.5 text-xs border"
              style={{ background: 'var(--color-warning-wash)', borderColor: 'var(--color-warning)', color: 'var(--color-warning)' }}>
              {noAtt.length} NV chưa chấm công, sẽ không tính lương:{' '}
              {noAtt.slice(0, 5).map((r) => r._extra.full_name).join(', ')}{noAtt.length > 5 ? '…' : ''}
            </div>
          )}
          {['kpi_low_3m', 'kpi_missing', 'kpi_import_missing'].map((w) => {
            const list = warnCount(w);
            if (!list.length) return null;
            return (
              <div key={w} className="rounded-lg px-4 py-2 text-xs border"
                style={w === 'kpi_low_3m'
                  ? { background: 'var(--color-critical-wash, #fef2f2)', borderColor: 'var(--color-critical)', color: 'var(--color-critical)' }
                  : { background: 'var(--color-warning-wash)', borderColor: 'var(--color-warning)', color: 'var(--color-warning)' }}>
                <b>{WARNING_LABELS[w]}</b> — {list.length} NV: {list.slice(0, 6).map((r) => r._extra.full_name).join(', ')}{list.length > 6 ? '…' : ''}
              </div>
            );
          })}

          <TableSearch t={t} placeholder="Tìm tên, mã NV…" />
          <div className="card overflow-hidden">
            <div className="tbl-wrap max-h-[62vh] overflow-y-auto scroll-thin">
              <table className="tbl">
                <thead>
                  <tr>
                    <Th t={t} k="full_name" className="sticky left-0 z-10 bg-table-head">Nhân viên</Th>
                    <Th t={t} k="paid_workdays" className="num">Công</Th>
                    <Th t={t} k="allowance_days" className="num" title="Công tính phụ cấp = tổng công (chưa trừ giờ thiếu) − phép − lễ">Công PC</Th>
                    <Th t={t} k="salary_by_workdays" className="num">Lương cố định</Th>
                    <Th t={t} k="total_allowance" className="num">Phụ cấp</Th>
                    <Th t={t} k="kpi_group" className="num bg-brand-50">KPI ✎</Th>
                    <Th t={t} k="kpi_salary_actual" className="num">Thưởng KPI</Th>
                    <Th t={t} k="business_bonus" className="num">Thưởng khác</Th>
                    <Th t={t} k="total_income" className="num">Tổng TN</Th>
                    <Th t={t} k="social_insurance_employee" className="num">BHXH NLĐ</Th>
                    <Th t={t} k="union_fee_employee" className="num">Công đoàn</Th>
                    <Th t={t} k="personal_income_tax" className="num">Thuế</Th>
                    <Th t={t} k="other_deduction" className="num">Khấu trừ</Th>
                    <Th t={t} k="arrears" className="num">Truy thu ±</Th>
                    <Th t={t} k="final_received" className="num">Thực nhận</Th>
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r) => {
                    const openAdj = () => setAdjFor({ code: r.employee_code, name: r._extra.full_name });
                    return (
                      <tr key={r.employee_code} className={r._extra.has_attendance ? '' : 'opacity-45'}>
                        <td className="sticky left-0 bg-surface z-[1]">
                          <Link to={`/employees/${encodeURIComponent(r.employee_code)}`} className="flex items-center gap-2.5 group">
                            <Avatar name={r._extra.full_name} src={r._extra.avatar_url} />
                            <span className="min-w-0">
                              <span className="block cell-main group-hover:text-brand-600 truncate">{r._extra.full_name}</span>
                              <span className="block cell-sub">
                                {r.employee_code} · {KPI_GROUP_VN[r._extra.kpi_group]}
                                {(r._extra?.employee_type === 'ctv' || r._extra?.employee_type === 'intern') && (
                                  <span className="chip chip-gray ml-1.5" title="Không BHXH, công đoàn · thuế khấu trừ 10%">{r._extra.employee_type === 'ctv' ? 'CTV' : 'TTS'}</span>
                                )}
                                {r.calc_detail?.warnings?.includes('ctv_no_salary') && <span className="chip chip-critical ml-1.5">thiếu mức lương</span>}
                                {r.calc_detail?.pending?.length > 0 && <span className="chip chip-warning ml-1.5">chờ xác nhận</span>}
                                {r.calc_detail?.inputs?.paid_days?.probation > 0 && (
                                  <span className="chip chip-brand ml-1.5" title="Bấm vào dòng để xem công thức tách thử việc / chính thức">
                                    {r.calc_detail.inputs.paid_days.official > 0 ? 'thử việc → chính thức' : 'thử việc'}
                                  </span>
                                )}
                                {r.calc_detail?.warnings?.includes('kpi_low_3m') && <span className="chip chip-critical ml-1.5">KPI &lt;50 ×3</span>}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="num">{formatNumber(r.paid_workdays)}/{formatNumber(r.standard_workdays)}</td>
                        <td className="num" title="Tổng công (chưa trừ giờ thiếu) − phép − lễ">{r._extra?.allowance_days == null ? '—' : formatNumber(r._extra.allowance_days)}</td>
                        <td className="num">{formatVND(r.salary_by_workdays)}</td>
                        <td className="num">{formatVND(r.total_allowance)}</td>
                        <td className="num bg-brand-50/50">
                          <KpiInput row={r} disabled={!editable} onChange={(f, v) => editKpi(r.employee_code, f, v)} />
                        </td>
                        <td className="num">{formatVND(r.kpi_salary_actual)}</td>
                        <td className="num">
                          <button type="button" onClick={openAdj} className="hover:underline text-brand-700" title="Thưởng khác / truy thu / khấu trừ">
                            {r.business_bonus ? formatVND(r.business_bonus) : '+'}
                          </button>
                        </td>
                        <td className="num font-semibold">{formatVND(r.total_income)}</td>
                        <td className="num text-critical">{formatVND(r.social_insurance_employee)}</td>
                        <td className="num text-critical">{formatVND(r.union_fee_employee)}</td>
                        <td className="num text-critical">{formatVND(r.personal_income_tax)}</td>
                        <td className="num text-critical">
                          <button type="button" onClick={openAdj} className="hover:underline">{r.other_deduction ? formatVND(r.other_deduction) : '—'}</button>
                        </td>
                        <td className="num">
                          <button type="button" onClick={openAdj} className="hover:underline">{r.arrears ? formatVND(r.arrears) : '—'}</button>
                        </td>
                        <td className="num font-bold text-brand-700">
                          <button type="button" title="Xem diễn giải công thức" onClick={() => setDetail(r)}
                            className="hover:underline">{formatVND(r.final_received)} ⓘ</button>
                        </td>
                      </tr>
                    );
                  })}
                  {!t.rows.length && (
                    <tr><td colSpan={15} className="text-center text-muted py-10">Không có nhân viên khớp bộ lọc</td></tr>
                  )}
                </tbody>
                {viewAtt.length > 0 && (
                  <tfoot>
                    <tr>
                      <td className="sticky left-0 bg-table-head">TỔNG · {viewAtt.length} NV</td>
                      <td />
                      <td className="num">{formatVND(viewSum('salary_by_workdays'))}</td>
                      <td className="num">{formatVND(viewSum('total_allowance'))}</td>
                      <td />
                      <td className="num">{formatVND(viewSum('kpi_salary_actual'))}</td>
                      <td className="num">{formatVND(viewSum('business_bonus'))}</td>
                      <td className="num">{formatVND(viewSum('total_income'))}</td>
                      <td className="num text-critical">{formatVND(viewSum('social_insurance_employee'))}</td>
                      <td className="num text-critical">{formatVND(viewSum('union_fee_employee'))}</td>
                      <td className="num text-critical">{formatVND(viewSum('personal_income_tax'))}</td>
                      <td className="num text-critical">{formatVND(viewSum('other_deduction'))}</td>
                      <td className="num">{formatVND(viewSum('arrears'))}</td>
                      <td className="num text-brand-700">{formatVND(viewSum('final_received'))}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <div className="px-4 py-2.5 border-t border-grid text-[11px] text-muted">
              KPI ✎: BO nhập điểm · Ecom/TVBH nhập % · Kho/CSKH nhập thưởng — rồi "Lưu KPI & tính lại".
              Bấm cột Thưởng/Khấu trừ/Truy thu để thêm khoản.
              Tỷ lệ, giảm trừ, thuế theo <Link to="/settings" className="text-brand-600 hover:underline">chính sách lương</Link>.
              Bấm số thực nhận (ⓘ) xem diễn giải.
            </div>
          </div>
        </>
      )}
      {detail && <PayrollDetail row={detail} name={detail._extra.full_name} onClose={() => setDetail(null)} />}
      {adjFor && (
        <AdjustmentsModal month={month} employee={adjFor} locked={!editable}
          onClose={() => setAdjFor(null)} onChanged={refresh} />
      )}
    </div>
  );
}
