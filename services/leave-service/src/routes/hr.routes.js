const router = require('express').Router();
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const controller = require('../controllers/hr.controller');

router.get('/leave', controller.leaveList);
router.put('/leave', controller.leaveSave);
router.post('/leave/import', upload.single('file'), controller.leaveImport);
router.get('/approvals', controller.approvals);

module.exports = router;
