const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const { protect } = require('../middleware/authMiddleware');

router.get('/conversations', protect, aiController.listConversations);
router.get('/conversations/:id', protect, aiController.getConversation);
router.post('/chat', protect, aiController.sendMessage);
router.delete('/conversations/:id', protect, aiController.deleteConversation);

module.exports = router;
