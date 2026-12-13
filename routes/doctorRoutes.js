const express = require('express');
const router = express.Router();
const doctorController = require('../controllers/doctorController');
const { protect, authorize, requireVerifiedProvider } = require('../middleware/authMiddleware');

router.get('/', doctorController.listDoctors);
router.get('/profile/me', protect, authorize('doctor'), doctorController.getMyDoctorProfile);
router.put('/profile', protect, authorize('doctor'), doctorController.updateDoctorProfile);
router.get('/prescriptions/list', protect, authorize('doctor', 'patient', 'admin'), doctorController.listPrescriptions);
router.post(
  '/prescriptions',
  protect,
  authorize('doctor'),
  requireVerifiedProvider,
  doctorController.createPrescription
);
router.get('/:id', doctorController.getDoctorById);

module.exports = router;
