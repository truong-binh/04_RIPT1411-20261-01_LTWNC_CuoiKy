const { query } = require('../lib/db');

/**
 * Cấu hình tính lương (theo tài liệu yêu cầu phần mềm tính lương):
 * - Chính sách lương theo ngày hiệu lực (payroll_policies) — không sửa bản cũ, thêm bản mới.
 * - Kỳ lương (payroll_periods): công chuẩn từng tháng.
 * - Danh mục phòng ban (departments) do employee-service quản lý — không truy vấn ở đây.
 */

// Dùng khi chưa có bản chính sách nào trong DB. Các điểm chờ xác nhận ở mục 10 tài liệu đã chốt 2026-10-30
// (trừ KPI BO vượt 100% — câu 1).
const DEFAULT_PARAMS = {
  si_employee_rate: 0.105,
  si_company_rate: 0.215,
  union_employee_rate: 0.005,
  union_company_rate: 0.02,
  self_deduction: 15500000,
  dependent_deduction: 6200000,
  tax_brackets: [[10000000, 0.05], [30000000, 0.1], [60000000, 0.2], [100000000, 0.3], [null, 0.35]],
  probation_tax_rate: 0.1,
  probation_tax_threshold: 0, // khấu trừ 10% mọi mức thu nhập (đã chốt 2026-10-30)
  lunch_per_day: 30000,
  default_probation_rate: 0.85,
  probation_lunch: true,
  probation_rate_on_lunch: false, // ăn trưa = đơn giá × công tính phụ cấp, KHÔNG nhân % thử việc (chốt 2026-11-09, thay 30/10)
  probation_rate_on_allowance: true, // phụ cấp ngày thử việc × tỷ lệ thử việc (đã chốt 2026-10-30)
  kpi_bo_bands: [[90, 1], [80, 0.9], [70, 0.8], [60, 0.7], [50, 0.6], [0, 0]],
  kpi_bo_bands_by_dept: {}, // { 'Tên phòng': bậc riêng } — phòng không có thì dùng kpi_bo_bands
};

const KPI_GROUPS = ['BO', 'SALES', 'IMPORT'];

function lastDayOfMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
}

function badRequest(msg) {
  const err = new Error(msg);
  err.status = 400;
  return err;
}

// Bản chính sách áp dụng cho kỳ `month`: effective_from lớn nhất ≤ ngày cuối tháng
async function getPolicyFor(month) {
  const { rows } = await query(
    `SELECT * FROM payroll_policies WHERE effective_from <= $1
     ORDER BY effective_from DESC LIMIT 1`,
    [lastDayOfMonth(month)]
  );
  const p = rows[0];
  return { id: p?.id || null, effective_from: p?.effective_from || null, params: { ...DEFAULT_PARAMS, ...(p?.params || {}) } };
}

async function listPolicies() {
  const { rows } = await query('SELECT * FROM payroll_policies ORDER BY effective_from DESC');
  return { defaults: DEFAULT_PARAMS, items: rows };
}

// Bậc KPI BO [[điểm từ, tỷ lệ]]: kiểm tra rồi sắp giảm dần theo điểm (kpiBandRate lấy bậc đầu tiên đạt)
function cleanBands(v) {
  const out = Array.isArray(v) ? v.map((b) => [Number(b?.[0]), Number(b?.[1])]) : [];
  if (!out.length || out.some(([m, r]) => !Number.isFinite(m) || !Number.isFinite(r) || m < 0 || m > 100 || r < 0))
    throw badRequest('Bậc KPI BO: điểm từ 0–100, tỷ lệ thưởng ≥ 0');
  if (new Set(out.map(([m]) => m)).size !== out.length) throw badRequest('Bậc KPI BO: trùng mức điểm');
  return out.sort((a, b) => b[0] - a[0]);
}

async function createPolicy({ effective_from, params, note }, user) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effective_from || '')) throw badRequest('Thiếu ngày hiệu lực (YYYY-MM-DD)');
  // chỉ nhận khoá đã biết, giữ kiểu dữ liệu của mặc định
  const clean = {};
  for (const [k, def] of Object.entries(DEFAULT_PARAMS)) {
    const v = params?.[k];
    if (v === undefined || v === null || v === '') continue;
    if (typeof def === 'boolean') clean[k] = v === true || v === 'true';
    else if (typeof def === 'number') {
      if (!Number.isFinite(Number(v)) || Number(v) < 0) throw badRequest(`Giá trị không hợp lệ: ${k}`);
      clean[k] = Number(v);
    } else if (k === 'kpi_bo_bands') clean[k] = cleanBands(v);
    else if (k === 'kpi_bo_bands_by_dept') {
      clean[k] = Object.fromEntries(Object.entries(v || {}).filter(([d, b]) => d.trim() && b?.length)
        .map(([d, b]) => [d.trim(), cleanBands(b)]));
    }
    else if (Array.isArray(v)) clean[k] = v;
  }
  try {
    const { rows } = await query(
      `INSERT INTO payroll_policies (effective_from, params, note, created_by)
       VALUES ($1, $2::jsonb, $3, $4) RETURNING *`,
      [effective_from, JSON.stringify({ ...DEFAULT_PARAMS, ...clean }), note || null, user?.email || null]
    );
    return rows[0];
  } catch (e) {
    if (e.code === '23505') throw badRequest(`Đã có chính sách hiệu lực từ ${effective_from}`);
    throw e;
  }
}

