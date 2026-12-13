const mongoose = require('mongoose');
const { Appointment, Patient, Doctor } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, buildPaginatedResponse } = require('../utils/pagination');
const { createNotification } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');

exports.bookAppointment = asyncHandler(async (req, res) => {
  const { doctorId, appointmentDate, timeSlot, reason } = req.body;

  const patient = await Patient.findOne({ user: req.user._id });
  if (!patient) {
    throw new AppError('Patient profile not found.', 404);
  }

  const doctor = await Doctor.findById(doctorId).populate('user', 'name');
  if (!doctor || doctor.verificationStatus !== 'verified') {
    throw new AppError('Selected doctor is unavailable or not yet verified.', 400);
  }

  const session = await mongoose.startSession();
  let createdAppointment;

  try {
    await session.withTransaction(async () => {
      const conflict = await Appointment.findOne({
        doctor: doctor._id,
        appointmentDate,
        timeSlot,
        status: { $in: ['pending', 'confirmed'] },
      }).session(session);

      if (conflict) {
        throw new AppError('This time slot is already booked. Please select another slot.', 409);
      }

      const [appointment] = await Appointment.create(
        [
          {
            patient: patient._id,
            doctor: doctor._id,
            hospital: doctor.hospitalAffiliation || null,
            appointmentDate,
            timeSlot,
            reason,
            status: 'pending',
          },
        ],
        { session }
      );
      createdAppointment = appointment;
    });
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError('This time slot was just booked by another patient.', 409);
    }
    throw err;
  } finally {
    await session.endSession();
  }

  await Promise.all([
    createNotification(req.app, {
      recipient: doctor.user._id,
      type: 'appointment',
      title: 'New Appointment Request',
      message: `${req.user.name} booked an appointment on ${appointmentDate} at ${timeSlot}.`,
      relatedEntity: { model: 'Appointment', id: createdAppointment._id },
    }),
    createNotification(req.app, {
      recipient: req.user._id,
      type: 'appointment',
      title: 'Appointment Scheduled',
      message: `Your appointment with Dr. ${doctor.user.name} on ${appointmentDate} at ${timeSlot} is pending confirmation.`,
      relatedEntity: { model: 'Appointment', id: createdAppointment._id },
    }),
  ]);

  await logAudit({
    req,
    action: 'APPOINTMENT_BOOKED',
    resourceType: 'Appointment',
    resourceId: createdAppointment._id,
    details: { doctorId, appointmentDate, timeSlot },
  });

  res.status(201).json({
    success: true,
    message: 'Appointment booked successfully.',
    appointment: createdAppointment,
  });
});

exports.listAppointments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { status } = req.query;

  const filter = {};
  if (status) filter.status = status;

  if (req.user.role === 'patient') {
    const patient = await Patient.findOne({ user: req.user._id });
    filter.patient = patient?._id;
  } else if (req.user.role === 'doctor') {
    const doctor = await Doctor.findOne({ user: req.user._id });
    filter.doctor = doctor?._id;
  }

  const [appointments, total] = await Promise.all([
    Appointment.find(filter)
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email phone' } })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name email' } })
      .populate('hospital', 'hospitalName')
      .sort({ appointmentDate: -1, timeSlot: 1 })
      .skip(skip)
      .limit(limit),
    Appointment.countDocuments(filter),
  ]);

  res.json({
    success: true,
    ...buildPaginatedResponse(appointments, total, page, limit),
  });
});

exports.updateAppointmentStatus = asyncHandler(async (req, res) => {
  const { status, consultationNotes, cancellationReason } = req.body;
  const allowedStatuses = ['confirmed', 'completed', 'cancelled'];
  if (!allowedStatuses.includes(status)) {
    throw new AppError('Invalid appointment status update.', 400);
  }

  const appointment = await Appointment.findById(req.params.id)
    .populate('patient')
    .populate('doctor');

  if (!appointment) {
    throw new AppError('Appointment not found.', 404);
  }

  const isPatientOwner = appointment.patient.user.toString() === req.user._id.toString();
  const isDoctorOwner = appointment.doctor.user.toString() === req.user._id.toString();
  if (!isPatientOwner && !isDoctorOwner && req.user.role !== 'admin') {
    throw new AppError('Not authorized to modify this appointment.', 403);
  }

  if (isPatientOwner && status !== 'cancelled') {
    throw new AppError('Patients can only cancel their appointments.', 403);
  }

  appointment.status = status;
  if (consultationNotes) appointment.consultationNotes = consultationNotes;
  if (cancellationReason) appointment.cancellationReason = cancellationReason;
  await appointment.save();

  const notifyUserId = isDoctorOwner ? appointment.patient.user : appointment.doctor.user;
  await createNotification(req.app, {
    recipient: notifyUserId,
    type: 'appointment',
    title: `Appointment ${status.charAt(0).toUpperCase() + status.slice(1)}`,
    message: `Appointment on ${appointment.appointmentDate} at ${appointment.timeSlot} is now ${status}.`,
    relatedEntity: { model: 'Appointment', id: appointment._id },
  });

  res.json({ success: true, message: `Appointment marked as ${status}.`, appointment });
});

exports.rescheduleAppointment = asyncHandler(async (req, res) => {
  const { appointmentDate, timeSlot } = req.body;
  const oldAppointment = await Appointment.findById(req.params.id)
    .populate('patient')
    .populate('doctor');

  if (!oldAppointment) {
    throw new AppError('Appointment not found.', 404);
  }

  const isOwner =
    oldAppointment.patient.user.toString() === req.user._id.toString() ||
    oldAppointment.doctor.user.toString() === req.user._id.toString();

  if (!isOwner && req.user.role !== 'admin') {
    throw new AppError('Not authorized to reschedule this appointment.', 403);
  }

  const session = await mongoose.startSession();
  let newAppointment;

  try {
    await session.withTransaction(async () => {
      const conflict = await Appointment.findOne({
        doctor: oldAppointment.doctor._id,
        appointmentDate,
        timeSlot,
        status: { $in: ['pending', 'confirmed'] },
      }).session(session);

      if (conflict) {
        throw new AppError('Selected reschedule slot is already booked.', 409);
      }

      oldAppointment.status = 'rescheduled';
      await oldAppointment.save({ session });

      const [created] = await Appointment.create(
        [
          {
            patient: oldAppointment.patient._id,
            doctor: oldAppointment.doctor._id,
            hospital: oldAppointment.hospital,
            appointmentDate,
            timeSlot,
            reason: oldAppointment.reason,
            status: 'pending',
            rescheduledFrom: oldAppointment._id,
          },
        ],
        { session }
      );
      newAppointment = created;
    });
  } finally {
    await session.endSession();
  }

  res.status(201).json({
    success: true,
    message: 'Appointment rescheduled successfully.',
    appointment: newAppointment,
  });
});
