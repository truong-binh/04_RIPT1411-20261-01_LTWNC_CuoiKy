import { useMemo, useState } from 'react';
import { api } from '../api';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import StatCard from '../components/StatCard';
import ExportButton from '../components/ExportButton';
import { exportExcel } from '../utils/exportExcel';
import usePersistentState from '../utils/usePersistentState';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

const TYPE_TEXT = { staff: 'Chính thức', ctv: 'CTV', intern: 'Thực tập sinh' };

const DETAIL_COLUMNS = [
  { header: 'Mã NV', key: 'employee_code', width: 18 },
  { header: 'Họ tên', key: 'full_name', width: 26 },
  { header: 'Chức danh', key: 'position', width: 24 },
  { header: 'Phòng ban', key: 'department', width: 18 },
  { header: 'Công ty', key: 'company', width: 12 },
  { header: 'Loại', key: 'employee_type', width: 13, value: (r) => TYPE_TEXT[r.employee_type] || r.employee_type },
  { header: 'Ngày vào', key: 'join_date', width: 12, fmt: 'date' },
  { header: 'Thâm niên (năm)', key: '_seniority', width: 13, fmt: 'num',
    value: (r) => r.join_date ? Math.round((Date.now() - new Date(r.join_date)) / 31557600000 * 10) / 10 : '' },
  { header: 'Loại HĐ', key: 'contract_type', width: 13 },
  { header: 'Số HĐ', key: 'contract_number', width: 16 },
  { header: 'Ngạch', key: 'salary_grade', width: 8 },
  { header: 'Người PT', key: 'num_dependents', width: 9, fmt: 'num' },
  { header: 'Trạng thái', key: 'status', width: 12, value: (r) => (r.status === 'active' ? 'Đang làm việc' : 'Đã nghỉ') },
];

