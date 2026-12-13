const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    language: {
      type: String,
      enum: ['en', 'ta'],
      default: 'en',
    },
    emergencyDetected: {
      type: Boolean,
      default: false,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const aiConversationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      trim: true,
      default: 'Healthcare Assistant Session',
    },
    language: {
      type: String,
      enum: ['en', 'ta'],
      default: 'en',
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: 'ai_conversations',
  }
);

aiConversationSchema.index({ user: 1, updatedAt: -1 });

module.exports = mongoose.model('AiConversation', aiConversationSchema);
