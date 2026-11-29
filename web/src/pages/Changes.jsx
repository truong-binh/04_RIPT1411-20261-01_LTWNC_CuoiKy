import Icon from '../components/Icon';
import { Link } from 'react-router-dom';
import { api } from '../api';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import ExportButton from '../components/ExportButton';
import { exportExcel } from '../utils/exportExcel';
import { formatDate } from '../utils/format';
import usePersistentState from '../utils/usePersistentState';
import useTableView from '../utils/useTableView';
import { TableSearch } from '../components/TableTools';

// icon + màu + nhóm thống kê cho từng loại biến động
const META = {
  'CBNV mới': { icon: '🎉', cls: 'bg-good-wash text-good', stat: 'tuyen' },
  'Vào chính thức': { icon: '⭐', cls: 'bg-brand-50 text-brand-700', stat: 'chinhthuc' },
  'Điều chỉnh lương': { icon: '💰', cls: 'bg-warning-wash text-warning', stat: 'luong' },
  'Điều chỉnh chức danh': { icon: '🏷️', cls: 'bg-page text-ink-2' },
  'Chuyển phòng ban': { icon: '🔀', cls: 'bg-brand-50 text-brand-700' },
  'Chuyển công ty': { icon: '🏢', cls: 'bg-brand-50 text-brand-700' },
  'Đổi loại hợp đồng': { icon: '📄', cls: 'bg-page text-ink-2' },
  'Nghỉ việc': { icon: '🚪', cls: 'bg-critical-wash text-critical', stat: 'nghi' },
  'Quay lại làm việc': { icon: '↩️', cls: 'bg-good-wash text-good' },
  'Bổ sung/giảm trừ': { icon: '➕', cls: 'bg-critical-wash text-critical' },
};
const metaOf = (t) => META[t] || { icon: '•', cls: 'bg-page text-ink-2' };

// Dạng dòng thời gian (không có tiêu đề cột) → chỉ dùng ô tìm kiếm
const COLS = [
  { key: 'month', label: 'Tháng' },
  { key: 'employee_code', label: 'Mã NV' },
  { key: 'full_name', label: 'Họ tên' },
  { key: 'position', label: 'Vị trí' },
  { key: 'department', label: 'Phòng ban' },
  { key: 'change_type', label: 'Loại biến động' },
  { key: 'note', label: 'Nội dung' },
  { key: 'effective_date', label: 'Ngày áp dụng', type: 'date' },
];

// "MM/YYYY" -> số để sắp xếp
const monthKey = (m) => {
  if (!m) return 0;
  const [mm, yy] = String(m).split('/').map(Number);
  return (yy || 0) * 100 + (mm || 0);
};

function Stat({ icon, label, value, accent }) {
  return (
    <div className={`card p-4 flex items-center gap-3 ${accent ? 'ring-1 ring-brand-200' : ''}`}>
      <span className="text-2xl"><Icon name={icon} /></span>
      <div>
        <div className="text-xl font-bold text-ink leading-none">{value}</div>
        <div className="text-xs text-muted mt-1">{label}</div>
      </div>
    </div>
  );
}

