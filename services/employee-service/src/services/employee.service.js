const { query, pool } = require('../lib/db');
const http = require('../lib/http');
const ExcelJS = require('exceljs');

// Chuẩn hoá tên để so khớp (bỏ dấu, đ->d, gộp khoảng trắng, thường)
function normName(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
}

// ----- Tự sinh MÃ NHÂN VIÊN = mã công ty viết tắt + DDMMYYYY (ngày vào). Trùng
// (2 người cùng ngày/công ty) -> thêm 2 chữ cái đầu của 2 TỪ CUỐI tên (VA, HB…). -----
const COMPANY_PREFIX = { 'Công ty TNHH Mẫu Alpha': 'ALPHA', 'Công ty TNHH Mẫu Beta': 'BETA' };
function prefixOf(company) {
  const key = String(company || '').toUpperCase().replace(/\s+/g, '');
  return COMPANY_PREFIX[key] || key.slice(0, 5);
}
function ddmmyyyy(date) {
  const m = String(date || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  return `${m[3]}${m[2]}${m[1]}`;
}
// 2 chữ cái đầu của 2 TỪ CUỐI tên (bỏ dấu, hoa). "Nguyễn Văn A" -> "VA"
function nameSuffix(fullName) {
  const parts = normName(fullName).toUpperCase().split(' ').filter(Boolean);
  return parts.slice(-2).map((w) => w[0]).join('');
}
async function codeExists(code) {
  return (await query('SELECT 1 FROM employees WHERE upper(employee_code)=upper($1)', [code])).rowCount > 0;
}
async function suggestCode({ company, join_date, full_name }) {
  const prefix = prefixOf(company);
  const dmy = ddmmyyyy(join_date);
  if (!prefix || !dmy) return { code: '' };
  const base = prefix + dmy;
  if (!(await codeExists(base))) return { code: base };
  const suf = nameSuffix(full_name);
  const withSuf = base + suf;
  if (suf && !(await codeExists(withSuf))) return { code: withSuf };
  // vẫn trùng -> thêm số tăng dần
  for (let i = 2; i < 50; i++) {
    const c = (suf ? withSuf : base) + i;
    if (!(await codeExists(c))) return { code: c };
  }
  return { code: withSuf || base };
}

/**
 * Nhập UserID Lark (lark_uid — số dài cho Timesheet Verification) từ file Lark
 * export (cột 'UserID' + 'Name'). Khớp theo TÊN (Employee ID trong file thường trống).
 * Trả về số cập nhật + danh sách tên không khớp / trùng để nhập tay.
 */
async function importLarkUid(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw Object.assign(new Error('File rỗng'), { status: 400 });

  // Tìm hàng header có 'UserID' và 'Name' (thường là hàng 2 vì hàng 1 là Instructions)
  let hRow = 0, iUid = -1, iName = -1;
  for (let r = 1; r <= Math.min(5, ws.rowCount); r++) {
    const vals = ws.getRow(r).values.map((v) => (v == null ? '' : String(v).trim()));
    const u = vals.indexOf('UserID'), n = vals.indexOf('Name');
    if (u > -1 && n > -1) { hRow = r; iUid = u; iName = n; break; }
  }
  if (!hRow) throw Object.assign(new Error('Không thấy cột UserID / Name trong file'), { status: 400 });

  const emps = (await query(`SELECT employee_code, full_name FROM employees WHERE status='active'`)).rows;
  const byExact = {};
  for (const e of emps) (byExact[normName(e.full_name)] = byExact[normName(e.full_name)] || []).push(e.employee_code);

  const cellTxt = (v) => (v == null ? '' : String(typeof v === 'object' ? (v.text || v.result || v.richText?.map((x) => x.text).join('') || '') : v)).trim();

  let updated = 0; const unmatched = [], ambiguous = [];
  for (let r = hRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r).values;
    const uid = cellTxt(row[iUid]);
    const name = cellTxt(row[iName]);
    if (!uid || !name) continue;
    const fn = normName(name);
    // Khớp: ưu tiên bằng đúng, rồi tới "tên đầy đủ kết thúc bằng tên trong file" (duy nhất)
    let hit = byExact[fn];
    if (!hit || hit.length !== 1) {
      const suffix = emps.filter((e) => {
        const n = normName(e.full_name);
        return n === fn || n.endsWith(' ' + fn);
      }).map((e) => e.employee_code);
      hit = suffix;
    }
    if (hit && hit.length === 1) {
      await query(`UPDATE employees SET lark_uid = $1 WHERE employee_code = $2`, [uid, hit[0]]);
      updated += 1;
    } else if (hit && hit.length > 1) {
      ambiguous.push(name);
    } else {
      unmatched.push(name);
    }
  }
  return { updated, unmatched, ambiguous, total: ws.rowCount - hRow };
}

