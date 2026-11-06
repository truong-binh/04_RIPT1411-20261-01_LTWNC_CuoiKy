/**
 * Endpoint nội bộ (mạng docker) — KHÔNG yêu cầu JWT.
 * Các service khác (vd payroll) gọi để lấy dữ liệu phép của leave-service.
 */
const router = require('express').Router();
const leaveService = require('../services/leave.service');
const { asyncHandler } = require('../lib/errorHandler');

// GET /internal/balances?year=YYYY
// -> [{ employee_code, entitled, adjusted, used, remaining }]
// Cùng cách tính với leave.service.list (used lấy từ attendance-service), chỉ trả
// các cột cần cho service khác.
router.get('/balances', asyncHandler(async (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const rows = await leaveService.list(year);
  res.json(rows.map((r) => ({
    employee_code: r.employee_code,
    entitled: r.entitled,
    adjusted: r.adjusted,
    used: r.used,
    remaining: r.remaining,
  })));
}));

module.exports = router;
