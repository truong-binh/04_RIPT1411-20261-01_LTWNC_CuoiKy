const router = require('express').Router();
const multer = require('multer');
const controller = require('../controllers/payroll.controller');
const { requireAdmin, requireRole } = require('../lib/auth');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
// Người lập bảng lương (admin luôn được phép)
const preparer = requireRole('preparer');

router.get('/preview', controller.preview);
router.post('/compute', preparer, controller.compute);
router.get('/inputs', controller.getInputs);
router.put('/inputs', preparer, controller.saveInputs);
router.get('/policies', controller.listPolicies);
router.post('/policies', requireAdmin, controller.createPolicy);
router.get('/periods/:month', controller.getPeriod);
router.put('/periods/:month', preparer, controller.savePeriod);
router.post('/periods/:month/action', controller.periodAction);
router.get('/adjustments', controller.listAdjustments);
router.post('/adjustments', preparer, controller.addAdjustment);
router.delete('/adjustments/:id', preparer, controller.deleteAdjustment);
router.get('/kpi-imports', controller.listImports);
router.post('/kpi-import', preparer, upload.single('file'), controller.importKpi);

module.exports = router;
