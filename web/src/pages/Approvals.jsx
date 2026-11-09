import { Link } from 'react-router-dom';
import { api } from '../api';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import Badge from '../components/Badge';
import Avatar from '../components/Avatar';
import usePersistentState from '../utils/usePersistentState';
import { formatDate } from '../utils/format';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

const STATUS = {
  PENDING: ['Chờ duyệt', 'warning'],
  APPROVED: ['Đã duyệt', 'good'],
  REJECTED: ['Từ chối', 'critical'],
  CANCELED: ['Đã hủy', 'gray'],
};

const TYPE_LABEL = {
  remedy: 'Quên chấm công',
  leave: 'Nghỉ phép',
  trip: 'Công tác',
  forgot_attendance: 'Quên chấm công',
};

// Mô tả ngắn gọn từ trường detail của phiếu
function describe(r) {
  const d = r.detail || {};
  if (r.type === 'remedy' || r.type === 'forgot_attendance') {
    if (!d.date) return r.title || '—';
    return `${d.date} · bù ${d.workType === 1 ? 'giờ vào' : 'giờ ra'} ${d.time || ''}`.trim();
  }
  if (r.type === 'leave') {
    const range = d.startDate === d.endDate || !d.endDate ? d.startDate : `${d.startDate} → ${d.endDate}`;
    const n = Array.isArray(d.dates) ? ` (${d.dates.length} ngày)` : '';
    return `${d.code || 'P'} · ${range || ''}${n}${d.name ? ' · ' + d.name : ''}`;
  }
  if (r.type === 'trip' && Array.isArray(d.dates)) {
    const ds = d.dates;
    const range = ds.length === 1 ? ds[0] : `${ds[0]} → ${ds[ds.length - 1]}`;
    return `${range} (${ds.length} ngày)${d.reason ? ' · ' + d.reason : ''}`;
  }
  return r.title || '—';
}

const COLS = [
  { key: 'updated', label: 'Cập nhật', type: 'date', get: (r) => r.updated_at || r.created_at },
  { key: 'type', label: 'Loại', get: (r) => TYPE_LABEL[r.type] || r.type },
  { key: 'employee', label: 'Nhân viên', get: (r) => r.full_name || r.employee_code || r.requester },
  { key: 'content', label: 'Nội dung', get: describe },
  { key: 'status', label: 'Trạng thái', get: (r) => (STATUS[r.status] || [r.status])[0] },
  { key: 'link', label: 'Liên kết', filter: false, sort: false },
];

const STAT = [
  ['PENDING', 'Chờ duyệt', 'bg-warning-wash text-warning', '⏳'],
  ['APPROVED', 'Đã duyệt', 'bg-good-wash text-good', '✅'],
  ['REJECTED', 'Từ chối', 'bg-critical-wash text-critical', '✖'],
  ['', 'Tổng phiếu', 'bg-brand-50 text-brand-700', '📋'],
];

export default function Approvals() {
  const [status, setStatus] = usePersistentState('apv_status', '');
  const { data, loading, error } = useFetch(() => api.approvals({ status }), [status]);
  const { data: all } = useFetch(() => api.approvals({ status: '' }), []);

  const countOf = (s) => (all || []).filter((r) => !s || r.status === s).length;
  const t = useTableView('approvals', data, COLS);
  const rows = t.rows;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {STAT.map(([s, label, cls, ic]) => (
          <button
            key={label}
            onClick={() => setStatus(s)}
            className={`card p-4 flex items-center gap-3 text-left transition-all ${status === s ? 'ring-2 ring-brand-500' : 'hover:border-brand-300'}`}
          >
            <span className={`w-10 h-10 rounded-lg flex items-center justify-center text-lg shrink-0 ${cls}`}>{ic}</span>
            <span>
              <span className="block text-[22px] font-bold tabular-nums leading-none text-ink">{countOf(s)}</span>
              <span className="block text-[12px] text-muted mt-1">{label}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <TableSearch t={t} placeholder="Tìm tên, mã NV, nội dung…" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="input">
          <option value="">Tất cả trạng thái</option>
          {Object.entries(STATUS).map(([k, [label]]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        <span className="text-xs text-muted">
          Phiếu Lark đã duyệt tự đổ về đây và áp vào bảng chấm công.
        </span>
      </div>

      {error && <ErrorBox error={error} />}
      {loading ? (
        <Spinner />
      ) : (
        <div className="card overflow-hidden">
          <div className="tbl-wrap max-h-[70vh] overflow-y-auto scroll-thin">
            <table className="tbl">
              <thead>
                <tr>
                  <Th t={t} k="updated">Cập nhật</Th>
                  <Th t={t} k="type">Loại</Th>
                  <Th t={t} k="employee">Nhân viên</Th>
                  <Th t={t} k="content">Nội dung</Th>
                  <Th t={t} k="status">Trạng thái</Th>
                  <Th t={t} k="link">Liên kết</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const [label, tone] = STATUS[r.status] || [r.status, 'gray'];
                  return (
                    <tr key={r.id}>
                      <td className="text-ink-2">{formatDate(r.updated_at || r.created_at)}</td>
                      <td><Badge tone="brand">{TYPE_LABEL[r.type] || r.type || '—'}</Badge></td>
                      <td>
                        {r.employee_code ? (
                          <Link to={`/employees/${encodeURIComponent(r.employee_code)}`}
                            className="flex items-center gap-2.5 group">
                            <Avatar name={r.full_name || r.employee_code} src={r.avatar_url} />
                            <span className="min-w-0">
                              <span className="block cell-main group-hover:text-brand-600 truncate">{r.full_name || r.employee_code}</span>
                              <span className="block cell-sub">{r.employee_code}</span>
                            </span>
                          </Link>
                        ) : <span className="text-muted">{r.requester || '—'}</span>}
                      </td>
                      <td className="text-ink-2 max-w-[360px] truncate">{describe(r)}</td>
                      <td><Badge tone={tone}>{label}</Badge></td>
                      <td>
                        {r.link_url ? (
                          <a href={r.link_url} target="_blank" rel="noreferrer"
                            className="text-brand-600 hover:underline text-xs">
                            Mở trên Lark ↗
                          </a>
                        ) : '—'}
                      </td>
                    </tr>
                  );
                })}
                {!rows.length && (
                  <tr>
                    <td colSpan={6} className="text-center text-muted py-12">
                      Chưa có phiếu nào.
                      <div className="text-xs mt-1">
                        Phiếu Lark đã duyệt sẽ tự hiện ở đây.
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
