import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import Badge from '../components/Badge';
import Avatar from '../components/Avatar';
import ExportButton from '../components/ExportButton';
import EmployeeImportModal from '../components/EmployeeImportModal';
import { exportExcel } from '../utils/exportExcel';
import { formatDate, initials } from '../utils/format';
import usePersistentState from '../utils/usePersistentState';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

const TYPE_TEXT = { staff: 'Chính thức', ctv: 'CTV', intern: 'Thực tập sinh' };

// Màu chip riêng cho từng công ty (brand)
const COMPANY_CLS = {
  'Công ty TNHH Mẫu Alpha': 'bg-[#e8f0fe] text-[#1a56db]',
  'Công ty TNHH Mẫu Beta': 'bg-[#e9f6ef] text-[#0f8c0f]',
};
const companyCls = (c) => COMPANY_CLS[c] || 'bg-page text-ink-2';

// Cột bảng: tìm kiếm / lọc / sắp xếp trên máy (tải hết NV theo bộ lọc server)
const COLS = [
  { key: 'full_name', label: 'Nhân viên' },
  { key: 'employee_code', label: 'Mã NV' },
  { key: 'position', label: 'Chức danh' },
  { key: 'department', label: 'Phòng ban' },
  { key: 'company', label: 'Công ty' },
  { key: 'join_date', label: 'Ngày vào', type: 'date' },
  { key: 'contract_type', label: 'Hợp đồng', get: (e) => e.contract_type || 'Chưa rõ' },
];

