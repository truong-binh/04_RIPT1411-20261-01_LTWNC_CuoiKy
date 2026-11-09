const { query } = require('../lib/db');
const http = require('../lib/http');
const employees = require('./employee.service');
// TODO cross-service: cơ cấu lương (salary_records) thuộc payroll-service. Trước đây
// import nhân sự ghi luôn cả phần lương qua salary.service.saveBaseline. Ở microservice
// này KHÔNG truy vấn chéo DB: phần nhập LƯƠNG (các trường target='sal') được giữ trong
// UI/đối soát nhưng KHÔNG được persist ở đây — khi payroll mở endpoint /internal lưu cơ
// cấu lương thì gọi qua src/lib/http.js tại chỗ đánh dấu bên dưới.

// Trường được import. FE map cột Excel -> key theo label/aliases; ô trống = giữ nguyên giá trị đang có.
// target: emp = bảng employees, sal = cơ cấu lương (salary_records baseline)
const FIELDS = [
  { key: 'employee_code', label: 'Mã NV', aliases: ['mã nhân viên', 'ma nv', 'employee code', 'mã'], type: 'text', target: 'emp', required: true },
  { key: 'full_name', label: 'Họ tên', aliases: ['họ và tên', 'tên nhân viên', 'nhân viên', 'full name'], type: 'text', target: 'emp' },
  { key: 'company', label: 'Công ty', aliases: ['pháp nhân', 'company'], type: 'catalog', target: 'emp' },
  { key: 'department', label: 'Phòng ban', aliases: ['bộ phận', 'phòng', 'department'], type: 'catalog', target: 'emp' },
  { key: 'position', label: 'Chức danh', aliases: ['chức vụ', 'vị trí', 'position'], type: 'text', target: 'emp' },
  { key: 'employee_type', label: 'Loại nhân sự', aliases: ['loại nv', 'loại'], type: 'enum', target: 'emp',
    values: { staff: ['nhân viên chính thức', 'chính thức', 'nhân viên', 'nv', 'staff'], ctv: ['cộng tác viên', 'ctv'], intern: ['thực tập sinh', 'thực tập', 'tts', 'intern'] } },
  { key: 'status', label: 'Trạng thái', aliases: ['tình trạng'], type: 'enum', target: 'emp',
    values: { active: ['đang làm việc', 'đang làm', 'active'], inactive: ['đã nghỉ', 'nghỉ việc', 'nghỉ', 'inactive'] } },
  { key: 'join_date', label: 'Ngày vào', aliases: ['ngày vào công ty', 'ngày vào làm', 'ngày bắt đầu làm'], type: 'date', target: 'emp' },
  { key: 'probation_end_date', label: 'Ngày hết thử việc', aliases: ['ngày kết thúc thử việc', 'hết thử việc'], type: 'date', target: 'emp' },
  { key: 'enroll_id', label: 'Mã chấm công', aliases: ['mã chấm công (máy)', 'mã máy chấm công', 'enroll id'], type: 'int', target: 'emp' },
  { key: 'num_dependents', label: 'Số người phụ thuộc', aliases: ['người phụ thuộc', 'npt'], type: 'int', target: 'emp' },
  { key: 'si_participant', label: 'Tham gia BHXH', aliases: ['bhxh', 'đóng bhxh'], type: 'bool', target: 'emp' },
  { key: 'union_member', label: 'Đoàn viên công đoàn', aliases: ['đoàn viên', 'công đoàn'], type: 'bool', target: 'emp' },
  { key: 'si_from_month', label: 'BHXH từ tháng', aliases: ['tham gia bhxh từ tháng', 'tháng tham gia bhxh', 'bhxh từ'], type: 'month', target: 'emp', optional: true },
  { key: 'union_from_month', label: 'Công đoàn từ tháng', aliases: ['đoàn viên từ tháng', 'tháng tham gia công đoàn', 'công đoàn từ'], type: 'month', target: 'emp', optional: true },
  { key: 'base_salary', label: 'Lương cơ bản', aliases: ['lcb'], type: 'money', target: 'sal' },
  { key: 'insurance_salary', label: 'Mức đóng BHXH', aliases: ['lương đóng bhxh', 'lương bhxh'], type: 'money', target: 'sal' },
  { key: 'kpi_salary_target', label: 'Lương KPI 100%', aliases: ['lương hiệu quả công việc', 'mức thưởng kpi', 'lương kpi'], type: 'money', target: 'sal' },
  { key: 'agreed_salary', label: 'Tổng thu nhập thỏa thuận', aliases: ['thu nhập thỏa thuận', 'tổng thu nhập'], type: 'money', target: 'sal' },
  { key: 'allowance_phone', label: 'Phụ cấp điện thoại', aliases: ['pc điện thoại'], type: 'money', target: 'sal' },
  { key: 'allowance_fuel', label: 'Phụ cấp xăng xe', aliases: ['pc xăng xe'], type: 'money', target: 'sal' },
  { key: 'allowance_attendance', label: 'Phụ cấp chuyên cần', aliases: ['pc chuyên cần'], type: 'money', target: 'sal' },
  { key: 'allowance_responsibility', label: 'Phụ cấp trách nhiệm', aliases: ['pc trách nhiệm'], type: 'money', target: 'sal' },
  { key: 'allowance_meal_per_day', label: 'Phụ cấp ăn ca / ngày', aliases: ['phụ cấp ăn ca', 'ăn ca'], type: 'money', target: 'sal' },
  { key: 'email', label: 'Email', aliases: ['thư điện tử'], type: 'text', target: 'emp', optional: true },
  { key: 'phone', label: 'Điện thoại', aliases: ['số điện thoại', 'sđt'], type: 'text', target: 'emp', optional: true },
  { key: 'id_number', label: 'Số CCCD', aliases: ['cccd', 'cmnd', 'số cmnd'], type: 'text', target: 'emp', optional: true },
  { key: 'id_issue_date', label: 'Ngày cấp CCCD', aliases: ['ngày cấp'], type: 'date', target: 'emp', optional: true },
  { key: 'id_issue_place', label: 'Nơi cấp CCCD', aliases: ['nơi cấp'], type: 'text', target: 'emp', optional: true },
  { key: 'birth_date', label: 'Ngày sinh', aliases: ['sinh ngày', 'ngày tháng năm sinh'], type: 'date', target: 'emp', optional: true },
  { key: 'gender', label: 'Giới tính', aliases: ['giới'], type: 'enum', target: 'emp', optional: true,
    values: { Nam: ['nam', 'male', 'ông'], 'Nữ': ['nữ', 'nu', 'female', 'bà'] } },
  { key: 'permanent_address', label: 'Địa chỉ thường trú', aliases: ['thường trú', 'hộ khẩu', 'địa chỉ'], type: 'text', target: 'emp', optional: true },
  { key: 'lark_user_id', label: 'Lark User ID', aliases: ['lark id', 'user id'], type: 'text', target: 'emp', optional: true },
  { key: 'salary_grade', label: 'Ngạch lương', aliases: ['bậc lương'], type: 'text', target: 'emp', optional: true },
  { key: 'salary_form', label: 'Hình thức lương', aliases: [], type: 'enum', target: 'emp', optional: true, values: { Gross: ['gross'], Net: ['net'] } },
  { key: 'probation_rate', label: 'Tỷ lệ thử việc (%)', aliases: ['tỷ lệ lương thử việc', 'tỷ lệ thử việc'], type: 'percent', target: 'emp', optional: true },
  { key: 'kpi_group', label: 'Nhóm KPI', aliases: [], type: 'enum', target: 'emp', optional: true,
    values: { BO: ['bo'], SALES: ['sales', 'ecom', 'tvbh', 'ecom/tvbh'], IMPORT: ['import', 'kho', 'cskh', 'kho/cskh'] } },
  { key: 'standard_workdays', label: 'Công chuẩn / tháng', aliases: ['công chuẩn'], type: 'number', target: 'sal', optional: true },
];
const BY_KEY = Object.fromEntries(FIELDS.map((f) => [f.key, f]));
const SAL_KEYS = FIELDS.filter((f) => f.target === 'sal').map((f) => f.key);
const MODES = ['upsert', 'create', 'update'];

