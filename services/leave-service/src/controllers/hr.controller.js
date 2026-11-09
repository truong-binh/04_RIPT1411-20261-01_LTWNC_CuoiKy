const leaveService = require('../services/leave.service');
const approvalService = require('../services/approval.service');
const { asyncHandler } = require('../lib/errorHandler');

const leaveList = asyncHandler(async (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  res.json(await leaveService.list(year));
});

const leaveSave = asyncHandler(async (req, res) => {
  const { year, items } = req.body;
  if (!year) return res.status(400).json({ error: 'Thiếu year' });
  res.json(await leaveService.save(Number(year), items));
});

const leaveImport = asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Chưa chọn file' });
  const year = Number(req.body.year) || new Date().getFullYear();
  res.json(await leaveService.importBalance(req.file.buffer, { year }));
});

const approvals = asyncHandler(async (req, res) => {
  res.json(await approvalService.list(req.query));
});

module.exports = {
  leaveList, leaveSave, leaveImport, approvals,
};
