'use strict';

const { prisma } = require('@si/db');
const { isPlatformAdminEmail } = require('@si/core/src/platformAdmin');

const STORAGE_MANAGER_ERROR = 'Only workspace owners and admins can change storage.';
const STORAGE_MANAGER_ROLES = new Set(['owner', 'admin']);

function canManageStorage({ role, email } = {}) {
  if (isPlatformAdminEmail(email)) return true;
  const normalizedRole = String(role || '').trim().toLowerCase();
  return STORAGE_MANAGER_ROLES.has(normalizedRole);
}

async function resolveStorageOrgId(req) {
  if (req.user?.orgId) return req.user.orgId;
  if (req.user?.organizationId) return req.user.organizationId;
  if (req.user?.userId) {
    const membership = await prisma.organizationMember.findFirst({
      where: { userId: req.user.userId },
      select: { organizationId: true },
    });
    if (membership?.organizationId) return membership.organizationId;
  }
  return null;
}

async function requireStorageManager(req, res, next) {
  try {
    const email = req.user?.email;
    if (isPlatformAdminEmail(email)) {
      return next();
    }
    const userId = req.user?.userId;
    const orgId = await resolveStorageOrgId(req);
    if (!userId || !orgId) {
      return res.status(403).json({ error: STORAGE_MANAGER_ERROR });
    }
    const membership = await prisma.organizationMember.findFirst({
      where: { userId, organizationId: orgId },
      select: { role: true },
    });
    if (!canManageStorage({ role: membership?.role, email })) {
      return res.status(403).json({ error: STORAGE_MANAGER_ERROR });
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  STORAGE_MANAGER_ERROR,
  canManageStorage,
  requireStorageManager,
};