async function getPeriod(month) {
  const { rows } = await query('SELECT * FROM payroll_periods WHERE month = $1', [month]);
  return rows[0] || { month, standard_workdays: null, status: 'draft' };
}

async function getPeriodWithLogs(month) {
  const [period, logs] = await Promise.all([
    getPeriod(month),
    query('SELECT * FROM payroll_period_logs WHERE month = $1 ORDER BY created_at DESC', [month]),
  ]);
  return { ...period, logs: logs.rows };
}

async function log(month, action, user, note) {
  await query('INSERT INTO payroll_period_logs (month, action, actor, note) VALUES ($1, $2, $3, $4)',
    [month, action, user?.email || null, note || null]);
}

// Kỳ đã gửi duyệt / đã khóa thì không sửa đầu vào, không tính lại (mục 8: phê duyệt và khóa kỳ lương)
const STATUS_VN = { draft: 'Nháp', submitted: 'Đã gửi kiểm tra', reviewed: 'Đã kiểm tra', approved: 'Đã duyệt & khóa' };
async function assertEditable(month) {
  const p = await getPeriod(month);
  if (p.status && p.status !== 'draft') {
    const err = new Error(`Kỳ lương ${month} đang ở trạng thái "${STATUS_VN[p.status]}" — không thể sửa. Trả lại / mở khóa kỳ trước.`);
    err.status = 409;
    throw err;
  }
}

// Vai trò: preparer (người lập), reviewer (người kiểm tra), approver (người duyệt); admin làm được mọi bước
const TRANSITIONS = {
  submit: { from: ['draft'], to: 'submitted', roles: ['preparer'] },
  review: { from: ['submitted'], to: 'reviewed', roles: ['reviewer'] },
  approve: { from: ['reviewed'], to: 'approved', roles: ['approver'] },
  reject: { from: ['submitted', 'reviewed'], to: 'draft', roles: ['reviewer', 'approver'], needNote: true },
  unlock: { from: ['approved'], to: 'draft', roles: [], needNote: true },
};

async function transition(month, action, user, note) {
  const t = TRANSITIONS[action];
  if (!t) throw badRequest('Thao tác không hợp lệ');
  if (user?.role !== 'admin' && !t.roles.includes(user?.role)) {
    const err = new Error('Tài khoản không có quyền thực hiện bước này');
    err.status = 403;
    throw err;
  }
  const p = await getPeriod(month);
  const status = p.status || 'draft';
  if (!t.from.includes(status)) throw badRequest(`Kỳ đang "${STATUS_VN[status]}" — không thể thực hiện`);
  if (t.needNote && !(note || '').trim()) throw badRequest('Phải ghi lý do');
  if (action === 'reject' && status === 'reviewed' && user?.role === 'reviewer') {
    throw badRequest('Kỳ đã kiểm tra — chỉ người duyệt mới trả lại được');
  }
  if (action === 'submit') {
    const n = await query("SELECT count(*)::int n FROM salary_records WHERE month = $1 AND source = 'computed'", [month]);
    if (!n.rows[0].n) throw badRequest('Chưa chốt bảng lương tháng này — bấm "Chốt bảng lương tháng" trước khi gửi');
  }
  const stamp = { submit: 'submitted', review: 'reviewed', approve: 'approved' }[action];
  const who = user?.email || null;
  await query(
    `INSERT INTO payroll_periods (month, status, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (month) DO UPDATE SET status = $2, updated_at = now()`,
    [month, t.to]);
  if (stamp) {
    await query(`UPDATE payroll_periods SET ${stamp}_by = $2, ${stamp}_at = now() WHERE month = $1`, [month, who]);
  }
  if (t.to === 'draft') {
    await query(`UPDATE payroll_periods SET submitted_by = NULL, submitted_at = NULL, reviewed_by = NULL,
      reviewed_at = NULL, approved_by = NULL, approved_at = NULL WHERE month = $1`, [month]);
  }
  await log(month, action, user, note);
  return getPeriodWithLogs(month);
}

async function savePeriod(month, { standard_workdays, note }) {
  await assertEditable(month);
  const n = standard_workdays === '' || standard_workdays == null ? null : Number(standard_workdays);
  if (n !== null && !(n > 0 && n <= 31)) throw badRequest('Công chuẩn phải trong khoảng 1–31');
  const { rows } = await query(
    `INSERT INTO payroll_periods (month, standard_workdays, note, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (month) DO UPDATE SET standard_workdays = $2, note = $3, updated_at = now()
     RETURNING *`,
    [month, n, note || null]
  );
  return rows[0];
}

module.exports = {
  DEFAULT_PARAMS, KPI_GROUPS, lastDayOfMonth, getPolicyFor, listPolicies, createPolicy, cleanBands,
  getPeriod, getPeriodWithLogs, savePeriod, assertEditable, transition, log, STATUS_VN,
};
