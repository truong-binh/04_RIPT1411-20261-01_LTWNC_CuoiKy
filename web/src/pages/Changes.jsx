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

const STAT_TONES = {
  blue: ['to-blue-50', 'bg-blue-500 shadow-blue-200'],
  green: ['to-emerald-50', 'bg-emerald-500 shadow-emerald-200'],
  amber: ['to-amber-50', 'bg-amber-500 shadow-amber-200'],
  rose: ['to-purple-50', 'bg-rose-500 shadow-rose-200'],
};
const AVATAR_TONES = [
  'bg-blue-50 text-blue-600 ring-blue-100',
  'bg-slate-100 text-slate-600 ring-slate-200',
  'bg-indigo-50 text-indigo-600 ring-indigo-100',
  'bg-cyan-50 text-cyan-600 ring-cyan-100',
  'bg-violet-50 text-violet-600 ring-violet-100',
  'bg-emerald-50 text-emerald-600 ring-emerald-100',
  'bg-pink-50 text-pink-600 ring-pink-100',
  'bg-teal-50 text-teal-600 ring-teal-100',
];
const avatarTone = (key) => {
  const hash = Array.from(String(key || '')).reduce((n, c) => n + c.charCodeAt(0), 0);
  return AVATAR_TONES[hash % AVATAR_TONES.length];
};

function Stat({ icon, label, value, tone = 'blue' }) {
  const [wash, solid] = STAT_TONES[tone];
  return (
    <div className={`card bg-linear-to-br from-white ${wash} p-5 flex items-center gap-4`}>
      <span className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-white shadow-md ${solid}`}>
        <Icon name={icon} size={23} />
      </span>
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
        <Stat icon="receipt" label="Tổng biến động" value={all.length} />
        <Stat icon="user-plus" label="Tuyển mới" value={countStat('tuyen')} tone="green" />
        <Stat icon="dollar" label="Điều chỉnh lương" value={countStat('luong')} tone="amber" />
        <Stat icon="briefcase" label="Nghỉ việc" value={countStat('nghi')} tone="rose" />
      </div>

      {error && <ErrorBox error={error} />}
      {loading ? <Spinner /> : (
        <div className="card p-5">
          {!rows.length && <div className="text-center text-muted py-10">Không có biến động phù hợp</div>}
          <div className="space-y-6">
            {months.map((m) => (
              <div key={m}>
                <div className="flex items-center gap-3 mb-3">
                  <span className="w-1 h-5 rounded-full bg-brand-500" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-ink">Tháng {m}</h3>
                  <span className="chip chip-brand">{byMonth[m].length} biến động</span>
                </div>
                <div className="divide-y divide-grid/60">
                  {byMonth[m].map((r) => {
                    const types2 = (r.change_type || '—').split(', ').filter(Boolean);
                    return (
                      <div key={r.id} className="grid grid-cols-1 xl:grid-cols-[minmax(190px,1fr)_minmax(170px,0.8fr)_minmax(0,1.8fr)_auto] items-center gap-3 py-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className={`w-9 h-9 shrink-0 rounded-full ring-1 flex items-center justify-center ${avatarTone(r.employee_code || r.full_name)}`}>
                              <Icon name="user-circle" size={23} />
                            </span>
                            <div className="min-w-0">
                            {r.employee_code ? (
                              <Link to={`/employees/${encodeURIComponent(r.employee_code)}`} className="hover:text-brand-600">
                                <span className="block font-semibold text-ink text-sm">{r.full_name || '—'}</span>
                                <span className="block text-[11px] text-muted">{r.employee_code}{r.department ? ` · ${r.department}` : ''}</span>
                              </Link>
                            ) : <span className="font-semibold text-sm">{r.full_name || '—'}</span>}
                            </div>
                          </div>
                            <div className="flex flex-wrap gap-1">
                              {types2.map((t) => {
                                const mi = metaOf(t);
                                return <span key={t} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${mi.cls}`}><Icon name={mi.icon} size={13} /> {t}</span>;
                              })}
                            </div>
                          <div className="text-xs text-ink-2 break-words">{r.note || '—'}</div>
                          <div className="flex items-center gap-1.5 text-[11px] text-muted whitespace-nowrap"><Icon name="calendar" size={13} />{formatDate(r.effective_date)}</div>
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
