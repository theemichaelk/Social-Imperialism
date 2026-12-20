'use strict';

const express = require('express');
const { Readable } = require('node:stream');
const storage = require('../storage');
const { verifyMediaToken } = require('../storage/links');
const {
  StorageUnavailableError,
  StorageNotFoundError,
} = require('../storage/errors');

function normalizeReadableStream(stream) {
  if (!stream) return null;
  if (typeof stream.pipe === 'function') return stream;
  if (Buffer.isBuffer(stream) || stream instanceof Uint8Array || typeof stream === 'string') {
    return Readable.from([stream]);
  }
  if (typeof stream.getReader === 'function' && typeof Readable.fromWeb === 'function') {
    return Readable.fromWeb(stream);
  }
  return null;
}

/**
 * Build the public signed-media serving router.
 * @param {{ openMedia?: Function, verifyToken?: Function, now?: () => number }} [deps]
 */
function createMediaRouter(deps = {}) {
  const router = express.Router();
  const openMediaFn = deps.openMedia || storage.openMedia;
  const verifyTokenFn = deps.verifyToken || verifyMediaToken;
  const nowFn = deps.now || (() => Date.now());

  router.get('/public', async (req, res) => {
    const token = typeof req.query?.t === 'string' ? req.query.t.trim() : '';
    if (!token) {
      return res.status(403).json({ error: 'Invalid media link.', code: 'MEDIA_LINK_INVALID' });
    }

    const currentNow = nowFn();
    const verified = verifyTokenFn(token, { now: currentNow });
    if (!verified) {
      const expiredPayload = verifyTokenFn(token, { now: currentNow, ignoreExpiry: true });
      if (expiredPayload) {
        return res.status(410).json({ error: 'Media link expired.', code: 'MEDIA_LINK_EXPIRED' });
      }
      return res.status(403).json({ error: 'Invalid media link.', code: 'MEDIA_LINK_INVALID' });
    }

    let media;
    try {
      media = await openMediaFn(verified.orgId, verified.ref);
    } catch (err) {
      if (err instanceof StorageUnavailableError || err?.status === 409) {
        return res.status(409).json({
          error: err.message || 'Storage disconnected — reconnect it in Settings → Storage.',
          code: err.code || 'STORAGE_UNAVAILABLE',
        });
      }
      if (err instanceof StorageNotFoundError || err?.status === 404) {
        return res.status(404).json({
          error: err.message || 'Media not found.',
          code: err.code || 'STORAGE_NOT_FOUND',
        });
      }
      return res.status(500).json({ error: 'Unable to load media.', code: 'MEDIA_LOAD_FAILED' });
    }

    const readable = normalizeReadableStream(media?.stream);
    if (!readable) {
      return res.status(500).json({ error: 'Unable to load media.', code: 'MEDIA_LOAD_FAILED' });
    }

    res.setHeader('Content-Type', media?.contentType || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=3600');

    const cleanup = () => {
      if (!res.writableEnded && typeof readable.destroy === 'function' && !readable.destroyed) {
        readable.destroy();
      }
    };
    req.on('close', cleanup);

    readable.on('error', () => {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Unable to stream media.', code: 'MEDIA_STREAM_FAILED' });
      } else {
        res.destroy();
      }
    });

    readable.pipe(res);
  });

  return router;
}

const defaultRouter = createMediaRouter();
defaultRouter.createMediaRouter = createMediaRouter;

module.exports = defaultRouter;
