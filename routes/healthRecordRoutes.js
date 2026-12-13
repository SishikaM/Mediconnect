const express = require('express');
const router = express.Router();
const healthRecordController = require('../controllers/healthRecordController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.post('/', protect, authorize('patient'), healthRecordController.addHealthRecord);
router.get('/', protect, authorize('patient'), healthRecordController.getHealthRecords);

module.exports = router;
