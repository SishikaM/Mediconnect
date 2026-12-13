const { Hospital, Doctor, EmergencyRequest } = require('../models');
const { buildGeoNearPipeline } = require('../models/shared');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, buildPaginatedResponse } = require('../utils/pagination');
const { logAudit } = require('../services/auditService');

exports.listHospitals = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { search, lng, lat, maxDistanceKm = 30, icuOnly } = req.query;

  const baseMatch = { verificationStatus: 'verified' };
  if (icuOnly === 'true') {
    baseMatch['beds.icuAvailable'] = { $gt: 0 };
  }

  if (lng !== undefined && lat !== undefined) {
    const nearby = await Hospital.aggregate([
      ...buildGeoNearPipeline({
        longitude: lng,
        latitude: lat,
        maxDistanceMeters: Number(maxDistanceKm) * 1000,
        match: baseMatch,
      }),
      { $skip: skip },
      { $limit: limit },
    ]);
    return res.json({ success: true, items: nearby, geospatial: true });
  }

  if (search) baseMatch.$text = { $search: search };

  const [items, total] = await Promise.all([
    Hospital.find(baseMatch)
      .populate('user', 'name email phone verificationStatus')
      .sort({ 'beds.icuAvailable': -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Hospital.countDocuments(baseMatch),
  ]);

  res.json({ success: true, ...buildPaginatedResponse(items, total, page, limit) });
});

exports.getHospitalById = asyncHandler(async (req, res) => {
  const hospital = await Hospital.findById(req.params.id).populate(
    'user',
    'name email phone verificationStatus'
  );
  if (!hospital) throw new AppError('Hospital not found.', 404);

  const doctors = await Doctor.find({
    hospitalAffiliation: hospital._id,
    verificationStatus: 'verified',
  }).populate('user', 'name email');

  res.json({ success: true, hospital, doctors });
});

exports.getMyHospitalProfile = asyncHandler(async (req, res) => {
  const hospital = await Hospital.findOne({ user: req.user._id }).populate(
    'user',
    'name email phone verificationStatus'
  );
  if (!hospital) throw new AppError('Hospital profile not found.', 404);

  const [doctors, emergencyAdmissions] = await Promise.all([
    Doctor.find({ hospitalAffiliation: hospital._id }).populate('user', 'name email'),
    EmergencyRequest.find({ assignedHospital: hospital._id })
      .sort({ createdAt: -1 })
      .limit(20),
  ]);

  res.json({ success: true, hospital, doctors, emergencyAdmissions });
});

exports.updateHospitalProfile = asyncHandler(async (req, res) => {
  const allowed = [
    'hospitalName',
    'address',
    'contactPhone',
    'departments',
    'location',
    'emergencyAdmissionEnabled',
  ];
  const updates = {};
  for (const field of allowed) {
    if (req.body[field] !== undefined) updates[field] = req.body[field];
  }

  const hospital = await Hospital.findOneAndUpdate(
    { user: req.user._id },
    { $set: updates },
    { new: true, runValidators: true }
  );
  if (!hospital) throw new AppError('Hospital profile not found.', 404);

  res.json({ success: true, message: 'Hospital profile updated.', hospital });
});

exports.updateBedAvailability = asyncHandler(async (req, res) => {
  const hospital = await Hospital.findById(req.params.id);
  if (!hospital) throw new AppError('Hospital not found.', 404);

  if (hospital.user.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    throw new AppError('Only the owning hospital or an admin can update bed availability.', 403);
  }

  const { generalTotal, generalAvailable, icuTotal, icuAvailable, emergencyAdmissionEnabled } = req.body;

  if (generalTotal !== undefined) hospital.beds.generalTotal = Number(generalTotal);
  if (generalAvailable !== undefined) hospital.beds.generalAvailable = Number(generalAvailable);
  if (icuTotal !== undefined) hospital.beds.icuTotal = Number(icuTotal);
  if (icuAvailable !== undefined) hospital.beds.icuAvailable = Number(icuAvailable);
  if (emergencyAdmissionEnabled !== undefined) {
    hospital.emergencyAdmissionEnabled = Boolean(emergencyAdmissionEnabled);
  }
  hospital.beds.lastUpdatedAt = new Date();

  await hospital.save();

  await logAudit({
    req,
    action: 'HOSPITAL_BEDS_UPDATED',
    resourceType: 'Hospital',
    resourceId: hospital._id,
    details: { beds: hospital.beds },
  });

  res.json({
    success: true,
    message: 'Hospital bed availability updated with timestamp.',
    hospital,
  });
});
