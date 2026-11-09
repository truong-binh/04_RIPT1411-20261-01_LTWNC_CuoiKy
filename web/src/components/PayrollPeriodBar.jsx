import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';

export const PERIOD_STATUS = {
  draft: ['Nháp', 'chip-gray'],
  submitted: ['Đã gửi kiểm tra', 'chip-warning'],
  reviewed: ['Đã kiểm tra — chờ duyệt', 'chip-brand'],
  approved: ['Đã duyệt & khóa', 'chip-good'],
};

const ACTION_VN = {
  submit: 'Gửi kiểm tra', review: 'Xác nhận đã kiểm tra', approve: 'Duyệt & khóa kỳ',
  reject: 'Trả lại', unlock: 'Mở khóa', compute: 'Chốt bảng lương', import_kpi: 'Import KPI',
  delete_adjustment: 'Xóa khoản điều chỉnh',
};

// Nút theo trạng thái kỳ + vai trò (admin làm được mọi bước) — khớp TRANSITIONS ở BE
const BUTTONS = [
  ['submit', ['draft'], ['preparer'], 'btn-primary'],
  ['review', ['submitted'], ['reviewer'], 'btn-primary'],
  ['approve', ['reviewed'], ['approver'], 'btn-success'],
  ['reject', ['submitted'], ['reviewer', 'approver'], 'btn-outline'],
  ['reject', ['reviewed'], ['approver'], 'btn-outline'],
  ['unlock', ['approved'], [], 'btn-outline'],
];

// Thanh trạng thái & quy trình duyệt kỳ lương (người lập → người kiểm tra → người duyệt)
export default function PayrollPeriodBar({ period, onAction }) {
  const { user } = useAuth();
  const [showLog, setShowLog] = useState(false);
  const status = period?.status || 'draft';
  const [label, chip] = PERIOD_STATUS[status];
  const can = (roles) => user?.role === 'admin' || roles.includes(user?.role);

  const act = (action) => {
    let note = null;
    if (action === 'reject' || action === 'unlock') {
      note = window.prompt(`${ACTION_VN[action]} kỳ lương — nhập lý do (bắt buộc):`);
      if (!note) return;
    } else if (!window.confirm(`${ACTION_VN[action]} kỳ lương tháng ${period.month}?`)) return;
    onAction(action, note);
  };

  const who = (by, at) => (by ? `${by} · ${String(at).slice(0, 16).replace('T', ' ')}` : null);
  return (
    <div className="card px-4 py-3 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted">Kỳ lương</span>
        <span className={`chip ${chip}`}>{label}</span>
        <span className="text-xs text-muted">
          {[who(period?.submitted_by, period?.submitted_at) && `Lập: ${who(period.submitted_by, period.submitted_at)}`,
            who(period?.reviewed_by, period?.reviewed_at) && `Kiểm tra: ${who(period.reviewed_by, period.reviewed_at)}`,
            who(period?.approved_by, period?.approved_at) && `Duyệt: ${who(period.approved_by, period.approved_at)}`]
            .filter(Boolean).join(' · ')}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {BUTTONS.filter(([, from, roles]) => from.includes(status) && can(roles)).map(([action, , , cls]) => (
            <button key={action} type="button" onClick={() => act(action)} className={`btn ${cls} !py-1.5`}>
              {ACTION_VN[action]}
            </button>
          ))}
          <button type="button" onClick={() => setShowLog((v) => !v)} className="btn btn-outline !py-1.5">
            Lịch sử ({period?.logs?.length || 0})
          </button>
        </div>
      </div>
      {showLog && (
        <ul className="text-xs space-y-1 border-t border-grid pt-2 max-h-48 overflow-y-auto scroll-thin">
          {(period?.logs || []).map((l) => (
            <li key={l.id}>
              <span className="text-muted">{String(l.created_at).slice(0, 16).replace('T', ' ')}</span>{' '}
              <b>{ACTION_VN[l.action] || l.action}</b> — {l.actor || '—'}{l.note ? `: ${l.note}` : ''}
            </li>
          ))}
          {!period?.logs?.length && <li className="text-muted">Chưa có thao tác nào</li>}
        </ul>
      )}
    </div>
  );
}