const badRequest = (msg) => Object.assign(new Error(msg), { status: 400 });
const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, ' ');

function parseNumber(raw) {
  if (typeof raw === 'number') return raw;
  let t = String(raw).replace(/[%\sđ]/gi, '');
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '');
  return Number(t.replace(',', '.'));
}

function parseDate(raw) {
  const s = String(raw).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return fmtDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); // dd/mm/yyyy
  if (m) return fmtDate(+m[3], +m[2], +m[1]);
  return null;
}
function fmtDate(y, mo, d) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// Giá trị ô -> giá trị lưu. Trả { value } hoặc { error }. Ô trống không gọi hàm này.
function parseValue(f, raw) {
  const s = String(raw).trim();
  switch (f.type) {
    case 'text':
    case 'catalog':
      return { value: s };
    case 'date': {
      const v = parseDate(s);
      return v ? { value: v } : { error: `${f.label}: "${s}" không phải ngày (dd/mm/yyyy)` };
    }
    case 'month': { // mm/yyyy, yyyy-mm hoặc một ngày trong tháng
      let m = s.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?/);
      let y, mo;
      if (m) [y, mo] = [+m[1], +m[2]];
      else if ((m = s.match(/^(?:\d{1,2}[/.-])?(\d{1,2})[/.-](\d{4})$/))) [y, mo] = [+m[2], +m[1]];
      return y && mo >= 1 && mo <= 12 ? { value: `${y}-${String(mo).padStart(2, '0')}` }
        : { error: `${f.label}: "${s}" không phải tháng (mm/yyyy)` };
    }
    case 'int':
    case 'number':
    case 'money':
    case 'percent': {
      let v = parseNumber(raw);
      if (!Number.isFinite(v) || v < 0) return { error: `${f.label}: "${s}" không phải số hợp lệ` };
      if (f.type === 'int' && !Number.isInteger(v)) return { error: `${f.label}: "${s}" phải là số nguyên` };
      if (f.type === 'money') v = Math.round(v);
      if (f.type === 'percent') {
        if (v > 1) v /= 100; // 85 hoặc 0,85
        if (v > 1) return { error: `${f.label}: "${s}" vượt 100%` };
      }
      return { value: v };
    }
    case 'bool': {
      const t = norm(s);
      if (['x', 'có', 'co', '1', 'true', 'yes', 'y', 'v', '✓'].includes(t)) return { value: true };
      if (['không', 'khong', '0', 'false', 'no', 'n', '-'].includes(t)) return { value: false };
      return { error: `${f.label}: "${s}" — điền "Có" hoặc "Không"` };
    }
    case 'enum': {
      const t = norm(s);
      for (const [val, words] of Object.entries(f.values)) {
        if (norm(val) === t || words.includes(t)) return { value: val };
      }
      return { error: `${f.label}: "${s}" không hợp lệ` };
    }
    default:
      return { value: s };
  }
}

