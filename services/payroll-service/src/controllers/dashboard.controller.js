const service = require('../services/dashboard.service');
const { asyncHandler } = require('../lib/errorHandler');

const stats = asyncHandler(async (req, res) => {
  res.json(await service.stats(req.query.month, req.query.company));
});

module.exports = { stats };