export default function Changes() {
  const [type, setType] = usePersistentState('chg_type', '');
  const [monthFilter, setMonthFilter] = usePersistentState('chg_month', '');
  const { data, loading, error } = useFetch(() => api.hrChanges({}), []);

  const all = data || [];
  const allMonths = [...new Set(all.map((r) => r.month).filter(Boolean))].sort((a, b) => monthKey(b) - monthKey(a));
  const t = useTableView('changes', all.filter((r) => {
    if (monthFilter && r.month !== monthFilter) return false;
    if (type && !(r.change_type || '').includes(type)) return false;
    return true;
  }), COLS);
  const rows = t.rows;

  // thống kê theo nhóm
  const countStat = (s) => all.filter((r) => Object.entries(META).some(([t, m]) => m.stat === s && (r.change_type || '').includes(t))).length;

  // gom theo tháng (giảm dần)
  const byMonth = {};
  for (const r of rows) (byMonth[r.month || '—'] = byMonth[r.month || '—'] || []).push(r);
  const months = Object.keys(byMonth).sort((a, b) => monthKey(b) - monthKey(a));

  const types = [...new Set(all.flatMap((r) => (r.change_type || '').split(', ').filter(Boolean)))];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <TableSearch t={t} placeholder="Tìm tên, mã, loại, nội dung…" />
        <select value={type} onChange={(e) => setType(e.target.value)} className="input w-[200px] shrink-0">
          <option value="">Tất cả loại biến động</option>
          {types.map((t) => <option key={t} value={t}>{metaOf(t).icon} {t}</option>)}
        </select>
        <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="input w-[150px] shrink-0">
          <option value="">Tất cả tháng</option>
          {allMonths.map((m) => <option key={m} value={m}>Tháng {m}</option>)}
        </select>
        <div className="ml-auto shrink-0">
          <ExportButton
            onExport={() => exportExcel({
              fileName: 'bien-dong-nhan-su',
              sheets: [{
                name: 'Biến động', title: 'TỔNG HỢP BIẾN ĐỘNG NHÂN SỰ',
                columns: [
                  { header: 'Tháng', key: 'month', width: 10 },
                  { header: 'Mã NV', key: 'employee_code', width: 18 },
                  { header: 'Họ tên', key: 'full_name', width: 24 },
                  { header: 'Vị trí', key: 'position', width: 22 },
                  { header: 'Phòng ban', key: 'department', width: 16 },
                  { header: 'Loại biến động', key: 'change_type', width: 26 },
                  { header: 'Nội dung', key: 'note', width: 42, wrap: true },
                  { header: 'Ngày áp dụng', key: 'effective_date', width: 13, fmt: 'date' },
                ],
                rows,
              }],
            })}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat icon="📋" label="Tổng biến động" value={all.length} accent />
        <Stat icon="🎉" label="Tuyển mới" value={countStat('tuyen')} />
        <Stat icon="💰" label="Điều chỉnh lương" value={countStat('luong')} />
        <Stat icon="🚪" label="Nghỉ việc" value={countStat('nghi')} />
      </div>

      {error && <ErrorBox error={error} />}
      {loading ? <Spinner /> : (
        <div className="card p-5">
          {!rows.length && <div className="text-center text-muted py-10">Không có biến động phù hợp</div>}
          <div className="space-y-6">
            {months.map((m) => (
              <div key={m}>
                <div className="flex items-center gap-3 mb-3">
                  <h3 className="text-sm font-bold text-brand-700">Tháng {m}</h3>
                  <span className="text-xs text-muted">{byMonth[m].length} biến động</span>
                  <div className="flex-1 h-px bg-grid" />
                </div>
                <div className="relative pl-5 space-y-3 before:absolute before:left-[9px] before:top-1 before:bottom-1 before:w-px before:bg-grid">
                  {byMonth[m].map((r) => {
                    const types2 = (r.change_type || '—').split(', ').filter(Boolean);
                    const minfo = metaOf(types2[0]);
                    return (
                      <div key={r.id} className="relative flex gap-3">
                        <span className={`absolute -left-5 mt-0.5 w-[18px] h-[18px] rounded-full flex items-center justify-center text-[10px] ring-2 ring-surface ${minfo.cls}`}>
                          <Icon name={minfo.icon} />
                        </span>
                        <div className="flex-1 flex flex-wrap items-start gap-x-3 gap-y-1 pl-2">
                          <div className="min-w-[180px]">
                            {r.employee_code ? (
                              <Link to={`/employees/${encodeURIComponent(r.employee_code)}`} className="hover:text-brand-600">
                                <span className="block font-semibold text-ink text-sm">{r.full_name || '—'}</span>
                                <span className="block text-[11px] text-muted">{r.employee_code}{r.department ? ` · ${r.department}` : ''}</span>
                              </Link>
                            ) : <span className="font-semibold text-sm">{r.full_name || '—'}</span>}
                          </div>
                          <div className="flex-1 min-w-[220px]">
                            <div className="flex flex-wrap gap-1 mb-0.5">
                              {types2.map((t) => {
                                const mi = metaOf(t);
                                return <span key={t} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${mi.cls}`}><Icon name={mi.icon} /> {t}</span>;
                              })}
                            </div>
                            {r.note && <div className="text-xs text-ink-2">{r.note}</div>}
                          </div>
                          <div className="text-[11px] text-muted whitespace-nowrap">{formatDate(r.effective_date)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
