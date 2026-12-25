const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { prisma } = require('@si/db');

function getJwtSecret() {
  return process.env.JWT_SECRET || 'si-dev-secret-change-in-production';
}

const JWT_SECRET = getJwtSecret();
const SESSION_DAYS = parseInt(process.env.SESSION_DAYS || '7', 10);

function extractBearerToken(header) {
  if (typeof header !== 'string') return null;
  const match = /^\s*Bearer\s+(.+?)\s*$/i.exec(header);
  if (!match) return null;
  const token = match[1].trim();
  if (!token || token === 'null' || token === 'undefined') return null;
  return token;
}

function signToken(payload) {
  // jti ensures concurrent logins never produce identical JWTs (same userId+iat second).
  return jwt.sign(
    { ...payload, jti: crypto.randomBytes(16).toString('hex') },
    getJwtSecret(),
    { expiresIn: `${SESSION_DAYS}d` },
  );
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

async function createSession(userId, token) {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + SESSION_DAYS);
  const hashed = hashToken(token);
  try {
    await prisma.session.create({
      data: {
        userId,
        token: hashed,
        expiresAt,
      },
    });
  } catch (e) {
    // Unique constraint race: treat as success if the session already exists.
    if (e?.code === 'P2002') {
      await prisma.session.update({
        where: { token: hashed },
        data: { userId, expiresAt },
      }).catch(() => {});
      return;
    }
    throw e;
  }
}

async function revokeSession(token) {
  const hashed = hashToken(token);
  await prisma.session.deleteMany({ where: { token: hashed } });
}

/** Shorten an old session's expiry to a brief grace window during token rotation so concurrent requests never 401. */
async function graceExpireSession(token, graceMs = 2 * 60 * 1000) {
  const hashed = hashToken(token);
  const graceEnd = new Date(Date.now() + Math.max(5000, graceMs));
  const row = await prisma.session.findUnique({ where: { token: hashed } });
  if (!row) return;
  if (row.expiresAt > graceEnd) {
    await prisma.session.update({
      where: { token: hashed },
      data: { expiresAt: graceEnd },
    }).catch(() => {});
  }
}

async function sessionIsActive(token) {
  const hashed = hashToken(token);
  const row = await prisma.session.findUnique({ where: { token: hashed } });
  if (!row) return false;
  if (row.expiresAt < new Date()) {
    await prisma.session.delete({ where: { id: row.id } }).catch(() => {});
    return false;
  }
  return true;
}

async function requireAuth(req, res, next) {
  const token = extractBearerToken(req.headers.authorization || '');
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  let payload;
  try {
    payload = jwt.verify(token, getJwtSecret());
  } catch (e) {
    if (e?.name === 'TokenExpiredError') {
      return res.status(401).json({
        error: 'Your session expired. Please sign in again.',
        code: 'TOKEN_EXPIRED',
      });
    }
    return res.status(401).json({
      error: 'Your session is no longer valid. Please sign in again.',
      code: 'INVALID_TOKEN',
    });
  }

  let active;
  try {
    active = await sessionIsActive(token);
  } catch (e) {
    // Transient DB / connection hiccup must not be misreported as 401 Invalid token.
    return res.status(503).json({
      error: 'Authentication service is temporarily busy. Please retry.',
      code: 'AUTH_UNAVAILABLE',
      retryable: true,
    });
  }

  if (!active) {
    return res.status(401).json({
      error: 'Your session expired. Please sign in again.',
      code: 'SESSION_EXPIRED',
    });
  }

  req.user = payload;
  req.authToken = token;
  next();
}

module.exports = {
  signToken,
  requireAuth,
  JWT_SECRET,
  getJwtSecret,
  extractBearerToken,
  createSession,
  revokeSession,
  graceExpireSession,
  sessionIsActive,
  hashToken,
};
