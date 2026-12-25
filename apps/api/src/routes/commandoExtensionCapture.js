'use strict';

/**
 * Companion extension token-authenticated capture endpoints.
 * Mounted at /api/commando/sourcing/extension BEFORE the session-authenticated /api/commando router.
 *   POST /capture-profile   Authorization: Bearer <extension token>
 *   POST /capture-post      Authorization: Bearer <extension token>
 *   POST /research-capture  Authorization: Bearer <extension token> (Research Library + outlier scoring)
 * The tenant/project/campaign scope comes ONLY from the token record; caller identifiers that
 * disagree are rejected (403). Mutations are freeze-guarded (423). Tokens are never echoed.
 */
const express = require('express');
const { createPrismaStore, syncProjectToStore } = require('@si/core');
const security = require('@si/core/src/chiefOfStaff/security');
const { redactCommando, assertCommandoPayloadDepth } = require('@si/core/src/commando/commandoStore');
const bridge = require('@si/core/src/commando/sourcing/extensionBridge');

const router = express.Router();
const MAX_CAPTURE_BYTES = 22 * 1024 * 1024; // 15 MB image as base64 + metadata

function sendError(res, err) {
  const status = Number(err?.status) || 500;
  const payload = { ok: false, status, code: err?.code || 'EXTENSION_CAPTURE_ERROR', error: redactCommando(String(err?.message || 'Capture failed')) };
  if (status === 423) payload.frozen = true;
  res.status(status).json(payload);
}

function extractToken(req) {
  const h = String(req.headers.authorization || '');
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  if (m) return m[1];
  const x = req.headers['x-si-extension-token'];
  return typeof x === 'string' ? x : '';
}

function captureHandler(fn) {
  return async (req, res) => {
    try {
      const auth = bridge.authenticateToken(extractToken(req));
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const len = Number(req.headers['content-length'] || 0);
      if (len > MAX_CAPTURE_BYTES) throw security.createHttpError(413, 'PAYLOAD_TOO_LARGE', 'Capture payload exceeds the size limit');
      const { imageBase64, bytesBase64, ...rest } = body;
      security.assertPayloadLimits(rest, { skipModeCheck: true });
      if (typeof imageBase64 === 'string' && imageBase64.length > Math.ceil(15 * 1024 * 1024 * 4 / 3) + 128) throw security.createHttpError(413, 'IMAGE_TOO_LARGE', 'Image exceeds the 15 MB limit');
      assertCommandoPayloadDepth(body, 8);
      let store = null;
      try {
        store = await createPrismaStore({ projectId: auth.scope.projectId, organizationId: auth.scope.organizationId });
        await syncProjectToStore(store, auth.scope.projectId);
      } catch (_) { store = null; }
      security.assertAutomationNotFrozen({ ...auth.scope, store });
      const out = await fn(auth.scope, body, { store, tokenId: auth.tokenId });
      res.status(200).json(redactCommando(out));
    } catch (err) {
      sendError(res, err);
    }
  };
}

router.post('/capture-profile', captureHandler((scope, body, rt) => bridge.captureProfile(scope, body, rt)));
router.post('/capture-post', captureHandler((scope, body, rt) => bridge.capturePost(scope, body, rt)));

// Research Library: one-click save of the open tab's visible post(s) for outlier scoring.
// Same hashed extension token, token-bound scope, and 423 freeze guard as the capture endpoints above.
const researchLibrary = require('@si/core/src/commando/researchLibrary').library;
router.post('/research-capture', captureHandler((scope, body, rt) => researchLibrary.capture(scope, body, { ...rt, source: 'companion-extension' })));

module.exports = router;
