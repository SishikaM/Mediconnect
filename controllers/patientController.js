const {
  Patient,
  Doctor,
  Appointment,
  Prescription,
  MedicalReport,
  HealthRecord,
} = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { logAudit } = require('../services/auditService');

exports.getProfile = asyncHandler(async (req, res) => {
  let patient = await Patient.findOne({ user: req.user._id })
    .populate('user', 'name email phone avatarUrl isEmailVerified')
    .populate({
      path: 'doctorConsents.doctor',
      populate: { path: 'user', select: 'name email' },
    });

  if (!patient) {
    patient = await Patient.create({ user: req.user._id });
    patient = await patient.populate('user', 'name email phone avatarUrl isEmailVerified');
  }

  res.json({ success: true, patient });
});

exports.updateProfile = asyncHandler(async (req, res) => {
  const allowedFields = [
    'dateOfBirth',
    'gender',
    'bloodGroup',
    'address',
    'location',
    'allergies',
    'existingConditions',
    'medicalHistory',
    'emergencyContact',
  ];

  const updates = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }

  const patient = await Patient.findOneAndUpdate(
    { user: req.user._id },
    { $set: updates },
    { new: true, upsert: true, runValidators: true }
  ).populate('user', 'name email phone');

  await logAudit({
    req,
    action: 'PATIENT_PROFILE_UPDATED',
    resourceType: 'Patient',
    resourceId: patient._id,
  });

  res.json({ success: true, message: 'Patient profile updated.', patient });
});

exports.getMedicalHistory = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ user: req.user._id });
  if (!patient) {
    throw new AppError('Patient profile not found.', 404);
  }

  const [appointments, prescriptions, reports, healthRecords] = await Promise.all([
    Appointment.find({ patient: patient._id })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name email' } })
      .sort({ appointmentDate: -1 })
      .limit(25),
    Prescription.find({ patient: patient._id })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } })
      .sort({ issuedAt: -1 })
      .limit(25),
    MedicalReport.find({ patient: patient._id })
      .select('-extractedText')
      .sort({ createdAt: -1 })
      .limit(25),
    HealthRecord.find({ patient: patient._id }).sort({ recordedAt: -1 }).limit(30),
  ]);

  res.json({
    success: true,
    history: {
      profileSummary: {
        bloodGroup: patient.bloodGroup,
        allergies: patient.allergies,
        existingConditions: patient.existingConditions,
        medicalHistory: patient.medicalHistory,
        emergencyContact: patient.emergencyContact,
      },
      appointments,
      prescriptions,
      reports,
      healthRecords,
    },
  });
});

exports.manageDoctorConsent = asyncHandler(async (req, res) => {
  const { doctorId, granted = true, scope = 'full_records' } = req.body;

  const doctor = await Doctor.findById(doctorId);
  if (!doctor) {
    throw new AppError('Doctor not found.', 404);
  }

  const patient = await Patient.findOne({ user: req.user._id });
  if (!patient) {
    throw new AppError('Patient profile not found.', 404);
  }

  const existingIndex = patient.doctorConsents.findIndex(
    (c) => c.doctor.toString() === doctorId
  );

  if (existingIndex >= 0) {
    patient.doctorConsents[existingIndex].granted = Boolean(granted);
    patient.doctorConsents[existingIndex].scope = scope;
    if (granted) {
      patient.doctorConsents[existingIndex].grantedAt = new Date();
      patient.doctorConsents[existingIndex].revokedAt = undefined;
    } else {
      patient.doctorConsents[existingIndex].revokedAt = new Date();
    }
  } else {
    patient.doctorConsents.push({
      doctor: doctorId,
      granted: Boolean(granted),
      scope,
      grantedAt: granted ? new Date() : undefined,
      revokedAt: granted ? undefined : new Date(),
    });
  }

  await patient.save();

  await logAudit({
    req,
    action: granted ? 'CONSENT_GRANTED' : 'CONSENT_REVOKED',
    resourceType: 'Patient',
    resourceId: patient._id,
    details: { doctorId, scope },
  });

  res.json({
    success: true,
    message: granted ? 'Doctor access consent granted.' : 'Doctor access consent revoked.',
    doctorConsents: patient.doctorConsents,
  });
});

exports.getConsentedPatientRecords = asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ user: req.user._id });
  if (!doctor) {
    throw new AppError('Doctor profile not found.', 404);
  }

  const patient = await Patient.findById(req.params.patientId).populate('user', 'name email phone');
  if (!patient) {
    throw new AppError('Patient not found.', 404);
  }

  const consent = patient.doctorConsents.find(
    (c) => c.doctor.toString() === doctor._id.toString() && c.granted
  );

  if (!consent) {
    throw new AppError(
      'Access denied. Patient has not granted consent to share their medical records with you.',
      403
    );
  }

  const [reports, prescriptions, healthRecords] = await Promise.all([
    consent.scope === 'prescriptions_only'
      ? []
      : MedicalReport.find({ patient: patient._id }).sort({ createdAt: -1 }),
    consent.scope === 'reports_only'
      ? []
      : Prescription.find({ patient: patient._id }).sort({ issuedAt: -1 }),
    consent.scope === 'full_records'
      ? HealthRecord.find({ patient: patient._id }).sort({ recordedAt: -1 }).limit(30)
      : [],
  ]);

  await logAudit({
    req,
    action: 'CONSENTED_RECORDS_ACCESSED',
    resourceType: 'Patient',
    resourceId: patient._id,
    details: { doctorId: doctor._id, scope: consent.scope },
  });

  res.json({
    success: true,
    consentScope: consent.scope,
    patient,
    reports,
    prescriptions,
    healthRecords,
  });
});
