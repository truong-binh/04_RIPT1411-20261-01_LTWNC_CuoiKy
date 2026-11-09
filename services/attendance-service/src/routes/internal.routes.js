// Endpoint NỘI BỘ (không JWT) cho các service khác gọi qua mạng docker.
// Chỉ phục vụ dữ liệu attendance service này SỞ HỮU (attendance_records / attendance_daily).
const router = require('express').Router();
const { query } = require('../lib/db');
const { asyncHandler } = require('../lib/errorHandler');
const credit = require('../services/attendanceCredit');
const attendanceSync = require('../services/attendanceSync.service');

// GET /internal/records?month=YYYY-MM[&employee_code=] -> [{employee_code, month, days, diff_adjust}]
router.get('/records', asyncHandler(async (req, res) => {
  const { month, employee_code } = req.query;
  if (!month) return res.status(400).json({ error: 'Thiếu month' });
  const params = [month];
  let sql = 'SELECT employee_code, month, days, diff_adjust FROM attendance_records WHERE month = $1';
  if (employee_code) { params.push(employee_code); sql += ` AND employee_code = $${params.length}`; }
  sql += ' ORDER BY employee_code';
  const { rows } = await query(sql, params);
  res.json(rows);
}));

// GET /internal/leave-usage?year=YYYY -> [{employee_code, used_days}]
// Tổng phép đã dùng: P=1, P/2=0.5 trên mọi tháng của năm (dùng cho leave-service).
// (Cùng công thức "used" của leave.service.list ở monolith, gộp theo employee_code.)
router.get('/leave-usage', asyncHandler(async (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const { rows } = await query(
    `SELECT a.employee_code,
            SUM(
              (CASE WHEN upper(v.value) = 'P' THEN 1 ELSE 0 END)
              + (CASE WHEN upper(v.value) LIKE '%P/2%' THEN 0.5 ELSE 0 END)
            ) AS used_days
     FROM attendance_records a, jsonb_each_text(a.days) v
     WHERE a.month LIKE $1
     GROUP BY a.employee_code
     ORDER BY a.employee_code`,
    [`${year}-%`]
  );
  res.json(rows);
}));

// GET /internal/diff?month=YYYY-MM -> [{employee_code, diff_minutes}]
// Tổng diff_minutes trong tháng (BỎ ngày có mã nghỉ [PKCNL] theo attendance_records.days)
// + điều chỉnh tay cấp tháng (attendance_records.diff_adjust).
router.get('/diff', asyncHandler(async (req, res) => {
  const { month } = req.query;
  if (!month) return res.status(400).json({ error: 'Thiếu month' });
  const { rows } = await query(
    `WITH dd AS (
       SELECT d.employee_code, sum(d.diff_minutes) AS diff_minutes
       FROM attendance_daily d
       LEFT JOIN attendance_records a ON a.employee_code = d.employee_code AND a.month = $1
       WHERE to_char(d.work_date,'YYYY-MM') = $1
         AND NOT (COALESCE(a.days->>to_char(d.work_date,'YYYY-MM-DD'), '') ~ '[PKCNL]')
       GROUP BY d.employee_code
     ),
     adj AS (
       SELECT employee_code, COALESCE(diff_adjust, 0) AS diff_adjust
       FROM attendance_records WHERE month = $1
     )
     SELECT COALESCE(dd.employee_code, adj.employee_code) AS employee_code,
            COALESCE(dd.diff_minutes, 0) + COALESCE(adj.diff_adjust, 0) AS diff_minutes
     FROM dd FULL OUTER JOIN adj ON dd.employee_code = adj.employee_code
     ORDER BY 1`,
    [month]
  );
  res.json(rows.map((r) => ({ employee_code: r.employee_code, diff_minutes: Number(r.diff_minutes) || 0 })));
}));

