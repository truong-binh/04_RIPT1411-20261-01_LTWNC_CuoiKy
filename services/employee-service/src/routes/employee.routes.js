const router = require('express').Router();
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const controller = require('../controllers/employee.controller');

router.get('/meta', controller.meta);
router.get('/import/fields', controller.importFields);
router.get('/import/current', controller.importCurrent);
router.get('/import/history', controller.importHistory);
router.post('/import/check', controller.importCheck);
router.post('/import/commit', controller.importCommit);
router.get('/suggest-code', controller.suggestCode);
router.post('/import-lark-uid', upload.single('file'), controller.importLarkUid);
router.get('/', controller.list);
router.post('/', controller.create);
router.get('/:code', controller.detail);
router.put('/:code', controller.update);
router.delete('/:code', controller.remove);
router.get('/:code/contracts', controller.contracts);
router.put('/:code/contracts', controller.saveContracts);
router.put('/:code/rename', controller.rename);

module.exports = router;
