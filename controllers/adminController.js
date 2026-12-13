const mongoose = require('mongoose');
const {
  User,
  Patient,
  Doctor,
  Hospital,
  Pharmacy,
  Medicine,
  Appointment,
  EmergencyRequest,
  BloodDonor,
  BloodRequest,
  MedicalReport,
  VerificationRequest,
  AuditLog,
} = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, buildPaginatedResponse } = require('../utils/pagination');
const { createNotification } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');

const MODEL_MAP = {
  Doctor,
  Pharmacy,
  Hospital,
  BloodDonor,
  Ambulance: require('../models/Ambulance'),
};

exports.getDashboardAnalytics = asyncHandler(async (req, res) => {
  const now = new Date();
  const thirtyDaysLater = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const [
    totalPatients,
    totalDoctors,
    totalHospitals,
    totalPharmacies,
    totalBloodDonors,
    totalAppointments,
    pendingVerifications,
    activeEmergencies,
    monthlyAppointments,
    emergencyByStatus,
    bloodRequestStats,
    pharmacyExpiryStats,
  ] = await Promise.all([
    Patient.countDocuments(),
    Doctor.countDocuments(),
    Hospital.countDocuments(),
    Pharmacy.countDocuments(),
    BloodDonor.countDocuments(),
    Appointment.countDocuments(),
    VerificationRequest.countDocuments({ status: 'pending' }),
    EmergencyRequest.countDocuments({ status: { $in: ['Requested', 'Accepted', 'Assigned', 'On the Way'] } }),
    Appointment.aggregate([
      {
        $group: {
          _id: { $substr: ['$appointmentDate', 0, 7] },
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 12 },
    ]),
    EmergencyRequest.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    BloodRequest.aggregate([
      { $group: { _id: '$bloodGroup', requests: { $sum: 1 }, totalUnits: { $sum: '$unitsRequired' } } },
      { $sort: { requests: -1 } },
    ]),
    Medicine.aggregate([
      {
        $group: {
          _id: null,
          totalMedicines: { $sum: 1 },
          lowStockCount: { $sum: { $cond: [{ $lte: ['$stockQuantity', '$lowStockThreshold'] }, 1, 0] } },
          expiringSoonCount: {
            $sum: {
              $cond: [
                { $and: [{ $gt: ['$expiryDate', now] }, { $lte: ['$expiryDate', thirtyDaysLater] }] },
                1,
                0,
              ],
            },
          },
          expiredCount: { $sum: { $cond: [{ $lte: ['$expiryDate', now] }, 1, 0] } },
        },
      },
    ]),
  ]);

  res.json({
    success: true,
    stats: {
      totalPatients,
      totalDoctors,
      totalHospitals,
      totalPharmacies,
      totalBloodDonors,
      totalAppointments,
      pendingVerifications,
      activeEmergencies,
    },
    analytics: {
      monthlyAppointments,
      emergencyByStatus,
      bloodRequestStats,
      pharmacyExpiryStats: pharmacyExpiryStats[0] || {
        totalMedicines: 0,
        lowStockCount: 0,
        expiringSoonCount: 0,
        expiredCount: 0,
      },
    },
  });
});

exports.listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { role, search, verificationStatus } = req.query;

  const filter = {};
  if (role) filter.role = role;
  if (verificationStatus) filter.verificationStatus = verificationStatus;
  if (search) filter.$text = { $search: search };

  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({ success: true, ...buildPaginatedResponse(items, total, page, limit) });
});

exports.toggleUserActive = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new AppError('User not found.', 404);
  if (user._id.toString() === req.user._id.toString()) {
    throw new AppError('You cannot deactivate your own admin account.', 400);
  }

  user.isActive = !user.isActive;
  if (!user.isActive) user.sessionVersion += 1;
  await user.save();

  await logAudit({
    req,
    action: user.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    resourceType: 'User',
    resourceId: user._id,
  });

  res.json({ success: true, message: `User ${user.isActive ? 'activated' : 'deactivated'}.`, user });
});

exports.listVerifications = asyncHandler(async (req, res) => {
  const { status = 'pending', role } = req.query;
  const filter = {};
  if (status !== 'all') filter.status = status;
  if (role) filter.role = role;

  const verifications = await VerificationRequest.find(filter)
    .populate('user', 'name email phone role verificationStatus')
    .sort({ createdAt: -1 })
    .limit(50);

  res.json({ success: true, verifications });
});

exports.processVerification = asyncHandler(async (req, res) => {
  const { status, reviewNotes = '' } = req.body;
  if (!['approved', 'rejected'].includes(status)) {
    throw new AppError('Verification decision must be approved or rejected.', 400);
  }

  const mappedStatus = status === 'approved' ? 'verified' : 'rejected';
  const session = await mongoose.startSession();
  let verification;

  try {
    await session.withTransaction(async () => {
      verification = await VerificationRequest.findById(req.params.id).session(session);
      if (!verification) throw new AppError('Verification request not found.', 404);

      verification.status = status;
      verification.reviewedBy = req.user._id;
      verification.reviewedAt = new Date();
      verification.reviewNotes = reviewNotes;
      await verification.save({ session });

      await User.findByIdAndUpdate(
        verification.user,
        { $set: { verificationStatus: mappedStatus } },
        { session }
      );

      const EntityModel = MODEL_MAP[verification.entityModel];
      if (EntityModel) {
        await EntityModel.findByIdAndUpdate(
          verification.entityId,
          {
            $set: {
              verificationStatus: mappedStatus,
              verifiedBy: req.user._id,
              verifiedAt: new Date(),
            },
          },
          { session }
        );
      }
    });
  } finally {
    await session.endSession();
  }

  await createNotification(req.app, {
    recipient: verification.user,
    type: 'verification',
    title: `Account Verification ${status === 'approved' ? 'Approved' : 'Rejected'}`,
    message:
      status === 'approved'
        ? 'Your healthcare provider credentials have been verified by an administrator.'
        : `Your verification request was rejected. Note: ${reviewNotes || 'Please review your credentials.'}`,
    relatedEntity: { model: 'VerificationRequest', id: verification._id },
  });

  await logAudit({
    req,
    action: `PROVIDER_VERIFICATION_${status.toUpperCase()}`,
    resourceType: 'VerificationRequest',
    resourceId: verification._id,
    details: { role: verification.role, mappedStatus },
  });

  res.json({
    success: true,
    message: `Provider verification ${status}.`,
    verification,
  });
});

exports.listReportsAdmin = asyncHandler(async (req, res) => {
  const reports = await MedicalReport.find()
    .populate({ path: 'patient', populate: { path: 'user', select: 'name email' } })
    .select('-extractedText -filePath')
    .sort({ createdAt: -1 })
    .limit(40);

  res.json({ success: true, reports });
});

exports.listAuditLogs = asyncHandler(async (req, res) => {
  const logs = await AuditLog.find()
    .populate('actor', 'name email role')
    .sort({ createdAt: -1 })
    .limit(60);

  res.json({ success: true, logs });
});
