const express = require('express');
const router = express.Router();
const emergencyController = require('../controllers/emergencyController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.post('/', protect, authorize('patient'), emergencyController.createEmergencyRequest);
router.get('/', protect, authorize('patient', 'hospital', 'ambulance', 'admin'), emergencyController.listEmergencies);
router.get('/nearby', protect, emergencyController.findNearbyEmergencySupport);
router.patch(
  '/:id/status',
  protect,
  authorize('patient', 'hospital', 'ambulance', 'admin'),
  emergencyController.updateEmergencyStatus
);
router.get('/ambulance/profile', protect, authorize('ambulance'), emergencyController.getMyAmbulanceProfile);
router.put('/ambulance/profile', protect, authorize('ambulance'), emergencyController.updateAmbulanceProfile);

module.exports = router;
