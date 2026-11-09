import { useEffect, useState } from 'react';
import { api } from '../api';
import Spinner from '../components/Spinner';
import ErrorBox from '../components/ErrorBox';
import { formatVND } from '../utils/format';

// Các tham số chính sách lương (khớp DEFAULT_PARAMS ở BE). kind: rate = tỷ lệ (nhập %), money = đồng
const FIELDS = [
  ['Khấu trừ (mục 7)', [
    ['si_employee_rate', 'BHXH/BHYT/BHTN người lao động', 'rate'],
    ['si_company_rate', 'BHXH công ty đóng', 'rate', 'Chỉ dùng tính chi phí công ty'],
    ['union_employee_rate', 'Công đoàn người lao động', 'rate', 'Chỉ trừ NV là đoàn viên (hồ sơ NV)'],
    ['union_company_rate', 'Kinh phí công đoàn công ty', 'rate'],
  ]],
  ['Thuế TNCN (mục 7.2)', [
    ['self_deduction', 'Giảm trừ bản thân / tháng', 'money'],
    ['dependent_deduction', 'Giảm trừ người phụ thuộc / người / tháng', 'money'],
    ['probation_tax_rate', 'Thuế thử việc khấu trừ tại nguồn', 'rate', 'Áp dụng khi NV còn thử việc vào cuối kỳ'],
    ['probation_tax_threshold', 'Ngưỡng thu nhập áp dụng thuế thử việc', 'money', '0 = khấu trừ mọi mức thu nhập'],
  ]],
  ['Lương & phụ cấp (mục 4, 5)', [
    ['default_probation_rate', 'Tỷ lệ lương thử việc mặc định', 'rate', 'Dùng khi hồ sơ NV để trống'],
    ['lunch_per_day', 'Phụ cấp ăn trưa / ngày công thực tế', 'money'],
  ]],
];

// Quy tắc thử việc (mục 10 tài liệu, câu 3 — đã chốt 30/10/2026) — bật/tắt
const PENDING = [
  ['probation_lunch', 'NV thử việc được hưởng phụ cấp ăn trưa'],
  ['probation_rate_on_lunch', 'Ăn trưa ngày thử việc nhân tỷ lệ thử việc'],
  ['probation_rate_on_allowance', 'Phụ cấp khác ngày thử việc nhân tỷ lệ thử việc'],
];

const toPct = (v) => (v === '' || v == null ? '' : +(Number(v) * 100).toFixed(4));
const fromPct = (v) => (v === '' ? '' : Number(v) / 100);

