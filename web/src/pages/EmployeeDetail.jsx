import Icon from '../components/Icon';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import Badge from '../components/Badge';
import ExportButton from '../components/ExportButton';
import { exportExcel } from '../utils/exportExcel';
import { contractData, downloadContract } from '../utils/contractDocx';
import {
  formatVND,
  formatDate,
  formatNumber,
  formatPercent,
  initials,
} from '../utils/format';

function exportProfile(emp) {
  const payslipRows = (s) => [
    { item: 'Tháng', value: s.month }, { item: 'Công ty', value: s.company },
    { item: 'Lương cơ bản', value: s.base_salary },
    { item: 'Mức đóng BHXH', value: s.insurance_salary },
    { item: 'Công tính lương / chuẩn', value: `${s.paid_workdays ?? ''} / ${s.standard_workdays ?? ''}` },
    { item: 'Lương theo ngày công', value: s.salary_by_workdays },
    { item: 'Tổng phụ cấp', value: s.total_allowance },
    { item: 'Lương KPI', value: s.kpi_salary_actual },
    { item: 'Thưởng doanh thu', value: s.business_bonus },
    { item: 'Thưởng khuyến khích', value: s.incentive_bonus },
    { item: 'Truy thu ±', value: s.arrears },
    { item: 'TỔNG THU NHẬP', value: s.total_income },
    { item: 'BHXH NLĐ (−)', value: s.social_insurance_employee },
    { item: 'Đoàn phí (−)', value: s.union_fee_employee },
    { item: 'Thuế TNCN (−)', value: s.personal_income_tax },
    { item: 'Tạm ứng (−)', value: s.advance_paid },
    { item: 'THỰC NHẬN', value: s.final_received },
  ];
  const days = (emp.attendance || []).flatMap((a) =>
    Object.entries(a.days || {})
      .sort(([x], [y]) => x.localeCompare(y))
      .map(([date, code]) => ({ date, code }))
  );
  return exportExcel({
    fileName: `ho-so-${emp.employee_code}`,
    sheets: [
      ...(emp.salaries || []).slice(0, 3).map((s) => ({
        name: `Phiếu lương ${s.month}${s.company ? ' ' + s.company : ''}`,
        title: `PHIẾU LƯƠNG THÁNG ${s.month.split('-').reverse().join('/')} — ${emp.full_name}`,
        subtitle: `${emp.employee_code} · ${emp.position || ''} · ${emp.department || ''}`,
        columns: [
          { header: 'Nội dung', key: 'item', width: 30 },
          { header: 'Giá trị', key: 'value', width: 20, fmt: 'vnd' },
        ],
        rows: payslipRows(s),
      })),
      days.length && {
        name: 'Chấm công',
        title: `CHẤM CÔNG — ${emp.full_name}`,
        columns: [
          { header: 'Ngày', key: 'date', width: 14, fmt: 'date' },
          { header: 'Mã công', key: 'code', width: 10 },
        ],
        rows: days,
      },
    ].filter(Boolean),
  });
}

const TABS = [
  { key: 'info', label: 'Thông tin' },
  { key: 'salary', label: 'Bảng lương' },
  { key: 'attendance', label: 'Chấm công' },
  { key: 'kpi', label: 'KPI & Thưởng' },
  { key: 'history', label: 'Biến động' },
  { key: 'files', label: 'Tài liệu' },
];

const TYPE_LABEL = { staff: null, ctv: 'Cộng tác viên', intern: 'Thực tập sinh' };

