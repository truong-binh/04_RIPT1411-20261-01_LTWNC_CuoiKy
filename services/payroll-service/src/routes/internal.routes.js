const router = require('express').Router();
const { query } = require('../lib/db');
const { asyncHandler } = require('../lib/errorHandler');

// Router nội bộ (mạng docker) — KHÔNG yêu cầu JWT. Xem docs/INTERNAL-API(-v2).md.

// Các cột được phép ghi vào salary_changes (id & created_at tự sinh).
const SALARY_CHANGE_COLUMNS = [
  'month',
  'employee_code',
  'full_name',
  'position',
  'department',
  'change_type',
  'note',
  'effective_date',
];

// POST /internal/salary-changes — body = payload của employee.service.logChange.
// Map field -> cột, bỏ qua field không khớp cột bảng.
router.post(
  '/salary-changes',
  asyncHandler(async (req, res) => {
    const payload = req.body || {};
    const cols = SALARY_CHANGE_COLUMNS.filter((c) => payload[c] !== undefined);
    if (cols.length) {
      const placeholders = cols.map((_, i) => `$${i + 1}`);
      const values = cols.map((c) => payload[c]);
      await query(
        `INSERT INTO salary_changes (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${placeholders.join(', ')})`,
        values
      );
    } else {
      // Không có cột hợp lệ nào -> vẫn ghi 1 dòng (các giá trị mặc định/null).
      await query('INSERT INTO salary_changes DEFAULT VALUES');
    }
    res.json({ ok: true });
  })
);

// GET /internal/salary-records?employee_code=  (tùy chọn &month=)
router.get(
  '/salary-records',
  asyncHandler(async (req, res) => {
    const { employee_code, month } = req.query;
    if (!employee_code) return res.status(400).json({ error: 'Thiếu employee_code' });
    const params = [employee_code];
    let sql = 'SELECT * FROM salary_records WHERE employee_code = $1';
    if (month) {
      params.push(month);
      sql += ` AND month = $${params.length}`;
    }
    sql += ' ORDER BY month';
    const { rows } = await query(sql, params);
    res.json(rows);
  })
);

module.exports = router;
