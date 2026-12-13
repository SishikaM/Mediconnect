const mongoose = require('mongoose');
const { geoPointSchema, VERIFICATION_STATUSES } = require('./shared');

const ambulanceSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    serviceName: {
      type: String,
      required: [true, 'Ambulance service name is required'],
      trim: true,
    },
    vehicleNumber: {
      type: String,
      required: [true, 'Vehicle registration number is required'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    driverName: {
      type: String,
      required: [true, 'Driver name is required'],
      trim: true,
    },
    driverPhone: {
      type: String,
      required: [true, 'Driver contact phone is required'],
      trim: true,
    },
    vehicleType: {
      type: String,
      enum: ['BLS', 'ALS', 'ICU', 'Neonatal'],
      default: 'BLS',
    },
    baseCity: {
      type: String,
      trim: true,
      default: '',
    },
    isAvailable: {
      type: Boolean,
      default: true,
      index: true,
    },
    currentLocation: {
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
    collection: 'ambulances',
  }
);

ambulanceSchema.index({ currentLocation: '2dsphere' });
ambulanceSchema.index({ verificationStatus: 1, isAvailable: 1 });

module.exports = mongoose.model('Ambulance', ambulanceSchema);
