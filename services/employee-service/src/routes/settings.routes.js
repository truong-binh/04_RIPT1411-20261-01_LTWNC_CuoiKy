const router = require('express').Router();
const ctrl = require('../controllers/settings.controller');

// Chỉ danh mục phòng ban thuộc employee-service (mount tại /settings).
// attendance / holidays / company-legal thuộc attendance-service.
router.get('/departments', ctrl.departments);
router.post('/departments', ctrl.saveDepartment);
router.put('/departments/:id', ctrl.saveDepartment);

module.exports = router;
