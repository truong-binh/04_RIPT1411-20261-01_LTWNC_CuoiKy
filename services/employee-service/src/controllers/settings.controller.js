const service = require('../services/departments.service');
const { asyncHandler } = require('../lib/errorHandler');

// Chỉ phần DANH MỤC PHÒNG BAN thuộc employee-service. Các phần attendance/holidays/
// company-legal của settings.controller monolith thuộc attendance-service.
const departments = asyncHandler(async (req, res) => {
  res.json(await service.listDepartments());
});

const saveDepartment = asyncHandler(async (req, res) => {
  res.json(await service.saveDepartment(req.params.id || null, req.body || {}));
});

module.exports = { departments, saveDepartment };