const same = (f, a, b) => {
  if (a == null || a === '') return b == null || b === '';
  if (f.type === 'date') return String(a).slice(0, 10) === b;
  if (['int', 'number', 'money', 'percent'].includes(f.type)) return Number(a) === Number(b);
  if (f.type === 'enum') return norm(a) === norm(b); // dữ liệu cũ có 'NET' viết hoa
  return String(a) === String(b);
};

async function catalogs() {
  const [deps, comps] = await Promise.all([
    query('SELECT name FROM departments WHERE active ORDER BY name'),
    query('SELECT DISTINCT company FROM employees WHERE company IS NOT NULL ORDER BY company'),
  ]);
  return { department: deps.rows.map((r) => r.name), company: comps.rows.map((r) => r.company) };
}

// Cơ cấu lương gần nhất (mốc cũ để đối soát) nằm ở payroll-service (salary_records)
// -> lấy qua HTTP nội bộ cho từng mã. Bọc try/catch: payroll lỗi/không có -> coi như
// không có mốc (các trường LƯƠNG sẽ hiển thị như "thay đổi"), KHÔNG làm hỏng đối soát.
async function latestSalaries(codes) {
  const out = {};
  if (!Array.isArray(codes) || !codes.length) return out;
  for (const code of codes) {
    try {
      const recs = (await http.get('payroll', '/internal/salary-records', { query: { employee_code: code } })) || [];
      if (recs.length) {
        // cơ cấu gần nhất = bản ghi tạo mới nhất (created_at), fallback theo thứ tự trả về
        const latest = recs.reduce((a, b) =>
          (String(b.created_at || '') > String(a.created_at || '') ? b : a), recs[0]);
        out[code] = latest;
      }
    } catch (e) {
      // degrade: không có mốc cũ cho mã này
    }
  }
  return out;
}

/**
 * Đối soát, không ghi gì.
 * rows: [{ _row, <field key>: giá trị ô thô }] — FE đã map cột.
 * valueMap: { department: { 'P. Kế toán': 'Kế toán' }, company: {...} } — map giá trị lạ về danh mục
 *   (map về chính nó = chấp nhận giá trị mới).
 */