export default function EmployeeDetail() {
  const { code } = useParams();
  const [tab, setTab] = useState('info');
  const { data: emp, loading, error } = useFetch(() => api.employee(code), [code]);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  if (!emp) return null;

  const active = emp.status === 'active';
  const lastSalary = emp.salaries?.[0];
  const lastAtt = emp.attendance_summary?.[0];
  const tenure = (() => {
    if (!emp.join_date) return null;
    const j = new Date(emp.join_date); const n = new Date();
    let m = (n.getFullYear() - j.getFullYear()) * 12 + (n.getMonth() - j.getMonth());
    if (m < 0) return null;
    const y = Math.floor(m / 12); m = m % 12;
    return `${y ? y + ' năm ' : ''}${m} tháng`;
  })();

  return (
    <div className="space-y-5">
      <Link to="/employees" className="text-sm text-brand-600 hover:underline">
        ← Danh sách nhân sự
      </Link>

      <div className="card p-6">
        <div className="flex flex-wrap items-start gap-5">
          {emp.avatar_url
            ? <img src={emp.avatar_url} alt={emp.full_name} className="w-16 h-16 rounded-full object-cover shrink-0 bg-brand-100" />
            : <div className="w-16 h-16 rounded-full bg-brand-500 text-white flex items-center justify-center text-xl font-bold shrink-0">{initials(emp.full_name)}</div>}
          <div className="flex-1 min-w-52">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-xl font-bold text-ink">{emp.full_name}</h2>
              <span className="font-mono text-xs bg-page text-ink-2 px-2 py-0.5 rounded-md">{emp.employee_code}</span>
            </div>
            <div className={`inline-flex items-center gap-1.5 mt-1.5 text-[13px] font-semibold ${active ? 'text-good' : 'text-critical'}`}>
              <span className={`w-2 h-2 rounded-full ${active ? 'bg-good' : 'bg-critical'}`} />
              {active ? 'Đang làm việc' : 'Đã nghỉ việc'}
            </div>
            <div className="text-sm text-ink-2 mt-1">
              {emp.position || 'Chưa có chức danh'} · <span className="font-medium">{emp.company || '—'}</span>{emp.department ? ` · ${emp.department}` : ''}
            </div>
            <div className="text-[13px] text-muted mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
              <span>📅 Gia nhập: <b className="text-ink-2">{formatDate(emp.join_date)}</b>{tenure ? ` (${tenure})` : ''}</span>
              <span>📄 {emp.contract_type || 'Chưa rõ HĐ'}</span>
              {emp.salary_grade && <span>🏅 Ngạch {emp.salary_grade}</span>}
            </div>
          </div>
          <div className="flex gap-2">
            <Link
              to={`/employees/${encodeURIComponent(emp.employee_code)}/edit`}
              className="btn btn-primary"
            >
              ✏️ Cập nhật hồ sơ
            </Link>
            <ExportButton label="Xuất hồ sơ" onExport={() => exportProfile(emp)} />
          </div>
        </div>

        {/* Dải chỉ số — data thật */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5 pt-5 border-t border-grid">
          <StripStat icon="💵" label="Thực nhận gần nhất" value={lastSalary ? formatVND(lastSalary.final_received) : '—'} sub={lastSalary ? `Tháng ${lastSalary.month?.split('-').reverse().join('/')}` : ''} />
          <StripStat icon="🗓️" label="Công tháng gần nhất" value={lastAtt ? `${formatNumber(lastAtt.total_paid_days)} công` : '—'} sub={lastAtt ? `Tháng ${lastAtt.month?.split('-').reverse().join('/')}` : ''} />
          <StripStat icon="👨‍👩‍👧" label="Người phụ thuộc" value={String(emp.num_dependents ?? 0)} sub="giảm trừ gia cảnh" />
          <StripStat icon="📑" label="Loại nhân sự" value={TYPE_LABEL[emp.employee_type] || 'Chính thức'} sub={emp.salary_form || ''} />
        </div>
      </div>

      <div className="flex gap-1 border-b border-grid">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t.key
                ? 'border-brand-500 text-brand-600'
                : 'border-transparent text-ink-2 hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'info' && <InfoTab emp={emp} />}
      {tab === 'salary' && (
        <SalaryTab salaries={emp.salaries} ctvSalaries={emp.contractor_salaries} joinDate={emp.join_date} />
      )}
      {tab === 'attendance' && (
        <AttendanceTab
          attendance={emp.attendance}
          summary={emp.attendance_summary}
        />
      )}
      {tab === 'kpi' && (
        <KpiTab kpi={emp.kpi_details} ebitda={emp.ebitda} arrears={emp.arrears} />
      )}
      {tab === 'history' && <HistoryTab changes={emp.salary_changes} />}
      {tab === 'files' && <FilesTab code={emp.employee_code} />}
    </div>
  );
}

function StripStat({ icon, label, value, sub }) {
  return (
    <div className="flex items-center gap-3 bg-page rounded-xl px-4 py-3">
      <span className="w-9 h-9 rounded-lg bg-surface text-base flex items-center justify-center shrink-0"><Icon name={icon} /></span>
      <div className="min-w-0">
        <div className="text-[11px] text-muted">{label}</div>
        <div className="text-[15px] font-bold text-ink truncate tabular-nums">{value}</div>
        {sub && <div className="text-[10px] text-muted truncate">{sub}</div>}
      </div>
    </div>
  );
}

function Field({ label, value }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-0.5 text-sm font-medium">{value || '—'}</div>
    </div>
  );
}

