const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const env = require('../config/env');
const {
  User,
  Patient,
  Doctor,
  Hospital,
  Pharmacy,
  Ambulance,
  BloodDonor,
  VerificationRequest,
} = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { logAudit } = require('../services/auditService');
const { sendEmail } = require('../services/emailService');
const { createNotification } = require('../services/notificationService');

const signToken = (user) =>
  jwt.sign(
    { id: user._id, role: user.role, sv: user.sessionVersion },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

const sanitizeUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  verificationStatus: user.verificationStatus,
  isEmailVerified: user.isEmailVerified,
  isActive: user.isActive,
  avatarUrl: user.avatarUrl,
  lastLoginAt: user.lastLoginAt,
  createdAt: user.createdAt,
});

const createRoleProfile = async (user, body, session) => {
  const opts = { session };
  const coords = body.coordinates && Array.isArray(body.coordinates) ? body.coordinates : [0, 0];
  const geoLocation = { type: 'Point', coordinates: coords };

  switch (user.role) {
    case 'patient':
      return Patient.create(
        [
          {
            user: user._id,
            bloodGroup: body.bloodGroup || '',
            gender: body.gender || 'prefer_not_to_say',
            location: geoLocation,
          },
        ],
        opts
      );

    case 'doctor': {
      const [doc] = await Doctor.create(
        [
          {
            user: user._id,
            qualification: body.qualification || 'MBBS',
            specialization: body.specialization || 'General Medicine',
            licenseNumber: body.licenseNumber || `DOC-${Date.now()}`,
            experienceYears: Number(body.experienceYears) || 0,
            hospitalName: body.hospitalName || '',
            consultationFee: Number(body.consultationFee) || 0,
          },
        ],
        opts
      );
      await VerificationRequest.create(
        [
          {
            user: user._id,
            role: 'doctor',
            entityModel: 'Doctor',
            entityId: doc._id,
            credentialsSummary: `${doc.qualification} | ${doc.specialization} | License: ${doc.licenseNumber}`,
          },
        ],
        opts
      );
      return doc;
    }

    case 'hospital': {
      const [hosp] = await Hospital.create(
        [
          {
            user: user._id,
            hospitalName: body.hospitalName || user.name,
            registrationNumber: body.registrationNumber || `HOSP-${Date.now()}`,
            contactPhone: body.phone || '',
            address: body.address || {},
            location: geoLocation,
            departments: body.departments || ['General Medicine', 'Emergency'],
          },
        ],
        opts
      );
      await VerificationRequest.create(
        [
          {
            user: user._id,
            role: 'hospital',
            entityModel: 'Hospital',
            entityId: hosp._id,
            credentialsSummary: `${hosp.hospitalName} | Reg: ${hosp.registrationNumber}`,
          },
        ],
        opts
      );
      return hosp;
    }

    case 'pharmacy': {
      const [pharm] = await Pharmacy.create(
        [
          {
            user: user._id,
            pharmacyName: body.pharmacyName || user.name,
            licenseNumber: body.licenseNumber || `PHARM-${Date.now()}`,
            contactPhone: body.phone || '',
            address: body.address || {},
            location: geoLocation,
          },
        ],
        opts
      );
      await VerificationRequest.create(
        [
          {
            user: user._id,
            role: 'pharmacy',
            entityModel: 'Pharmacy',
            entityId: pharm._id,
            credentialsSummary: `${pharm.pharmacyName} | License: ${pharm.licenseNumber}`,
          },
        ],
        opts
      );
      return pharm;
    }

    case 'ambulance': {
      const [amb] = await Ambulance.create(
        [
          {
            user: user._id,
            serviceName: body.serviceName || user.name,
            vehicleNumber: body.vehicleNumber || `AMB-${Date.now()}`,
            driverName: body.driverName || user.name,
            driverPhone: body.phone || '0000000000',
            vehicleType: body.vehicleType || 'BLS',
            baseCity: body.city || '',
            currentLocation: geoLocation,
          },
        ],
        opts
      );
      await VerificationRequest.create(
        [
          {
            user: user._id,
            role: 'ambulance',
            entityModel: 'Ambulance',
            entityId: amb._id,
            credentialsSummary: `${amb.serviceName} | Vehicle: ${amb.vehicleNumber} (${amb.vehicleType})`,
          },
        ],
        opts
      );
      return amb;
    }

    case 'blood_donor': {
      const [donor] = await BloodDonor.create(
        [
          {
            user: user._id,
            bloodGroup: body.bloodGroup || 'O+',
            city: body.city || '',
            state: body.state || '',
            location: geoLocation,
            consentToShareContact: Boolean(body.consentToShareContact),
          },
        ],
        opts
      );
      await VerificationRequest.create(
        [
          {
            user: user._id,
            role: 'blood_donor',
            entityModel: 'BloodDonor',
            entityId: donor._id,
            credentialsSummary: `Blood Group: ${donor.bloodGroup} | City: ${donor.city || 'N/A'}`,
          },
        ],
        opts
      );
      return donor;
    }

    default:
      return null;
  }
};

