const express = require('express');
const router = express.Router();
const patientController = require('../controllers/patientController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.get('/profile', protect, authorize('patient'), patientController.getProfile);
router.put('/profile', protect, authorize('patient'), patientController.updateProfile);
router.get('/medical-history', protect, authorize('patient'), patientController.getMedicalHistory);
router.put('/consents', protect, authorize('patient'), patientController.manageDoctorConsent);
router.get(
  '/:patientId/records',
  protect,
  authorize('doctor'),
  patientController.getConsentedPatientRecords
);

module.exports = router;