export default function PayrollPolicy() {
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [boDepts, setBoDepts] = useState([]);
  const [bandTab, setBandTab] = useState(''); // '' = bậc chung, còn lại = tên phòng

  useEffect(() => {
    api.departments()
      .then((ds) => setBoDepts(ds.filter((d) => d.active && (d.kpi_group || 'BO') === 'BO').map((d) => d.name)))
      .catch(() => {});
  }, []);

  const load = () =>
    api.payrollPolicies().then((d) => {
      setData(d);
      const latest = d.items[0];
      setDraft({
        effective_from: '',
        note: '',
        params: { ...d.defaults, ...(latest?.params || {}) },
      });
    }).catch(setError);
  useEffect(() => { load(); }, []);

  if (error && !data) return <ErrorBox error={error} />;
  if (!data || !draft) return <Spinner />;

  const p = draft.params;
  const setP = (k, v) => setDraft((d) => ({ ...d, params: { ...d.params, [k]: v } }));
  const setBracket = (i, j, v) =>
    setP('tax_brackets', p.tax_brackets.map((b, bi) => (bi === i ? b.map((x, xj) => (xj === j ? v : x)) : b)));
  // Bậc KPI BO: tab "Chung" = kpi_bo_bands; tab phòng = kpi_bo_bands_by_dept[phòng] (không có → dùng bậc chung)
  const byDept = p.kpi_bo_bands_by_dept || {};
  const bands = bandTab ? byDept[bandTab] : p.kpi_bo_bands;
  const setBands = (list) => {
    if (!bandTab) return setP('kpi_bo_bands', list);
    const next = { ...byDept };
    if (list) next[bandTab] = list; else delete next[bandTab];
    setP('kpi_bo_bands_by_dept', next);
  };
  const setBand = (i, j, v) => setBands(bands.map((b, bi) => (bi === i ? b.map((x, xj) => (xj === j ? v : x)) : b)));

  const save = async () => {
    setSaving(true); setError(null); setMsg('');
    try {
      await api.createPayrollPolicy(draft);
      setMsg(`Đã thêm chính sách từ ${draft.effective_from}. Vào Tính lương, bấm "Lưu & tính lại" để áp dụng.`);
      await load();
    } catch (e) { setError(e); }
    setSaving(false);
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h2 className="text-lg font-semibold text-ink">Chính sách lương</h2>
        <p className="text-sm text-muted mt-1">
          Kỳ lương dùng phiên bản hiệu lực gần nhất. Không sửa bản cũ — thêm bản mới để thay đổi.
        </p>
      </div>

      <div className="card overflow-hidden">
        <table className="tbl">
          <thead>
            <tr><th>Hiệu lực từ</th><th>Ghi chú</th><th>Người tạo</th><th>Ngày tạo</th></tr>
          </thead>
          <tbody>
            {data.items.map((it) => (
              <tr key={it.id}>
                <td className="font-semibold">{it.effective_from}</td>
                <td>{it.note || '—'}</td>
                <td>{it.created_by || '—'}</td>
                <td>{String(it.created_at).slice(0, 10)}</td>
              </tr>
            ))}
            {!data.items.length && (
              <tr><td colSpan={4} className="text-center text-muted py-6">
                Chưa có phiên bản — đang dùng giá trị mặc định.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      <h3 className="text-base font-semibold text-ink pt-2">Thêm phiên bản mới</h3>
      {error && <ErrorBox error={error} />}
      {msg && <div className="bg-good-wash border border-good/40 text-good rounded-lg px-4 py-2.5 text-sm">{msg}</div>}

      <div className="card p-5 grid sm:grid-cols-2 gap-4">
        <label className="block">
          <span className="text-sm font-medium text-ink">Hiệu lực từ ngày *</span>
          <input type="date" value={draft.effective_from} className="input mt-1.5 w-48"
            onChange={(e) => setDraft((d) => ({ ...d, effective_from: e.target.value }))} />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-ink">Ghi chú</span>
          <input value={draft.note} className="input mt-1.5 w-full" placeholder="VD: Cập nhật giảm trừ gia cảnh 2027"
            onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} />
        </label>
      </div>

      {FIELDS.map(([title, fields]) => (
        <div key={title} className="card p-5 space-y-4">
          <h3 className="card-title">{title}</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            {fields.map(([k, label, kind, hint]) => (
              <label key={k} className="block">
                <span className="text-sm font-medium text-ink">{label}</span>
                {hint && <span className="block text-xs text-muted mt-0.5">{hint}</span>}
                <div className="flex items-center gap-2 mt-1.5">
                  <input type="number" step="any" min="0" className="input w-44 text-right tabular-nums"
                    value={kind === 'rate' ? toPct(p[k]) : p[k] ?? ''}
                    onChange={(e) => setP(k, kind === 'rate' ? fromPct(e.target.value) : e.target.value === '' ? '' : Number(e.target.value))} />
                  <span className="text-xs text-muted">{kind === 'rate' ? '%' : 'đ'}</span>
                </div>
              </label>
            ))}
          </div>
        </div>
      ))}

      <div className="card p-5 space-y-3">
        <h3 className="card-title">Biểu thuế lũy tiến (thu nhập tính thuế / tháng)</h3>
        <table className="tbl max-w-md">
          <thead><tr><th>Bậc</th><th className="num">Đến (đ)</th><th className="num">Thuế suất (%)</th></tr></thead>
          <tbody>
            {p.tax_brackets.map(([cap, rate], i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td className="num">
                  {cap == null ? <span className="text-muted">Trên {formatVND(p.tax_brackets[i - 1]?.[0])}</span> : (
                    <input type="number" className="input w-36 !py-1 text-right tabular-nums" value={cap}
                      onChange={(e) => setBracket(i, 0, Number(e.target.value))} />
                  )}
                </td>
                <td className="num">
                  <input type="number" step="any" className="input w-20 !py-1 text-right tabular-nums" value={toPct(rate)}
                    onChange={(e) => setBracket(i, 1, fromPct(e.target.value))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card p-5 space-y-3">
        <h3 className="card-title">Bậc thưởng KPI khối BO (mục 6.2)</h3>
        <p className="text-xs text-muted">
          Điểm KPI ≥ "Từ điểm" thì nhận tỷ lệ của bậc đó × mức thưởng KPI. Dưới bậc thấp nhất: 0%. Điểm trên 100 tính như 100.
        </p>
        <div className="flex flex-wrap items-center gap-1 bg-page rounded-xl p-1 w-fit">
          {['', ...boDepts].map((d) => (
            <button key={d || 'chung'} type="button" onClick={() => setBandTab(d)}
              className={`px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors ${
                bandTab === d ? 'bg-surface text-brand-700 shadow-sm' : 'text-ink-2 hover:text-ink'
              }`}>
              {d || 'Chung'}{d && byDept[d] ? ' •' : ''}
            </button>
          ))}
        </div>
        {!bands ? (
          <div className="text-sm text-ink-2 space-y-2">
            <p>Phòng <b>{bandTab}</b> đang dùng bậc chung.</p>
            <button type="button" className="btn btn-outline text-sm" onClick={() => setBands(p.kpi_bo_bands.map((b) => [...b]))}>
              Đặt bậc riêng cho phòng này
            </button>
          </div>
        ) : (
          <>
            <p className="text-xs text-muted">
              {bandTab ? `Bậc riêng của phòng ${bandTab}.` : 'Áp dụng cho mọi phòng BO chưa đặt bậc riêng (tab có dấu • là phòng đã đặt riêng).'}
            </p>
            <table className="tbl max-w-md">
              <thead><tr><th>Từ điểm</th><th className="num">Tỷ lệ thưởng (%)</th><th /></tr></thead>
              <tbody>
                {bands.map(([min, rate], i) => (
                  <tr key={i}>
                    <td>
                      <input type="number" min="0" max="100" step="any" className="input w-24 !py-1 text-right tabular-nums" value={min}
                        onChange={(e) => setBand(i, 0, e.target.value === '' ? '' : Number(e.target.value))} />
                    </td>
                    <td className="num">
                      <input type="number" min="0" step="any" className="input w-24 !py-1 text-right tabular-nums" value={toPct(rate)}
                        onChange={(e) => setBand(i, 1, fromPct(e.target.value))} />
                    </td>
                    <td className="text-right">
                      {bands.length > 1 && (
                        <button type="button" className="text-critical hover:underline text-sm px-2"
                          onClick={() => setBands(bands.filter((_, bi) => bi !== i))}>Xóa</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex gap-2">
              <button type="button" className="btn btn-outline text-sm" onClick={() => setBands([...bands, ['', '']])}>
                + Thêm bậc
              </button>
              {bandTab && (
                <button type="button" className="btn btn-outline text-sm" onClick={() => setBands(null)}>
                  Bỏ bậc riêng (dùng bậc chung)
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="card p-5 space-y-3">
        <h3 className="card-title">Quy tắc thử việc</h3>
        <p className="text-xs text-muted">
          Đã chốt: thử việc hưởng ăn trưa + phụ cấp theo tỷ lệ. Chờ xác nhận: KPI BO vượt 100%.
        </p>
        {PENDING.map(([k, label]) => (
          <label key={k} className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" checked={!!p[k]} onChange={(e) => setP(k, e.target.checked)} />
            <span>{label}</span>
          </label>
        ))}
      </div>

      <div className="flex items-center gap-3">
        <button onClick={save} disabled={saving || !draft.effective_from} className="btn btn-primary">
          {saving ? 'Đang lưu…' : 'Thêm phiên bản chính sách'}
        </button>
      </div>
    </div>
  );
}
