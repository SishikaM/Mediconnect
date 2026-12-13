const express = require('express');
const router = express.Router();

router.use('/auth', require('./authRoutes'));
router.use('/patients', require('./patientRoutes'));
router.use('/doctors', require('./doctorRoutes'));
router.use('/appointments', require('./appointmentRoutes'));
router.use('/reports', require('./reportRoutes'));
router.use('/ai', require('./aiRoutes'));
router.use('/', require('./pharmacyRoutes'));
router.use('/hospitals', require('./hospitalRoutes'));
router.use('/emergency', require('./emergencyRoutes'));
router.use('/', require('./bloodRoutes'));
router.use('/health-records', require('./healthRecordRoutes'));
router.use('/notifications', require('./notificationRoutes'));
router.use('/admin', require('./adminRoutes'));

module.exports = router;
