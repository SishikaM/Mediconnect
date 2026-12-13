const { AuditLog } = require('../models');

const SENSITIVE_KEYS = new Set(['password', 'token', 'jwt', 'resetToken', 'secret', 'apiKey']);

const sanitizeDetails = (obj) => {
  if (!obj || typeof obj !== 'object') return {};
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k)) continue;
    clean[k] = typeof v === 'object' && v !== null && !Array.isArray(v) ? sanitizeDetails(v) : v;
  }
  return clean;
};

const logAudit = async ({ req, actor, action, resourceType, resourceId = '', details = {} }) => {
  try {
    const user = actor || req?.user || null;
    await AuditLog.create({
      actor: user?._id || null,
      actorRole: user?.role || 'anonymous',
      action,
      resourceType,
      resourceId: resourceId ? String(resourceId) : '',
      details: sanitizeDetails(details),
      ipAddress: req?.ip || '',
    });
  } catch (err) {
    console.error('[AuditLog] Failed to record audit entry:', err.message);
  }
};

module.exports = { logAudit };
