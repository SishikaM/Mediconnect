const mongoose = require('mongoose');
const { EmergencyRequest, Patient, Hospital, Ambulance } = require('../models');
const { buildGeoNearPipeline } = require('../models/shared');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { createNotification, emitRoleEvent } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');

exports.createEmergencyRequest = asyncHandler(async (req, res) => {
  const {
    emergencyType,
    description,
    contactPhone,
    shareLocationConsent,
    coordinates,
    address,
    assignedHospitalId,
  } = req.body;

  const patient = await Patient.findOne({ user: req.user._id });
  if (!patient) throw new AppError('Patient profile not found.', 404);

  const location =
    shareLocationConsent && Array.isArray(coordinates) && coordinates.length === 2
      ? { type: 'Point', coordinates: [Number(coordinates[0]), Number(coordinates[1])] }
      : { type: 'Point', coordinates: [0, 0] };

  const emergency = await EmergencyRequest.create({
    patient: patient._id,
    requestedByUser: req.user._id,
    patientName: req.user.name,
    contactPhone: contactPhone || req.user.phone || patient.emergencyContact?.phone || 'Not Provided',
    emergencyType: emergencyType || 'Other',
    description: description || '',
    shareLocationConsent: Boolean(shareLocationConsent),
    location,
    address: shareLocationConsent ? address || '' : 'Location sharing not consented',
    assignedHospital: assignedHospitalId || null,
    status: 'Requested',
    statusHistory: [
      {
        status: 'Requested',
        updatedBy: req.user._id,
        note: 'Emergency SOS created by patient.',
      },
    ],
  });

  emitRoleEvent(req.app, 'ambulance', 'emergency:new', emergency);
  emitRoleEvent(req.app, 'hospital', 'emergency:new', emergency);
  emitRoleEvent(req.app, 'admin', 'emergency:new', emergency);

  if (assignedHospitalId) {
    const hospital = await Hospital.findById(assignedHospitalId);
    if (hospital) {
      await createNotification(req.app, {
        recipient: hospital.user,
        type: 'emergency',
        title: 'Incoming Emergency Alert',
        message: `Emergency SOS (${emergency.emergencyType}) requested by ${req.user.name}.`,
        relatedEntity: { model: 'EmergencyRequest', id: emergency._id },
      });
    }
  }

  await logAudit({
    req,
    action: 'EMERGENCY_SOS_CREATED',
    resourceType: 'EmergencyRequest',
    resourceId: emergency._id,
    details: { emergencyType: emergency.emergencyType, shareLocationConsent: emergency.shareLocationConsent },
  });

  res.status(201).json({
    success: true,
    message: 'Emergency request submitted. Awaiting confirmation from ambulance/hospital service.',
    emergency,
  });
});

exports.listEmergencies = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'patient') {
    filter.requestedByUser = req.user._id;
  } else if (req.user.role === 'hospital') {
    const hospital = await Hospital.findOne({ user: req.user._id });
    filter.$or = [{ assignedHospital: hospital?._id }, { status: 'Requested' }];
  } else if (req.user.role === 'ambulance') {
    const ambulance = await Ambulance.findOne({ user: req.user._id });
    filter.$or = [{ assignedAmbulance: ambulance?._id }, { status: { $in: ['Requested', 'Accepted'] } }];
  }

  const emergencies = await EmergencyRequest.find(filter)
    .populate('assignedHospital', 'hospitalName contactPhone address beds')
    .populate('assignedAmbulance', 'serviceName vehicleNumber driverName driverPhone vehicleType')
    .sort({ createdAt: -1 })
    .limit(50);

  res.json({ success: true, emergencies });
});

exports.findNearbyEmergencySupport = asyncHandler(async (req, res) => {
  const { lng, lat, maxDistanceKm = 25 } = req.query;
  if (lng === undefined || lat === undefined) {
    throw new AppError('Longitude (lng) and latitude (lat) are required for geospatial search.', 400);
  }

  const maxDistanceMeters = Number(maxDistanceKm) * 1000;

  const [hospitals, ambulances] = await Promise.all([
    Hospital.aggregate([
      ...buildGeoNearPipeline({
        longitude: lng,
        latitude: lat,
        maxDistanceMeters,
        match: { verificationStatus: 'verified', emergencyAdmissionEnabled: true },
      }),
      { $limit: 10 },
    ]),
    Ambulance.aggregate([
      ...buildGeoNearPipeline({
        longitude: lng,
        latitude: lat,
        maxDistanceMeters,
        match: { verificationStatus: 'verified', isAvailable: true },
      }),
      { $limit: 10 },
    ]),
  ]);

  res.json({ success: true, nearby: { hospitals, ambulances } });
});