async function check({ rows, mode = 'upsert', month, valueMap = {} }) {
  if (!Array.isArray(rows) || !rows.length) throw badRequest('File không có dòng dữ liệu');
  if (!MODES.includes(mode)) throw badRequest('Chế độ nhập không hợp lệ');
  const hasSal = rows.some((r) => SAL_KEYS.some((k) => r[k] != null && String(r[k]).trim() !== ''));
  // Cơ cấu lương áp dụng từ ngày vào công ty (salary.saveBaseline mode 'current') — không cần chọn tháng

  const cat = await catalogs();
  const known = {
    department: new Set(cat.department.map(norm)),
    company: new Set(cat.company.map(norm)),
  };
  const codes = [...new Set(rows.map((r) => String(r.employee_code ?? '').trim()).filter(Boolean))];
  const existing = codes.length
    ? Object.fromEntries((await query('SELECT * FROM employees WHERE employee_code = ANY($1)', [codes])).rows.map((e) => [e.employee_code, e]))
    : {};
  const sals = await latestSalaries(Object.keys(existing));
  const enrollOwners = Object.fromEntries((await query(
    'SELECT enroll_id, employee_code FROM employees WHERE enroll_id IS NOT NULL')).rows.map((r) => [r.enroll_id, r.employee_code]));

  const unknown = { department: new Set(), company: new Set() };
  const seenCode = new Map();
  const seenEnroll = new Map();
  const out = rows.map((raw, i) => {
    const row = { row: raw._row ?? i + 2, code: String(raw.employee_code ?? '').trim(), errors: [], changes: [], values: {} };
    if (!row.code) { row.errors.push('Thiếu Mã NV'); row.status = 'error'; return row; }
    if (seenCode.has(row.code)) row.errors.push(`Trùng Mã NV với dòng ${seenCode.get(row.code)}`);
    else seenCode.set(row.code, row.row);

    const old = existing[row.code];
    if (!old && mode === 'update') { row.status = 'skip'; row.note = 'Chưa có trên hệ thống — chế độ chỉ cập nhật'; return row; }
    if (old && mode === 'create') { row.status = 'skip'; row.note = 'Đã có trên hệ thống — chế độ chỉ thêm mới'; return row; }

    for (const f of FIELDS) {
      if (f.key === 'employee_code') continue;
      const cell = raw[f.key];
      if (cell == null || String(cell).trim() === '') continue; // trống = giữ nguyên
      const p = parseValue(f, cell);
      if (p.error) { row.errors.push(p.error); continue; }
      let v = p.value;
      if (f.type === 'catalog') {
        const mapped = valueMap[f.key]?.[v];
        if (mapped) v = mapped;
        else if (!known[f.key].has(norm(v))) {
          unknown[f.key].add(v);
          row.errors.push(`${f.label} "${v}" chưa có trong danh mục — chọn ở mục Map giá trị`);
          continue;
        } else v = cat[f.key].find((c) => norm(c) === norm(v)); // đúng cách viết trong danh mục
      }
      row.values[f.key] = v;
    }

    const enroll = row.values.enroll_id;
    if (enroll != null) {
      const owner = enrollOwners[enroll];
      if (owner && owner !== row.code) row.errors.push(`Mã chấm công ${enroll} đang thuộc ${owner}`);
      if (seenEnroll.has(enroll)) row.errors.push(`Mã chấm công ${enroll} trùng dòng ${seenEnroll.get(enroll)}`);
      else seenEnroll.set(enroll, row.row);
    }

    row.name = row.values.full_name || old?.full_name || '';
    if (old) row.web_updated_at = old.updated_at || null; // FE so với mốc tải file: sửa trên web SAU khi tải -> cảnh báo ghi đè
    if (!old) {
      if (!row.values.full_name) row.errors.push('Người mới cần Họ tên');
      if (!row.values.company) row.errors.push('Người mới cần Công ty');
      row.status = row.errors.length ? 'error' : 'new';
      return row;
    }
    const oldSal = sals[row.code] || {};
    for (const [k, v] of Object.entries(row.values)) {
      const f = BY_KEY[k];
      const prev = f.target === 'sal' ? oldSal[k] : old[k];
      if (!same(f, prev, v)) row.changes.push({ field: k, label: f.label, old: prev ?? null, new: v });
    }
    row.status = row.errors.length ? 'error' : row.changes.length ? 'update' : 'same';
    return row;
  });

  const summary = { new: 0, update: 0, same: 0, skip: 0, error: 0 };
  for (const r of out) summary[r.status]++;
  return {
    rows: out,
    summary,
    unknown: { department: [...unknown.department], company: [...unknown.company] },
    catalogs: cat,
  };
}

