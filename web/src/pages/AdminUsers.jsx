import { useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import useFetch from '../utils/useFetch';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import Badge from '../components/Badge';
import { formatDate } from '../utils/format';
import useTableView from '../utils/useTableView';
import { TableSearch, Th } from '../components/TableTools';

const EMPTY = { email: '', password: '', full_name: '', role: 'user' };

// Vai trò: preparer/reviewer/approver cho quy trình duyệt kỳ lương 3 bước
export const ROLES = {
  admin: 'Quản trị viên',
  preparer: 'Người lập bảng lương',
  reviewer: 'Người kiểm tra',
  approver: 'Người duyệt',
  user: 'Người dùng (chỉ xem)',
};

const COLS = [
  { key: 'email', label: 'Email' },
  { key: 'full_name', label: 'Họ tên' },
  { key: 'role', label: 'Quyền', get: (u) => ROLES[u.role] || u.role },
  { key: 'created_at', label: 'Ngày tạo', type: 'date' },
  { key: 'last_sign_in_at', label: 'Đăng nhập gần nhất', type: 'date' },
  { key: 'actions', label: 'Thao tác', filter: false, sort: false },
];

export default function AdminUsers() {
  const { user: me } = useAuth();
  const { data, loading, error, setData } = useFetch(() => api.authUsers(), []);
  const t = useTableView('users', data, COLS);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState(null);

  const reload = async () => setData(await api.authUsers());

  const createUser = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    setMessage('');
    try {
      await api.createAuthUser(form);
      setMessage(`Đã tạo tài khoản ${form.email}`);
      setForm(EMPTY);
      await reload();
    } catch (err) {
      setFormError(err);
    }
    setBusy(false);
  };

  const resetPassword = async (u) => {
    const pw = window.prompt(`Mật khẩu mới cho ${u.email} (tối thiểu 6 ký tự):`);
    if (!pw) return;
    try {
      await api.updateAuthUser(u.id, { password: pw });
      setMessage(`Đã đổi mật khẩu cho ${u.email}`);
    } catch (err) { setFormError(err); }
  };

  const changeRole = async (u, role) => {
    if (!window.confirm(`Đổi quyền ${u.email} thành ${ROLES[role]}? Cần đăng nhập lại.`)) return;
    try {
      await api.updateAuthUser(u.id, { role });
      await reload();
    } catch (err) { setFormError(err); }
  };

  const removeUser = async (u) => {
    if (!window.confirm(`Xóa tài khoản ${u.email}? Không thể hoàn tác.`)) return;
    try {
      await api.deleteAuthUser(u.id);
      setMessage(`Đã xóa ${u.email}`);
      await reload();
    } catch (err) { setFormError(err); }
  };

  return (
    <div className="space-y-5">
      <div className="card p-5 max-w-5xl">
        <h3 className="card-title mb-4">Tạo tài khoản mới</h3>
        <form onSubmit={createUser} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="email" required placeholder="Email *" value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="input w-full min-w-0"
          />
          <input
            type="text" required placeholder="Mật khẩu (≥6 ký tự) *" value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="input w-full min-w-0"
          />
          <input
            placeholder="Họ tên" value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            className="input w-full min-w-0"
          />
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            className="input w-full min-w-0"
          >
            {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button type="submit" disabled={busy} className="btn btn-primary justify-self-end whitespace-nowrap sm:col-span-2 lg:col-span-4">
            {busy ? '…' : '+ Tạo'}
          </button>
        </form>
      </div>

      {message && (
        <div className="bg-good-wash border border-good/40 text-good rounded-lg px-4 py-2.5 text-sm max-w-3xl">
          {message}
        </div>
      )}
      {formError && <ErrorBox error={formError} />}
      {error && <ErrorBox error={error} />}

      {loading ? (
        <Spinner />
      ) : (
        <div className="card overflow-hidden max-w-5xl">
          <div className="px-4 py-3 border-b border-grid">
            <TableSearch t={t} placeholder="Tìm email, họ tên, quyền…" />
          </div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <Th t={t} k="email">Email</Th>
                  <Th t={t} k="full_name">Họ tên</Th>
                  <Th t={t} k="role">Quyền</Th>
                  <Th t={t} k="created_at">Ngày tạo</Th>
                  <Th t={t} k="last_sign_in_at">Đăng nhập gần nhất</Th>
                  <Th t={t} k="actions">Thao tác</Th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map((u) => (
                  <tr key={u.id}>
                    <td className="cell-main">
                      {u.email}
                      {u.id === me?.id && <span className="ml-2 chip chip-brand">bạn</span>}
                    </td>
                    <td className="text-ink-2">{u.full_name || '—'}</td>
                    <td>
                      <Badge tone={u.role === 'admin' ? 'brand' : 'gray'}>
                        {ROLES[u.role] || u.role}
                      </Badge>
                    </td>
                    <td className="text-ink-2">{formatDate(u.created_at)}</td>
                    <td className="text-ink-2">{u.last_sign_in_at ? formatDate(u.last_sign_in_at) : 'Chưa đăng nhập'}</td>
                    <td>
                      <div className="flex gap-1.5">
                        <button onClick={() => resetPassword(u)} className="btn btn-outline !px-2.5 !py-1 !text-[11px]">
                          Đổi mật khẩu
                        </button>
                        {u.id !== me?.id && (
                          <>
                            <select value={u.role} onChange={(e) => changeRole(u, e.target.value)}
                              className="input !px-2 !py-1 !text-[11px]">
                              {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                            </select>
                            <button
                              onClick={() => removeUser(u)}
                              className="btn btn-outline !px-2.5 !py-1 !text-[11px] !text-critical hover:!border-critical"
                            >
                              Xóa
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!t.rows.length && (
                  <tr><td colSpan={6} className="text-center text-muted py-10">Không có tài khoản phù hợp</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