exports.updateEmergencyStatus = asyncHandler(async (req, res) => {
  const { status, note, hospitalId, ambulanceId } = req.body;
  const validStatuses = ['Requested', 'Accepted', 'Assigned', 'On the Way', 'Completed', 'Cancelled'];
  if (!validStatuses.includes(status)) {
    throw new AppError('Invalid emergency status.', 400);
  }

  const session = await mongoose.startSession();
  let updatedEmergency;

  try {
    await session.withTransaction(async () => {
      const emergency = await EmergencyRequest.findById(req.params.id).session(session);
      if (!emergency) throw new AppError('Emergency request not found.', 404);

      if (req.user.role === 'patient' && status !== 'Cancelled') {
        throw new AppError('Patients can only cancel their emergency request.', 403);
      }

      if (req.user.role === 'ambulance' && ['Accepted', 'Assigned', 'On the Way'].includes(status)) {
        const myAmb = await Ambulance.findOne({ user: req.user._id }).session(session);
        if (myAmb) {
          emergency.assignedAmbulance = myAmb._id;
          myAmb.isAvailable = false;
          await myAmb.save({ session });
        }
      }

      if (ambulanceId) {
        const amb = await Ambulance.findById(ambulanceId).session(session);
        if (!amb || !amb.isAvailable) {
          throw new AppError('Selected ambulance is unavailable.', 409);
        }
        emergency.assignedAmbulance = amb._id;
        amb.isAvailable = false;
        await amb.save({ session });
      }

      if (hospitalId) {
        emergency.assignedHospital = hospitalId;
      } else if (req.user.role === 'hospital') {
        const myHosp = await Hospital.findOne({ user: req.user._id }).session(session);
        if (myHosp) emergency.assignedHospital = myHosp._id;
      }

      if (['Completed', 'Cancelled'].includes(status) && emergency.assignedAmbulance) {
        await Ambulance.findByIdAndUpdate(
          emergency.assignedAmbulance,
          { $set: { isAvailable: true } },
          { session }
        );
      }

      emergency.status = status;
      emergency.statusHistory.push({
        status,
        updatedBy: req.user._id,
        note: note || `Status updated to ${status}`,
      });

      updatedEmergency = await emergency.save({ session });
    });
  } finally {
    await session.endSession();
  }

  await createNotification(req.app, {
    recipient: updatedEmergency.requestedByUser,
    type: 'emergency',
    title: `Emergency Update: ${updatedEmergency.status}`,
    message: `Your emergency request status is now "${updatedEmergency.status}".`,
    relatedEntity: { model: 'EmergencyRequest', id: updatedEmergency._id },
  });

  res.json({
    success: true,
    message: `Emergency status updated to ${updatedEmergency.status}.`,
    emergency: updatedEmergency,
  });
});

exports.getMyAmbulanceProfile = asyncHandler(async (req, res) => {
  const ambulance = await Ambulance.findOne({ user: req.user._id }).populate(
    'user',
    'name email phone verificationStatus'
  );
  if (!ambulance) throw new AppError('Ambulance profile not found.', 404);
  res.json({ success: true, ambulance });
});

exports.updateAmbulanceProfile = asyncHandler(async (req, res) => {
  const allowed = [
    'serviceName',
    'driverName',
    'driverPhone',
    'vehicleType',
    'baseCity',
    'isAvailable',
    'currentLocation',
  ];
  const updates = {};
  for (const field of allowed) {
    if (req.body[field] !== undefined) updates[field] = req.body[field];
  }

  const ambulance = await Ambulance.findOneAndUpdate(
    { user: req.user._id },
    { $set: updates },
    { new: true, runValidators: true }
  );
  if (!ambulance) throw new AppError('Ambulance profile not found.', 404);

  res.json({ success: true, message: 'Ambulance profile updated.', ambulance });
});
