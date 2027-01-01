'use strict';

/**
 * Windows/OneDrive-safe atomic JSON persistence with EBUSY/EPERM retry fallback
 * and strict base-directory path traversal protection.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_BASE_DIR = path.resolve(__dirname, '../../../../tmp/chief-of-staff');

function resolveContainedPath(baseDir, relName) {
  const root = path.resolve(baseDir || DEFAULT_BASE_DIR);
  const safeName = String(relName || '').replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!safeName || safeName.includes('..')) {
    throw new Error('Invalid persistence file name');
  }
  const full = path.resolve(root, safeName);
  if (!full.startsWith(root + path.sep) && full !== root) {
    throw new Error('Path traversal blocked in persistence layer');
  }
  return { root, full };
}

function readJsonFile(baseDir, relName, fallback = null) {
  const { full } = resolveContainedPath(baseDir, relName);
  if (!fs.existsSync(full)) return fallback;
  try {
    const raw = fs.readFileSync(full, 'utf8');
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

function sleepSync(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // bounded micro-wait for Windows/OneDrive transient file locks
  }
}

function writeJsonAtomic(baseDir, relName, data, opts = {}) {
  const maxRetries = opts.maxRetries || 4;
  const { root, full } = resolveContainedPath(baseDir, relName);
  fs.mkdirSync(root, { recursive: true });
  const payload = JSON.stringify(data, null, 2);
  const tmp = `${full}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;

  fs.writeFileSync(tmp, payload, 'utf8');

  let lastErr = null;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      fs.renameSync(tmp, full);
      return full;
    } catch (err) {
      lastErr = err;
      if (err && (err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES')) {
        sleepSync(15 * (attempt + 1));
        continue;
      }
      break;
    }
  }

  // Fallback for OneDrive / Windows lock on rename: direct overwrite + cleanup tmp
  try {
    fs.writeFileSync(full, payload, 'utf8');
    try { fs.unlinkSync(tmp); } catch (_) {}
    return full;
  } catch (fallbackErr) {
    try { fs.unlinkSync(tmp); } catch (_) {}
    throw lastErr || fallbackErr;
  }
}

function scopeToFileSlug(scopeKey) {
  return crypto.createHash('sha256').update(String(scopeKey)).digest('hex').slice(0, 24);
}

module.exports = {
  DEFAULT_BASE_DIR,
  resolveContainedPath,
  readJsonFile,
  writeJsonAtomic,
  scopeToFileSlug,
};
