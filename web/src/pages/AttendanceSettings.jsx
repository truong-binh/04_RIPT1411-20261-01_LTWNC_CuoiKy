import { useEffect, useState } from 'react';
import { api } from '../api';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';

function TimeField({ label, hint, value, onChange }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-ink">{label}</span>
      {hint && <span className="block text-xs text-muted mt-0.5">{hint}</span>}
      <input type="time" value={value || ''} onChange={(e) => onChange(e.target.value)}
        className="input mt-1.5 w-40" />
    </label>
  );
}

export default function AttendanceSettings() {
  const [cfg, setCfg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.attendanceSettings().then(setCfg).catch(setError).finally(() => setLoading(false));
  }, []);

  const set = (k) => (v) => setCfg((c) => ({ ...c, [k]: v }));

  const save = async () => {
    setSaving(true); setError(null); setMsg('');
    try {
      const saved = await api.saveAttendanceSettings(cfg);
      setCfg(saved);
      setMsg('Đã lưu. Áp dụng từ lần đồng bộ sau — bấm "Đồng bộ" để tính lại tháng này.');
    } catch (e) { setError(e); }
    setSaving(false);
  };

  if (loading) return <Spinner />;
  if (!cfg) return <ErrorBox error={error} />;

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h2 className="text-lg font-semibold text-ink">Cài đặt thời gian chấm công</h2>
        <p className="text-sm text-muted mt-1">
          Quy tắc tính công thừa/thiếu, áp dụng từ lần đồng bộ sau.
        </p>
      </div>

      {error && <ErrorBox error={error} />}
      {msg && <div className="bg-good-wash border border-good/40 text-good rounded-lg px-4 py-2.5 text-sm">{msg}</div>}

      <div className="card p-5 space-y-4">
        <h3 className="card-title">Ca cả ngày (Thứ 2 – Thứ 6)</h3>
        <div className="grid sm:grid-cols-3 gap-4">
          <TimeField label="Giờ bắt đầu" hint="Đến sớm hơn giờ này không được cộng" value={cfg.in_earliest} onChange={set('in_earliest')} />
          <TimeField label="Mốc tính muộn" hint="Vào sau giờ này → gắn cờ 'Muộn'" value={cfg.in_grace} onChange={set('in_grace')} />
          <TimeField label="Giờ ra chuẩn" hint="Mốc chuẩn để tính đủ/thiếu/thừa" value={cfg.out_std} onChange={set('out_std')} />
          <TimeField label="Thừa tính đến" hint="Thừa chỉ tính trong [giờ ra chuẩn → mốc này]" value={cfg.out_ot_cap} onChange={set('out_ot_cap')} />
          <TimeField label="Nghỉ trưa từ" hint="Trừ khỏi giờ làm" value={cfg.lunch_start} onChange={set('lunch_start')} />
          <TimeField label="Nghỉ trưa đến" hint="Công chuẩn = số giờ làm trừ nghỉ trưa" value={cfg.lunch_end} onChange={set('lunch_end')} />
        </div>
      </div>

      <div className="card p-5 space-y-4">
        <h3 className="card-title">Nửa ca chiều</h3>
        <div className="grid sm:grid-cols-3 gap-4">
          <TimeField label="Vào sau giờ này = ca chiều" hint="Chấm vào muộn hơn mốc này → tính nửa công chiều (X/2)" value={cfg.aft_checkin_from} onChange={set('aft_checkin_from')} />
          <TimeField label="Mốc nửa/cả ngày" hint="Vào sáng, về TRƯỚC giờ này → nửa công sáng; về sau → cả ngày" value={cfg.half_day_cutoff} onChange={set('half_day_cutoff')} />
          <TimeField label="Giờ bắt đầu ca chiều" hint="Chấm vào 13:00–13:30 linh hoạt" value={cfg.aft_start} onChange={set('aft_start')} />
          <TimeField label="Mốc tính muộn (chiều)" hint="Vào sau giờ này → gắn cờ muộn" value={cfg.aft_in_grace} onChange={set('aft_in_grace')} />
        </div>
      </div>

      <div className="card p-5 space-y-4">
        <h3 className="card-title">Ca sáng Thứ 7</h3>
        <div className="grid sm:grid-cols-3 gap-4">
          <TimeField label="Giờ vào chuẩn" value={cfg.sat_in_grace} onChange={set('sat_in_grace')} />
          <TimeField label="Giờ ra chuẩn" value={cfg.sat_out_std} onChange={set('sat_out_std')} />
          <TimeField label="Thừa tính đến" value={cfg.sat_out_ot_cap} onChange={set('sat_out_ot_cap')} />
        </div>
      </div>

      <div className="card p-5">
        <h3 className="card-title mb-3">Khác</h3>
        <label className="block max-w-xs">
          <span className="text-sm font-medium text-ink">Khoảng cách tối thiểu vào–ra (phút)</span>
          <span className="block text-xs text-muted mt-0.5">2 lượt cách nhau dưới mức này coi là quẹt trùng</span>
          <input type="number" min="0" value={cfg.min_session ?? 120}
            onChange={(e) => set('min_session')(e.target.value)} className="input mt-1.5 w-40" />
        </label>
      </div>

      <div className="flex items-center gap-3">
        <button onClick={save} disabled={saving} className="btn btn-primary">
          {saving ? 'Đang lưu…' : 'Lưu cài đặt'}
        </button>
        <span className="text-xs text-muted">
          Đến sớm không cộng công; thừa chỉ tính tới mốc "Thừa tính đến".
        </span>
      </div>

      <HolidaysEditor />
    </div>
  );
}

