import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import ErrorBox from './ErrorBox';
import MonthPicker from './MonthPicker';
import { exportExcel } from '../utils/exportExcel';

// Import Excel hồ sơ nhân sự: chọn file → map cột → đối soát (mới / cập nhật / lỗi, map giá trị) → nhập.
// Ô trống = giữ nguyên dữ liệu đang có; cột không map = bỏ qua.

const MODES = [
  ['upsert', 'Thêm mới và cập nhật'],
  ['create', 'Chỉ thêm người mới'],
  ['update', 'Chỉ cập nhật người đã có'],
];
const STATUS = {
  new: ['Mới', 'chip-good'],
  update: ['Cập nhật', 'chip-brand'],
  same: ['Không đổi', 'chip-gray'],
  skip: ['Bỏ qua', 'chip-gray'],
  error: ['Lỗi', 'chip-critical'],
};
const ENUM_TEXT = {
  employee_type: { staff: 'Nhân viên chính thức', ctv: 'Cộng tác viên', intern: 'Thực tập sinh' },
  status: { active: 'Đang làm việc', inactive: 'Đã nghỉ' },
  kpi_group: { BO: 'BO', SALES: 'Ecom/TVBH', IMPORT: 'Kho/CSKH' },
};
const REQUIRED_NEW = ['employee_code', 'full_name', 'company'];

const norm = (s) => String(s ?? '').replace(/\*/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
const pad = (n) => String(n).padStart(2, '0');
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };

// Giá trị ô Excel -> giá trị thô (ngày -> yyyy-mm-dd)
function cellValue(v) {
  if (v == null) return '';
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if ('result' in v) return cellValue(v.result);
    if ('text' in v) return cellValue(v.text);
    return '';
  }
  return v;
}

// Hiển thị giá trị theo kiểu trường (bảng đối soát, file xuất)
function show(f, v) {
  if (v == null || v === '') return '—';
  if (ENUM_TEXT[f.key]) return ENUM_TEXT[f.key][v] || v;
  if (f.type === 'bool') return v ? 'Có' : 'Không';
  if (f.type === 'percent') return `${+(Number(v) * 100).toFixed(2)}%`;
  if (f.type === 'money') return Number(v).toLocaleString('vi-VN');
  if (f.type === 'date') return String(v).slice(0, 10).split('-').reverse().join('/');
  if (f.type === 'month') return String(v).slice(0, 7).split('-').reverse().join('/');
  return String(v);
}

async function readExcel(file, fields) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets.find((w) => w.actualRowCount > 0);
  if (!ws) throw new Error('File không có dữ liệu');

  const names = new Set(fields.flatMap((f) => [f.label, ...f.aliases].map(norm)));
  const rowCells = (r) => {
    const out = {};
    ws.getRow(r).eachCell((c, col) => { const v = cellValue(c.value); if (v !== '') out[col] = v; });
    return out;
  };
  // Dòng tiêu đề: dòng (trong 10 dòng đầu) khớp nhiều tên trường nhất
  let headerRow = 1, best = -1;
  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const cells = Object.values(rowCells(r));
    const score = cells.filter((v) => names.has(norm(v))).length * 100 + (cells.length >= 2 ? cells.length : 0);
    if (score > best) { best = score; headerRow = r; }
  }
  const headers = Object.entries(rowCells(headerRow)).map(([col, name]) => ({ col: +col, name: String(name).trim() }));
  // Mốc tải file từ web (ghi ở phụ đề "File kèm dữ liệu hiện tại"): để phát hiện file cũ ghi đè dữ liệu mới
  let exportedAt = null;
  for (let r = 1; r < headerRow; r++) {
    const m = Object.values(rowCells(r)).join(' ').match(/mốc:(\d{4}-\d{2}-\d{2}T[\d:.]+Z)/);
    if (m) exportedAt = m[1];
  }
  const rows = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const cells = rowCells(r);
    if (Object.keys(cells).length) rows.push({ _row: r, cells });
  }
  return { headers, rows, exportedAt };
}

const fmtTime = (iso) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

function guessMapping(headers, fields) {
  const used = new Set();
  const map = {};
  for (const h of headers) {
    const f = fields.find((x) => !used.has(x.key) && [x.label, ...x.aliases].some((a) => norm(a) === norm(h.name)));
    map[h.col] = f ? f.key : '';
    if (f) used.add(f.key);
  }
  return map;
}

