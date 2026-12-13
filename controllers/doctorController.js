const { Doctor, Appointment, Patient, Prescription } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, buildPaginatedResponse } = require('../utils/pagination');
const { createNotification } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');

exports.listDoctors = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { search, specialization, includeUnverified } = req.query;

  const filter = {};
  if (!(includeUnverified === 'true' && req.user?.role === 'admin')) {
    filter.verificationStatus = 'verified';
  }
  if (specialization) {
    filter.specialization = { $regex: specialization, $options: 'i' };
  }
  if (search) {
    filter.$text = { $search: search };
  }

  const [doctors, total] = await Promise.all([
    Doctor.find(filter)
      .populate('user', 'name email phone avatarUrl verificationStatus')
      .populate('hospitalAffiliation', 'hospitalName address')
      .sort({ experienceYears: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Doctor.countDocuments(filter),
  ]);

  res.json({
    success: true,
    ...buildPaginatedResponse(doctors, total, page, limit),
  });
});

exports.getDoctorById = asyncHandler(async (req, res) => {
  const doctor = await Doctor.findById(req.params.id)
    .populate('user', 'name email phone avatarUrl verificationStatus')
    .populate('hospitalAffiliation', 'hospitalName address contactPhone');

  if (!doctor) {
    throw new AppError('Doctor not found.', 404);
  }

  let bookedSlots = [];
  if (req.query.date) {
    const existing = await Appointment.find({
      doctor: doctor._id,
      appointmentDate: req.query.date,
      status: { $in: ['pending', 'confirmed'] },
    }).select('timeSlot');
    bookedSlots = existing.map((a) => a.timeSlot);
  }

  res.json({ success: true, doctor, bookedSlots });
});

exports.getMyDoctorProfile = asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ user: req.user._id })
    .populate('user', 'name email phone verificationStatus')
    .populate('hospitalAffiliation', 'hospitalName address');

  if (!doctor) {
    throw new AppError('Doctor profile not found.', 404);
  }

  res.json({ success: true, doctor });
});

exports.updateDoctorProfile = asyncHandler(async (req, res) => {
  const allowedFields = [
    'qualification',
    'specialization',
    'experienceYears',
    'hospitalAffiliation',
    'hospitalName',
    'consultationFee',
    'bio',
    'languages',
    'availabilitySchedule',
  ];

  const updates = {};
  for (const field of allowedFields) {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  }

  const doctor = await Doctor.findOneAndUpdate(
    { user: req.user._id },
    { $set: updates },
    { new: true, runValidators: true }
  ).populate('user', 'name email phone verificationStatus');

  if (!doctor) {
    throw new AppError('Doctor profile not found.', 404);
  }

  res.json({ success: true, message: 'Doctor profile updated.', doctor });
});

exports.createPrescription = asyncHandler(async (req, res) => {
  const { appointmentId, diagnosis, medications, notes, followUpDate } = req.body;

  const doctor = await Doctor.findOne({ user: req.user._id });
  if (!doctor) {
    throw new AppError('Doctor profile not found.', 404);
  }

  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) {
    throw new AppError('Appointment not found.', 404);
  }

  if (appointment.doctor.toString() !== doctor._id.toString()) {
    throw new AppError('You can only issue prescriptions for your own appointments.', 403);
  }

  const prescription = await Prescription.create({
    appointment: appointment._id,
    patient: appointment.patient,
    doctor: doctor._id,
    diagnosis,
    medications,
    notes: notes || '',
    followUpDate: followUpDate || null,
  });

  appointment.status = 'completed';
  appointment.consultationNotes = notes || appointment.consultationNotes;
  if (followUpDate) appointment.followUpDate = followUpDate;
  await appointment.save();

  const patient = await Patient.findById(appointment.patient);
  if (patient) {
    await createNotification(req.app, {
      recipient: patient.user,
      type: 'appointment',
      title: 'New Prescription Issued',
      message: `Dr. ${req.user.name} issued a prescription for your visit on ${appointment.appointmentDate}.`,
      relatedEntity: { model: 'Prescription', id: prescription._id },
    });
  }

  await logAudit({
    req,
    action: 'PRESCRIPTION_CREATED',
    resourceType: 'Prescription',
    resourceId: prescription._id,
    details: { appointmentId: appointment._id },
  });

  res.status(201).json({ success: true, message: 'Prescription issued.', prescription });
});

exports.listPrescriptions = asyncHandler(async (req, res) => {
  let filter = {};
  if (req.user.role === 'doctor') {
    const doctor = await Doctor.findOne({ user: req.user._id });
    filter = { doctor: doctor?._id };
  } else if (req.user.role === 'patient') {
    const patient = await Patient.findOne({ user: req.user._id });
    filter = { patient: patient?._id };
  }

  const prescriptions = await Prescription.find(filter)
    .populate({ path: 'doctor', populate: { path: 'user', select: 'name email' } })
    .populate({ path: 'patient', populate: { path: 'user', select: 'name email' } })
    .sort({ issuedAt: -1 });

  res.json({ success: true, prescriptions });
});