// POST /internal/apply-leave { employee_code, dates:[...], code } -> { months, days }
// Chuyển NGUYÊN VĂN từ leave.service.applyLeaveDates của monolith (chỉ đụng
// attendance_records + attendance_daily, có dùng attendanceCredit để ghép nửa buổi).
router.post('/apply-leave', asyncHandler(async (req, res) => {
  const { employee_code, dates, code = 'P' } = req.body || {};
  if (!employee_code) return res.status(400).json({ error: 'Thiếu employee_code' });
  const list = (dates || []).map((d) => String(d).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const isHalf = String(code).endsWith('/2');
  const byMonth = {};
  for (const d of list) {
    // Nửa buổi phép/KL/CT + đã đi làm nửa kia -> ghép 'P/2+X/2' = 1 công. Nhận "đã đi
    // làm" khi status là X/X2 HOẶC có đủ giờ quẹt vào/ra (kể cả khi status bị sửa tay thành phép).
    let val = code;
    if (isHalf) {
      const dl = (await query(`SELECT status, check_in, check_out FROM attendance_daily WHERE employee_code=$1 AND work_date=$2`, [employee_code, d])).rows[0];
      const worked = dl && (dl.status === 'X' || dl.status === 'X/2' || (dl.check_in && dl.check_out));
      if (worked) val = credit.combineHalf(code, 'X/2');
    }
    const month = d.slice(0, 7);
    (byMonth[month] = byMonth[month] || {})[d] = val;
  }
  for (const [month, patch] of Object.entries(byMonth)) {
    await query(
      `INSERT INTO attendance_records (employee_code, month, days)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (employee_code, month)
       DO UPDATE SET days = attendance_records.days || EXCLUDED.days`,
      [employee_code, month, JSON.stringify(patch)]
    );
  }
  res.json({ months: Object.keys(byMonth).length, days: list.length });
}));

// ---- Sửa/bù/gỡ chấm công cho leave-service (duyệt/thu hồi phiếu Lark) ----
// Thân xử lý nằm trong attendanceSync.service.js; ở đây chỉ bọc thành endpoint.

// POST /internal/apply-correction { employee_code, fix } -> bù/sửa 1 ngày từ phiếu "quên chấm công" đã duyệt
router.post('/apply-correction', asyncHandler(async (req, res) => {
  const { employee_code, fix } = req.body || {};
  if (!employee_code || !fix) return res.status(400).json({ error: 'Thiếu employee_code hoặc fix' });
  res.json(await attendanceSync.applyCorrection(employee_code, fix));
}));

// POST /internal/remove-correction { employee_code, date[, time] } -> gỡ lượt giờ đã bù khi phiếu bị thu hồi
router.post('/remove-correction', asyncHandler(async (req, res) => {
  const { employee_code, date, time } = req.body || {};
  if (!employee_code || !date) return res.status(400).json({ error: 'Thiếu employee_code hoặc date' });
  res.json(await attendanceSync.removeCorrection(employee_code, date, time));
}));

// POST /internal/revert-record { employee_code, date } -> trả ngày về dữ liệu máy (gỡ mã nghỉ/công tác đã áp)
router.post('/revert-record', asyncHandler(async (req, res) => {
  const { employee_code, date } = req.body || {};
  if (!employee_code || !date) return res.status(400).json({ error: 'Thiếu employee_code hoặc date' });
  res.json(await attendanceSync.revertRecordDate(employee_code, date));
}));

// GET /internal/daily-status?employee_code=&date= -> { status } (null nếu không có bản ghi ngày đó)
router.get('/daily-status', asyncHandler(async (req, res) => {
  const { employee_code, date } = req.query;
  if (!employee_code || !date) return res.status(400).json({ error: 'Thiếu employee_code hoặc date' });
  const { rows } = await query(
    'SELECT status FROM attendance_daily WHERE employee_code = $1 AND work_date = $2',
    [employee_code, date]);
  res.json({ status: rows[0]?.status ?? null });
}));

module.exports = router;