function HolidaysEditor() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [list, setList] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = (y) => { setMsg(''); api.holidays(y).then(setList).catch(() => setList([])); };
  useEffect(() => { load(year); }, [year]);

  const setRow = (i, k, v) => setList((l) => l.map((r, idx) => (idx === i ? { ...r, [k]: v } : r)));
  const add = () => setList((l) => [...l, { date: `${year}-01-01`, name: '' }]);
  const del = (i) => setList((l) => l.filter((_, idx) => idx !== i));
  const save = async () => {
    setSaving(true); setMsg('');
    try { const r = await api.saveHolidays(year, list); setList(r); setMsg('Đã lưu ngày lễ năm ' + year + '. Bấm Đồng bộ để điền NL vào bảng công.'); }
    catch { setMsg('Lỗi lưu'); }
    setSaving(false);
  };

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-1">
        <h3 className="card-title">Ngày nghỉ lễ có lương (NL)</h3>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="input w-32">
          {[0, 1, 2, -1].map((d) => { const y = new Date().getFullYear() + d; return <option key={y} value={y}>Năm {y}</option>; })}
        </select>
      </div>
      <p className="text-xs text-muted mb-3">Tự sinh theo lịch âm + lễ dương lịch. Sửa nếu cần rồi Lưu — hệ thống tự điền <b>NL</b> cho mọi NV.</p>
      {!list ? <Spinner /> : (
        <div className="space-y-2">
          {list.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="date" value={r.date} onChange={(e) => setRow(i, 'date', e.target.value)} className="input w-40" />
              <input value={r.name} onChange={(e) => setRow(i, 'name', e.target.value)} placeholder="Tên ngày lễ" className="input flex-1 max-w-sm" />
              <button onClick={() => del(i)} className="text-critical hover:underline text-sm px-2">Xóa</button>
            </div>
          ))}
          <div className="flex items-center gap-3 pt-2">
            <button onClick={add} className="btn btn-outline">+ Thêm ngày lễ</button>
            <button onClick={save} disabled={saving} className="btn btn-primary">{saving ? 'Đang lưu…' : 'Lưu ngày lễ'}</button>
            {msg && <span className="text-xs text-good">{msg}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
