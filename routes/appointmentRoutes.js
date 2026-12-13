const express = require('express');
const router = express.Router();
const appointmentController = require('../controllers/appointmentController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.post('/', protect, authorize('patient'), appointmentController.bookAppointment);
router.get('/', protect, authorize('patient', 'doctor', 'admin'), appointmentController.listAppointments);
router.patch('/:id/status', protect, authorize('patient', 'doctor', 'admin'), appointmentController.updateAppointmentStatus);
router.post('/:id/reschedule', protect, authorize('patient', 'doctor', 'admin'), appointmentController.rescheduleAppointment);

module.exports = router;