function InfoTab({ emp }) {
  const contracts = emp.contracts || [];
  const today = new Date().toISOString().slice(0, 10);
  // Mã hiện hành = mã trên HĐ mới nhất (theo ngày bắt đầu); fallback mã hệ thống
  const latestContract = [...contracts]
    .sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || '')))[0];
  const currentCode = latestContract?.emp_code || emp.employee_code;
  const currentCompany = latestContract?.company || emp.company;
  return (
    <div className="space-y-5">
      <div className="grid md:grid-cols-2 gap-5">
        <div className="card p-5">
          <h3 className="card-title mb-4">Thông tin công việc</h3>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Chức danh" value={emp.position} />
            <Field label="Phòng ban" value={emp.department} />
            <Field label="Công ty (hiện hành)" value={currentCompany} />
            <Field label="Quản lý trực tiếp" value={emp.direct_manager} />
            <Field label="Loại nhân sự" value={{ staff: 'Nhân viên chính thức', ctv: 'Cộng tác viên', intern: 'Thực tập sinh' }[emp.employee_type] || emp.employee_type} />
            <Field label="Nhóm KPI" value={{ BO: 'BO — KPI theo bậc điểm', SALES: 'Ecom / Tư vấn bán hàng', IMPORT: 'Kho / CSKH — import Excel' }[emp.kpi_group] || 'Theo phòng ban'} />
            <Field label="Ngạch lương" value={emp.salary_grade} />
            <Field label="Hình thức lương" value={emp.salary_form} />
            <Field label="Trạng thái" value={emp.status === 'active' ? 'Đang làm việc' : 'Đã nghỉ'} />
            {emp.status !== 'active' && <Field label="Ngày nghỉ việc" value={formatDate(emp.resignation_date)} />}
          </div>
        </div>
        <div className="card p-5">
          <h3 className="card-title mb-4">Hồ sơ & thời gian</h3>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Mã NV hiện hành (theo HĐ)" value={currentCode} />
            <Field label="Loại HĐ hiện hành" value={emp.contract_type} />
            <Field label="Tỷ lệ lương thử việc" value={emp.probation_rate != null ? `${+(emp.probation_rate * 100).toFixed(2)}%` : 'Mặc định 85%'} />
            <Field label="% thưởng KPIs thử việc" value={emp.kpi_probation_rate != null ? `${+(emp.kpi_probation_rate * 100).toFixed(2)}%` : 'Theo tỷ lệ lương thử việc'} />
            <Field label="Ngày vào công ty" value={formatDate(emp.join_date)} />
            <Field label="Kết thúc thử việc" value={formatDate(emp.probation_end_date)} />
            <Field label="Số người phụ thuộc" value={String(emp.num_dependents ?? 0)} />
            <Field label="Email" value={emp.email} />
            <Field label="Điện thoại" value={emp.phone} />
            <Field label="Số CCCD" value={emp.id_number} />
            <Field label="Ngày cấp CCCD" value={formatDate(emp.id_issue_date)} />
            <Field label="Nơi cấp CCCD" value={emp.id_issue_place} />
            <Field label="Tham gia BHXH" value={emp.si_participant === false ? 'Không' : `Có${emp.si_from_month ? ` · từ ${emp.si_from_month.split('-').reverse().join('/')}` : ''}`} />
            <Field label="Đoàn viên công đoàn" value={emp.union_member ? `Có${emp.union_from_month ? ` · từ ${emp.union_from_month.split('-').reverse().join('/')}` : ''}` : 'Không'} />
            <Field label="Ngày sinh" value={formatDate(emp.birth_date)} />
            <Field label="Giới tính" value={emp.gender} />
            <Field label="Địa chỉ thường trú" value={emp.permanent_address} />
            <Field label="Số tài khoản" value={emp.bank_account} />
            <Field label="Ngân hàng" value={emp.bank_name} />
            <Field label="Tên chủ tài khoản" value={emp.bank_holder} />
            <Field label="Chấm công" value={emp.auto_attendance ? 'Miễn chấm công (tự đủ công)' : 'Theo máy chấm công'} />
            <Field label="Mã chấm công (máy)" value={emp.enroll_id != null ? String(emp.enroll_id) : ''} />
            <Field label="Lark User ID" value={emp.lark_user_id} />
            <Field label="Lark UID (Timesheet)" value={emp.lark_uid} />
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <h3 className="card-title px-5 pt-5 mb-3">Hợp đồng lao động ({contracts.length})</h3>
        {contracts.length ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Mã trên HĐ</th><th>Công ty</th><th>Loại hợp đồng</th><th>Số HĐ</th><th>Ngày ký</th><th>Ngày bắt đầu</th><th>Ngày kết thúc</th><th>Hiệu lực</th><th></th></tr></thead>
              <tbody>
                {contracts.map((c) => {
                  const active = (!c.start_date || String(c.start_date).slice(0, 10) <= today) && (!c.end_date || String(c.end_date).slice(0, 10) >= today);
                  const expired = c.end_date && String(c.end_date).slice(0, 10) < today;
                  return (
                    <tr key={c.id}>
                      <td className="font-mono text-[12px] text-ink-2">{c.emp_code || '—'}</td>
                      <td className="text-ink-2">{c.company || '—'}</td>
                      <td className="cell-main">{c.contract_type || '—'}</td>
                      <td className="text-ink-2">{c.contract_number || '—'}</td>
                      <td className="text-ink-2">{formatDate(c.sign_date) || '—'}</td>
                      <td className="text-ink-2">{formatDate(c.start_date) || '—'}</td>
                      <td className="text-ink-2">{formatDate(c.end_date) || '—'}</td>
                      <td>
                        <span className={`chip ${active ? 'chip-good' : expired ? 'chip-critical' : 'chip-brand'}`}>
                          {active ? 'Còn hiệu lực' : expired ? 'Đã hết hạn' : 'Chưa hiệu lực'}
                        </span>
                      </td>
                      <td><ContractButton emp={emp} c={c} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 px-5 pb-5">
            <p className="text-sm text-muted">Chưa có hợp đồng nào. Bấm "Cập nhật hồ sơ" để thêm, hoặc tải HĐLĐ theo thông tin hồ sơ:</p>
            <ContractButton emp={emp} c={{
              company: emp.company, contract_type: emp.contract_type,
              start_date: emp.contract_start_date || emp.join_date, sign_date: emp.contract_start_date || emp.join_date,
            }} />
          </div>
        )}
      </div>
    </div>
  );
}

// Tải HĐLĐ theo mẫu: báo trước các mục còn trống (vẫn cho tải, chỗ trống để "……")
function ContractButton({ emp, c }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const legal = await api.companyLegal();
      const { missing } = contractData(emp, c, legal);
      if (missing.length && !window.confirm(
        `HĐLĐ còn thiếu:\n- ${missing.join('\n- ')}\n\nBổ sung ở "Cập nhật hồ sơ" hoặc "Phòng ban & Công ty". Vẫn tải (để trống "……")?`)) return;
      await downloadContract(emp, c, legal);
    } catch (e) {
      window.alert(e.message || 'Không tạo được HĐLĐ');
    } finally { setBusy(false); }
  };
  return (
    <button type="button" className="btn btn-outline !py-1 !px-2 text-xs whitespace-nowrap" disabled={busy} onClick={run}>
      {busy ? 'Đang tạo…' : '⬇ Tải HĐLĐ'}
    </button>
  );
}

