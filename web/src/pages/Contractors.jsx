import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import Badge from '../components/Badge';
import Avatar from '../components/Avatar';
import ExportButton from '../components/ExportButton';
import MonthPicker from '../components/MonthPicker';
import { exportExcel } from '../utils/exportExcel';
import { formatVND, formatNumber } from '../utils/format';
import usePersistentState from '../utils/usePersistentState';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

const COLS = [
  { key: 'full_name', label: 'Cộng tác viên', get: (r) => r.full_name || r.employee_code },
  { key: 'company', label: 'Công ty' },
  { key: 'salary_monthly', label: 'Lương tháng', type: 'num' },
  { key: 'salary_hourly', label: 'Lương/giờ', type: 'num' },
  { key: 'work_days', label: 'Ngày công', type: 'num' },
  { key: 'work_hours', label: 'Số giờ', type: 'num' },
  { key: 'total_income', label: 'Tổng thu nhập', type: 'num' },
  { key: 'other_plus', label: 'Khác (+)', type: 'num' },
  { key: 'personal_income_tax', label: 'Thuế TNCN', type: 'num' },
  { key: 'net_received', label: 'Thực nhận', type: 'num' },
];

function curMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function Contractors() {
  const [month, setMonth] = usePersistentState('ctv_month', curMonth());
  const { data, loading, error } = useFetch(() => api.contractorSalaries(month), [month]);

  const t = useTableView('contractors', data, COLS);
  const rows = t.rows;
  const total = (f) => rows.reduce((a, r) => a + (Number(r[f]) || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <MonthPicker value={month} onChange={setMonth} />
        <TableSearch t={t} placeholder="Tìm tên, mã, phòng ban…" />
        <div className="ml-auto flex items-center gap-2 shrink-0">
        <ExportButton
          onExport={() =>
            exportExcel({
              fileName: `luong-ctv-${month}`,
              sheets: [{
                name: 'Lương CTV',
                title: `BẢNG LƯƠNG CTV & THỰC TẬP SINH THÁNG ${month.split('-').reverse().join('/')}`,
                columns: [
                  { header: 'Mã NV', key: 'employee_code', width: 18 },
                  { header: 'Họ tên', key: 'full_name', width: 24 },
                  { header: 'Phòng ban', key: 'department', width: 16 },
                  { header: 'Công ty', key: 'company', width: 12 },
                  { header: 'Lương tháng', key: 'salary_monthly', width: 13, fmt: 'vnd' },
                  { header: 'Lương/giờ', key: 'salary_hourly', width: 11, fmt: 'vnd' },
                  { header: 'Ngày công', key: 'work_days', width: 10, fmt: 'num' },
                  { header: 'Số giờ', key: 'work_hours', width: 9, fmt: 'num' },
                  { header: 'Tổng thu nhập', key: 'total_income', width: 14, fmt: 'vnd' },
                  { header: 'Khác (+)', key: 'other_plus', width: 12, fmt: 'vnd' },
                  { header: 'Tạm ứng', key: 'advance_paid', width: 11, fmt: 'vnd' },
                  { header: 'Thuế TNCN', key: 'personal_income_tax', width: 12, fmt: 'vnd' },
                  { header: 'Thực nhận', key: 'net_received', width: 14, fmt: 'vnd' },
                  { header: 'Ghi chú', key: 'note', width: 24, wrap: true },
                ],
                rows,
                totals: ['total_income', 'other_plus', 'advance_paid', 'personal_income_tax', 'net_received'],
              }],
            })
          }
        />
        <Link to="/employees?type=contractor" className="btn btn-outline">
          Danh sách hồ sơ CTV/TTS →
        </Link>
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
                  <Th t={t} k="full_name">Cộng tác viên</Th>
                  <Th t={t} k="company">Công ty</Th>
                  <Th t={t} k="salary_monthly" className="num">Lương tháng</Th>
                  <Th t={t} k="salary_hourly" className="num">Lương/giờ</Th>
                  <Th t={t} k="work_days" className="num">Ngày công</Th>
                  <Th t={t} k="work_hours" className="num">Số giờ</Th>
                  <Th t={t} k="total_income" className="num">Tổng thu nhập</Th>
                  <Th t={t} k="other_plus" className="num">Khác (+)</Th>
                  <Th t={t} k="personal_income_tax" className="num">Thuế TNCN</Th>
                  <Th t={t} k="net_received" className="num">Thực nhận</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id || r.employee_code}>
                    <td>
                      <Link to={`/employees/${encodeURIComponent(r.employee_code)}`} className="flex items-center gap-2.5 group">
                        <Avatar name={r.full_name} src={r.avatar_url} />
                        <span className="min-w-0">
                        <span className="block cell-main group-hover:text-brand-600 truncate">{r.full_name || r.employee_code}</span>
                        <span className="block cell-sub">{r.employee_code} · {r.department || '—'}</span>
                        </span>
                      </Link>
                    </td>
                    <td><Badge tone="brand">{r.company || '—'}</Badge></td>
                    <td className="num">{formatVND(r.salary_monthly)}</td>
                    <td className="num">{formatVND(r.salary_hourly)}</td>
                    <td className="num">{formatNumber(r.work_days)}</td>
                    <td className="num">{formatNumber(r.work_hours)}</td>
                    <td className="num font-semibold">{formatVND(r.total_income)}</td>
                    <td className="num">{formatVND(r.other_plus)}</td>
                    <td className="num text-critical">{formatVND(r.personal_income_tax)}</td>
                    <td className="num font-bold text-brand-700">{formatVND(r.net_received)}</td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr><td colSpan={10} className="text-center text-muted py-10">Không có dữ liệu lương CTV</td></tr>
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={6}>TỔNG · {rows.length} người</td>
                    <td className="num">{formatVND(total('total_income'))}</td>
                    <td className="num">{formatVND(total('other_plus'))}</td>
                    <td className="num text-critical">{formatVND(total('personal_income_tax'))}</td>
                    <td className="num text-brand-700">{formatVND(total('net_received'))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