// Bảng đếm theo nhóm (công ty / phòng ban): tìm, lọc, sắp xếp trên máy
function CountTable({ id, title, items }) {
  const name = title.replace('Theo ', '');
  const cols = useMemo(() => [
    { key: 'name', label: name },
    { key: 'value', label: 'Số người', type: 'num' },
  ], [name]);
  const t = useTableView(id, items, cols);
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="card-title">{title}</h3>
        <TableSearch t={t} />
      </div>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><Th t={t} k="name">{name}</Th><Th t={t} k="value" className="num">Số người</Th></tr></thead>
          <tbody>
            {t.rows.map((i) => (
              <tr key={i.name}><td>{i.name}</td><td className="num font-semibold">{i.value}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Check({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 accent-brand-600" />
      {label}
    </label>
  );
}

export default function Reports() {
  const [types, setTypes] = usePersistentState('rpt_types', { staff: true, ctv: true, intern: true });
  const [statuses, setStatuses] = usePersistentState('rpt_status', { active: true, inactive: false });
  const [company, setCompany] = usePersistentState('rpt_company', '');

  const { data: meta } = useFetch(() => api.employeeMeta(), []);
  const { data, loading, error } = useFetch(
    () => api.employees({ page: 1, limit: 2000 }),
    []
  );

  const rows = useMemo(() => {
    if (!data) return [];
    return data.data.filter((e) => {
      if (!types[e.employee_type || 'staff']) return false;
      if (!statuses[e.status || 'active']) return false;
      if (company && e.company !== company) return false;
      return true;
    });
  }, [data, types, statuses, company]);

  const countBy = (keyFn) => {
    const m = {};
    for (const r of rows) {
      const k = keyFn(r) || 'Khác';
      m[k] = (m[k] || 0) + 1;
    }
    return Object.entries(m).map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  };

  const nStaff = rows.filter((r) => (r.employee_type || 'staff') === 'staff').length;
  const nCtv = rows.filter((r) => r.employee_type === 'ctv').length;
  const nIntern = rows.filter((r) => r.employee_type === 'intern').length;

  const doExport = () =>
    exportExcel({
      fileName: `bao-cao-nhan-su-${new Date().toISOString().slice(0, 10)}`,
      sheets: [
        {
          name: 'Tổng quan',
          title: 'BÁO CÁO NHÂN SỰ',
          subtitle: `${rows.length} nhân sự · ${company || 'tất cả công ty'} · xuất ${new Date().toLocaleDateString('vi-VN')}`,
          columns: [
            { header: 'Chỉ tiêu', key: 'label', width: 34 },
            { header: 'Số lượng', key: 'value', width: 14, fmt: 'num' },
          ],
          rows: [
            { label: 'Tổng nhân sự trong báo cáo', value: rows.length },
            { label: 'Nhân viên chính thức', value: nStaff },
            { label: 'Cộng tác viên', value: nCtv },
            { label: 'Thực tập sinh', value: nIntern },
            { label: 'Đang làm việc', value: rows.filter((r) => r.status === 'active').length },
            { label: 'Đã nghỉ', value: rows.filter((r) => r.status !== 'active').length },
          ],
        },
        {
          name: 'Danh sách chi tiết',
          title: 'DANH SÁCH NHÂN SỰ CHI TIẾT',
          columns: DETAIL_COLUMNS,
          rows,
        },
        {
          name: 'Theo công ty',
          title: 'NHÂN SỰ THEO CÔNG TY',
          columns: [
            { header: 'Công ty', key: 'name', width: 24 },
            { header: 'Số người', key: 'value', width: 12, fmt: 'num' },
          ],
          rows: countBy((r) => r.company),
          totals: ['value'],
        },
        {
          name: 'Theo phòng ban',
          title: 'NHÂN SỰ THEO PHÒNG BAN',
          columns: [
            { header: 'Phòng ban', key: 'name', width: 32 },
            { header: 'Số người', key: 'value', width: 12, fmt: 'num' },
          ],
          rows: countBy((r) => r.department),
          totals: ['value'],
        },
      ],
    });

  return (
    <div className="space-y-5">
      <div className="card p-5">
        <h3 className="card-title mb-4">Tùy chọn báo cáo</h3>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <div className="flex items-center gap-4">
            <span className="section-label">Nhóm:</span>
            <Check label="Chính thức" checked={types.staff} onChange={(v) => setTypes({ ...types, staff: v })} />
            <Check label="CTV" checked={types.ctv} onChange={(v) => setTypes({ ...types, ctv: v })} />
            <Check label="Thực tập sinh" checked={types.intern} onChange={(v) => setTypes({ ...types, intern: v })} />
          </div>
          <div className="flex items-center gap-4">
            <span className="section-label">Trạng thái:</span>
            <Check label="Đang làm việc" checked={statuses.active} onChange={(v) => setStatuses({ ...statuses, active: v })} />
            <Check label="Đã nghỉ" checked={statuses.inactive} onChange={(v) => setStatuses({ ...statuses, inactive: v })} />
          </div>
          <select value={company} onChange={(e) => setCompany(e.target.value)} className="input">
            <option value="">Tất cả công ty</option>
            {meta?.companies?.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <div className="ml-auto shrink-0">
            <ExportButton label="Xuất báo cáo Excel" onExport={doExport} />
          </div>
        </div>
      </div>

      {error && <ErrorBox error={error} />}
      {loading ? (
        <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon="👥" label="Tổng trong báo cáo" value={rows.length} accent />
            <StatCard icon="🧑‍💼" label="Chính thức" value={nStaff} />
            <StatCard icon="🤝" label="CTV" value={nCtv} />
            <StatCard icon="🎓" label="Thực tập sinh" value={nIntern} />
          </div>

          <div className="grid lg:grid-cols-2 gap-5">
            <CountTable id="reports-company" title="Theo công ty" items={countBy((r) => r.company)} />
            <CountTable id="reports-department" title="Theo phòng ban" items={countBy((r) => r.department).slice(0, 12)} />
          </div>
        </>
      )}
    </div>
  );
}