export default function EmployeeImportModal({ onClose, onDone }) {
  const [fields, setFields] = useState(null);
  const [history, setHistory] = useState([]);
  const [step, setStep] = useState('upload');
  const [file, setFile] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [mapping, setMapping] = useState({});
  const [mode, setMode] = useState('upsert');
  const [month, setMonth] = useState(thisMonth());
  const [valueMap, setValueMap] = useState({ department: {}, company: {} });
  const [result, setResult] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [filter, setFilter] = useState('');
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.employeeImportFields().then(setFields).catch(setError);
    api.employeeImportHistory().then(setHistory).catch(() => {});
  }, []);
  const byKey = useMemo(() => Object.fromEntries((fields || []).map((f) => [f.key, f])), [fields]);
  const mappedKeys = Object.values(mapping).filter(Boolean);
  const hasSalary = mappedKeys.some((k) => byKey[k]?.target === 'sal');

  const run = async (fn) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e); }
    setBusy(false);
  };

  const downloadTemplate = (withData) => run(async () => {
    const data = withData ? await api.employeeImportCurrent() : [];
    const at = new Date().toISOString();
    const groups = (f) => (REQUIRED_NEW.includes(f.key) ? 'Bắt buộc' : f.optional ? 'Tùy chọn' : 'Nên có');
    await exportExcel({
      fileName: withData ? 'nhan-su-hien-tai' : 'mau-import-nhan-su',
      sheets: [
        {
          name: 'Nhân sự',
          title: 'IMPORT HỒ SƠ NHÂN SỰ',
          subtitle: withData
            ? `Dữ liệu web lúc ${fmtTime(at)} (mốc:${at}). Sửa xong up lại NGAY — người được sửa trên web sau mốc này sẽ bị cảnh báo khi up. Ô trống = giữ nguyên. Giữ nguyên dòng này.`
            : 'Giữ dòng tiêu đề. Ô trống = giữ nguyên. Xem sheet "Hướng dẫn".',
          columns: fields.map((f) => ({
            header: f.label, key: f.key, width: Math.max(12, f.label.length + 2),
            value: (r) => (r[f.key] == null ? '' : show(f, r[f.key]).replace(/^—$/, '')),
          })),
          rows: data,
        },
        {
          name: 'Hướng dẫn',
          title: 'CÁCH ĐIỀN',
          columns: [
            { header: 'Cột', key: 'label', width: 28 },
            { header: 'Nhóm', key: 'group', width: 12 },
            { header: 'Cách điền', key: 'hint', width: 70, wrap: true },
          ],
          rows: fields.map((f) => ({
            label: f.label,
            group: groups(f),
            hint: {
              date: 'Ngày dd/mm/yyyy',
              month: 'Tháng mm/yyyy (VD 11/2026) — trống = mọi tháng',
              money: 'Số tiền (đ), VD 5310000 hoặc 5.310.000',
              bool: 'Có / Không',
              percent: 'VD 85 hoặc 85%',
              int: 'Số nguyên',
              number: 'Số',
              catalog: f.key === 'department' ? 'Tên phòng ban trong danh mục (lệch tên sẽ được map lại khi import)' : 'Tên công ty (lệch tên sẽ được map lại khi import)',
              enum: ENUM_TEXT[f.key] ? Object.values(ENUM_TEXT[f.key]).join(' / ') : 'Gross / Net',
            }[f.type] || (f.key === 'employee_code' ? 'Khóa đối soát — trùng mã thì cập nhật, mã mới thì thêm người' : 'Chữ'),
          })),
        },
      ],
    });
  });

  const pickFile = (f) => run(async () => {
    if (!f) return;
    const s = await readExcel(f, fields);
    if (!s.headers.length || !s.rows.length) throw new Error('Không tìm thấy dòng tiêu đề hoặc dữ liệu trong file');
    setFile(f); setSheet(s); setMapping(guessMapping(s.headers, fields));
    setValueMap({ department: {}, company: {} }); setStep('map');
  });

  const payload = (vm = valueMap) => ({
    mode, month: hasSalary ? month : undefined, valueMap: vm,
    rows: sheet.rows.map((r) => {
      const o = { _row: r._row };
      for (const [col, key] of Object.entries(mapping)) if (key) o[key] = r.cells[col] ?? '';
      return o;
    }),
  });

  const check = (vm) => run(async () => {
    if (!mappedKeys.includes('employee_code')) throw new Error('Chưa map cột Mã NV');
    const res = await api.checkEmployeeImport(payload(vm));
    // Người được sửa trên web SAU lúc tải file -> nhập sẽ ghi đè thay đổi đó: đánh dấu + tự bỏ chọn
    for (const r of res.rows) {
      r.stale = r.status === 'update' && !!sheet.exportedAt && !!r.web_updated_at && r.web_updated_at > sheet.exportedAt;
    }
    setResult(res);
    setPicked(new Set(res.rows.filter((r) => (r.status === 'new' || r.status === 'update') && !r.stale).map((r) => r.code)));
    setStep('review');
  });

  const commit = () => run(async () => {
    const res = await api.commitEmployeeImport({ ...payload(), codes: [...picked], fileName: file?.name });
    setDone(res); setStep('done'); onDone?.();
  });

  const toggle = (code) => setPicked((s) => { const n = new Set(s); n.has(code) ? n.delete(code) : n.add(code); return n; });
  const sampleOf = (col) => sheet.rows.find((r) => r.cells[col] !== undefined)?.cells[col] ?? '';
  const unmappedValues = result && (result.unknown.department.length + result.unknown.company.length) > 0;
  const shown = result ? result.rows.filter((r) => !filter || r.status === filter) : [];

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div className="card w-full max-w-5xl mt-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-grid">
          <div>
            <div className="font-bold text-[15px]">Import Excel hồ sơ nhân sự</div>
            <div className="text-xs text-muted">
              {['upload', 'map', 'review', 'done'].map((s, i) => (
                <span key={s} className={step === s ? 'text-brand-600 font-semibold' : ''}>
                  {i > 0 && ' → '}{['1. Chọn file', '2. Map cột', '3. Đối soát', '4. Xong'][i]}
                </span>
              ))}
            </div>
          </div>
          <button type="button" onClick={onClose} className="btn btn-outline !py-1">Đóng</button>
        </div>

        <div className="p-5 space-y-4">
          {error && <ErrorBox error={error} />}
          {!fields && !error && <div className="text-sm text-muted">Đang tải…</div>}

          {fields && step === 'upload' && (
            <>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => downloadTemplate(false)} className="btn btn-outline">⬇ File mẫu trống</button>
                <button type="button" disabled={busy} onClick={() => downloadTemplate(true)} className="btn btn-outline">⬇ File kèm dữ liệu hiện tại</button>
                <label className={`btn btn-primary ${busy ? 'opacity-60 pointer-events-none' : ''}`}>
                  ⬆ Chọn file Excel
                  <input type="file" accept=".xlsx" className="hidden" onChange={(e) => { pickFile(e.target.files[0]); e.target.value = ''; }} />
                </label>
              </div>
              <div className="border border-warning/50 bg-warning-wash rounded-lg px-4 py-3 text-sm text-ink space-y-1">
                <div className="font-semibold">⚠ Tránh mất dữ liệu đã sửa trên web</div>
                <div>Sửa 1–2 người: <b>sửa tay trên web</b> (Cập nhật hồ sơ).</div>
                <div>Sửa nhiều người: bấm <b>"File kèm dữ liệu hiện tại"</b> để tải bản <b>mới nhất</b>, sửa rồi up lại ngay. Không dùng file tải từ hôm trước — ô có giá trị trong file cũ sẽ <b>ghi đè</b> những gì HCNS đã sửa trên web sau đó.</div>
              </div>
              <div className="text-sm text-muted space-y-1">
                <p>Ô trống = giữ nguyên. Chỉ cần điền cột và ô muốn nhập.</p>
                <p>Đối chiếu theo <b>Mã NV</b>: mã đã có → cập nhật, mã mới → thêm người (cần Họ tên + Công ty).</p>
              </div>
              <div className="grid sm:grid-cols-3 gap-3 text-sm">
                {[['Bắt buộc', (f) => REQUIRED_NEW.includes(f.key)],
                  ['Nên có (chấm công, tính lương)', (f) => !REQUIRED_NEW.includes(f.key) && !f.optional],
                  ['Tùy chọn', (f) => f.optional]].map(([title, fn]) => (
                  <div key={title} className="border border-grid rounded-lg p-3">
                    <div className="font-semibold text-ink mb-1">{title}</div>
                    <div className="text-muted text-xs leading-5">{fields.filter(fn).map((f) => f.label).join(' · ')}</div>
                  </div>
                ))}
              </div>
              {history.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-muted mb-1">Lần import gần đây</div>
                  <table className="tbl">
                    <thead><tr><th>Thời điểm</th><th>File</th><th className="num">Mới</th><th className="num">Cập nhật</th><th>Người nhập</th></tr></thead>
                    <tbody>
                      {history.slice(0, 5).map((h) => (
                        <tr key={h.id}>
                          <td>{new Date(h.created_at).toLocaleString('vi-VN')}</td><td>{h.file_name || '—'}</td>
                          <td className="num">{h.created_count}</td><td className="num">{h.updated_count}</td><td>{h.created_by || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {step === 'map' && sheet && (
            <>
              <div className="text-sm text-muted">
                <b className="text-ink">{file.name}</b> · {sheet.rows.length} dòng. Kiểm tra cột Excel ứng với trường nào; cột không dùng chọn "Bỏ qua".
              </div>
              <div className="tbl-wrap max-h-[50vh] overflow-y-auto">
                <table className="tbl">
                  <thead><tr><th>Cột trong file</th><th>Ví dụ</th><th>Trường dữ liệu</th></tr></thead>
                  <tbody>
                    {sheet.headers.map((h) => (
                      <tr key={h.col}>
                        <td className="font-medium">{h.name}</td>
                        <td className="text-muted truncate max-w-[220px]">{String(sampleOf(h.col))}</td>
                        <td>
                          <select className={`input !py-1 w-60 ${mapping[h.col] ? '' : 'text-muted'}`} value={mapping[h.col] || ''}
                            onChange={(e) => setMapping((m) => ({ ...m, [h.col]: e.target.value }))}>
                            <option value="">— Bỏ qua cột này —</option>
                            {fields.map((f) => (
                              <option key={f.key} value={f.key} disabled={f.key !== mapping[h.col] && mappedKeys.includes(f.key)}>{f.label}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!mappedKeys.includes('employee_code') && <div className="text-sm text-critical">Cần map một cột vào "Mã NV".</div>}
              <div className="flex flex-wrap items-end gap-5">
                <label className="block">
                  <span className="text-xs text-muted">Chế độ nhập</span>
                  <select className="input mt-1 w-56" value={mode} onChange={(e) => setMode(e.target.value)}>
                    {MODES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                </label>
                {hasSalary && (
                  <span className="text-xs text-muted self-end pb-2">Cơ cấu lương áp dụng từ ngày vào công ty của từng người</span>
                )}
                <div className="flex gap-2 ml-auto">
                  <button type="button" className="btn btn-outline" onClick={() => setStep('upload')}>← Chọn file khác</button>
                  <button type="button" className="btn btn-primary" disabled={busy || !mappedKeys.includes('employee_code')} onClick={() => check()}>
                    {busy ? 'Đang kiểm tra…' : 'Kiểm tra →'}
                  </button>
                </div>
              </div>
            </>
          )}

          {step === 'review' && result && (
            <>
              <div className="flex flex-wrap gap-2 text-sm">
                {[['', `Tất cả (${result.rows.length})`], ...Object.entries(STATUS).map(([k, [t]]) => [k, `${t} (${result.summary[k]})`])]
                  .filter(([k]) => !k || result.summary[k])
                  .map(([k, t]) => (
                    <button key={k} type="button" onClick={() => setFilter(k)}
                      className={`chip ${k ? STATUS[k][1] : 'chip-gray'} ${filter === k ? 'ring-2 ring-brand-600' : ''}`}>{t}</button>
                  ))}
              </div>

              {(() => {
                const stale = result.rows.filter((r) => r.stale);
                const updates = result.rows.filter((r) => r.status === 'update');
                if (stale.length) {
                  return (
                    <div className="border border-critical/40 bg-critical-wash rounded-lg px-4 py-3 text-sm text-ink">
                      <b className="text-critical">⚠ {stale.length} người đã được sửa trên web sau lúc tải file ({fmtTime(sheet.exportedAt)}).</b>{' '}
                      Nhập file này sẽ <b>ghi đè</b> các thay đổi đó nên đã <b>tự bỏ chọn</b>. Nên tải lại "File kèm dữ liệu hiện tại", sửa trên file mới rồi up lại.
                      Chỉ tích chọn lại nếu chắc chắn giá trị trong file là đúng.
                    </div>
                  );
                }
                if (!sheet.exportedAt && updates.length) {
                  return (
                    <div className="border border-warning/50 bg-warning-wash rounded-lg px-4 py-3 text-sm text-ink">
                      ⚠ File này <b>không có mốc tải từ web</b> (file mẫu trống, file tự làm hoặc file tải trước khi có tính năng này): không kiểm tra được file cũ hay mới.
                      Các ô có giá trị sẽ <b>ghi đè</b> dữ liệu đang có — xem kỹ cột <b>cũ → mới</b> và giờ sửa trên web của từng người trước khi nhập.
                    </div>
                  );
                }
                return null;
              })()}

              {unmappedValues && (
                <div className="border border-warning/50 bg-warning-wash rounded-lg p-3 space-y-2">
                  <div className="text-sm font-semibold text-ink">Map giá trị — tên chưa có trong danh mục</div>
                  {['department', 'company'].flatMap((k) => result.unknown[k].map((raw) => (
                    <div key={k + raw} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="w-24 text-muted">{byKey[k].label}</span>
                      <span className="font-medium min-w-[140px]">"{raw}"</span>
                      <span>→</span>
                      <select className="input !py-1 w-64" value={valueMap[k][raw] || ''}
                        onChange={(e) => setValueMap((m) => ({ ...m, [k]: { ...m[k], [raw]: e.target.value } }))}>
                        <option value="">— Chọn —</option>
                        {result.catalogs[k].map((c) => <option key={c} value={c}>{c}</option>)}
                        {k === 'company' && <option value={raw}>Giữ "{raw}" (công ty mới)</option>}
                      </select>
                    </div>
                  )))}
                  <button type="button" className="btn btn-outline !py-1" disabled={busy} onClick={() => check(valueMap)}>Áp dụng & kiểm tra lại</button>
                </div>
              )}

              <div className="tbl-wrap max-h-[55vh] overflow-y-auto">
                <table className="tbl">
                  <thead>
                    <tr><th /><th className="num">Dòng</th><th>Mã NV</th><th>Họ tên</th><th>Kết quả</th><th>Chi tiết</th></tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => {
                      const can = r.status === 'new' || r.status === 'update';
                      return (
                        <tr key={r.row} className={r.stale ? 'bg-critical-wash/50' : r.status === 'same' || r.status === 'skip' ? 'opacity-60' : ''}>
                          <td><input type="checkbox" disabled={!can} checked={can && picked.has(r.code)} onChange={() => toggle(r.code)} /></td>
                          <td className="num">{r.row}</td>
                          <td className="font-medium whitespace-nowrap">{r.code || '—'}</td>
                          <td className="whitespace-nowrap">{r.name}</td>
                          <td>
                            <span className={`chip ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                            {r.stale && <div className="text-[11px] text-critical font-semibold mt-1 whitespace-nowrap">⚠ Web sửa {fmtTime(r.web_updated_at)}</div>}
                            {!r.stale && !sheet.exportedAt && r.status === 'update' && r.web_updated_at && (
                              <div className="text-[11px] text-muted mt-1 whitespace-nowrap">Web sửa {fmtTime(r.web_updated_at)}</div>
                            )}
                          </td>
                          <td className="text-xs">
                            {r.errors.map((e) => <div key={e} className="text-critical">{e}</div>)}
                            {r.note && <div className="text-muted">{r.note}</div>}
                            {r.status === 'new' && !r.errors.length && (
                              <div className="text-muted">{Object.keys(r.values).length} trường: {Object.keys(r.values).map((k) => byKey[k].label).join(', ')}</div>
                            )}
                            {r.changes.map((c) => (
                              <div key={c.field}>
                                <span className="text-muted">{c.label}:</span> <s className="text-muted">{show(byKey[c.field], c.old)}</s> → <b>{show(byKey[c.field], c.new)}</b>
                              </div>
                            ))}
                          </td>
                        </tr>
                      );
                    })}
                    {!shown.length && <tr><td colSpan={6} className="text-center text-muted py-6">Không có dòng</td></tr>}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted">
                  Đã chọn {picked.size} dòng
                  {hasSalary && <> · cơ cấu lương áp dụng từ ngày vào công ty</>}
                </span>
                <div className="flex gap-2 ml-auto">
                  <button type="button" className="btn btn-outline" onClick={() => setStep('map')}>← Map lại cột</button>
                  <button type="button" className="btn btn-primary" disabled={busy || !picked.size} onClick={commit}>
                    {busy ? 'Đang nhập…' : `Nhập ${picked.size} dòng`}
                  </button>
                </div>
              </div>
            </>
          )}

          {step === 'done' && done && (
            <div className="space-y-3">
              <div className="bg-good-wash border border-good/40 text-good rounded-lg px-4 py-3 text-sm">
                Đã thêm <b>{done.created}</b>, cập nhật <b>{done.updated}</b> người. Đã ghi vào Biến động nhân sự.
              </div>
              <button type="button" className="btn btn-primary" onClick={onClose}>Xong</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
