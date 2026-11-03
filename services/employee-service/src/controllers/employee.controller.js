const service = require('../services/employee.service');
const importer = require('../services/employeeImport.service');
const { asyncHandler } = require('../lib/errorHandler');

const list = asyncHandler(async (req, res) => {
  const result = await service.list(req.query);
  res.json(result);
});

const detail = asyncHandler(async (req, res) => {
  const employee = await service.getByCode(req.params.code);
  if (!employee) return res.status(404).json({ error: 'Không tìm thấy nhân viên' });
  res.json(employee);
});

const create = asyncHandler(async (req, res) => {
  const employee = await service.create(req.body);
  res.status(201).json(employee);
});

const update = asyncHandler(async (req, res) => {
  const employee = await service.update(req.params.code, req.body);
  if (!employee) return res.status(404).json({ error: 'Không tìm thấy nhân viên' });
  res.json(employee);
});

const remove = asyncHandler(async (req, res) => {
  await service.remove(req.params.code);
  res.status(204).end();
});

const meta = asyncHandler(async (req, res) => {
  res.json(await service.meta());
});

const contracts = asyncHandler(async (req, res) => {
  res.json(await service.listContracts(req.params.code));
});

const importLarkUid = asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Thiếu file' });
  res.json(await service.importLarkUid(req.file.buffer));
});

const saveContracts = asyncHandler(async (req, res) => {
  const result = await service.saveContracts(req.params.code, req.body.contracts || req.body);
  res.json(result);
});

const suggestCode = asyncHandler(async (req, res) => {
  res.json(await service.suggestCode(req.query));
});

const rename = asyncHandler(async (req, res) => {
  const newCode = String(req.body?.new_code || '').trim();
  if (!newCode) return res.status(400).json({ error: 'Thiếu mã mới' });
  const r = await service.renameEmployeeCode(req.params.code, newCode);
  if (!r.ok) return res.status(400).json({ error: r.reason || 'Không đổi được mã' });
  res.json(r);
});

// Import Excel hồ sơ nhân sự: FE map cột -> đối soát (không ghi) -> nhập các dòng chọn
const importFields = (req, res) => res.json(importer.FIELDS);
const importCurrent = asyncHandler(async (req, res) => res.json(await importer.exportCurrent()));
const importHistory = asyncHandler(async (req, res) => res.json(await importer.listImports()));
const importCheck = asyncHandler(async (req, res) => res.json(await importer.check(req.body)));
const importCommit = asyncHandler(async (req, res) => res.json(await importer.commit(req.body, req.user)));

module.exports = {
  list, detail, create, update, remove, meta, contracts, saveContracts, importLarkUid, suggestCode, rename,
  importFields, importCurrent, importHistory, importCheck, importCommit,
};
