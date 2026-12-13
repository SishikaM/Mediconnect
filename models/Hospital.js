const mongoose = require('mongoose');
const { geoPointSchema, VERIFICATION_STATUSES } = require('./shared');

const hospitalSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    hospitalName: {
      type: String,
      required: [true, 'Hospital name is required'],
      trim: true,
    },
    registrationNumber: {
      type: String,
      required: [true, 'Hospital registration number is required'],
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
    location: {
      type: geoPointSchema,
      default: () => ({ type: 'Point', coordinates: [0, 0] }),
    },
    departments: [{ type: String, trim: true }],
    beds: {
      generalTotal: { type: Number, default: 0, min: 0 },
      generalAvailable: {
        type: Number,
        default: 0,
        min: 0,
        validate: {
          validator: function (val) {
            return val <= (this.beds?.generalTotal ?? val);
          },
          message: 'Available general beds cannot exceed total general beds.',
        },
      },
      icuTotal: { type: Number, default: 0, min: 0 },
      icuAvailable: {
        type: Number,
        default: 0,
        min: 0,
        validate: {
          validator: function (val) {
            return val <= (this.beds?.icuTotal ?? val);
          },
          message: 'Available ICU beds cannot exceed total ICU beds.',
        },
      },
      lastUpdatedAt: { type: Date, default: null },
    },
    emergencyAdmissionEnabled: {
      type: Boolean,
      default: true,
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
    collection: 'hospitals',
  }
);

hospitalSchema.index({ location: '2dsphere' });
hospitalSchema.index({ hospitalName: 'text', 'address.city': 'text', departments: 'text' });
hospitalSchema.index({ verificationStatus: 1, 'beds.icuAvailable': 1 });

module.exports = mongoose.model('Hospital', hospitalSchema);
