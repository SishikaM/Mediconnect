const express = require('express');
const router = express.Router();
const pharmacyController = require('../controllers/pharmacyController');
const { protect, authorize, requireVerifiedProvider } = require('../middleware/authMiddleware');

router.get('/pharmacies', pharmacyController.listPharmacies);
router.get('/pharmacies/profile/me', protect, authorize('pharmacy'), pharmacyController.getMyPharmacyProfile);
router.put('/pharmacies/profile', protect, authorize('pharmacy'), pharmacyController.updatePharmacyProfile);
router.get('/pharmacies/inventory', protect, authorize('pharmacy'), pharmacyController.getMyInventory);
router.get('/pharmacies/analytics', protect, authorize('pharmacy'), pharmacyController.getPharmacyAnalytics);

router.get('/medicines', pharmacyController.searchMedicines);
router.post('/medicines', protect, authorize('pharmacy'), requireVerifiedProvider, pharmacyController.addMedicine);
router.put('/medicines/:id', protect, authorize('pharmacy'), requireVerifiedProvider, pharmacyController.updateMedicine);
router.delete('/medicines/:id', protect, authorize('pharmacy'), requireVerifiedProvider, pharmacyController.deleteMedicine);

module.exports = router;