exports.register = asyncHandler(async (req, res) => {
  const { name, email, password, phone, role } = req.body;

  const existing = await User.findOne({ email });
  if (existing) {
    throw new AppError('An account with this email already exists.', 409);
  }

  if (role === 'admin') {
    const adminCount = await User.countDocuments({ role: 'admin' });
    if (adminCount > 0) {
      throw new AppError('Additional administrator accounts can only be provisioned by an existing administrator.', 403);
    }
  }

  const session = await mongoose.startSession();
  let createdUser;

  try {
    await session.withTransaction(async () => {
      const [user] = await User.create(
        [{ name, email, password, phone: phone || '', role }],
        { session }
      );
      await createRoleProfile(user, req.body, session);
      createdUser = user;
    });
  } finally {
    await session.endSession();
  }

  const token = signToken(createdUser);

  await logAudit({
    req,
    actor: createdUser,
    action: 'USER_REGISTERED',
    resourceType: 'User',
    resourceId: createdUser._id,
    details: { role: createdUser.role },
  });

  if (createdUser.verificationStatus === 'pending') {
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id');
    await Promise.all(
      admins.map((admin) =>
        createNotification(req.app, {
          recipient: admin._id,
          type: 'verification',
          title: 'New Provider Verification Pending',
          message: `${createdUser.name} registered as ${createdUser.role} and requires verification.`,
          relatedEntity: { model: 'User', id: createdUser._id },
        })
      )
    );
  }

  res.status(201).json({
    success: true,
    message: 'Registration successful.',
    token,
    user: sanitizeUser(createdUser),
  });
});

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    throw new AppError('Invalid email or password.', 401);
  }

  if (!user.isActive) {
    throw new AppError('Your account has been deactivated. Contact an administrator.', 403);
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = signToken(user);

  await logAudit({
    req,
    actor: user,
    action: 'USER_LOGIN',
    resourceType: 'User',
    resourceId: user._id,
  });

  res.json({
    success: true,
    token,
    user: sanitizeUser(user),
  });
});

exports.logout = asyncHandler(async (req, res) => {
  req.user.sessionVersion += 1;
  await req.user.save();

  await logAudit({
    req,
    action: 'USER_LOGOUT',
    resourceType: 'User',
    resourceId: req.user._id,
  });

  res.json({
    success: true,
    message: 'Logged out and active session invalidated.',
  });
});

exports.getMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    user: sanitizeUser(req.user),
  });
});

exports.updateMe = asyncHandler(async (req, res) => {
  const { name, phone, avatarUrl } = req.body;

  if (name) req.user.name = name;
  if (typeof phone === 'string') req.user.phone = phone;
  if (typeof avatarUrl === 'string') req.user.avatarUrl = avatarUrl;

  await req.user.save();

  res.json({
    success: true,
    message: 'Account profile updated.',
    user: sanitizeUser(req.user),
  });
});

exports.forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email });

  if (!user) {
    return res.json({
      success: true,
      message: 'If an account matches that email, password reset instructions have been issued.',
    });
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  user.resetPasswordTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  user.resetPasswordExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await user.save();

  const resetUrl = `${env.clientUrl}/reset-password?token=${rawToken}`;
  const mailStatus = await sendEmail({
    to: user.email,
    subject: 'MediConnect AI – Password Reset Request',
    text: `Reset your password within 15 minutes using this link: ${resetUrl}`,
    html: `<p>Use the link below to reset your MediConnect AI password (valid for 15 minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
  });

  res.json({
    success: true,
    message: 'Password reset instructions generated.',
    emailDelivered: mailStatus.delivered,
    ...(env.isProduction ? {} : { devResetToken: rawToken }),
  });
});

exports.resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  const user = await User.findOne({
    resetPasswordTokenHash: tokenHash,
    resetPasswordExpiresAt: { $gt: new Date() },
  }).select('+password +resetPasswordTokenHash +resetPasswordExpiresAt');

  if (!user) {
    throw new AppError('Reset token is invalid or has expired.', 400);
  }

  user.password = password;
  user.resetPasswordTokenHash = undefined;
  user.resetPasswordExpiresAt = undefined;
  user.sessionVersion += 1;
  await user.save();

  await logAudit({
    req,
    actor: user,
    action: 'PASSWORD_RESET',
    resourceType: 'User',
    resourceId: user._id,
  });

  res.json({
    success: true,
    message: 'Password has been reset successfully. Please log in with your new password.',
  });
});

exports.verifyAccountEmail = asyncHandler(async (req, res) => {
  req.user.isEmailVerified = true;
  await req.user.save();

  res.json({
    success: true,
    message: 'Email verification status updated.',
    user: sanitizeUser(req.user),
  });
});