export default function Employees() {
  const [searchParams] = useSearchParams();
  // Bộ lọc lưu vết khi điều hướng/back. Khi reload (F5) đã được xoá ở main.jsx.
  const [company, setCompany] = usePersistentState('emp_company', '');
  const [department, setDepartment] = usePersistentState('emp_department', '');
  const [type, setType] = usePersistentState('emp_type', '');
  const [empStatus, setEmpStatus] = usePersistentState('emp_status', 'active');
  const [missing, setMissing] = usePersistentState('emp_missing', '');
  const [importing, setImporting] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [uidMsg, setUidMsg] = useState('');

  const importUid = async (file) => {
    if (!file) return;
    setUidMsg('Đang nhập UserID Lark…');
    try {
      const r = await api.importLarkUid(file);
      let msg = `Nhập UserID Lark: cập nhật ${r.updated} nhân viên.`;
      if (r.unmatched?.length) msg += ` ⚠ ${r.unmatched.length} tên không khớp (nhập tay ở hồ sơ): ${r.unmatched.slice(0, 8).join(', ')}${r.unmatched.length > 8 ? '…' : ''}.`;
      if (r.ambiguous?.length) msg += ` ⚠ ${r.ambiguous.length} tên trùng: ${r.ambiguous.join(', ')}.`;
      setUidMsg(msg);
      setReloadKey((k) => k + 1);
    } catch (e) { setUidMsg('Lỗi nhập UserID: ' + (e.message || e)); }
  };

  // Link từ trang khác (?company=, ?type=) ghi đè bộ lọc
  useEffect(() => {
    if (searchParams.get('company') !== null) { setCompany(searchParams.get('company')); }
    if (searchParams.get('department') !== null) { setDepartment(searchParams.get('department')); }
    if (searchParams.get('type') !== null) { setType(searchParams.get('type')); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const { data: meta } = useFetch(() => api.employeeMeta(), []);
  const { data, loading, error } = useFetch(
    () => api.employees({ company, department, type, status: empStatus, missing, page: 1, limit: 5000 }),
    [company, department, type, empStatus, missing, reloadKey]
  );
  const t = useTableView('emp', data?.data, COLS);

  return (
    <div className="space-y-4">
      <div className="sticky top-[69px] z-20 -mx-6 px-6 py-3 bg-page/95 backdrop-blur border-b border-grid flex flex-wrap items-center gap-2">
        <TableSearch t={t} placeholder="Tìm tên, mã, chức danh, email, SĐT…" />
        <select
          value={company}
          onChange={(e) => { setCompany(e.target.value); }}
          className="input w-[140px] shrink-0"
        >
          <option value="">Tất cả công ty</option>
          {meta?.companies?.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={type}
          onChange={(e) => { setType(e.target.value); }}
          className="input w-[150px] shrink-0"
        >
          <option value="">Tất cả loại</option>
          <option value="staff">Nhân viên chính thức</option>
          <option value="ctv">Cộng tác viên</option>
          <option value="intern">Thực tập sinh</option>
        </select>
        <select
          value={empStatus}
          onChange={(e) => { setEmpStatus(e.target.value); }}
          className="input w-[150px] shrink-0"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="active">Đang làm việc</option>
          <option value="inactive">Đã nghỉ việc</option>
        </select>
        <select
          value={missing}
          onChange={(e) => { setMissing(e.target.value); }}
          className="input w-[150px] shrink-0"
          title="Lọc nhân viên thiếu thông tin tích hợp chấm công"
        >
          <option value="">— Lọc tích hợp —</option>
          <option value="any">⚠ Thiếu mã máy / Lark</option>
          <option value="enroll">Chưa có mã máy chấm công</option>
          <option value="lark">Chưa có Lark User ID</option>
        </select>
        <select
          value={department}
          onChange={(e) => { setDepartment(e.target.value); }}
          className="input w-[150px] shrink-0"
        >
          <option value="">Tất cả phòng ban</option>
          {meta?.departments?.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <div className="ml-auto flex items-center gap-2 shrink-0">
        <ExportButton
          onExport={async () => {
            const all = { data: t.rows, total: t.rows.length };
            await exportExcel({
              fileName: 'danh-sach-nhan-su',
              sheets: [{
                name: 'Nhân sự',
                title: 'DANH SÁCH NHÂN SỰ',
                subtitle: `${all.total} nhân sự${company ? ` · ${company}` : ''}${department ? ` · ${department}` : ''} · xuất ${new Date().toLocaleDateString('vi-VN')}`,
                columns: [
                  { header: 'Mã NV', key: 'employee_code', width: 18 },
                  { header: 'Họ tên', key: 'full_name', width: 26 },
                  { header: 'Chức danh', key: 'position', width: 24 },
                  { header: 'Phòng ban', key: 'department', width: 18 },
                  { header: 'Công ty', key: 'company', width: 12 },
                  { header: 'Loại', key: 'employee_type', width: 13, value: (r) => TYPE_TEXT[r.employee_type] || r.employee_type },
                  { header: 'Ngày vào', key: 'join_date', width: 12, fmt: 'date' },
                  { header: 'Hết thử việc', key: 'probation_end_date', width: 12, fmt: 'date' },
                  { header: 'Bắt đầu HĐLĐ', key: 'contract_start_date', width: 13, fmt: 'date' },
                  { header: 'Loại HĐ', key: 'contract_type', width: 13 },
                  { header: 'Số HĐ', key: 'contract_number', width: 16 },
                  { header: 'Ngạch', key: 'salary_grade', width: 8 },
                  { header: 'Người PT', key: 'num_dependents', width: 9, fmt: 'num' },
                  { header: 'Email', key: 'email', width: 24 },
                  { header: 'Điện thoại', key: 'phone', width: 13 },
                  { header: 'Ngày sinh', key: 'birth_date', width: 12, fmt: 'date' },
                  { header: 'Giới tính', key: 'gender', width: 8 },
                  { header: 'Địa chỉ thường trú', key: 'permanent_address', width: 30 },
                  { header: 'Số CCCD', key: 'id_number', width: 15 },
                  { header: 'Ngày cấp CCCD', key: 'id_issue_date', width: 12, fmt: 'date' },
                  { header: 'Nơi cấp CCCD', key: 'id_issue_place', width: 20 },
                  { header: 'Quản lý trực tiếp', key: 'direct_manager', width: 22 },
                  { header: 'Số tài khoản', key: 'bank_account', width: 16 },
                  { header: 'Ngân hàng', key: 'bank_name', width: 14 },
                  { header: 'Chủ tài khoản', key: 'bank_holder', width: 20 },
                  { header: 'Hình thức lương', key: 'salary_form', width: 10 },
                  { header: '% lương thử việc', key: 'probation_rate', width: 10, value: (r) => (r.probation_rate == null ? '' : r.probation_rate), fmt: 'pct' },
                  { header: '% KPI thử việc', key: 'kpi_probation_rate', width: 10, value: (r) => (r.kpi_probation_rate == null ? '' : r.kpi_probation_rate), fmt: 'pct' },
                  { header: 'Nhóm KPI', key: 'kpi_group', width: 10 },
                  { header: 'Tham gia BHXH', key: 'si_participant', width: 9, value: (r) => (r.si_participant === false ? 'Không' : 'Có') },
                  { header: 'BHXH từ tháng', key: 'si_from_month', width: 10, value: (r) => (r.si_from_month ? r.si_from_month.split('-').reverse().join('/') : '') },
                  { header: 'Đoàn viên công đoàn', key: 'union_member', width: 9, value: (r) => (r.union_member ? 'Có' : 'Không') },
                  { header: 'Công đoàn từ tháng', key: 'union_from_month', width: 10, value: (r) => (r.union_from_month ? r.union_from_month.split('-').reverse().join('/') : '') },
                  { header: 'Miễn chấm công', key: 'auto_attendance', width: 9, value: (r) => (r.auto_attendance ? 'Có' : '') },
                  { header: 'Mã chấm công', key: 'enroll_id', width: 10 },
                  { header: 'Ngày nghỉ việc', key: 'resignation_date', width: 12, fmt: 'date' },
                  { header: 'Trạng thái', key: 'status', width: 12, value: (r) => (r.status === 'active' ? 'Đang làm việc' : 'Đã nghỉ') },
                ],
                rows: all.data,
              }],
            });
          }}
        />
        <button type="button" onClick={() => setImporting(true)} className="btn btn-outline">⬆ Import Excel</button>
        <label className="btn btn-outline cursor-pointer" title="Nhập UserID Lark (file export từ Lark Timesheet, khớp theo tên)">
          ⬆ UserID Lark
          <input type="file" accept=".xlsx,.xls" className="hidden"
            onChange={(e) => { importUid(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <Link to="/employees/new" className="btn btn-primary">+ Thêm nhân viên</Link>
        </div>
      </div>

      {uidMsg && (
        <div className="bg-brand-50 border border-brand-200 text-brand-700 rounded-lg px-4 py-2.5 text-sm flex items-start gap-2">
          <span className="flex-1">{uidMsg}</span>
          <button onClick={() => setUidMsg('')} className="text-brand-600 hover:underline shrink-0">Đóng</button>
        </div>
      )}

      {importing && (
        <EmployeeImportModal onClose={() => setImporting(false)} onDone={() => setReloadKey((k) => k + 1)} />
      )}
      {error && <ErrorBox error={error} />}
      {loading ? (
        <Spinner />
      ) : (
        data && (
          <div className="card overflow-hidden">
            <div className="tbl-wrap max-h-[calc(100vh-240px)] overflow-y-auto scroll-thin">
              <table className="tbl">
                <thead>
                  <tr>
                    <Th t={t} k="full_name">Nhân viên</Th>
                    <Th t={t} k="position">Chức danh</Th>
                    <Th t={t} k="department">Phòng ban</Th>
                    <Th t={t} k="company">Công ty</Th>
                    <Th t={t} k="join_date">Ngày vào</Th>
                    <Th t={t} k="contract_type">Hợp đồng</Th>
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((e) => (
                    <tr key={e.employee_code}>
                      <td>
                        <Link
                          to={`/employees/${encodeURIComponent(e.employee_code)}`}
                          className="flex items-center gap-3 group"
                        >
                          <span className="relative shrink-0">
                            <Avatar name={e.full_name} src={e.avatar_url} size={36} className="text-[11px]" />
                            <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-surface ${e.status === 'active' ? 'bg-good' : 'bg-hairline'}`} />
                          </span>
                          <span className="min-w-0">
                            <span className="block cell-main group-hover:text-brand-600 truncate">
                              {e.full_name}
                            </span>
                            <span className="block cell-sub">{e.employee_code}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="text-ink-2">{e.position || '—'}</td>
                      <td className="text-ink-2">{e.department || '—'}</td>
                      <td>
                        <span className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-bold ${companyCls(e.company)}`}>
                          {e.company || '—'}
                        </span>
                      </td>
                      <td className="text-ink-2 tabular-nums">{formatDate(e.join_date)}</td>
                      <td>
                        <Badge tone={e.contract_type === 'Chính thức' ? 'good' : 'warning'}>
                          {e.contract_type || 'Chưa rõ'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                  {!t.rows.length && (
                    <tr>
                      <td colSpan={6} className="text-center text-muted py-10">
                        Không tìm thấy nhân viên phù hợp
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  );
}
