const mongoose = require('mongoose');
const { geoPointSchema, BLOOD_GROUPS, VERIFICATION_STATUSES } = require('./shared');

const bloodDonorSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    bloodGroup: {
      type: String,
      enum: BLOOD_GROUPS,
      required: [true, 'Blood group is required'],
      index: true,
    },
    city: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    state: {
      type: String,
      trim: true,
      default: '',
    },
    location: {
      type: geoPointSchema,
      default: () => ({ type: 'Point', coordinates: [0, 0] }),
    },
    isAvailable: {
      type: Boolean,
      default: true,
      index: true,
    },
    lastDonationDate: {
      type: Date,
      default: null,
      validate: {
        validator: (d) => !d || d <= new Date(),
        message: 'Last donation date cannot be in the future.',
      },
    },
    consentToShareContact: {
      type: Boolean,
      default: false,
    },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      default: 'pending',
      index: true,
    },
    hospitalVerified: {
      type: Boolean,
      default: false,
    },
    verifiedByHospital: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hospital',
      default: null,
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    collection: 'blood_donors',
  }
);

bloodDonorSchema.index({ location: '2dsphere' });
bloodDonorSchema.index({ bloodGroup: 1, isAvailable: 1, verificationStatus: 1 });

module.exports = mongoose.model('BloodDonor', bloodDonorSchema);
