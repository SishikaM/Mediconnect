const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { uploadReportPdf } = require('../middleware/uploadMiddleware');

router.post(
  '/upload',
  protect,
  authorize('patient'),
  uploadReportPdf.single('report'),
  reportController.uploadReport
);
router.get('/', protect, authorize('patient', 'doctor', 'admin'), reportController.listReports);
router.get('/:id', protect, authorize('patient', 'doctor', 'admin'), reportController.getReportById);
router.post('/:id/analyze', protect, authorize('patient', 'admin'), reportController.analyzeReport);
router.get('/:id/download', protect, authorize('patient', 'admin'), reportController.downloadAnalysisSummary);

module.exports = router;