// Ghi một dòng lịch sử biến động nhân sự. Bảng salary_changes thuộc payroll-service
// -> ghi qua HTTP nội bộ. Bọc try/catch: lỗi ghi biến động (phụ) KHÔNG chặn luồng
// tạo/sửa hồ sơ nhân sự (chính).
async function logChange(emp, changeType, note) {
  try {
    const now = new Date();
    const month = `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    await http.post('payroll', '/internal/salary-changes', {
      month,
      employee_code: emp.employee_code,
      full_name: emp.full_name,
      position: emp.position,
      department: emp.department,
      change_type: changeType,
      note,
      effective_date: now.toISOString().slice(0, 10),
    });
  } catch (e) {
    console.error('logChange -> payroll /internal/salary-changes lỗi:', e.message);
  }
}

const EMP_TYPE_VN = { staff: 'Nhân viên chính thức', ctv: 'Cộng tác viên', intern: 'Thực tập sinh' };
const d10 = (v) => (v ? String(v).slice(0, 10) : '');

// So sánh hồ sơ cũ/mới -> các biến động cần ghi (ghi lại MỌI thay đổi nhân sự quan trọng)
function diffChanges(oldE, newE) {
  const out = [];
  const changed = (f) =>
    newE[f] !== undefined && (oldE[f] || '') !== (newE[f] || '');
  const changedDate = (f) =>
    newE[f] !== undefined && d10(oldE[f]) !== d10(newE[f]);

  if (changed('company')) {
    out.push(['Chuyển công ty', `${oldE.company || '—'} → ${newE.company || '—'}`]);
  }
  if (changed('position')) {
    out.push(['Điều chỉnh chức danh', `${oldE.position || '—'} → ${newE.position || '—'}`]);
  }
  if (changed('department')) {
    out.push(['Chuyển phòng ban', `${oldE.department || '—'} → ${newE.department || '—'}`]);
  }
  if (changed('contract_type')) {
    const label = String(newE.contract_type).toLowerCase().includes('chính thức')
      ? 'Vào chính thức' : 'Đổi loại hợp đồng';
    out.push([label, `${oldE.contract_type || '—'} → ${newE.contract_type}`]);
  }
  if (changed('status')) {
    out.push(newE.status === 'inactive'
      ? ['Nghỉ việc', null]
      : ['Quay lại làm việc', null]);
  }
  if (changed('employee_type')) {
    out.push(['Đổi loại nhân sự', `${EMP_TYPE_VN[oldE.employee_type] || oldE.employee_type || '—'} → ${EMP_TYPE_VN[newE.employee_type] || newE.employee_type}`]);
  }
  if (changed('salary_grade')) {
    out.push(['Đổi ngạch lương', `${oldE.salary_grade || '—'} → ${newE.salary_grade || '—'}`]);
  }
  if (changed('salary_form')) {
    out.push(['Đổi hình thức lương', `${oldE.salary_form || '—'} → ${newE.salary_form || '—'}`]);
  }
  if (String(oldE.num_dependents ?? '') !== String(newE.num_dependents ?? '') && newE.num_dependents !== undefined) {
    out.push(['Thay đổi người phụ thuộc', `${oldE.num_dependents ?? 0} → ${newE.num_dependents ?? 0} người`]);
  }
  if (changedDate('join_date')) {
    out.push(['Điều chỉnh ngày vào làm', `${d10(oldE.join_date) || '—'} → ${d10(newE.join_date) || '—'}`]);
  }
  if (changedDate('probation_end_date')) {
    out.push(['Điều chỉnh ngày kết thúc thử việc', `${d10(oldE.probation_end_date) || '—'} → ${d10(newE.probation_end_date) || '—'}`]);
  }
  return out;
}

async function list({ search, company, department, status, type, missing, page = 1, limit = 20 }) {
  const where = [];
  const params = [];
  const add = (val) => {
    params.push(val);
    return `$${params.length}`;
  };

  if (search) {
    const p = add(`%${search}%`);
    where.push(`(full_name ILIKE ${p} OR employee_code ILIKE ${p})`);
  }
  if (company) where.push(`company = ${add(company)}`);
  if (department) where.push(`department = ${add(department)}`);
  if (status) where.push(`status = ${add(status)}`);
  if (type === 'contractor') where.push(`employee_type IN ('ctv','intern')`);
  else if (type) where.push(`employee_type = ${add(type)}`);
  // Lọc thiếu thông tin tích hợp
  if (missing === 'enroll') where.push(`enroll_id IS NULL`);
  else if (missing === 'lark') where.push(`lark_user_id IS NULL`);
  else if (missing === 'any') where.push(`(enroll_id IS NULL OR lark_user_id IS NULL)`);

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const offset = (Number(page) - 1) * Number(limit);
  params.push(Number(limit), offset);

  const { rows } = await query(
    `SELECT *, count(*) OVER() AS _total FROM employees ${whereSql}
     ORDER BY employee_code LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  const total = rows[0] ? Number(rows[0]._total) : 0;
  return {
    data: rows.map(({ _total, ...r }) => r),
    total,
    page: Number(page),
    limit: Number(limit),
  };
}

async function getByCode(code) {
  const emp = await query('SELECT * FROM employees WHERE employee_code = $1', [code]);
  if (!emp.rows.length) return null;

  // Hợp đồng lao động thuộc sở hữu của employee-service
  const contracts = await query(
    `SELECT * FROM employee_contracts WHERE employee_code = $1
     ORDER BY start_date DESC NULLS LAST, sign_date DESC NULLS LAST`, [code]);

  // Cơ cấu lương (salary_records) thuộc payroll-service -> lấy qua HTTP nội bộ.
  // Bọc try/catch: payroll lỗi/không có thì vẫn trả hồ sơ NV (degrade -> []).
  let salaries = [];
  try {
    salaries = (await http.get('payroll', '/internal/salary-records', { query: { employee_code: code } })) || [];
  } catch (e) {
    console.error('getByCode -> payroll /internal/salary-records lỗi:', e.message);
    salaries = [];
  }

  // Các khối còn lại (contractor_salaries, arrears_details, ebitda_bonuses,
  // salary_changes, kpi_details thuộc payroll; attendance_records/summary thuộc
  // attendance) HIỆN CHƯA có endpoint /internal đọc -> giữ [] cho FE. KHÔNG truy vấn chéo DB.
  return {
    ...emp.rows[0],
    salaries,
    attendance: [],
    attendance_summary: [],
    contractor_salaries: [],
    arrears: [],
    ebitda: [],
    salary_changes: [],
    kpi_details: [],
    contracts: contracts.rows,
  };
}

// Danh sách hợp đồng của 1 nhân viên (nhiều HĐ: thử việc, HĐ lần 1, lần 2…)
async function listContracts(code) {
  const { rows } = await query(
    `SELECT * FROM employee_contracts WHERE employee_code = $1
     ORDER BY start_date DESC NULLS LAST, sign_date DESC NULLS LAST`, [code]);
  return rows;
}

// Lưu toàn bộ hợp đồng của 1 nhân viên (thay thế danh sách cũ — giống cơ cấu lương linh hoạt)
async function saveContracts(code, list) {
  const items = (Array.isArray(list) ? list : []).filter(
    (c) => c && (c.contract_type || c.contract_number || c.emp_code || c.sign_date || c.start_date || c.end_date)
  );
  const key = (c) => `${(c.contract_type || '').trim()}|${(c.contract_number || '').trim()}|${d10(c.start_date)}`;
  const prev = await query('SELECT * FROM employee_contracts WHERE employee_code = $1', [code]);
  const oldKeys = new Set(prev.rows.map(key));

  await query(`ALTER TABLE employee_contracts ADD COLUMN IF NOT EXISTS company text`);
  await query('DELETE FROM employee_contracts WHERE employee_code = $1', [code]);
  for (const c of items) {
    await query(
      `INSERT INTO employee_contracts
         (employee_code, emp_code, company, contract_type, contract_number, sign_date, start_date, end_date, note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [code, c.emp_code || null, c.company || null, c.contract_type || null, c.contract_number || null,
        c.sign_date || null, c.start_date || null, c.end_date || null, c.note || null]
    );
  }

  // Công ty + mã "hiện hành" bám theo HĐ MỚI NHẤT (ngày bắt đầu muộn nhất).
  const latest = [...items]
    .filter((c) => c.start_date)
    .sort((a, b) => d10(b.start_date).localeCompare(d10(a.start_date)))[0] || items[0];
  if (latest && latest.company) {
    await query('UPDATE employees SET company = $2 WHERE employee_code = $1', [code, latest.company]);
  }

  // Ghi biến động cho HĐ mới ký (có trong danh sách mới mà chưa có trước đó)
  const fresh = items.filter((c) => !oldKeys.has(key(c)));
  if (fresh.length) {
    const emp = (await query('SELECT * FROM employees WHERE employee_code = $1', [code])).rows[0];
    if (emp) {
      for (const c of fresh) {
        const parts = [c.contract_type || 'Hợp đồng'];
        if (c.contract_number) parts.push(`số ${c.contract_number}`);
        if (c.start_date) parts.push(`từ ${d10(c.start_date)}`);
        if (c.end_date) parts.push(`đến ${d10(c.end_date)}`);
        await logChange(emp, 'Ký hợp đồng', parts.join(' · '));
      }
    }
  }

  // Mã NV (PK) đi theo HĐ MỚI NHẤT: nếu mã trên HĐ mới nhất khác mã hiện tại và
  // chưa bị ai dùng -> đổi HẲN mã trên toàn hệ thống.
  let finalCode = code;
  const newCode = latest && latest.emp_code ? String(latest.emp_code).trim() : '';
  if (newCode && newCode.toUpperCase() !== String(code).toUpperCase()) {
    const r = await renameEmployeeCode(code, newCode);
    if (r.ok) finalCode = newCode;
  }
  return { saved: items.length, employee_code: finalCode };
}

// Bảng con có cột employee_code (trừ bảng cha + bảng backup) — lấy ĐỘNG để không sót.
async function childTablesWithEmployeeCode(client) {
  const { rows } = await client.query(
    `SELECT table_name FROM information_schema.columns
     WHERE table_schema='public' AND column_name='employee_code'
       AND table_name NOT IN ('employees','employees_dept_backup')`);
  return rows.map((r) => r.table_name);
}

// Đổi HẲN mã nhân viên (PK logic) trên TOÀN hệ thống. PK thật là cột id (UUID),
// employee_code là UNIQUE có FK ON UPDATE NO ACTION -> trong 1 transaction: copy
// bản ghi cha (bỏ id để sinh id mới) -> trỏ lại mọi bảng con -> xoá cha cũ.
// Lưu ý: chỉ trỏ lại các bảng con TRONG db_employee (employee_contracts, employee_files…).
// TODO cross-service: mã NV còn xuất hiện ở DB của attendance/leave/payroll — khi đổi
// mã cần phát sự kiện / gọi /internal để các service đó cập nhật theo.
async function renameEmployeeCode(oldCode, newCode) {
  if (!oldCode || !newCode || String(oldCode).toUpperCase() === String(newCode).toUpperCase()) {
    return { ok: false, reason: 'mã không hợp lệ' };
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const dup = await client.query('SELECT 1 FROM employees WHERE upper(employee_code)=upper($1)', [newCode]);
    if (dup.rowCount) { await client.query('ROLLBACK'); return { ok: false, reason: `mã ${newCode} đã tồn tại (cần gộp)` }; }
    const row = (await client.query('SELECT * FROM employees WHERE employee_code=$1', [oldCode])).rows[0];
    if (!row) { await client.query('ROLLBACK'); return { ok: false, reason: `không thấy NV ${oldCode}` }; }
    row.employee_code = newCode;
    delete row.id;
    const cols = Object.keys(row);
    const ph = cols.map((_, i) => `$${i + 1}`).join(', ');
    await client.query(
      `INSERT INTO employees (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${ph})`,
      cols.map((c) => row[c]));
    const tables = await childTablesWithEmployeeCode(client);
    for (const t of tables) {
      await client.query(`UPDATE ${t} SET employee_code=$1 WHERE employee_code=$2`, [newCode, oldCode]);
    }
    await client.query('DELETE FROM employees WHERE employee_code=$1', [oldCode]);
    await client.query('COMMIT');
    return { ok: true, from: oldCode, to: newCode, tables: tables.length };
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    return { ok: false, reason: e.message };
  } finally {
    client.release();
  }
}

const EMPLOYEE_COLUMNS = [
  'employee_code', 'full_name', 'position', 'department', 'company',
  'join_date', 'probation_end_date', 'contract_start_date', 'contract_type',
  'contract_number', 'employee_type', 'salary_grade', 'salary_form',
  'num_dependents', 'email', 'phone', 'status', 'enroll_id', 'lark_user_id', 'lark_uid',
  'id_number', 'id_issue_date', 'id_issue_place', 'resignation_date',
  'auto_attendance', 'probation_rate', 'kpi_probation_rate',
  'bank_account', 'bank_name', 'bank_holder', 'direct_manager',
  'birth_date', 'gender', 'permanent_address', // cho HĐLĐ
  'si_participant', 'union_member', 'kpi_group', // tính lương (bị mất khi đồng bộ code server 185781e)
  'si_from_month', 'union_from_month', // tháng bắt đầu trừ BHXH / đoàn phí (YYYY-MM, trống = mọi tháng)
];

function pick(payload) {
  const cols = [];
  const vals = [];
  for (const c of EMPLOYEE_COLUMNS) {
    if (payload[c] !== undefined) {
      cols.push(c);
      vals.push(payload[c]);
    }
  }
  return { cols, vals };
}

// BHXH từ tháng: tháng lên chính thức (ngày sau ngày hết thử việc); tháng đó có >= 14 công thử việc
// (T2–T6 = 1, T7 = 0,5) thì từ tháng sau. Giống hàm cùng tên ở FE (EmployeeForm).
function siStartMonth(probEnd) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(probEnd || ''))) return '';
  const end = new Date(`${String(probEnd).slice(0, 10)}T00:00:00Z`);
  const off = new Date(end); off.setUTCDate(off.getUTCDate() + 1); // ngày lên chính thức
  let tv = 0; // công thử việc trong tháng lên chính thức
  for (const d = new Date(Date.UTC(off.getUTCFullYear(), off.getUTCMonth(), 1)); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const w = d.getUTCDay(); if (w) tv += w === 6 ? 0.5 : 1;
  }
  if (tv >= 14) off.setUTCMonth(off.getUTCMonth() + 1, 1);
  return off.toISOString().slice(0, 7);
}

// Mặc định: công đoàn từ tháng vào làm; BHXH theo siStartMonth. CTV/TTS không tham gia cả hai.
function defaultFromMonths(p) {
  const out = { ...p };
  const d10 = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : null);
  if (!out.union_from_month && d10(out.join_date)) out.union_from_month = d10(out.join_date).slice(0, 7);
  if (!out.si_from_month && d10(out.probation_end_date)) out.si_from_month = siStartMonth(out.probation_end_date);
  if (out.employee_type === 'ctv' || out.employee_type === 'intern') { out.si_participant = false; out.union_member = false; }
  return out;
}

async function create(payload) {
  const { cols, vals } = pick(defaultFromMonths(payload));
  if (!cols.includes('employee_code') || !cols.includes('full_name')) {
    const err = new Error('Thiếu mã nhân viên hoặc họ tên');
    err.status = 400;
    throw err;
  }
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
  try {
    const { rows } = await query(
      `INSERT INTO employees (${cols.join(', ')}) VALUES (${placeholders}) RETURNING *`,
      vals
    );
    await logChange(rows[0], 'CBNV mới', `Tạo hồ sơ trên hệ thống`);
    return rows[0];
  } catch (e) {
    if (e.code === '23505') {
      const err = new Error('Mã nhân viên đã tồn tại');
      err.status = 400;
      throw err;
    }
    throw e;
  }
}

async function update(code, payload) {
  // KHÔNG đổi mã NV (PK) qua update — đổi mã phải đi qua renameEmployeeCode để cập
  // nhật mọi bảng con (FK ON UPDATE NO ACTION). Bỏ employee_code khỏi SET.
  const picked = pick(payload);
  const cols = [], vals = [];
  picked.cols.forEach((c, i) => { if (c !== 'employee_code') { cols.push(c); vals.push(picked.vals[i]); } });
  if (!cols.length) return getByCode(code);

  const before = await query('SELECT * FROM employees WHERE employee_code = $1', [code]);
  const sets = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
  const { rows } = await query(
    `UPDATE employees SET ${sets} WHERE employee_code = $${cols.length + 1} RETURNING *`,
    [...vals, code]
  );
  const updated = rows[0] || null;

  // Vừa tích "Miễn chấm công" -> lấp đủ công ngay (tháng này + tháng trước).
  // TODO cross-service: fillExemptRecent thuộc attendance-service (bảng attendance_records).
  // Bỏ ở đây (không truy vấn chéo DB) — lần đồng bộ máy chấm công kế tiếp của
  // attendance-service sẽ tự lấp công cho người được miễn.
  // if (updated?.auto_attendance && !before.rows[0]?.auto_attendance) { ... }

  // Tự ghi lịch sử biến động (chuyển công ty, đổi chức danh, nghỉ việc...)
  if (updated && before.rows[0]) {
    for (const [type, note] of diffChanges(before.rows[0], payload)) {
      await logChange(updated, type, note);
    }
  }
  return updated;
}

async function remove(code) {
  await query('DELETE FROM employees WHERE employee_code = $1', [code]);
}

async function meta() {
  const { rows } = await query(
    `SELECT
       array_remove(array_agg(DISTINCT company), NULL) AS companies,
       array_remove(array_agg(DISTINCT department), NULL) AS departments
     FROM employees`
  );
  return {
    companies: (rows[0].companies || []).sort(),
    departments: (rows[0].departments || []).sort(),
  };
}

module.exports = {
  siStartMonth, list, getByCode, create, update, remove, meta, listContracts, saveContracts, importLarkUid, renameEmployeeCode, suggestCode };
