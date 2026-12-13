const mongoose = require('mongoose');
const { geoPointSchema, VERIFICATION_STATUSES } = require('./shared');

const pharmacySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    pharmacyName: {
      type: String,
      required: [true, 'Pharmacy name is required'],
      trim: true,
    },
    licenseNumber: {
      type: String,
      required: [true, 'Pharmacy license number is required'],
      unique: true,
      trim: true,
    },
    address: {
      street: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
      state: { type: String, trim: true, default: '' },
      postalCode: { type: String, trim: true, default: '' },
    },
    contactPhone: {
      type: String,
      trim: true,
      default: '',
    },
    operatingHours: {
      type: String,
      trim: true,
      default: '08:00 - 22:00',
    },
    is24Hours: {
      type: Boolean,
      default: false,
    },
    location: {
      type: geoPointSchema,
      default: () => ({ type: 'Point', coordinates: [0, 0] }),
    },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      default: 'pending',
      index: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    collection: 'pharmacies',
  }
);

pharmacySchema.index({ location: '2dsphere' });
pharmacySchema.index({ pharmacyName: 'text', 'address.city': 'text' });

module.exports = mongoose.model('Pharmacy', pharmacySchema);
