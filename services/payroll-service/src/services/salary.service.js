const { query } = require('../lib/db');
const http = require('../lib/http');

// Hồ sơ NV (full_name/position/department/avatar/status/resignation/join_date) thuộc
// employee-service — lấy qua http rồi ghép/lọc trong JS, giữ nguyên kết quả như JOIN cũ.
async function employeeMap() {
  const emps = await http.get('employee', '/internal/employees');
  return Object.fromEntries((emps || []).map((e) => [e.employee_code, e]));
}

async function list({ month, company, search }) {
  const where = ["s.source IS DISTINCT FROM 'baseline'"]; // cơ cấu lương không phải phiếu lương
  const params = [];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  if (month) where.push(`s.month = ${add(month)}`);
  if (company) where.push(`s.company = ${add(company)}`);
  const whereSql = `WHERE ${where.join(' AND ')}`;

  const { rows } = await query(
    `SELECT s.* FROM salary_records s ${whereSql} ORDER BY s.employee_code`,
    params
  );
  const empMap = await employeeMap();
  const kw = search ? String(search).toLowerCase() : null;
  const out = [];
  for (const s of rows) {
    const e = empMap[s.employee_code];
    if (!e) continue; // JOIN employees: bỏ phiếu không khớp hồ sơ NV
    // tìm kiếm: full_name HOẶC employee_code (ILIKE)
    if (kw && !((e.full_name || '').toLowerCase().includes(kw) || (s.employee_code || '').toLowerCase().includes(kw))) continue;
    // ẩn người đã nghỉ khỏi bảng lương, trừ tháng họ còn làm (tháng nghỉ trở về trước)
    const resMonth = e.resignation_date ? String(e.resignation_date).slice(0, 7) : null;
    if (!(e.status === 'active' || !e.resignation_date || (resMonth && resMonth >= s.month))) continue;
    out.push({ ...s, full_name: e.full_name, position: e.position, department: e.department, avatar_url: e.avatar_url });
  }
  return out;
}

async function months() {
  const { rows } = await query(
    "SELECT DISTINCT month FROM salary_records WHERE source IS DISTINCT FROM 'baseline' ORDER BY month DESC"
  );
  return rows.map((r) => r.month);
}

const BASELINE_COLUMNS = [
  'agreed_salary', 'base_salary', 'insurance_salary',
  'allowance_phone', 'allowance_fuel', 'allowance_attendance',
  'allowance_responsibility', 'allowance_meal_per_day',
  'kpi_salary_target', 'standard_workdays',
];

// Cơ cấu lương chuẩn (bản ghi nền để engine tính các tháng sau)
/**
 * Cơ cấu lương (source = 'baseline') là của NHÂN VIÊN, không theo công ty (company = '' — không đụng
 * phiếu lương Excel / bảng lương đã chốt cùng tháng). Kỳ lương dùng bản cơ cấu mới nhất ≤ kỳ.
 *
 * mode 'current' (mặc định): sửa cơ cấu hiện hành. Chưa có điều chỉnh lương nào → cơ cấu gốc áp dụng
 *   từ THÁNG VÀO CÔNG TY (thử việc / chính thức tự tách theo ngày kết thúc thử việc khi tính lương).
 *   Đã có điều chỉnh → ghi đè bản điều chỉnh mới nhất.
 * mode 'adjust': điều chỉnh (tăng/giảm) lương áp dụng từ `month`; các kỳ trước giữ cơ cấu cũ.
 */
