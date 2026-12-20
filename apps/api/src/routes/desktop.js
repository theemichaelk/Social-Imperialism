const crypto = require('crypto');
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  getDesktopReleaseMeta,
  getDesktopReleasePresignedUrl,
  getLocalInstallerPath,
  getReleaseFilename,
} = require('../desktopRelease');

const router = express.Router();
const installerTickets = new Map();
const TICKET_MS = 2 * 60 * 1000;
const MAX_TICKETS_PER_USER = 3;

function pruneInstallerTickets(now = Date.now()) {
  for (const [token, row] of installerTickets) {
    if (row.exp <= now) installerTickets.delete(token);
  }
}

function issueInstallerTicket(userId) {
  const now = Date.now();
  pruneInstallerTickets(now);
  const mine = [];
  for (const [token, row] of installerTickets) {
    if (row.userId === String(userId || '')) mine.push({ token, exp: row.exp });
  }
  mine.sort((a, b) => a.exp - b.exp);
  while (mine.length >= MAX_TICKETS_PER_USER) {
    const oldest = mine.shift();
    installerTickets.delete(oldest.token);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  installerTickets.set(token, { userId: String(userId || ''), exp: now + TICKET_MS });
  return token;
}

function takeInstallerTicket(token) {
  if (!token || typeof token !== 'string' || token.length < 20 || token.length > 128) return null;
  const row = installerTickets.get(token);
  installerTickets.delete(token);
  if (!row || row.exp <= Date.now()) return null;
  return row;
}

function streamLocalInstaller(res, version) {
  const localPath = getLocalInstallerPath(version);
  if (!localPath) {
    res.status(404).json({ ok: false, error: 'The Windows installer is not on this server yet.' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.download(localPath, getReleaseFilename(version), (err) => {
    if (!err || res.headersSent) return;
    res.status(500).json({ ok: false, error: 'Could not send the installer.' });
  });
}

/** Public release metadata (version, filename, platform, size) so /download displays accurate version before sign-in. */
router.get('/public-info', (_req, res) => {
  res.json({ ok: true, ...getDesktopReleaseMeta() });
});

/** Authenticated release metadata. */
router.get('/info', requireAuth, (req, res) => {
  res.json({ ok: true, ...getDesktopReleaseMeta() });
});

/** Short-lived presigned S3 URL, or a one-use local stream link. */
router.get('/download-url', requireAuth, async (req, res) => {
  try {
    const result = await getDesktopReleasePresignedUrl(3600);
    if (result.localFallback) {
      const userId = req.user?.userId || req.user?.sub || req.user?.id || '';
      const ticket = issueInstallerTicket(userId);
      result.streamUrl = `/api/desktop/download?ticket=${encodeURIComponent(ticket)}`;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...result });
  } catch (e) {
    console.error('desktop/download-url:', e.message);
    res.status(500).json({ ok: false, error: e.message || 'Could not generate download link' });
  }
});

/** Stream the local installer, or redirect to the presigned file. */
router.get('/download', async (req, res) => {
  const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
  if (ticket) {
    const row = takeInstallerTicket(ticket);
    if (!row) {
      return res.status(401).json({ ok: false, error: 'This download link expired. Click Download again.' });
    }
    return streamLocalInstaller(res);
  }
  return requireAuth(req, res, async () => {
    try {
      const result = await getDesktopReleasePresignedUrl(900);
      if (result.localFallback) return streamLocalInstaller(res, result.version);
      return res.redirect(302, result.url);
    } catch (e) {
      return res.status(500).json({ ok: false, error: e.message || 'Could not start download' });
    }
  });
});

module.exports = router;
module.exports.issueInstallerTicket = issueInstallerTicket;
module.exports.takeInstallerTicket = takeInstallerTicket;