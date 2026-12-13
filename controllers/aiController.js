const { AiConversation } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { chatWithHealthcareAssistant } = require('../services/geminiService');

exports.listConversations = asyncHandler(async (req, res) => {
  const conversations = await AiConversation.find({ user: req.user._id })
    .select('title language updatedAt createdAt messages')
    .sort({ updatedAt: -1 })
    .limit(30);

  res.json({ success: true, conversations });
});

exports.getConversation = asyncHandler(async (req, res) => {
  const conversation = await AiConversation.findOne({
    _id: req.params.id,
    user: req.user._id,
  });

  if (!conversation) {
    throw new AppError('Conversation not found.', 404);
  }

  res.json({ success: true, conversation });
});

exports.sendMessage = asyncHandler(async (req, res) => {
  const { conversationId, message, language = 'en' } = req.body;

  if (!message || !message.trim()) {
    throw new AppError('Message text is required.', 400);
  }

  const selectedLang = language === 'ta' ? 'ta' : 'en';
  let conversation;

  if (conversationId) {
    conversation = await AiConversation.findOne({
      _id: conversationId,
      user: req.user._id,
    });
  }

  if (!conversation) {
    conversation = await AiConversation.create({
      user: req.user._id,
      title: message.trim().slice(0, 60),
      language: selectedLang,
      messages: [],
    });
  }

  const aiResult = await chatWithHealthcareAssistant({
    message: message.trim(),
    history: conversation.messages,
    language: selectedLang,
  });

  conversation.language = selectedLang;
  conversation.messages.push(
    {
      role: 'user',
      content: message.trim(),
      language: selectedLang,
      emergencyDetected: aiResult.emergencyDetected,
    },
    {
      role: 'assistant',
      content: aiResult.reply,
      language: selectedLang,
      emergencyDetected: aiResult.emergencyDetected,
    }
  );

  await conversation.save();

  res.json({
    success: true,
    conversation,
    latestReply: aiResult.reply,
    emergencyDetected: aiResult.emergencyDetected,
  });
});

exports.deleteConversation = asyncHandler(async (req, res) => {
  const deleted = await AiConversation.findOneAndDelete({
    _id: req.params.id,
    user: req.user._id,
  });

  if (!deleted) {
    throw new AppError('Conversation not found.', 404);
  }

  res.json({ success: true, message: 'Conversation deleted.' });
});
