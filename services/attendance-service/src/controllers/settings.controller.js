const service = require('../services/settings.service');
const { asyncHandler } = require('../lib/errorHandler');

const getAttendance = asyncHandler(async (req, res) => {
  res.json(await service.getAttendanceConfig());
});

const saveAttendance = asyncHandler(async (req, res) => {
  res.json(await service.saveAttendanceConfig(req.body || {}));
});

const getHolidays = asyncHandler(async (req, res) => {
  res.json(await service.getHolidays(req.query.year));
});

const saveHolidays = asyncHandler(async (req, res) => {
  res.json(await service.saveHolidays(req.body.year || req.query.year, req.body.holidays || req.body));
});

const companyLegal = asyncHandler(async (req, res) => { res.json(await service.getCompanyLegal()); });
const saveCompanyLegal = asyncHandler(async (req, res) => { res.json(await service.saveCompanyLegal(req.body || {})); });

module.exports = { getAttendance, saveAttendance, getHolidays, saveHolidays, companyLegal, saveCompanyLegal };
