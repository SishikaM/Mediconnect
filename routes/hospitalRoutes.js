const express = require('express');
const router = express.Router();
const hospitalController = require('../controllers/hospitalController');
const { protect, authorize, requireVerifiedProvider } = require('../middleware/authMiddleware');

router.get('/', hospitalController.listHospitals);
router.get('/profile/me', protect, authorize('hospital'), hospitalController.getMyHospitalProfile);
router.put('/profile', protect, authorize('hospital'), hospitalController.updateHospitalProfile);
router.get('/:id', hospitalController.getHospitalById);
router.patch(
  '/:id/availability',
  protect,
  authorize('hospital', 'admin'),
  requireVerifiedProvider,
  hospitalController.updateBedAvailability
);

module.exports = router;