function SalaryRow({ label, value, bold = false, negative = false }) {
  return (
    <div className="flex justify-between py-1.5">
      <span className={`text-sm ${bold ? 'font-semibold' : 'text-ink-2'}`}>{label}</span>
      <span
        className={`text-sm tabular-nums ${bold ? 'font-bold' : 'font-medium'} ${
          negative ? 'text-critical' : ''
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function SalaryTab({ salaries = [], ctvSalaries = [], joinDate }) {
  const firstStructure = salaries.filter((s) => s.source === 'baseline').map((s) => s.month).sort()[0];
  if (!salaries.length && !ctvSalaries.length)
    return <div className="text-sm text-muted py-10 text-center">Chưa có dữ liệu lương</div>;

  return (
    <div className="space-y-5">
      {ctvSalaries.length > 0 && (
        <div className="grid lg:grid-cols-2 gap-5">
          {ctvSalaries.map((s) => (
            <div key={s.id} className="card p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="card-title">
                  Lương CTV {s.month.split('-').reverse().join('/')}
                </h3>
                <Badge tone="warning">{s.company || 'CTV'}</Badge>
              </div>
              <div className="divide-y divide-grid">
                <div className="pb-2">
                  {s.salary_monthly != null && (
                    <SalaryRow label="Lương tháng" value={formatVND(s.salary_monthly)} />
                  )}
                  {s.salary_hourly != null && (
                    <SalaryRow label="Lương theo giờ" value={formatVND(s.salary_hourly)} />
                  )}
                  {s.work_days != null && (
                    <SalaryRow label="Số ngày công" value={formatNumber(s.work_days)} />
                  )}
                  {s.work_hours != null && (
                    <SalaryRow label="Số giờ làm" value={formatNumber(s.work_hours)} />
                  )}
                </div>
                <div className="py-2">
                  <SalaryRow label="Tổng thu nhập" value={formatVND(s.total_income)} bold />
                  {Number(s.other_plus) !== 0 && s.other_plus != null && (
                    <SalaryRow label="Khoản khác (+)" value={formatVND(s.other_plus)} />
                  )}
                  <SalaryRow label="Thuế TNCN" value={`- ${formatVND(s.personal_income_tax)}`} negative />
                  {Number(s.advance_paid) > 0 && (
                    <SalaryRow label="Đã tạm ứng" value={`- ${formatVND(s.advance_paid)}`} negative />
                  )}
                </div>
                <div className="pt-2">
                  <div className="flex justify-between items-center bg-brand-50 rounded-lg px-3 py-2.5">
                    <span className="text-sm font-bold text-brand-700">THỰC NHẬN</span>
                    <span className="text-base font-bold text-brand-700 tabular-nums">
                      {formatVND(s.net_received)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="grid lg:grid-cols-2 gap-5">
      {salaries.map((s) => (s.source === 'baseline' ? <StructureCard key={s.id} s={s} joinDate={joinDate} first={s.month === firstStructure} /> : (
        <div key={s.id} className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold">
              Phiếu lương {s.month.split('-').reverse().join('/')}
            </h3>
            <Badge tone="brand">{s.company || '—'}</Badge>
          </div>

          <div className="divide-y divide-grid">
            <div className="pb-2">
              <SalaryRow label="Lương thỏa thuận" value={formatVND(s.agreed_salary)} />
              <SalaryRow label="Lương cơ bản" value={formatVND(s.base_salary)} />
              <SalaryRow label="Mức đóng BHXH" value={formatVND(s.insurance_salary)} />
              <SalaryRow
                label={`Công tính lương / công chuẩn`}
                value={`${formatNumber(s.paid_workdays)} / ${formatNumber(s.standard_workdays)}`}
              />
              <SalaryRow label="Lương theo ngày công" value={formatVND(s.salary_by_workdays)} />
            </div>
            <div className="py-2">
              <SalaryRow label="Tổng phụ cấp" value={formatVND(s.total_allowance)} />
              <SalaryRow label="% KPI thực đạt" value={formatPercent(s.kpi_percent)} />
              <SalaryRow label="Lương hiệu quả công việc (KPI)" value={formatVND(s.kpi_salary_actual)} />
              <SalaryRow label="Thưởng doanh thu khối KD" value={formatVND(s.business_bonus)} />
              <SalaryRow label="Thưởng khuyến khích" value={formatVND(s.incentive_bonus)} />
              {Number(s.arrears) !== 0 && s.arrears !== null && (
                <SalaryRow label={`Truy thu/hỗ trợ khác${s.arrears_note && s.arrears_note !== '0' ? ` (${s.arrears_note})` : ''}`} value={formatVND(s.arrears)} />
              )}
            </div>
            <div className="py-2">
              <SalaryRow label="Tổng thu nhập" value={formatVND(s.total_income)} bold />
              <SalaryRow label="BHXH người lao động" value={`- ${formatVND(s.social_insurance_employee)}`} negative />
              <SalaryRow label="Đoàn phí" value={`- ${formatVND(s.union_fee_employee)}`} negative />
              <SalaryRow label="Thuế TNCN" value={`- ${formatVND(s.personal_income_tax)}`} negative />
              {Number(s.advance_paid) > 0 && (
                <SalaryRow label="Đã tạm ứng" value={`- ${formatVND(s.advance_paid)}`} negative />
              )}
            </div>
            <div className="pt-2">
              <div className="flex justify-between items-center bg-brand-50 rounded-lg px-3 py-2.5">
                <span className="text-sm font-bold text-brand-700">THỰC NHẬN</span>
                <span className="text-base font-bold text-brand-700 tabular-nums">
                  {formatVND(s.final_received)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )))}
      </div>
    </div>
  );
}

// Bản ghi "cơ cấu lương" (HCNS nhập ở Sửa hồ sơ) — chưa phải phiếu lương đã chốt.
// Áp dụng cho kỳ lương từ tháng này trở đi đến khi có cơ cấu mới hơn.
function StructureCard({ s, joinDate, first }) {
  const allowances = [
    ['PC điện thoại', s.allowance_phone], ['PC xăng xe', s.allowance_fuel],
    ['PC chuyên cần', s.allowance_attendance], ['PC trách nhiệm', s.allowance_responsibility],
  ];
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-sm font-semibold">
          {first ? 'Cơ cấu lương' : `Điều chỉnh lương từ tháng ${s.month.split('-').reverse().join('/')}`}
        </h3>
        {s.company && <Badge tone="brand">{s.company}</Badge>}
      </div>
      <p className="text-xs text-muted mb-3">
        {first
          ? `Áp dụng từ ngày vào công ty${joinDate ? ` (${formatDate(joinDate)})` : ''} cho các kỳ lương; thử việc / chính thức tự tách theo ngày kết thúc thử việc.`
          : `Áp dụng cho các kỳ lương từ tháng ${s.month.split('-').reverse().join('/')} trở đi.`}
      </p>
      <div className="divide-y divide-grid">
        <div className="pb-2">
          <SalaryRow label="Tổng thu nhập thỏa thuận" value={formatVND(s.agreed_salary)} />
          <SalaryRow label="Lương cơ bản" value={formatVND(s.base_salary)} />
          <SalaryRow label="Mức đóng BHXH" value={formatVND(s.insurance_salary)} />
          <SalaryRow label="Công chuẩn / tháng" value={formatNumber(s.standard_workdays)} />
        </div>
        <div className="py-2">
          {allowances.map(([l, v]) => <SalaryRow key={l} label={l} value={formatVND(v)} />)}
          <SalaryRow label="PC ăn ca / ngày" value={formatVND(s.allowance_meal_per_day)} />
        </div>
        <div className="pt-2">
          <SalaryRow label="Lương hiệu quả công việc (KPI 100%)" value={formatVND(s.kpi_salary_target)} bold />
        </div>
      </div>
    </div>
  );
}

function KpiTab({ kpi = [], ebitda = [], arrears = [] }) {
  if (!kpi.length && !ebitda.length && !arrears.length)
    return <div className="text-sm text-muted py-10 text-center">Chưa có dữ liệu KPI / thưởng</div>;

  return (
    <div className="space-y-5">
      {ebitda.map((b) => (
        <div key={b.id} className="card p-5">
          <h3 className="card-title mb-3">Thưởng Ebitda {b.month?.split('-').reverse().join('/')}</h3>
          <div className="grid grid-cols-3 gap-4">
            <Field label="Thưởng" value={formatVND(b.bonus)} />
            <Field label="Khấu trừ" value={formatVND(b.deduction)} />
            <Field label="Thực thưởng" value={formatVND(b.final_bonus)} />
          </div>
          {b.note && <div className="mt-2 text-xs text-muted">{b.note}</div>}
        </div>
      ))}

      {arrears.map((a) => (
        <div key={a.id} className="card p-5">
          <h3 className="card-title mb-3">Truy thu / hỗ trợ {a.month?.split('-').reverse().join('/')}</h3>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Truy thu thiếu (−)" value={formatVND(a.amount_shortage)} />
            <Field label="Hoàn trả thừa (+)" value={formatVND(a.amount_excess)} />
          </div>
          {a.note && <div className="mt-2 text-xs text-muted">{a.note}</div>}
        </div>
      ))}

      {kpi.map((k) => (
        <div key={k.id} className="card p-5">
          <h3 className="card-title mb-3">
            KPI chi tiết — {k.sheet} ({k.month?.split('-').reverse().join('/')})
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Object.entries(k.data || {}).map(([label, value]) => (
              <div key={label} className="bg-page rounded-lg px-3 py-2">
                <div className="text-[11px] text-muted truncate" title={label}>{label}</div>
                <div className="text-sm font-semibold tabular-nums">
                  {typeof value === 'number' ? formatVND(value) : String(value)}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function HistoryTab({ changes = [] }) {
  if (!changes.length)
    return <div className="text-sm text-muted py-10 text-center">Chưa có biến động nào được ghi nhận</div>;

  return (
    <div className="card p-5">
      <div className="space-y-0">
        {changes.map((c, i) => (
          <div key={c.id} className="relative flex gap-4 pb-5 last:pb-0">
            <div className="flex flex-col items-center">
              <span className="w-3 h-3 rounded-full bg-brand-500 mt-1 shrink-0" />
              {i < changes.length - 1 && <span className="flex-1 w-px bg-grid" />}
            </div>
            <div className="pb-1">
              <div className="text-sm font-semibold">
                {c.change_type || 'Biến động'}
                <span className="ml-2 text-xs font-normal text-muted">
                  {formatDate(c.effective_date)} {c.month ? `· tháng ${c.month}` : ''}
                </span>
              </div>
              {(c.position || c.department) && (
                <div className="text-xs text-ink-2 mt-0.5">
                  {c.position || ''}{c.position && c.department ? ' · ' : ''}{c.department || ''}
                </div>
              )}
              {c.note && <div className="text-xs text-muted mt-1 truncate max-w-[320px]">{c.note}</div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function FilesTab({ code }) {
  const [files, setFiles] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = () =>
    api.employeeFiles(code).then(setFiles).catch(setError);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [code]);

  const onUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await api.uploadEmployeeFile(code, file);
      await load();
    } catch (err) { setError(err); }
    setBusy(false);
    e.target.value = '';
  };

  const onDelete = async (f) => {
    if (!window.confirm(`Xóa tài liệu "${f.file_name}"?`)) return;
    try {
      await api.deleteFile(f.id);
      await load();
    } catch (err) { setError(err); }
  };

  const fmtSize = (b) =>
    b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`;

  const icon = (mime = '') =>
    mime.includes('pdf') ? '📕'
      : mime.includes('image') ? '🖼️'
      : mime.includes('sheet') || mime.includes('excel') ? '📊'
      : mime.includes('word') ? '📄' : '📎';

  return (
    <div className="space-y-4 max-w-3xl">
      <label className={`card p-6 flex flex-col items-center gap-2 border-dashed cursor-pointer hover:border-brand-400 transition-colors ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
        <span className="text-2xl">📤</span>
        <span className="text-sm font-medium text-brand-600">
          {busy ? 'Đang tải lên…' : 'Tải tài liệu lên (hợp đồng, CV… tối đa 20MB)'}
        </span>
        <input type="file" className="hidden" onChange={onUpload} disabled={busy} />
      </label>

      {error && <ErrorBox error={error} />}

      {files === null ? (
        <Spinner />
      ) : files.length === 0 ? (
        <div className="text-sm text-muted text-center py-6">Chưa có tài liệu nào</div>
      ) : (
        <div className="card divide-y divide-grid">
          {files.map((f) => (
            <div key={f.id} className="flex items-center gap-3 px-4 py-3">
              <span className="text-xl">{icon(f.mime)}</span>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{f.file_name}</div>
                <div className="text-[11px] text-muted">
                  {fmtSize(f.size)} · {formatDate(f.created_at)}
                  {f.uploaded_by ? ` · ${f.uploaded_by}` : ''}
                </div>
              </div>
              <button
                onClick={() => api.downloadFile(f.id, f.file_name)}
                className="btn btn-outline !px-2.5 !py-1 !text-[11px]"
              >
                ⬇ Tải về
              </button>
              <button
                onClick={() => onDelete(f)}
                className="btn btn-outline !px-2.5 !py-1 !text-[11px] !text-critical hover:!border-critical"
              >
                Xóa
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Mã công: X = đi làm, P = nghỉ phép, KL = nghỉ không lương…
function dayTone(codeValue) {
  const v = String(codeValue).toUpperCase();
  if (v.startsWith('KL')) return 'bg-critical-wash text-critical';
  if (v.startsWith('P')) return 'bg-warning-wash text-warning';
  if (v.startsWith('X')) return 'bg-brand-100 text-brand-700';
  return 'bg-page text-ink-2';
}

function AttendanceTab({ attendance = [], summary = [] }) {
  if (!attendance.length && !summary.length)
    return <div className="text-sm text-muted py-10 text-center">Chưa có dữ liệu chấm công</div>;

  return (
    <div className="space-y-5">
      {summary.map((s) => (
        <div key={s.id} className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {[
            ['Công đi làm', s.total_work_days],
            ['Nghỉ phép', s.total_leave_days],
            ['Nghỉ không lương', s.unpaid_leave_days],
            ['Công đi muộn', s.late_days],
            ['Công ăn ca', s.meal_days],
            ['Tổng công tính lương', s.total_paid_days],
          ].map(([label, value]) => (
            <div key={label} className="card px-4 py-3">
              <div className="text-xs text-muted">{label}</div>
              <div className="text-lg font-bold mt-0.5">{formatNumber(value)}</div>
            </div>
          ))}
        </div>
      ))}

      {attendance.map((a) => {
        const days = Object.entries(a.days || {}).sort(([d1], [d2]) =>
          d1.localeCompare(d2)
        );
        return (
          <div key={a.id} className="card p-5">
            <h3 className="card-title mb-4">
              Chi tiết chấm công tháng {a.month.split('-').reverse().join('/')}
            </h3>
            <div className="grid grid-cols-7 sm:grid-cols-10 lg:grid-cols-[repeat(16,minmax(0,1fr))] gap-2">
              {days.map(([date, codeValue]) => (
                <div
                  key={date}
                  title={`${formatDate(date)}: ${codeValue}`}
                  className={`rounded-lg px-1 py-2 text-center ${dayTone(codeValue)}`}
                >
                  <div className="text-[10px] opacity-70">{date.slice(8)}</div>
                  <div className="text-xs font-bold truncate">{codeValue}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-4 mt-4 text-xs text-ink-2">
              <span><span className="inline-block w-3 h-3 rounded bg-brand-100 mr-1.5 align-middle" />X — đi làm</span>
              <span><span className="inline-block w-3 h-3 rounded bg-warning-wash mr-1.5 align-middle" />P — nghỉ phép</span>
              <span><span className="inline-block w-3 h-3 rounded bg-critical-wash mr-1.5 align-middle" />KL — nghỉ không lương</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
