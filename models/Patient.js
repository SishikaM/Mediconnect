const mongoose = require('mongoose');
const { geoPointSchema, BLOOD_GROUPS } = require('./shared');

const patientSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    dateOfBirth: {
      type: Date,
      validate: {
        validator: (d) => !d || d <= new Date(),
        message: 'Date of birth cannot be in the future.',
      },
    },
    gender: {
      type: String,
      enum: ['male', 'female', 'other', 'prefer_not_to_say'],
      default: 'prefer_not_to_say',
    },
    bloodGroup: {
      type: String,
      enum: [...BLOOD_GROUPS, ''],
      default: '',
    },
    address: {
      street: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
      state: { type: String, trim: true, default: '' },
      postalCode: { type: String, trim: true, default: '' },
    },
    location: {
      type: geoPointSchema,
      default: () => ({ type: 'Point', coordinates: [0, 0] }),
    },
    allergies: [{ type: String, trim: true }],
    existingConditions: [{ type: String, trim: true }],
    medicalHistory: [
      {
        condition: { type: String, required: true, trim: true },
        diagnosedAt: { type: Date },
        notes: { type: String, trim: true },
        status: {
          type: String,
          enum: ['active', 'resolved', 'managed'],
          default: 'active',
        },
      },
    ],
    emergencyContact: {
      name: { type: String, trim: true, default: '' },
      relationship: { type: String, trim: true, default: '' },
      phone: { type: String, trim: true, default: '' },
    },
    doctorConsents: [
      {
        doctor: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Doctor',
          required: true,
        },
        granted: { type: Boolean, default: true },
        scope: {
          type: String,
          enum: ['full_records', 'reports_only', 'prescriptions_only'],
          default: 'full_records',
        },
        grantedAt: { type: Date, default: Date.now },
        revokedAt: { type: Date },
      },
    ],
  },
  {
    timestamps: true,
    collection: 'patients',
  }
);

patientSchema.index({ location: '2dsphere' });
patientSchema.index({ 'doctorConsents.doctor': 1 });

module.exports = mongoose.model('Patient', patientSchema);
