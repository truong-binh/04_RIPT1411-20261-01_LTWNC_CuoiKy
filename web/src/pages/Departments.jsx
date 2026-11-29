import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import ExportButton from '../components/ExportButton';
import { exportExcel } from '../utils/exportExcel';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

const KPI_GROUPS = {
  BO: 'BO — KPI theo bậc điểm',
  SALES: 'Ecom / Tư vấn bán hàng',
  IMPORT: 'Kho / CSKH — import Excel',
};

const COLS = [
  { key: 'name', label: 'Phòng ban' },
  { key: 'kpi_group', label: 'Nhóm KPI', get: (d) => KPI_GROUPS[d.kpi_group] || d.kpi_group },
  { key: 'employee_count', label: 'NV đang làm', type: 'num' },
  { key: 'attendance_input', label: 'Chấm công', get: (d) => (d.attendance_input ? 'Theo input' : 'Theo máy') },
  { key: 'active', label: 'Trạng thái', get: (d) => (d.active ? 'Đang dùng' : 'Đã ngừng') },
];

// Danh mục phòng ban dùng cho tính lương (thêm, sửa, ngừng sử dụng — mục 2 tài liệu)
function DepartmentCatalog() {
  const { data, loading, error, setData } = useFetch(() => api.departments(), []);
  const { data: meta } = useFetch(() => api.employeeMeta(), []);
  const [newName, setNewName] = useState('');
  const [err, setErr] = useState(null);
  const t = useTableView('dept', data, COLS);

  const save = async (id, body) => {
    setErr(null);
    try {
      await api.saveDepartment(id, body);
      setData(await api.departments());
      return true;
    } catch (e) { setErr(e); return false; }
  };

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;

  const known = new Set(data.map((d) => d.name.toLowerCase()));
  const unmatched = (meta?.departments || []).filter((d) => !known.has(d.toLowerCase()));

  return (
    <section className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-grid bg-table-head flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-bold text-[15px]">Danh mục phòng ban</div>
          <div className="text-xs text-muted">Nhóm KPI quyết định cách tính thưởng KPI của phòng ban</div>
        </div>
        <TableSearch t={t} placeholder="Tìm phòng ban, nhóm KPI…" />
      </div>
      {err && <div className="p-3"><ErrorBox error={err} /></div>}
      <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <Th t={t} k="name">Phòng ban</Th><Th t={t} k="kpi_group">Nhóm KPI</Th>
            <Th t={t} k="employee_count" className="num">NV đang làm</Th>
            <Th t={t} k="attendance_input">Chấm công</Th><Th t={t} k="active">Trạng thái</Th>
          </tr>
        </thead>
        <tbody>
          {t.rows.map((d) => (
            <tr key={d.id} className={d.active ? '' : 'opacity-50'}>
              <td>
                <input defaultValue={d.name} className="input !py-1 w-52"
                  onBlur={(e) => e.target.value.trim() !== d.name && save(d.id, { name: e.target.value })} />
              </td>
              <td>
                <select value={d.kpi_group} className="input !py-1" onChange={(e) => save(d.id, { kpi_group: e.target.value })}>
                  {Object.entries(KPI_GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </td>
              <td className="num">{d.employee_count}</td>
              <td>
                <button className={`btn !py-1 text-xs ${d.attendance_input ? 'btn-primary' : 'btn-outline'}`}
                  title="Input = cuối tháng import Excel sẽ đè dữ liệu máy cho phòng ban này; Thứ 7 tính đủ công"
                  onClick={() => save(d.id, { attendance_input: !d.attendance_input })}>
                  {d.attendance_input ? '📥 Theo input' : '🖥 Theo máy'}
                </button>
              </td>
              <td>
                <button className="btn btn-outline !py-1 text-xs" onClick={() => save(d.id, { active: !d.active })}>
                  {d.active ? 'Đang dùng · Ngừng' : 'Đã ngừng · Dùng lại'}
                </button>
              </td>
            </tr>
          ))}
          <tr>
            <td colSpan={5}>
              <form className="flex gap-2" onSubmit={(e) => {
                e.preventDefault();
                if (newName.trim()) save(null, { name: newName }).then((ok) => ok && setNewName(''));
              }}>
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Tên phòng ban mới"
                  className="input !py-1 w-64" />
                <button className="btn btn-primary !py-1 text-xs" disabled={!newName.trim()}>+ Thêm</button>
              </form>
            </td>
          </tr>
        </tbody>
      </table>
      </div>
      {unmatched.length > 0 && (
        <div className="px-5 py-3 border-t border-grid text-xs" style={{ color: 'var(--color-warning)' }}>
          {unmatched.length} tên phòng ban trong hồ sơ NV chưa khớp danh mục: {unmatched.join(', ')}
        </div>
      )}
    </section>
  );
}

export const LEGAL_FIELDS = [
  ['legal_name', 'Tên pháp nhân (in hoa)', 'CÔNG TY TNHH MẪU ALPHA'],
  ['short_name', 'Tên trong câu "tại …"', 'Công ty Mẫu Alpha'],
  ['contract_code', 'Mã công ty trên số HĐ', 'ALPHA'],
  ['tax_code', 'Mã số thuế', ''],
  ['address', 'Địa chỉ trụ sở', ''],
  ['representative', 'Người đại diện', 'Nguyễn Văn Giám Đốc'],
  ['rep_title', 'Chức vụ người đại diện', 'Giám đốc'],
  ['authorization_no', 'Số giấy ủy quyền (bỏ trống = không có)', '001/2026/UQ-ALPHA'],
  ['work_address', 'Địa điểm làm việc chính', 'Tại văn phòng …'],
];

// Thông tin pháp nhân — điền phần Bên A khi tải HĐLĐ
function CompanyLegal() {
  const { data, loading, error, setData } = useFetch(() => api.companyLegal(), []);
  const { data: meta } = useFetch(() => api.employeeMeta(), []);
  const [err, setErr] = useState(null);
  const [saved, setSaved] = useState('');
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const companies = [...new Set([...Object.keys(data || {}), ...(meta?.companies || [])])].filter(Boolean);
  const save = async (company, k, v) => {
    if ((data[company]?.[k] || '') === v.trim()) return;
    setErr(null);
    try {
      setData(await api.saveCompanyLegal({ company, ...data[company], [k]: v }));
      setSaved(`Đã lưu ${company}`);
    } catch (e) { setErr(e); }
  };
  return (
    <section className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-grid bg-table-head flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-bold text-[15px]">Thông tin pháp nhân (dùng cho HĐLĐ)</div>
          <div className="text-xs text-muted">Điền phần Bên A khi tải hợp đồng lao động. Sửa ô nào tự lưu khi rời ô.</div>
        </div>
        {saved && <span className="text-xs" style={{ color: "var(--color-good)" }}>✓ {saved}</span>}
      </div>
      {err && <div className="p-3"><ErrorBox error={err} /></div>}
      <div className="divide-y divide-grid">
        {companies.map((c) => {
          const v = data[c] || {};
          const missing = ['legal_name', 'tax_code', 'address', 'representative', 'rep_title'].filter((k) => !v[k]).length;
          return (
            <details key={c} className="px-5 py-3" open={false}>
              <summary className="cursor-pointer flex items-center gap-2 text-[14px] font-semibold">
                {c}
                <span className="text-xs font-normal text-muted">{v.legal_name || ''}</span>
                {missing > 0 && <span className="chip chip-critical">thiếu {missing} mục</span>}
              </summary>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
                {LEGAL_FIELDS.map(([k, label, ph]) => (
                  <label key={k} className={k === 'address' || k === 'work_address' ? 'block sm:col-span-2 lg:col-span-3' : 'block'}>
                    <span className="text-xs text-muted">{label}</span>
                    <input key={`${c}-${k}-${v[k] || ''}`} defaultValue={v[k] || ''} placeholder={ph}
                      className="input mt-1 w-full" onBlur={(e) => save(c, k, e.target.value)} />
                  </label>
                ))}
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}

export default function Departments() {
  const { data, loading, error } = useFetch(() => api.dashboard(), []);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;

  const groups = data.company_departments || [];

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <ExportButton
          onExport={() =>
            exportExcel({
              fileName: 'co-cau-to-chuc',
              sheets: [{
                name: 'Cơ cấu tổ chức',
                title: 'CƠ CẤU TỔ CHỨC — CÔNG TY & PHÒNG BAN',
                columns: [
                  { header: 'Công ty', key: 'company', width: 16 },
                  { header: 'Phòng ban', key: 'department', width: 32 },
                  { header: 'Số nhân sự', key: 'headcount', width: 12, fmt: 'num' },
                ],
                rows: groups.flatMap((g) =>
                  g.departments.map((d) => ({
                    company: g.company, department: d.name, headcount: d.value,
                  }))
                ),
                totals: ['headcount'],
              }],
            })
          }
        />
      </div>
      <DepartmentCatalog />
      <CompanyLegal />
      {groups.map((g) => (
        <section key={g.company} className="card overflow-hidden">
          {/* Header công ty */}
          <div className="flex items-center gap-3 px-5 py-4 border-b border-grid bg-table-head">
            <div className="w-10 h-10 rounded-lg bg-brand-500 text-white flex items-center justify-center text-base font-bold">
              {g.company[0]}
            </div>
            <div className="flex-1">
              <div className="font-bold text-[15px]">{g.company}</div>
              <div className="text-xs text-muted">
                {g.departments.length} phòng ban · {g.total} nhân sự
              </div>
            </div>
            <Link
              to={`/employees?company=${encodeURIComponent(g.company)}`}
              className="btn btn-outline"
            >
              Xem nhân sự →
            </Link>
          </div>

          {/* Lưới phòng ban của công ty */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4">
            {g.departments.map((d) => (
              <Link
                key={d.name}
                to={`/employees?company=${encodeURIComponent(g.company)}&department=${encodeURIComponent(d.name)}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-grid px-4 py-3 hover:border-brand-400 hover:bg-brand-50/40 transition-colors"
              >
                <span className="text-[13px] font-medium truncate" title={d.name}>
                  {d.name}
                </span>
                <span className="chip chip-brand shrink-0">{d.value} NV</span>
              </Link>
            ))}
          </div>
        </section>
      ))}

      {!groups.length && (
        <div className="text-sm text-muted py-10 text-center">Chưa có dữ liệu</div>
      )}
    </div>
  );
}
