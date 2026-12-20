'use strict';

const crypto = require('node:crypto');
const { parseRef } = require('./refs');

const DEFAULT_TTL_SECONDS = 86400;
const LEGACY_DEV_SECRET = 'si-dev-secret-change-in-production';
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

function firstNonEmpty(...values) {
  for (const val of values) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

function getMediaLinkSecret(env = process.env) {
  const dedicated = firstNonEmpty(env.MEDIA_LINK_SECRET, env.STORAGE_ENCRYPTION_KEY);
  if (dedicated) return dedicated;
  if (env.NODE_ENV === 'production') {
    throw new Error('MEDIA_LINK_SECRET or STORAGE_ENCRYPTION_KEY must be set when NODE_ENV=production.');
  }
  return firstNonEmpty(env.JWT_SECRET) || LEGACY_DEV_SECRET;
}

function getPublicBaseUrl(env = process.env) {
  const raw = firstNonEmpty(env.API_PUBLIC_URL, env.WEB_URL)
    || `http://localhost:${env.PORT || env.API_PORT || 4000}`;
  return raw.replace(/\/+$/, '');
}

function signPayload(payloadB64, secret) {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest();
}

/**
 * Mint an HMAC-signed, short-lived public media URL for a `sto:` media ref.
 * @param {{ orgId: string, ref: string, ttlSeconds?: number, now?: number }} params
 * @returns {string}
 */
function mintMediaUrl({ orgId, ref, ttlSeconds = DEFAULT_TTL_SECONDS, now = Date.now() } = {}) {
  const cleanOrgId = typeof orgId === 'string' ? orgId.trim() : '';
  if (!cleanOrgId) {
    throw new Error('orgId is required to mint a media URL.');
  }
  if (!parseRef(ref)) {
    throw new Error('Invalid media reference.');
  }

  const ttl = Number(ttlSeconds);
  const issuedAt = Number(now);
  if (!Number.isFinite(ttl) || !Number.isFinite(issuedAt)) {
    throw new Error('Invalid TTL or timestamp for media URL.');
  }

  const expiresAt = issuedAt + ttl * 1000;
  const payloadB64 = Buffer.from(
    JSON.stringify({ o: cleanOrgId, r: ref, e: expiresAt }),
    'utf8'
  ).toString('base64url');
  const sigB64 = signPayload(payloadB64, getMediaLinkSecret()).toString('base64url');

  return `${getPublicBaseUrl()}/api/media/public?t=${payloadB64}.${sigB64}`;
}

/**
 * Verify a signed media token using constant-time HMAC comparison.
 * Returns `{ orgId, ref }` when valid, or `null` when malformed, tampered, or expired.
 * @param {unknown} token
 * @param {{ now?: number, ignoreExpiry?: boolean }} [options]
 * @returns {{ orgId: string, ref: string } | null}
 */
function verifyMediaToken(token, { now = Date.now(), ignoreExpiry = false } = {}) {
  if (typeof token !== 'string' || !token) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64 || !BASE64URL_RE.test(payloadB64) || !BASE64URL_RE.test(sigB64)) {
    return null;
  }

  let secret;
  try {
    secret = getMediaLinkSecret();
  } catch {
    return null;
  }

  const expectedSig = signPayload(payloadB64, secret);
  const providedSig = Buffer.from(sigB64, 'base64url');
  if (
    providedSig.length !== expectedSig.length
    || providedSig.toString('base64url') !== sigB64
    || !crypto.timingSafeEqual(providedSig, expectedSig)
  ) {
    return null;
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (
    !payload
    || typeof payload !== 'object'
    || typeof payload.o !== 'string'
    || !payload.o.trim()
    || typeof payload.r !== 'string'
    || !parseRef(payload.r)
    || typeof payload.e !== 'number'
    || !Number.isFinite(payload.e)
  ) {
    return null;
  }

  const currentNow = Number(now);
  if (!ignoreExpiry && (!Number.isFinite(currentNow) || currentNow >= payload.e)) {
    return null;
  }

  return { orgId: payload.o, ref: payload.r };
}

function extractMediaTokenFromUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = url.startsWith('/')
      ? new URL(url, 'http://localhost')
      : new URL(url);
    const normalizedPath = parsed.pathname.replace(/\/+$/, '');
    if (normalizedPath !== '/api/media/public' && !normalizedPath.endsWith('/api/media/public')) {
      return null;
    }
    const token = parsed.searchParams.get('t');
    return token && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Return true if `url` is a validly signed public media URL produced by this service
 * (even if expired).
 * @param {unknown} url
 * @returns {boolean}
 */
function isMediaUrl(url) {
  const token = extractMediaTokenFromUrl(url);
  if (!token) return false;
  return verifyMediaToken(token, { ignoreExpiry: true }) !== null;
}

/**
 * Re-mint an internal media URL from its verified payload (even if expired).
 * External or unrecognized URLs are returned unchanged.
 * @param {string} url
 * @param {{ ttlSeconds?: number, now?: number }} [options]
 * @returns {string}
 */
function refreshMediaUrl(url, options = {}) {
  const token = extractMediaTokenFromUrl(url);
  if (!token) return url;
  const payload = verifyMediaToken(token, { ignoreExpiry: true });
  if (!payload) return url;
  return mintMediaUrl({
    orgId: payload.orgId,
    ref: payload.ref,
    ...options,
  });
}

module.exports = {
  DEFAULT_TTL_SECONDS,
  mintMediaUrl,
  verifyMediaToken,
  refreshMediaUrl,
  isMediaUrl,
};
