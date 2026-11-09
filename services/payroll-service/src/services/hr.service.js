const { query } = require('../lib/db');
const http = require('../lib/http');

// avatar_url / thông tin NV thuộc employee-service — lấy qua http rồi ghép (thay cho LEFT JOIN employees).
async function employeeMap() {
  const emps = await http.get('employee', '/internal/employees');
  return Object.fromEntries((emps || []).map((e) => [e.employee_code, e]));
}

// Lịch sử biến động lương/nhân sự
async function changes({ search, limit = 500 }) {
  const params = [];
  let whereSql = '';
  if (search) {
    params.push(`%${search}%`);
    whereSql = 'WHERE full_name ILIKE $1 OR employee_code ILIKE $1';
  }
  params.push(Number(limit));
  const { rows } = await query(
    `SELECT * FROM salary_changes ${whereSql}
     ORDER BY effective_date DESC NULLS LAST LIMIT $${params.length}`,
    params
  );
  return rows;
}

async function arrears({ month }) {
  const params = [];
  let whereSql = '';
  if (month) {
    params.push(month);
    whereSql = 'WHERE a.month = $1';
  }
  const { rows } = await query(
    `SELECT a.* FROM arrears_details a ${whereSql} ORDER BY a.employee_code`,
    params
  );
  const empMap = await employeeMap();
  return rows.map((a) => ({ ...a, avatar_url: empMap[a.employee_code]?.avatar_url ?? null }));
}

async function ebitda({ month }) {
  const params = [];
  let whereSql = '';
  if (month) {
    params.push(month);
    whereSql = 'WHERE b.month = $1';
  }
  const { rows } = await query(
    `SELECT b.* FROM ebitda_bonuses b ${whereSql} ORDER BY b.final_bonus DESC`,
    params
  );
  const empMap = await employeeMap();
  return rows.map((b) => ({ ...b, avatar_url: empMap[b.employee_code]?.avatar_url ?? null }));
}

async function grades() {
  const { rows } = await query('SELECT * FROM salary_grades ORDER BY grade DESC');
  return rows;
}

async function kpiDetails({ month, sheet }) {
  const where = [];
  const params = [];
  if (month) { params.push(month); where.push(`month = $${params.length}`); }
  if (sheet) { params.push(sheet); where.push(`sheet = $${params.length}`); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows } = await query(
    `SELECT * FROM kpi_details ${whereSql} ORDER BY employee_code`,
    params
  );
  return rows;
}

async function contractorSalaries({ month }) {
  const m = month || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  // Hiện: (1) mọi bản ghi lương CTV đã có của tháng, VÀ (2) mọi CTV/TTS đang làm
  // dù tháng này chưa sinh lương (để trang không trống). Mức lương lấy bản ghi tháng
  // này, nếu chưa có thì carry mức GẦN NHẤT của người đó.
  // Driving table là employees (employee-service) LEFT JOIN contractor_salaries (local) — tái tạo trong JS.
  const [emps, cur, latest] = await Promise.all([
    http.get('employee', '/internal/employees'),
    query('SELECT * FROM contractor_salaries WHERE month = $1', [m]),
    query(`SELECT DISTINCT ON (employee_code) employee_code, salary_monthly, salary_hourly
           FROM contractor_salaries ORDER BY employee_code, month DESC`),
  ]);
  const cMap = Object.fromEntries(cur.rows.map((r) => [r.employee_code, r]));
  const lrMap = Object.fromEntries(latest.rows.map((r) => [r.employee_code, r]));
  const out = [];
  for (const e of (emps || [])) {
    const c = cMap[e.employee_code] || null;
    const lr = lrMap[e.employee_code] || {};
    const resMonth = e.resignation_date ? String(e.resignation_date).slice(0, 7) : null;
    const keep = (c && c.id != null)
      || (['ctv', 'intern'].includes(e.employee_type)
          && (e.status === 'active' || (resMonth && resMonth >= m)));
    if (!keep) continue;
    out.push({
      employee_code: e.employee_code,
      full_name: e.full_name,
      position: e.position,
      department: e.department,
      employee_type: e.employee_type,
      company: e.company,
      avatar_url: e.avatar_url,
      emp_status: e.status,
      month: m,
      id: c ? c.id : null,
      // COALESCE(c.salary_*, lr.salary_*)
      salary_monthly: (c && c.salary_monthly != null) ? c.salary_monthly : (lr.salary_monthly ?? null),
      salary_hourly: (c && c.salary_hourly != null) ? c.salary_hourly : (lr.salary_hourly ?? null),
      standard_days: c ? c.standard_days : null,
      work_days: c ? c.work_days : null,
      work_hours: c ? c.work_hours : null,
      total_income: c ? c.total_income : null,
      other_plus: c ? c.other_plus : null,
      advance_paid: c ? c.advance_paid : null,
      pre_tax_income: c ? c.pre_tax_income : null,
      personal_income_tax: c ? c.personal_income_tax : null,
      net_received: c ? c.net_received : null,
      company_cost: c ? c.company_cost : null,
      note: c ? c.note : null,
    });
  }
  out.sort((a, b) => a.employee_code.localeCompare(b.employee_code));
  return out;
}

module.exports = { changes, arrears, ebitda, grades, kpiDetails, contractorSalaries };
