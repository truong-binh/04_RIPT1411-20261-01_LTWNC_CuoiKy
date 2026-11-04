const router = require('express').Router();
const ctrl = require('../controllers/settings.controller');

router.get('/attendance', ctrl.getAttendance);
router.put('/attendance', ctrl.saveAttendance);
router.get('/holidays', ctrl.getHolidays);
router.put('/holidays', ctrl.saveHolidays);
router.get('/company-legal', ctrl.companyLegal);
router.put('/company-legal', ctrl.saveCompanyLegal);

module.exports = router;
