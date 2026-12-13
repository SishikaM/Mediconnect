const mongoose = require('mongoose');

const verificationRequestSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['doctor', 'pharmacy', 'hospital', 'ambulance', 'blood_donor'],
      required: true,
      index: true,
    },
    entityModel: {
      type: String,
      enum: ['Doctor', 'Pharmacy', 'Hospital', 'Ambulance', 'BloodDonor'],
      required: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: 'entityModel',
    },
    credentialsSummary: {
      type: String,
      trim: true,
      default: '',
    },
    submittedDocuments: [
      {
        label: { type: String, trim: true },
        filePath: { type: String, trim: true },
      },
    ],
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewNotes: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
    collection: 'verification_requests',
  }
);

verificationRequestSchema.index({ status: 1, role: 1, createdAt: -1 });

module.exports = mongoose.model('VerificationRequest', verificationRequestSchema);
