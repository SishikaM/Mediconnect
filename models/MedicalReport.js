const mongoose = require('mongoose');

const analyzedParameterSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    measuredValue: { type: String, required: true, trim: true },
    unit: { type: String, trim: true, default: '' },
    referenceRange: { type: String, trim: true, default: 'Not supplied in report' },
    status: {
      type: String,
      enum: ['normal', 'high', 'low', 'abnormal', 'undetermined'],
      default: 'undetermined',
    },
    explanation: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const medicalReportSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: [true, 'Report title is required'],
      trim: true,
    },
    reportType: {
      type: String,
      enum: ['blood_test', 'imaging', 'pathology', 'cardiac', 'discharge_summary', 'other'],
      default: 'blood_test',
    },
    reportDate: {
      type: Date,
      default: Date.now,
    },
    fileName: {
      type: String,
      required: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    fileSize: {
      type: Number,
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    extractedText: {
      type: String,
      default: '',
    },
    aiAnalysis: {
      summary: { type: String, default: '' },
      parameters: { type: [analyzedParameterSchema], default: [] },
      abnormalFindings: [{ type: String }],
      terminologyGuide: [
        {
          term: { type: String },
          plainExplanation: { type: String },
        },
      ],
      isReportIncomplete: { type: Boolean, default: false },
      completenessNote: { type: String, default: '' },
      disclaimer: {
        type: String,
        default:
          'This AI-generated explanation is strictly informational and does not constitute a medical diagnosis. Please consult a qualified physician.',
      },
      modelUsed: { type: String, default: '' },
      analyzedAt: { type: Date, default: null },
    },
    sharedWithDoctors: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Doctor',
      },
    ],
  },
  {
    timestamps: true,
    collection: 'medical_reports',
  }
);

medicalReportSchema.index({ patient: 1, createdAt: -1 });
medicalReportSchema.index({ title: 'text', 'aiAnalysis.summary': 'text' });

module.exports = mongoose.model('MedicalReport', medicalReportSchema);
