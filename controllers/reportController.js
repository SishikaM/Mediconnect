const fs = require('fs');
const { MedicalReport, Patient, Doctor } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { extractPdfText, analyzeMedicalReportText } = require('../services/geminiService');
const { logAudit } = require('../services/auditService');

exports.uploadReport = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new AppError('Please upload a PDF medical report file.', 400);
  }

  const patient = await Patient.findOne({ user: req.user._id });
  if (!patient) {
    throw new AppError('Patient profile not found.', 404);
  }

  let extractedText = '';
  try {
    extractedText = await extractPdfText(req.file.path);
  } catch (err) {
    console.warn('[Report Upload] PDF text extraction warning:', err.message);
  }

  const report = await MedicalReport.create({
    patient: patient._id,
    uploadedBy: req.user._id,
    title: req.body.title || req.file.originalname.replace(/\.pdf$/i, ''),
    reportType: req.body.reportType || 'blood_test',
    reportDate: req.body.reportDate || new Date(),
    fileName: req.file.originalname,
    filePath: req.file.path,
    fileSize: req.file.size,
    mimeType: req.file.mimetype,
    extractedText,
  });

  await logAudit({
    req,
    action: 'MEDICAL_REPORT_UPLOADED',
    resourceType: 'MedicalReport',
    resourceId: report._id,
  });

  res.status(201).json({
    success: true,
    message: 'Medical report uploaded and PDF text extracted.',
    report,
  });
});

exports.listReports = asyncHandler(async (req, res) => {
  let filter = {};
  if (req.user.role === 'patient') {
    const patient = await Patient.findOne({ user: req.user._id });
    filter.patient = patient?._id;
  } else if (req.user.role === 'doctor') {
    const doctor = await Doctor.findOne({ user: req.user._id });
    if (req.query.patientId) {
      const patient = await Patient.findById(req.query.patientId);
      const hasConsent = patient?.doctorConsents.some(
        (c) => c.doctor.toString() === doctor?._id.toString() && c.granted && c.scope !== 'prescriptions_only'
      );
      if (!hasConsent) {
        throw new AppError('Patient consent is required to view medical reports.', 403);
      }
      filter.patient = patient._id;
    } else {
      filter.sharedWithDoctors = doctor?._id;
    }
  }

  const reports = await MedicalReport.find(filter)
    .sort({ createdAt: -1 })
    .select('-filePath');

  res.json({ success: true, reports });
});

exports.getReportById = asyncHandler(async (req, res) => {
  const report = await MedicalReport.findById(req.params.id).populate('patient');
  if (!report) {
    throw new AppError('Medical report not found.', 404);
  }

  const isOwner = report.patient.user.toString() === req.user._id.toString();
  let isConsentedDoctor = false;

  if (req.user.role === 'doctor') {
    const doctor = await Doctor.findOne({ user: req.user._id });
    isConsentedDoctor = report.patient.doctorConsents.some(
      (c) => c.doctor.toString() === doctor?._id.toString() && c.granted && c.scope !== 'prescriptions_only'
    );
  }

  if (!isOwner && !isConsentedDoctor && req.user.role !== 'admin') {
    throw new AppError('You are not authorized to access this medical report.', 403);
  }

  res.json({ success: true, report });
});

exports.analyzeReport = asyncHandler(async (req, res) => {
  const report = await MedicalReport.findById(req.params.id).populate('patient');
  if (!report) {
    throw new AppError('Medical report not found.', 404);
  }

  const isOwner = report.patient.user.toString() === req.user._id.toString();
  if (!isOwner && req.user.role !== 'admin') {
    throw new AppError('Only the report owner can trigger AI analysis.', 403);
  }

  if (!report.extractedText && fs.existsSync(report.filePath)) {
    report.extractedText = await extractPdfText(report.filePath);
  }

  const analysis = await analyzeMedicalReportText(report.extractedText, report.title);
  report.aiAnalysis = analysis;
  await report.save();

  await logAudit({
    req,
    action: 'AI_REPORT_ANALYZED',
    resourceType: 'MedicalReport',
    resourceId: report._id,
  });

  res.json({
    success: true,
    message: 'AI report explanation generated.',
    aiAnalysis: report.aiAnalysis,
  });
});

exports.downloadAnalysisSummary = asyncHandler(async (req, res) => {
  const report = await MedicalReport.findById(req.params.id).populate('patient');
  if (!report) {
    throw new AppError('Medical report not found.', 404);
  }

  const isOwner = report.patient.user.toString() === req.user._id.toString();
  if (!isOwner && req.user.role !== 'admin') {
    throw new AppError('Not authorized to download this report summary.', 403);
  }

  const a = report.aiAnalysis || {};
  const lines = [
    `MEDICONNECT AI – REPORT EXPLANATION SUMMARY`,
    `Title: ${report.title}`,
    `Report Type: ${report.reportType}`,
    `Date: ${new Date(report.reportDate).toLocaleDateString()}`,
    `Analyzed At: ${a.analyzedAt ? new Date(a.analyzedAt).toISOString() : 'Not analyzed yet'}`,
    ``,
    `SUMMARY:`,
    a.summary || 'No AI analysis available yet.',
    ``,
    ...(a.isReportIncomplete ? [`COMPLETENESS NOTICE: ${a.completenessNote}`, ``] : []),
    `EXTRACTED PARAMETERS:`,
    ...(a.parameters || []).map(
      (p) =>
        `- ${p.name}: ${p.measuredValue} ${p.unit || ''} | Ref: ${p.referenceRange} | Status: ${p.status.toUpperCase()} — ${p.explanation}`
    ),
    ``,
    `DISCLAIMER:`,
    a.disclaimer ||
      'Informational only. Not a medical diagnosis. Consult a qualified physician.',
  ];

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${report.title.replace(/[^a-z0-9_-]/gi, '_')}_AI_Summary.txt"`
  );
  res.send(lines.join('\n'));
});
