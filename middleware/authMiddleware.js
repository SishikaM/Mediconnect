const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const protect = asyncHandler(async (req, res, next) => {
  let token = '';
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  }

  if (!token) {
    throw new AppError('Authentication required. Please log in.', 401);
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch (err) {
    throw new AppError('Invalid or expired session token. Please log in again.', 401);
  }

  const user = await User.findById(decoded.id);
  if (!user || !user.isActive) {
    throw new AppError('Account is inactive or no longer exists.', 401);
  }

  if (typeof decoded.sv === 'number' && decoded.sv !== user.sessionVersion) {
    throw new AppError('Session has been invalidated. Please log in again.', 401);
  }

  req.user = user;
  next();
});

const authorize = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return next(new AppError('Authentication required.', 401));
  }
  if (!allowedRoles.includes(req.user.role)) {
    return next(new AppError('You do not have permission to perform this action.', 403));
  }
  return next();
};

const requireVerifiedProvider = (req, res, next) => {
  if (!req.user) {
    return next(new AppError('Authentication required.', 401));
  }
  const providerRoles = ['doctor', 'pharmacy', 'hospital', 'ambulance'];
  if (providerRoles.includes(req.user.role) && req.user.verificationStatus !== 'verified') {
    return next(
      new AppError(
        `Your ${req.user.role} account is currently ${req.user.verificationStatus}. Administrator verification is required.`,
        403
      )
    );
  }
  return next();
};

module.exports = { protect, authorize, requireVerifiedProvider };
