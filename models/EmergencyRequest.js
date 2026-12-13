const mongoose = require('mongoose');
const { geoPointSchema } = require('./shared');

const EMERGENCY_STATUSES = [
  'Requested',
  'Accepted',
  'Assigned',
  'On the Way',
  'Completed',
  'Cancelled',
];

const emergencyRequestSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true,
    },
    requestedByUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    patientName: {
      type: String,
      required: true,
      trim: true,
    },
    contactPhone: {
      type: String,
      required: [true, 'Emergency contact phone is required'],
      trim: true,
    },
    emergencyType: {
      type: String,
      enum: ['Cardiac', 'Trauma', 'Respiratory', 'Stroke', 'Obstetric', 'Other'],
      default: 'Other',
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    shareLocationConsent: {
      type: Boolean,
      required: true,
      default: false,
    },
    location: {
      type: geoPointSchema,
      default: () => ({ type: 'Point', coordinates: [0, 0] }),
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    assignedHospital: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hospital',
      default: null,
      index: true,
    },
    assignedAmbulance: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ambulance',
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: EMERGENCY_STATUSES,
      default: 'Requested',
      index: true,
    },
    statusHistory: [
      {
        status: { type: String, enum: EMERGENCY_STATUSES, required: true },
        updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        note: { type: String, trim: true, default: '' },
        timestamp: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
    collection: 'emergency_requests',
  }
);

emergencyRequestSchema.index({ location: '2dsphere' });
emergencyRequestSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('EmergencyRequest', emergencyRequestSchema);
