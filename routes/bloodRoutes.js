const express = require('express');
const router = express.Router();
const bloodController = require('../controllers/bloodController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.get('/donors/profile', protect, authorize('blood_donor'), bloodController.getMyDonorProfile);
router.put('/donors/profile', protect, authorize('blood_donor'), bloodController.updateDonorProfile);
router.get('/donors/search', protect, bloodController.searchDonors);
router.patch('/donors/:donorId/verify', protect, authorize('hospital'), bloodController.verifyDonorByHospital);

router.post('/blood-requests', protect, authorize('patient', 'hospital', 'admin'), bloodController.createBloodRequest);
router.get('/blood-requests', protect, bloodController.listBloodRequests);
router.patch('/blood-requests/:id/respond', protect, authorize('blood_donor'), bloodController.respondToBloodRequest);

module.exports = router;
