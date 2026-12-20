'use strict';

const {
  parseDataUrl,
  sendStorageUnavailableIfApplicable,
} = require('../storage/renderCopy');
const { mintMediaUrl } = require('../storage/links');

function loadStorage() {
  return require('../storage');
}

function loadS3() {
  return require('../s3');
}

function loadResolveActiveProject() {
  return require('../projectEnsure').resolveActiveProject;
}

/**
 * Create the Express handler for `POST /api/upload`.
 * Routes uploads through org storage (`storeMedia`) when an org context is present,
 * preserving legacy platform S3 / no-S3 behaviour for unconfigured orgs.
 * Maps `StorageUnavailableError` to HTTP 409.
 * @param {object} [deps]
 */
function createUploadHandler(deps = {}) {
  return async function uploadHandler(req, res) {
    try {
      const { dataUrl, filename, folder, useS3 = true, projectId, projectName: bodyProjectName } = req.body || {};
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
        return res.status(400).json({ error: 'Invalid data URL' });
      }
      if (!useS3) {
        return res.json({ success: true, dataUrl, filename, s3: null });
      }

      const parsed = parseDataUrl(dataUrl);
      if (!parsed) {
        return res.status(400).json({ error: 'Invalid data URL' });
      }

      const orgId = req.user?.orgId || null;
      const s3Mod = deps.s3 || loadS3();
      const mintFn = deps.mintMediaUrl || mintMediaUrl;

      if (orgId) {
        const hasInjectedStoreMedia = typeof deps.storeMedia === 'function';
        const resolveStorageFn = deps.resolveStorageForOrg
          || (!hasInjectedStoreMedia ? loadStorage().resolveStorageForOrg : null);

        if (resolveStorageFn) {
          const resolved = await resolveStorageFn(orgId);
          if (resolved?.kind === 'platform') {
            if (!s3Mod.getS3Status().configured) {
              return res.json({ success: true, dataUrl, filename, s3: null });
            }
            const uploaded = await s3Mod.uploadDataUrl(dataUrl, filename, folder || 'media');
            return res.json({
              success: true,
              filename,
              dataUrl,
              s3: uploaded,
              url: uploaded.url,
              imageUrl: uploaded.url,
            });
          }
        }

        let projectName = bodyProjectName || 'Untitled';
        if (!bodyProjectName) {
          const resolveProjectFn = deps.resolveActiveProject || loadResolveActiveProject();
          const project = await resolveProjectFn(orgId, projectId || req.headers?.['x-project-id']);
          projectName = project?.brandName || project?.name || 'Untitled';
        }

        const storeMediaFn = deps.storeMedia || loadStorage().storeMedia;
        const stored = await storeMediaFn({
          orgId,
          projectName,
          folder: folder || 'media',
          filename: filename || 'upload.bin',
          buffer: parsed.buffer,
          contentType: parsed.contentType,
        });

        if (stored?.ref) {
          const signedUrl = stored.url || mintFn({ orgId, ref: stored.ref });
          const provider = stored.provider || null;
          return res.json({
            success: true,
            filename,
            ref: stored.ref,
            provider,
            s3: {
              ref: stored.ref,
              url: signedUrl,
              sizeBytes: stored.sizeBytes ?? parsed.buffer.length,
              provider,
            },
            url: signedUrl,
            imageUrl: signedUrl,
          });
        }

        return res.json({
          success: true,
          filename,
          dataUrl,
          ref: null,
          s3: stored,
          url: stored?.url || null,
          imageUrl: stored?.url || null,
        });
      }

      if (s3Mod.getS3Status().configured) {
        const uploaded = await s3Mod.uploadDataUrl(dataUrl, filename, folder || 'media');
        return res.json({
          success: true,
          filename,
          dataUrl,
          s3: uploaded,
          url: uploaded.url,
          imageUrl: uploaded.url,
        });
      }

      return res.json({ success: true, dataUrl, filename, s3: null });
    } catch (e) {
      if (sendStorageUnavailableIfApplicable(res, e)) return;
      if (e?.code === 'INVALID_PROJECT' || e?.status === 403) {
        return res.status(403).json({ error: e.message, code: e.code });
      }
      return res.status(500).json({ error: e.message });
    }
  };
}

module.exports = { createUploadHandler };
