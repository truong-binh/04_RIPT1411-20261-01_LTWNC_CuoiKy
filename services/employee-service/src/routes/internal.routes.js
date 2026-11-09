const router = require('express').Router();
const { query } = require('../lib/db');
const { asyncHandler } = require('../lib/errorHandler');
const departments = require('../services/departments.service');
const employees = require('../services/employee.service');

// Endpoint nội bộ (KHÔNG yêu cầu JWT) — chạy trên mạng docker nội bộ, cho các service
// khác lấy dữ liệu nhân sự / phòng ban thay vì JOIN chéo DB (xem docs/INTERNAL-API.md).

// GET /internal/employees?status=active -> mọi cột của employees khớp điều kiện.
// Bỏ status để lấy tất cả.
router.get('/employees', asyncHandler(async (req, res) => {
  const { status } = req.query;
  const rows = status
    ? (await query('SELECT * FROM employees WHERE status = $1 ORDER BY employee_code', [status])).rows
    : (await query('SELECT * FROM employees ORDER BY employee_code')).rows;
  res.json(rows);
}));

// GET /internal/employees/:code -> 1 object employees (hoặc 404).
router.get('/employees/:code', asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM employees WHERE employee_code = $1', [req.params.code]);
  if (!rows.length) return res.status(404).json({ error: 'Không tìm thấy nhân viên' });
  res.json(rows[0]);
}));

// PATCH /internal/employees/:code -> cập nhật tích hợp (enroll_id/avatar_url/lark_user_id)
// cho các service khác (attendance deviceMatch, lark.service). Với enroll_id: nếu mã máy
// đã thuộc NV khác thì GỠ ở NV cũ trước rồi gán (giống deviceMatch.saveMatches của monolith).
const PATCH_COLUMNS = ['enroll_id', 'avatar_url', 'lark_user_id'];
router.patch('/employees/:code', asyncHandler(async (req, res) => {
  const code = req.params.code;
  const exists = await query('SELECT 1 FROM employees WHERE employee_code = $1', [code]);
  if (!exists.rowCount) return res.status(404).json({ error: 'Không tìm thấy nhân viên' });

  const cols = [], vals = [];
  for (const k of PATCH_COLUMNS) {
    if (req.body[k] === undefined) continue;
    let v = req.body[k];
    if (k === 'enroll_id') {
      if (v === '' || v === null) {
        v = null; // rỗng -> gỡ ghép
      } else {
        v = Number(v);
        // đảm bảo enroll_id không trùng NV khác: gỡ ở NV cũ trước
        await query('UPDATE employees SET enroll_id = NULL WHERE enroll_id = $1 AND employee_code <> $2', [v, code]);
      }
    }
    cols.push(k); vals.push(v);
  }

  if (!cols.length) {
    const { rows } = await query('SELECT * FROM employees WHERE employee_code = $1', [code]);
    return res.json({ ok: true, employee: rows[0] });
  }
  const sets = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
  const { rows } = await query(
    `UPDATE employees SET ${sets} WHERE employee_code = $${cols.length + 1} RETURNING *`,
    [...vals, code]);
  res.json({ ok: true, employee: rows[0] });
}));

// GET /internal/employees/:code/contracts -> mảng employee_contracts của NV
// (cho attendance kiểm tra HĐ hết hạn).
router.get('/employees/:code/contracts', asyncHandler(async (req, res) => {
  const rows = await employees.listContracts(req.params.code);
  res.json(rows);
}));

// GET /internal/departments -> [{ id, name, kpi_group, active, attendance_input }].
router.get('/departments', asyncHandler(async (req, res) => {
  const list = await departments.listDepartments();
  res.json(list.map((d) => ({
    id: d.id, name: d.name, kpi_group: d.kpi_group, active: d.active, attendance_input: d.attendance_input,
  })));
}));

module.exports = router;
