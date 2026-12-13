const mongoose = require('mongoose');
const { geoPointSchema, BLOOD_GROUPS } = require('./shared');

const bloodRequestSchema = new mongoose.Schema(
  {
    requester: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    hospital: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hospital',
      default: null,
      index: true,
    },
    patientName: {
      type: String,
      required: [true, 'Patient name is required'],
      trim: true,
    },
    bloodGroup: {
      type: String,
      enum: BLOOD_GROUPS,
      required: [true, 'Blood group is required'],
      index: true,
    },
    unitsRequired: {
      type: Number,
      required: true,
      min: 1,
      max: 20,
    },
    urgency: {
      type: String,
      enum: ['routine', 'urgent', 'critical'],
      default: 'urgent',
      index: true,
    },
    city: {
      type: String,
      trim: true,
      default: '',
    },
    location: {
      type: geoPointSchema,
      default: () => ({ type: 'Point', coordinates: [0, 0] }),
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    hospitalVerified: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['Open', 'Matched', 'Fulfilled', 'Cancelled'],
      default: 'Open',
      index: true,
    },
    matchedDonors: [
      {
        donor: { type: mongoose.Schema.Types.ObjectId, ref: 'BloodDonor', required: true },
        consentStatus: {
          type: String,
          enum: ['requested', 'accepted', 'declined'],
          default: 'requested',
        },
        respondedAt: { type: Date, default: null },
      },
    ],
  },
  {
    timestamps: true,
    collection: 'blood_requests',
  }
);

bloodRequestSchema.index({ location: '2dsphere' });
bloodRequestSchema.index({ bloodGroup: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('BloodRequest', bloodRequestSchema);