async function structureMonth(employee_code) {
  // join_date ở employee-service; lịch sử cơ cấu lương ở local.
  const [monthsRes, firstRes] = await Promise.all([
    query(`SELECT array_agg(month ORDER BY month) AS months FROM salary_records
           WHERE employee_code = $1 AND source = 'baseline'`, [employee_code]),
    query('SELECT min(month) AS first_month FROM salary_records WHERE employee_code = $1', [employee_code]),
  ]);
  let joinMonth = null;
  try {
    const e = await http.get('employee', '/internal/employees/' + encodeURIComponent(employee_code));
    joinMonth = e?.join_date ? String(e.join_date).slice(0, 7) : null;
  } catch (err) {
    if (!(err.status === 404 || err.business)) throw err; // chưa có hồ sơ NV -> bỏ qua
  }
  const months = monthsRes.rows[0]?.months || [];
  if (months.length > 1) return months[months.length - 1];
  const now = new Date();
  return joinMonth || months[0] || firstRes.rows[0]?.first_month
    || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

async function saveBaseline(payload) {
  const { employee_code } = payload;
  const adjust = payload.mode === 'adjust';
  if (!employee_code || (adjust && !/^\d{4}-\d{2}$/.test(payload.month || ''))) {
    const err = new Error('Thiếu employee_code hoặc tháng áp dụng điều chỉnh lương');
    err.status = 400;
    throw err;
  }
  const month = adjust ? payload.month : await structureMonth(employee_code);

  // Lịch sử tăng/giảm lương (chỉ khi điều chỉnh): so với cơ cấu đang áp dụng trước tháng đó
  if (adjust) {
    const prev = await query(
      `SELECT base_salary, agreed_salary FROM salary_records
       WHERE employee_code = $1 AND month < $2
       ORDER BY (source = 'baseline') DESC, month DESC LIMIT 1`,
      [employee_code, month]
    );
    const old = prev.rows[0];
    const fmt = (v) => (v == null ? '—' : Number(v).toLocaleString('vi-VN'));
    if (old) {
      const notes = [];
      if (payload.base_salary != null && Number(old.base_salary) !== Number(payload.base_salary)) {
        notes.push(`Lương cơ bản: ${fmt(old.base_salary)} → ${fmt(payload.base_salary)}`);
      }
      if (payload.agreed_salary != null && Number(old.agreed_salary) !== Number(payload.agreed_salary)) {
        notes.push(`Thu nhập thỏa thuận: ${fmt(old.agreed_salary)} → ${fmt(payload.agreed_salary)}`);
      }
      if (notes.length) {
        // Thông tin NV (full_name/position/department) lấy từ employee-service
        let emp = null;
        try {
          emp = await http.get('employee', '/internal/employees/' + encodeURIComponent(employee_code));
        } catch (err) {
          if (!(err.status === 404 || err.business)) throw err;
        }
        if (emp) {
          const now = new Date();
          await query(
            `INSERT INTO salary_changes
               (month, employee_code, full_name, position, department, change_type, note, effective_date)
             VALUES ($1, $2, $3, $4, $5, 'Điều chỉnh lương', $6, $7)`,
            [`${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`,
              emp.employee_code, emp.full_name, emp.position,
              emp.department, `${notes.join(' · ')} (áp dụng từ ${month})`,
              `${month}-01`]
          );
        }
      }
    }
  } else {
    // Chỉ có cơ cấu gốc: dời theo tháng vào công ty (bỏ bản gốc cũ ở tháng khác)
    await query(
      `DELETE FROM salary_records WHERE employee_code = $1 AND source = 'baseline' AND month <> $2
         AND (SELECT count(*) FROM salary_records WHERE employee_code = $1 AND source = 'baseline') = 1`,
      [employee_code, month]);
  }
  // Mỗi tháng 1 bản cơ cấu (bản cũ có thể còn ghi theo công ty)
  await query(
    `DELETE FROM salary_records WHERE employee_code = $1 AND month = $2 AND source = 'baseline' AND company <> ''`,
    [employee_code, month]);
  const cols = ['employee_code', 'month', 'company', 'source', ...BASELINE_COLUMNS];
  const vals = [employee_code, month, '', 'baseline', ...BASELINE_COLUMNS.map((c) => payload[c] ?? null)];
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
  const updates = ['source', ...BASELINE_COLUMNS].map((c) => `${c} = EXCLUDED.${c}`).join(', ');
  const { rows } = await query(
    `INSERT INTO salary_records (${cols.join(', ')}) VALUES (${placeholders})
     ON CONFLICT (employee_code, month, company) DO UPDATE SET ${updates}
     RETURNING *`,
    vals
  );
  return rows[0];
}

module.exports = { list, months, saveBaseline };
