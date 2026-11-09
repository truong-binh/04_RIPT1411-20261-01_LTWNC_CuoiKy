const service = require('../services/payroll.service');
const config = require('../services/payrollConfig.service');
const { asyncHandler } = require('../lib/errorHandler');

const preview = asyncHandler(async (req, res) => {
  const { month, standard } = req.query;
  if (!month) return res.status(400).json({ error: 'Thiếu tham số month (YYYY-MM)' });
  res.json(
    await service.preview(month, {
      standardWorkdays: standard ? Number(standard) : undefined,
    })
  );
});

const compute = asyncHandler(async (req, res) => {
  const { month, standard } = req.body;
  if (!month) return res.status(400).json({ error: 'Thiếu month (YYYY-MM)' });
  res.json(
    await service.compute(month, {
      standardWorkdays: standard ? Number(standard) : undefined,
    }, req.user)
  );
});

const getInputs = asyncHandler(async (req, res) => {
  const { month } = req.query;
  if (!month) return res.status(400).json({ error: 'Thiếu tham số month' });
  res.json(await service.getInputs(month));
});

const saveInputs = asyncHandler(async (req, res) => {
  const { month, items } = req.body;
  if (!month) return res.status(400).json({ error: 'Thiếu month' });
  res.json(await service.saveInputs(month, items));
});

const listPolicies = asyncHandler(async (req, res) => {
  res.json(await config.listPolicies());
});

const createPolicy = asyncHandler(async (req, res) => {
  res.status(201).json(await config.createPolicy(req.body || {}, req.user));
});

const getPeriod = asyncHandler(async (req, res) => {
  res.json(await config.getPeriodWithLogs(req.params.month));
});

const periodAction = asyncHandler(async (req, res) => {
  const { action, note } = req.body || {};
  res.json(await config.transition(req.params.month, action, req.user, note));
});

const listAdjustments = asyncHandler(async (req, res) => {
  if (!req.query.month) return res.status(400).json({ error: 'Thiếu month' });
  res.json(await service.listAdjustments(req.query.month));
});

const addAdjustment = asyncHandler(async (req, res) => {
  const { month, ...body } = req.body || {};
  if (!month) return res.status(400).json({ error: 'Thiếu month' });
  res.status(201).json(await service.addAdjustment(month, body, req.user));
});

const deleteAdjustment = asyncHandler(async (req, res) => {
  res.json(await service.deleteAdjustment(req.params.id, req.user));
});

const importKpi = asyncHandler(async (req, res) => {
  const { month } = req.body || {};
  if (!month || !req.file) return res.status(400).json({ error: 'Thiếu tháng hoặc file' });
  const name = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  res.json(await service.importKpi(month, req.file.buffer, name, req.user));
});

const listImports = asyncHandler(async (req, res) => {
  res.json(await service.listImports(req.query.month));
});

const savePeriod = asyncHandler(async (req, res) => {
  res.json(await config.savePeriod(req.params.month, req.body || {}));
});

module.exports = {
  preview, compute, getInputs, saveInputs, listPolicies, createPolicy, getPeriod, savePeriod, periodAction,
  listAdjustments, addAdjustment, deleteAdjustment, importKpi, listImports,
};
