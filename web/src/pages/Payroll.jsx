import { useState } from 'react';
import PayrollDetail from '../components/PayrollDetail';
import { PERIOD_STATUS } from '../components/PayrollPeriodBar';
import { Link } from 'react-router-dom';
import { api } from '../api';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import Badge from '../components/Badge';
import Avatar from '../components/Avatar';
import ExportButton from '../components/ExportButton';
import { exportExcel } from '../utils/exportExcel';
import { formatVND, formatNumber } from '../utils/format';
import usePersistentState from '../utils/usePersistentState';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

const EXPORT_COLUMNS = [
  { header: 'Mã NV', key: 'employee_code', width: 18 },
  { header: 'Họ tên', key: 'full_name', width: 24 },
  { header: 'Chức danh', key: 'position', width: 22 },
  { header: 'Phòng ban', key: 'department', width: 18 },
  { header: 'Công ty', key: 'company', width: 12 },
  { header: 'Công', key: 'paid_workdays', width: 8, fmt: 'num' },
  { header: 'Lương cố định', key: 'salary_by_workdays', width: 15, fmt: 'vnd' },
  { header: 'Phụ cấp', key: 'total_allowance', width: 12, fmt: 'vnd' },
  { header: '% KPI', key: 'kpi_percent', width: 8, fmt: 'pct' },
  { header: 'Lương KPI', key: 'kpi_salary_actual', width: 13, fmt: 'vnd' },
  { header: 'Thưởng DT', key: 'business_bonus', width: 13, fmt: 'vnd' },
  { header: 'Thưởng KK', key: 'incentive_bonus', width: 13, fmt: 'vnd' },
  { header: 'Truy thu ±', key: 'arrears', width: 12, fmt: 'vnd' },
  { header: 'Tổng thu nhập', key: 'total_income', width: 15, fmt: 'vnd' },
  { header: 'BHXH NLĐ', key: 'social_insurance_employee', width: 12, fmt: 'vnd' },
  { header: 'Đoàn phí', key: 'union_fee_employee', width: 10, fmt: 'vnd' },
  { header: 'Thuế TNCN', key: 'personal_income_tax', width: 12, fmt: 'vnd' },
  { header: 'Tạm ứng', key: 'advance_paid', width: 11, fmt: 'vnd' },
  { header: 'Thực nhận', key: 'final_received', width: 15, fmt: 'vnd' },
];
// Cột bảng: tìm kiếm / lọc / sắp xếp trên máy
const COLS = [
  { key: 'full_name', label: 'Nhân viên', get: (r) => r.full_name || r.employee_code },
  { key: 'company', label: 'Công ty' },
  { key: 'paid_workdays', label: 'Công', type: 'num' },
  { key: 'salary_by_workdays', label: 'Lương cố định', type: 'num' },
  { key: 'total_allowance', label: 'Phụ cấp', type: 'num' },
  { key: 'kpi_salary_actual', label: 'Lương KPI', type: 'num' },
  { key: 'business_bonus', label: 'Thưởng DT', type: 'num' },
  { key: 'total_income', label: 'Tổng thu nhập', type: 'num' },
  { key: 'social_insurance_employee', label: 'BHXH NLĐ', type: 'num' },
  { key: 'personal_income_tax', label: 'Thuế TNCN', type: 'num' },
  { key: 'final_received', label: 'Thực nhận', type: 'num' },
];
const EXPORT_TOTALS = EXPORT_COLUMNS.filter((c) => c.fmt === 'vnd').map((c) => c.key);

function curMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function Payroll() {
  const [month, setMonth] = usePersistentState('pay_month', curMonth());
  const [company, setCompany] = usePersistentState('pay_company', '');
  const [detail, setDetail] = useState(null);

  const { data: months } = useFetch(() => api.salaryMonths(), []);
  const { data: meta } = useFetch(() => api.employeeMeta(), []);
  const { data: period } = useFetch(() => api.payrollPeriod(month), [month]);
  const [statusLabel, statusChip] = PERIOD_STATUS[period?.status || 'draft'];
  const { data, loading, error } = useFetch(
    () => api.salaries({ month, company }),
    [month, company]
  );

  const t = useTableView('payroll', data, COLS);
  const rows = t.rows;

  const total = (field) => rows.reduce((a, r) => a + (Number(r[field]) || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="input">
          {(months?.length ? months : [curMonth()]).map((m) => (
            <option key={m} value={m}>Tháng {m.split('-').reverse().join('/')}</option>
          ))}
        </select>
        <select value={company} onChange={(e) => setCompany(e.target.value)} className="input">
          <option value="">Tất cả công ty</option>
          {meta?.companies?.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <span className={`chip ${statusChip}`} title="Trạng thái kỳ lương">{statusLabel}</span>
        <TableSearch t={t} placeholder="Tìm tên, mã NV, phòng ban…" />
        <div className="ml-auto shrink-0">
        <ExportButton
          onExport={() =>
            exportExcel({
              fileName: `bang-luong-${month}${company ? '-' + company : ''}`,
              sheets: [{
                name: `Bảng lương ${month}`,
                title: `BẢNG LƯƠNG THÁNG ${month.split('-').reverse().join('/')}${company ? ` — ${company}` : ''}`,
                columns: EXPORT_COLUMNS,
                rows,
                totals: EXPORT_TOTALS,
              }],
            })
          }
        />
        </div>
      </div>

      {error && <ErrorBox error={error} />}
      {loading ? (
        <Spinner />
      ) : (
        <div className="card overflow-hidden">
          <div className="tbl-wrap max-h-[68vh] overflow-y-auto scroll-thin">
            <table className="tbl">
              <thead>
                <tr>
                  <Th t={t} k="full_name">Nhân viên</Th>
                  <Th t={t} k="company">Công ty</Th>
                  <Th t={t} k="paid_workdays" className="num">Công</Th>
                  <Th t={t} k="salary_by_workdays" className="num">Lương cố định</Th>
                  <Th t={t} k="total_allowance" className="num">Phụ cấp</Th>
                  <Th t={t} k="kpi_salary_actual" className="num">Lương KPI</Th>
                  <Th t={t} k="business_bonus" className="num">Thưởng DT</Th>
                  <Th t={t} k="total_income" className="num">Tổng thu nhập</Th>
                  <Th t={t} k="social_insurance_employee" className="num">BHXH NLĐ</Th>
                  <Th t={t} k="personal_income_tax" className="num">Thuế TNCN</Th>
                  <Th t={t} k="final_received" className="num">Thực nhận</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/employees/${encodeURIComponent(r.employee_code)}`} className="flex items-center gap-2.5 group">
                        <Avatar name={r.full_name} src={r.avatar_url} />
                        <span className="min-w-0">
                          <span className="block cell-main group-hover:text-brand-600 truncate">{r.full_name || r.employee_code}</span>
                          <span className="block cell-sub">{r.employee_code}</span>
                        </span>
                      </Link>
                    </td>
                    <td><Badge tone="brand">{r.company || '—'}</Badge></td>
                    <td className="num tabular-nums">{formatNumber(r.paid_workdays)}</td>
                    <td className="num tabular-nums">{formatVND(r.salary_by_workdays)}</td>
                    <td className="num tabular-nums">{formatVND(r.total_allowance)}</td>
                    <td className="num tabular-nums">{formatVND(r.kpi_salary_actual)}</td>
                    <td className="num tabular-nums">{formatVND(r.business_bonus)}</td>
                    <td className="num tabular-nums font-semibold text-ink">{formatVND(r.total_income)}</td>
                    <td className="num tabular-nums text-critical">{formatVND(r.social_insurance_employee)}</td>
                    <td className="num tabular-nums text-critical">{formatVND(r.personal_income_tax)}</td>
                    <td className="num">
                      <button type="button" title="Xem diễn giải công thức" onClick={() => setDetail(r)}
                        className="inline-flex px-2.5 py-0.5 rounded-md text-[12px] font-bold tabular-nums bg-brand-50 text-brand-700 hover:ring-1 hover:ring-brand-400">{formatVND(r.final_received)}{r.calc_detail ? ' ⓘ' : ''}</button>
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={11} className="text-center text-muted py-10">
                      Không có dữ liệu lương cho bộ lọc này
                    </td>
                  </tr>
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={3}>TỔNG · {rows.length} bản ghi</td>
                    <td className="num">{formatVND(total('salary_by_workdays'))}</td>
                    <td className="num">{formatVND(total('total_allowance'))}</td>
                    <td className="num">{formatVND(total('kpi_salary_actual'))}</td>
                    <td className="num">{formatVND(total('business_bonus'))}</td>
                    <td className="num">{formatVND(total('total_income'))}</td>
                    <td className="num text-critical">{formatVND(total('social_insurance_employee'))}</td>
                    <td className="num text-critical">{formatVND(total('personal_income_tax'))}</td>
                    <td className="num text-brand-700">{formatVND(total('final_received'))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}
      {detail && <PayrollDetail row={detail} name={detail.full_name || detail.employee_code} onClose={() => setDetail(null)} />}
    </div>
  );
}
