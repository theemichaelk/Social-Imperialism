'use strict';

const crypto = require('crypto');

const LEGACY_FALLBACK = 'si-dev-secret-change-in-production';
const IV_BYTES = 12;
const TAG_BYTES = 16;

function sha256(secret) {
  return crypto.createHash('sha256').update(String(secret)).digest();
}

function hasNonEmpty(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

function resolveKeys(env = process.env) {
  const primaryKey = hasNonEmpty(env.STORAGE_ENCRYPTION_KEY)
    ? sha256(env.STORAGE_ENCRYPTION_KEY)
    : null;
  const legacyKey = sha256(env.JWT_SECRET || LEGACY_FALLBACK);
  return { primaryKey, legacyKey };
}

function decryptBuffer(buf, key) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, IV_BYTES));
  decipher.setAuthTag(buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([decipher.update(buf.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
}

/**
 * Encrypts a UTF-8 string with AES-256-GCM using sha256(STORAGE_ENCRYPTION_KEY),
 * falling back to the legacy JWT_SECRET-derived key when STORAGE_ENCRYPTION_KEY is unset.
 */
function sealString(text) {
  const { primaryKey, legacyKey } = resolveKeys();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', primaryKey || legacyKey, iv);
  const enc = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString('base64');
}

/**
 * Decrypts a base64 AES-256-GCM payload (`iv(12) | tag(16) | ciphertext`).
 * Tries the dedicated storage key first, then the legacy JWT_SECRET-derived key.
 * @returns {{ value: string, needsRewrap: boolean }}
 */
function openString(payload) {
  const buf = Buffer.from(String(payload || ''), 'base64');
  if (buf.length < IV_BYTES + TAG_BYTES) {
    throw new Error('Invalid encrypted storage payload.');
  }
  const { primaryKey, legacyKey } = resolveKeys();
  if (!primaryKey) {
    return { value: decryptBuffer(buf, legacyKey), needsRewrap: false };
  }
  try {
    return { value: decryptBuffer(buf, primaryKey), needsRewrap: false };
  } catch (primaryErr) {
    try {
      return { value: decryptBuffer(buf, legacyKey), needsRewrap: true };
    } catch {
      throw primaryErr;
    }
  }
}

/**
 * JSON-serializes and encrypts a credential object or value.
 */
function seal(value) {
  return sealString(JSON.stringify(value));
}

/**
 * Decrypts and JSON-parses a sealed value.
 * @returns {{ value: any, needsRewrap: boolean }}
 */
function open(payload) {
  const { value, needsRewrap } = openString(payload);
  return { value: JSON.parse(value), needsRewrap };
}

/**
 * Ensures production deployments configure STORAGE_ENCRYPTION_KEY (or both
 * MEDIA_LINK_SECRET and JWT_SECRET) so neither credential sealing nor media
 * link signing falls back or crashes mid-request.
 */
function assertKeyConfigured(env = process.env) {
  if (env.NODE_ENV !== 'production') return;
  const hasStorageKey = hasNonEmpty(env.STORAGE_ENCRYPTION_KEY);
  const hasMediaKey = hasNonEmpty(env.MEDIA_LINK_SECRET);
  const hasJwtSecret = hasNonEmpty(env.JWT_SECRET);
  if (!hasStorageKey && !(hasMediaKey && hasJwtSecret)) {
    throw new Error('STORAGE_ENCRYPTION_KEY must be set when NODE_ENV=production (or set both MEDIA_LINK_SECRET and JWT_SECRET).');
  }
}

module.exports = {
  seal,
  open,
  sealString,
  openString,
  assertKeyConfigured,
};
