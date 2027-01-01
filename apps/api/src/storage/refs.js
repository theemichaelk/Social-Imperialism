'use strict';

const REF_PREFIX = 'sto:';
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const FORBIDDEN_SEGMENT_CHARS_RE = /[\\/:*?"<>|\u0000-\u001f\u007f]/g;
const MAX_SEGMENT_LENGTH = 120;

/**
 * Build a portable media reference for a stored object:
 * `"sto:<connectionId>:<base64url(key)>"`.
 * @param {string} connectionId
 * @param {string} key
 * @returns {string}
 */
function makeRef(connectionId, key) {
  const conn = String(connectionId || '').trim();
  const rawKey = key === undefined || key === null ? '' : String(key);
  if (!conn || conn.includes(':')) {
    throw new Error('Invalid storage connectionId for media ref.');
  }
  if (!rawKey) {
    throw new Error('Storage key is required for media ref.');
  }
  const encoded = Buffer.from(rawKey, 'utf8').toString('base64url');
  return `${REF_PREFIX}${conn}:${encoded}`;
}

/**
 * Parse a `"sto:<connectionId>:<base64url(key)>"` media reference.
 * Returns `null` for non-refs or malformed values.
 * @param {unknown} ref
 * @returns {{ connectionId: string, key: string } | null}
 */
function parseRef(ref) {
  if (typeof ref !== 'string' || !ref.startsWith(REF_PREFIX)) {
    return null;
  }
  const parts = ref.split(':');
  if (parts.length !== 3 || parts[0] !== 'sto') {
    return null;
  }
  const [, connectionId, encodedKey] = parts;
  if (!connectionId || !encodedKey || !BASE64URL_RE.test(encodedKey)) {
    return null;
  }
  const key = Buffer.from(encodedKey, 'base64url').toString('utf8');
  if (!key || Buffer.from(key, 'utf8').toString('base64url') !== encodedKey) {
    return null;
  }
  return { connectionId, key };
}

/**
 * Return true if `value` is a valid `sto:` media reference.
 * @param {unknown} value
 * @returns {boolean}
 */
function isRef(value) {
  return parseRef(value) !== null;
}

function truncateSafe(str, maxLen) {
  if (str.length <= maxLen) return str;
  let out = str.slice(0, maxLen);
  const lastCode = out.charCodeAt(out.length - 1);
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
    out = out.slice(0, -1);
  }
  return out;
}

/**
 * Sanitize a single folder or file segment for storage providers:
 * replace `/ \ : * ? " < > |` and control chars with spaces, collapse whitespace,
 * trim leading/trailing dots and spaces, cap at 120 chars, fallback to `"Untitled"`.
 * @param {unknown} name
 * @returns {string}
 */
function sanitizeSegment(name) {
  let clean = String(name ?? '')
    .replace(FORBIDDEN_SEGMENT_CHARS_RE, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');

  clean = truncateSafe(clean, MAX_SEGMENT_LENGTH).replace(/^[.\s]+|[.\s]+$/g, '');
  return clean || 'Untitled';
}

module.exports = {
  makeRef,
  parseRef,
  isRef,
  sanitizeSegment,
};