/**
 * Nhập các dòng được chọn (codes). Đối soát lại trên server; dòng chọn mà lỗi -> không ghi gì.
 * ponytail: không bọc transaction (service NV dùng pool) — đã chặn mọi lỗi dữ liệu ở bước đối soát;
 * cần all-or-nothing tuyệt đối thì chuyển employee/salary service sang nhận client.
 */
async function commit({ rows, mode, month, valueMap, codes, fileName }, user) {
  const res = await check({ rows, mode, month, valueMap });
  const pickSet = new Set(codes || []);
  const chosen = res.rows.filter((r) => pickSet.has(r.code) && (r.status === 'new' || r.status === 'update'));
  const bad = res.rows.filter((r) => pickSet.has(r.code) && r.status === 'error');
  if (bad.length) {
    throw Object.assign(badRequest(`Còn ${bad.length} dòng lỗi được chọn — bỏ chọn hoặc sửa file`),
      { errors: bad.map((r) => ({ row: r.row, code: r.code, error: r.errors.join('; ') })) });
  }
  if (!chosen.length) throw badRequest('Không có dòng mới / cập nhật nào được chọn');

  const sals = await latestSalaries(chosen.filter((r) => r.status === 'update').map((r) => r.code));
  let created = 0, updated = 0;
  for (const r of chosen) {
    const emp = {};
    const sal = {};
    const fields = r.status === 'new' ? Object.keys(r.values) : r.changes.map((c) => c.field);
    for (const k of fields) (BY_KEY[k].target === 'sal' ? sal : emp)[k] = r.values[k];

    let saved;
    if (r.status === 'new') {
      saved = await employees.create({ employee_code: r.code, status: 'active', employee_type: 'staff', salary_form: 'Gross', ...emp });
      created++;
    } else {
      saved = Object.keys(emp).length
        ? await employees.update(r.code, emp)
        : (await query('SELECT * FROM employees WHERE employee_code = $1', [r.code])).rows[0];
      updated++;
    }
    if (Object.keys(sal).length) {
      // Giữ các khoản lương không có trong file từ cơ cấu gần nhất
      const base = sals[r.code] || {};
      const merged = Object.fromEntries(SAL_KEYS.map((k) => [k, sal[k] ?? base[k] ?? null]));
      // TODO cross-service: cơ cấu lương (salary_records) thuộc payroll-service.
      // Trước: await salary.saveBaseline({ ...merged, employee_code: r.code, mode: 'current' });
      // Thay bằng: await http.post('payroll', '/internal/baseline-salary', { ...merged, employee_code: r.code, mode: 'current' });
      void merged;
    }
  }

  await query(
    `INSERT INTO employee_imports (file_name, mode, created_count, updated_count, created_by)
     VALUES ($1, $2, $3, $4, $5)`, [fileName || null, mode, created, updated, user?.email || null]);
  return { created, updated };
}

async function listImports() {
  const { rows } = await query('SELECT * FROM employee_imports ORDER BY created_at DESC LIMIT 20');
  return rows;
}

// Dữ liệu hiện tại để xuất file mẫu "kèm dữ liệu" (key theo FIELDS). Cơ cấu lương
// (target='sal') thuộc payroll-service -> lấy qua /internal/salary-records. Bọc try/catch:
// payroll lỗi -> các trường LƯƠNG để null, phần hồ sơ NV vẫn xuất bình thường.
async function exportCurrent() {
  const { rows } = await query(
    `SELECT e.* FROM employees e
     ORDER BY e.status, e.employee_code`);
  const sals = await latestSalaries(rows.map((r) => r.employee_code));
  return rows.map((r) => {
    const sal = sals[r.employee_code] || {};
    return Object.fromEntries(FIELDS.map((f) => {
      const src = f.target === 'sal' ? sal : r;
      return [f.key, src[f.key] ?? null];
    }));
  });
}

module.exports = { FIELDS, check, commit, listImports, exportCurrent, parseValue };
