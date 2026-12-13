const mongoose = require('mongoose');

const healthRecordSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    source: {
      type: String,
      enum: ['manual_user_entry', 'clinician_entry'],
      default: 'manual_user_entry',
      required: true,
    },
    isVerifiedDeviceReading: {
      type: Boolean,
      default: false,
    },
    vitals: {
      systolicBP: { type: Number, min: 40, max: 300 },
      diastolicBP: { type: Number, min: 20, max: 200 },
      bloodSugarFasting: { type: Number, min: 20, max: 700 },
      bloodSugarPostMeal: { type: Number, min: 20, max: 800 },
      heartRate: { type: Number, min: 25, max: 250 },
      temperatureC: { type: Number, min: 30, max: 45 },
      oxygenSaturation: { type: Number, min: 50, max: 100 },
    },
    alertsTriggered: [
      {
        metric: { type: String },
        severity: { type: String, enum: ['warning', 'critical'] },
        message: { type: String },
      },
    ],
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    recordedAt: {
      type: Date,
      default: Date.now,
      index: true,
      validate: {
        validator: (d) => d <= new Date(Date.now() + 60000),
        message: 'Recorded timestamp cannot be in the future.',
      },
    },
  },
  {
    timestamps: true,
    collection: 'health_records',
  }
);

healthRecordSchema.pre('save', function (next) {
  if (this.source === 'manual_user_entry') {
    this.isVerifiedDeviceReading = false;
  }
  next();
});

healthRecordSchema.index({ patient: 1, recordedAt: -1 });

module.exports = mongoose.model('HealthRecord', healthRecordSchema);
