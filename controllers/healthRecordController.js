const { HealthRecord, Patient } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { createNotification } = require('../services/notificationService');

const evaluateClinicianThresholds = (vitals = {}) => {
  const alerts = [];
  if (vitals.systolicBP >= 140 || vitals.diastolicBP >= 90) {
    alerts.push({
      metric: 'Blood Pressure',
      severity: vitals.systolicBP >= 180 || vitals.diastolicBP >= 120 ? 'critical' : 'warning',
      message: `Elevated BP (${vitals.systolicBP}/${vitals.diastolicBP} mmHg) exceeds standard threshold (140/90).`,
    });
  }
  if (vitals.oxygenSaturation && vitals.oxygenSaturation < 94) {
    alerts.push({
      metric: 'Oxygen Saturation',
      severity: vitals.oxygenSaturation < 90 ? 'critical' : 'warning',
      message: `Low SpO2 (${vitals.oxygenSaturation}%) below 94% threshold.`,
    });
  }
  if (vitals.heartRate && (vitals.heartRate > 110 || vitals.heartRate < 50)) {
    alerts.push({
      metric: 'Heart Rate',
      severity: vitals.heartRate > 130 || vitals.heartRate < 40 ? 'critical' : 'warning',
      message: `Heart rate (${vitals.heartRate} bpm) outside standard resting range (50-110 bpm).`,
    });
  }
  if (vitals.temperatureC && vitals.temperatureC >= 38.0) {
    alerts.push({
      metric: 'Body Temperature',
      severity: vitals.temperatureC >= 39.5 ? 'critical' : 'warning',
      message: `Fever detected (${vitals.temperatureC}°C >= 38.0°C).`,
    });
  }
  if (vitals.bloodSugarFasting && vitals.bloodSugarFasting >= 126) {
    alerts.push({
      metric: 'Fasting Blood Sugar',
      severity: vitals.bloodSugarFasting >= 200 ? 'critical' : 'warning',
      message: `Fasting glucose (${vitals.bloodSugarFasting} mg/dL) exceeds 126 mg/dL threshold.`,
    });
  }
  return alerts;
};

exports.addHealthRecord = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ user: req.user._id });
  if (!patient) throw new AppError('Patient profile not found.', 404);

  const { vitals, notes, recordedAt } = req.body;
  const alertsTriggered = evaluateClinicianThresholds(vitals);

  const record = await HealthRecord.create({
    patient: patient._id,
    recordedBy: req.user._id,
    source: 'manual_user_entry',
    isVerifiedDeviceReading: false,
    vitals,
    notes: notes || '',
    alertsTriggered,
    recordedAt: recordedAt || new Date(),
  });

  if (alertsTriggered.length > 0) {
    await createNotification(req.app, {
      recipient: req.user._id,
      type: 'health_alert',
      title: 'Health Threshold Alert (Manual Entry)',
      message: alertsTriggered.map((a) => a.message).join(' '),
      relatedEntity: { model: 'HealthRecord', id: record._id },
    });
  }

  res.status(201).json({
    success: true,
    message: 'Manual health reading recorded (marked as user-entered, non-device reading).',
    record,
  });
});

exports.getHealthRecords = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ user: req.user._id });
  if (!patient) throw new AppError('Patient profile not found.', 404);

  const records = await HealthRecord.find({ patient: patient._id })
    .sort({ recordedAt: -1 })
    .limit(60);

  const trends = await HealthRecord.aggregate([
    { $match: { patient: patient._id } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$recordedAt' } },
        avgSystolicBP: { $avg: '$vitals.systolicBP' },
        avgDiastolicBP: { $avg: '$vitals.diastolicBP' },
        avgHeartRate: { $avg: '$vitals.heartRate' },
        avgSpO2: { $avg: '$vitals.oxygenSaturation' },
        avgFastingSugar: { $avg: '$vitals.bloodSugarFasting' },
      },
    },
    { $sort: { _id: 1 } },
    { $limit: 30 },
  ]);

  res.json({ success: true, records, trends });
});
