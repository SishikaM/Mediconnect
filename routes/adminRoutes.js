const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect, authorize('admin'));

router.get('/dashboard', adminController.getDashboardAnalytics);
router.get('/users', adminController.listUsers);
router.patch('/users/:id/toggle-active', adminController.toggleUserActive);
router.get('/verifications', adminController.listVerifications);
router.patch('/verification/:id', adminController.processVerification);
router.get('/reports', adminController.listReportsAdmin);
router.get('/audit-logs', adminController.listAuditLogs);

module.exports = router;
