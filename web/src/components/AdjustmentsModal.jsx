import { useEffect, useState } from 'react';
import { api } from '../api';
import ErrorBox from './ErrorBox';
import { formatVND } from '../utils/format';

export const ADJ_KINDS = {
  bonus: 'Thưởng khác',
  arrears_plus: 'Truy thu cộng (+)',
  arrears_minus: 'Truy thu trừ (−)',
  deduction: 'Khấu trừ (tạm ứng, khác)',
};

// Các khoản thưởng khác / truy thu ± / khấu trừ của 1 NV trong kỳ — có lý do, người nhập, thời điểm
export default function AdjustmentsModal({ month, employee, locked, onClose, onChanged }) {
  const [items, setItems] = useState(null);
  const [form, setForm] = useState({ kind: 'bonus', name: '', amount: '', note: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    api.payrollAdjustments(month)
      .then((all) => setItems(all.filter((a) => a.employee_code === employee.code)))
      .catch(setError);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [month, employee.code]);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api.addPayrollAdjustment({ month, employee_code: employee.code, ...form });
      setForm({ kind: form.kind, name: '', amount: '', note: '' });
      await load();
      onChanged();
    } catch (err) { setError(err); }
    setBusy(false);
  };

  const remove = async (a) => {
    if (!window.confirm(`Xóa khoản "${a.name}" ${formatVND(a.amount)}?`)) return;
    setError(null);
    try { await api.deletePayrollAdjustment(a.id); await load(); onChanged(); } catch (err) { setError(err); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div className="card w-full max-w-3xl mt-10" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-grid">
          <div>
            <div className="font-bold text-[15px]">Thưởng & điều chỉnh — {employee.name}</div>
            <div className="text-xs text-muted">{employee.code} · Tháng {month}</div>
          </div>
          <button type="button" onClick={onClose} className="btn btn-outline !py-1">Đóng</button>
        </div>
        <div className="p-5 space-y-4">
          {error && <ErrorBox error={error} />}
          <table className="tbl">
            <thead>
              <tr><th>Loại</th><th>Khoản / lý do</th><th className="num">Số tiền</th><th>Người nhập</th><th /></tr>
            </thead>
            <tbody>
              {(items || []).map((a) => (
                <tr key={a.id}>
                  <td className="text-xs">{ADJ_KINDS[a.kind]}</td>
                  <td>
                    <div className="cell-main">{a.name}</div>
                    {a.note && <div className="cell-sub">{a.note}</div>}
                  </td>
                  <td className={`num tabular-nums ${a.kind === 'bonus' || a.kind === 'arrears_plus' ? '' : 'text-critical'}`}>
                    {a.kind === 'bonus' || a.kind === 'arrears_plus' ? '+' : '−'}{formatVND(a.amount)}
                  </td>
                  <td className="text-xs text-muted">
                    {a.created_by || '—'}<br />{String(a.created_at).slice(0, 16).replace('T', ' ')}
                  </td>
                  <td>
                    {!locked && (
                      <button type="button" onClick={() => remove(a)} className="btn btn-outline !py-0.5 !px-2 text-xs !text-critical">Xóa</button>
                    )}
                  </td>
                </tr>
              ))}
              {items && !items.length && (
                <tr><td colSpan={5} className="text-center text-muted py-4">Chưa có khoản nào</td></tr>
              )}
            </tbody>
          </table>

          {locked ? (
            <div className="text-xs text-muted">Kỳ lương đã khóa — không thể thêm/xóa khoản.</div>
          ) : (
            <form onSubmit={add} className="grid sm:grid-cols-4 gap-2 items-end">
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="input">
                {Object.entries(ADJ_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Tên khoản *" className="input" />
              <input required type="number" min="1" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="Số tiền *" className="input text-right tabular-nums" />
              <input required={form.kind !== 'bonus'} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder={form.kind === 'bonus' ? 'Ghi chú' : 'Lý do *'} className="input" />
              <button disabled={busy} className="btn btn-primary sm:col-span-4 justify-self-start">
                {busy ? 'Đang lưu…' : '+ Thêm khoản'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
