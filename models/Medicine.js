const mongoose = require('mongoose');

const medicineSchema = new mongoose.Schema(
  {
    pharmacy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Pharmacy',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Medicine name is required'],
      trim: true,
    },
    genericName: {
      type: String,
      required: [true, 'Generic name is required'],
      trim: true,
    },
    brandName: {
      type: String,
      trim: true,
      default: '',
    },
    category: {
      type: String,
      required: true,
      enum: [
        'Analgesic',
        'Antibiotic',
        'Antidiabetic',
        'Antihypertensive',
        'Cardiac',
        'Respiratory',
        'Gastrointestinal',
        'Vitamin & Supplement',
        'Dermatology',
        'Emergency',
        'Other',
      ],
      default: 'Other',
      index: true,
    },
    batchNumber: {
      type: String,
      required: [true, 'Batch number is required'],
      trim: true,
    },
    manufacturingDate: {
      type: Date,
      required: [true, 'Manufacturing date is required'],
      validate: {
        validator: (d) => d <= new Date(),
        message: 'Manufacturing date cannot be in the future.',
      },
    },
    expiryDate: {
      type: Date,
      required: [true, 'Expiry date is required'],
      validate: {
        validator: function (d) {
          return !this.manufacturingDate || d > this.manufacturingDate;
        },
        message: 'Expiry date must be after manufacturing date.',
      },
      index: true,
    },
    stockQuantity: {
      type: Number,
      required: true,
      min: [0, 'Stock quantity cannot be negative'],
    },
    lowStockThreshold: {
      type: Number,
      default: 15,
      min: 1,
    },
    unitPrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    requiresPrescription: {
      type: Boolean,
      default: false,
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    collection: 'medicines',
  }
);

medicineSchema.index({ pharmacy: 1, batchNumber: 1 }, { unique: true });
medicineSchema.index({ pharmacy: 1, stockQuantity: 1 });
medicineSchema.index({ expiryDate: 1, stockQuantity: 1 });
medicineSchema.index({ name: 'text', genericName: 'text', brandName: 'text', category: 'text' });

module.exports = mongoose.model('Medicine', medicineSchema);
