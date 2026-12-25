'use strict';

/**
 * Imperial Video Studio — Videos pipeline routes (mounted inside /api/studio).
 *
 * Adds optimistic-concurrency-safe project lifecycle endpoints, soft edit leases,
 * BYO-storage render attachment, compliance/readcheck/cue-sheet/media-manifest,
 * an SSE render-job stream, and Desktop render worker coordination.
 *
 * Extended project fields live in VideoStudioProject.metadataJson (no DB migration).
 */

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { prisma } = require('@si/db');
const { resolveActiveProject } = require('../projectEnsure');
const contract = require('@si/core/src/videoProjectContract');
const compliance = require('@si/core/src/videoComplianceEngine');
const {
  copyRenderToOrgStorage,
  sendStorageUnavailableIfApplicable,
} = require('../storage/renderCopy');
const links = require('../storage/links');
const refs = require('../storage/refs');

const router = express.Router();
const MEDIA_OUT_DIR = path.join(__dirname, '../../tmp/studio-renders');
const MAX_ATTACH_BYTES = 512 * 1024 * 1024;
const DESKTOP_ONLINE_WINDOW_MS = 60 * 1000;
const DESKTOP_JOB_TYPE = 'desktop-render';

// ---------------------------------------------------------------------------
// Ownership helpers (same resolution order as imperialStudioApi.getProject)
// ---------------------------------------------------------------------------

async function resolveOrgId(req) {
  if (req.user && req.user.orgId) return req.user.orgId;
  if (req.user && req.user.organizationId) return req.user.organizationId;
  if (req.user && req.user.userId) {
    const m = await prisma.organizationMember.findFirst({ where: { userId: req.user.userId } });
    if (m && m.organizationId) return m.organizationId;
  }
  const firstOrg = await prisma.organization.findFirst({ orderBy: { createdAt: 'asc' } });
  return (firstOrg && firstOrg.id) || null;
}

async function getProject(req) {
  const orgId = await resolveOrgId(req);
  const pid = req.query.projectId || (req.body && req.body.projectId) || req.headers['x-project-id'];
  return resolveActiveProject(orgId, pid);
}

async function ownVideo(req) {
  const project = await getProject(req);
  if (!project) return { project: null, existing: null };
  const existing = await prisma.videoStudioProject.findFirst({ where: { id: req.params.id, projectId: project.id } });
  return { project, existing };
}

// ---------------------------------------------------------------------------
// Hydration: normalized record + fresh signed URLs (never persisted)
// ---------------------------------------------------------------------------

function mintForRef(orgId, ref) {
  if (!ref || !orgId || !refs.isRef(ref)) return null;
  try {
    return links.mintMediaUrl({ orgId, ref });
  } catch {
    return null;
  }
}

function freshUrl(orgId, value) {
  if (!value || typeof value !== 'string') return null;
  if (refs.isRef(value)) return mintForRef(orgId, value);
  try {
    return links.refreshMediaUrl(value);
  } catch {
    return value;
  }
}

function hydrateVideoProject(row, orgId) {
  if (!row) return row;
  const rec = contract.normalizeVideoProjectRecord(row);
  const mediaUrls = {};
  for (const key of contract.MEDIA_REF_KEYS) {
    mediaUrls[key.replace(/Ref$/, 'Url')] = freshUrl(orgId, rec.mediaRefs[key]);
  }
  const outputUrl = rec.outputUrl ? freshUrl(orgId, rec.outputUrl) : rec.outputUrl;
  if (!mediaUrls.renderedMediaUrl && outputUrl) mediaUrls.renderedMediaUrl = outputUrl;
  return {
    ...rec,
    outputUrl,
    mediaUrls,
    title: contract.sanitizeWhiteLabelText(rec.title),
  };
}

/**
 * Compare-and-swap metadata write. Because extended fields live in metadataJson, we guard
 * against lost updates by only writing when metadataJson is unchanged since we read it.
 */
async function casUpdate(existing, data) {
  const res = await prisma.videoStudioProject.updateMany({
    where: { id: existing.id, projectId: existing.projectId, metadataJson: existing.metadataJson },
    data,
  });
  if (res.count === 1) {
    return prisma.videoStudioProject.findFirst({ where: { id: existing.id, projectId: existing.projectId } });
  }
  return null;
}

async function reload(existing) {
  return prisma.videoStudioProject.findFirst({ where: { id: existing.id, projectId: existing.projectId } });
}

function conflict(res, current, orgId, message) {
  return res.status(409).json({
    error: message || 'Version conflict',
    currentVersion: contract.getStoredVersion(current),
    project: hydrateVideoProject(current, orgId),
  });
}

function orgOf(req, project) {
  return (project && project.organizationId) || (req.user && (req.user.orgId || req.user.organizationId)) || null;
}

// ---------------------------------------------------------------------------
// GET one project
// ---------------------------------------------------------------------------

router.get('/video/projects/:id', async (req, res, next) => {
  if (!contract.isValidStudioId(req.params.id)) return next();
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    res.json({ ok: true, project: hydrateVideoProject(existing, orgOf(req, project)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// DELETE
// ---------------------------------------------------------------------------

router.delete('/video/projects/:id', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const lease = contract.normalizeVideoProjectRecord(existing).editLease;
    const clientId = String(req.query.clientId || (req.body && req.body.clientId) || '');
    if (lease && lease.clientId !== clientId && req.query.force !== '1') {
      return res.status(423).json({ error: 'This video is currently open in ' + (lease.surface === 'desktop' ? 'Desktop NLE' : 'another editor') + '. Close it there or force delete.', editLease: lease });
    }
    await prisma.videoStudioProject.deleteMany({ where: { id: existing.id, projectId: existing.projectId } });
    res.json({ ok: true, deletedId: existing.id });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// Duplicate
// ---------------------------------------------------------------------------

router.post('/video/projects/:id/duplicate', async (req, res) => {
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const src = contract.normalizeVideoProjectRecord(existing);
    let meta = contract.mergeProjectMetadata(existing.metadataJson, {
      pipelineStatus: 'editing',
      editLease: null,
      desktopRenderJob: null,
      duplicatedFrom: existing.id,
      lastEditedBySurface: 'web',
    }, { legacyStatus: 'draft' });
    meta.videoPipeline.version = 1;
    meta.videoPipeline.scheduledAt = null;
    meta.videoPipeline.publishedAt = null;
    const requestedTitle = req.body && req.body.title ? String(req.body.title) : existing.title + ' (Copy)';
    const created = await prisma.videoStudioProject.create({
      data: {
        projectId: existing.projectId,
        title: contract.sanitizeWhiteLabelText(requestedTitle).slice(0, 120),
        mode: existing.mode,
        formatTemplate: existing.formatTemplate,
        funnelStage: existing.funnelStage,
        sourceUrl: existing.sourceUrl,
        scriptText: existing.scriptText,
        transcriptJson: existing.transcriptJson,
        brollJson: existing.brollJson,
        captionStyle: existing.captionStyle,
        avatarId: existing.avatarId,
        voiceId: existing.voiceId,
        aspectRatio: existing.aspectRatio,
        isAiGenerated: existing.isAiGenerated,
        outputUrl: null,
        status: 'draft',
        metadataJson: JSON.stringify(meta),
      },
    });
    void src;
    res.json({ ok: true, project: hydrateVideoProject(created, orgOf(req, project)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// Refresh media (re-mint signed BYO URLs from canonical refs)
// ---------------------------------------------------------------------------

router.post('/video/projects/:id/refresh-media', async (req, res) => {
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const hydrated = hydrateVideoProject(existing, orgOf(req, project));
    res.json({
      ok: true,
      project: hydrated,
      mediaRefs: hydrated.mediaRefs,
      mediaUrls: hydrated.mediaUrls,
      outputUrl: hydrated.outputUrl,
      refreshedAt: new Date().toISOString(),
      expiresInSec: links.DEFAULT_TTL_SECONDS || 86400,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// Soft edit lease
// ---------------------------------------------------------------------------

router.post('/video/projects/:id/lease', async (req, res) => {
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const b = req.body || {};
    const stored = contract.getStoredVideoMeta(existing);
    const result = contract.applyEditLease(stored.editLease, {
      surface: b.surface,
      clientId: b.clientId,
      release: !!b.release,
      force: !!b.force,
      ttlMs: contract.EDIT_LEASE_TTL_MS,
    });
    if (result.error) return res.status(400).json({ error: result.error });
    if (!result.ok && result.conflict) {
      return res.status(409).json({
        error: 'Edit lease held by another editor',
        editLease: result.lease,
        project: hydrateVideoProject(existing, orgOf(req, project)),
      });
    }
    const meta = contract.mergeProjectMetadata(existing.metadataJson, { editLease: result.lease }, { legacyStatus: existing.status });
    const updated = await casUpdate(existing, { metadataJson: JSON.stringify(meta) });
    if (!updated) {
      const current = await reload(existing);
      return conflict(res, current || existing, orgOf(req, project), 'Lease changed concurrently, retry');
    }
    res.json({ ok: true, released: !!result.released, editLease: contract.normalizeVideoProjectRecord(updated).editLease, project: hydrateVideoProject(updated, orgOf(req, project)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// Attach render (Desktop uploads or storage refs)
// ---------------------------------------------------------------------------

function decodeBase64Payload(b) {
  if (b.dataUrl) {
    const m = String(b.dataUrl).match(/^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/);
    if (!m) return { error: 'dataUrl must be a base64 data URL' };
    return { buffer: Buffer.from(m[2].replace(/\s/g, ''), 'base64'), mime: m[1] };
  }
  if (b.fileBase64) {
    const clean = String(b.fileBase64).replace(/\s/g, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(clean)) return { error: 'fileBase64 is not valid base64' };
    return { buffer: Buffer.from(clean, 'base64'), mime: b.mimeType || 'video/mp4' };
  }
  return null;
}

function extForMime(mime) {
  if (/webm/i.test(mime)) return '.webm';
  if (/quicktime/i.test(mime)) return '.mov';
  if (/srt/i.test(mime)) return '.srt';
  if (/png/i.test(mime)) return '.png';
  if (/jpe?g/i.test(mime)) return '.jpg';
  return '.mp4';
}

async function validateCanonicalRef(orgId, ref) {
  if (!refs.isRef(ref)) return { ok: false, error: 'renderedMediaRef must be a canonical storage ref or a local studio-media path' };
  // A signed URL must be mintable for this org; failure means the ref is malformed.
  const url = mintForRef(orgId, ref);
  return { ok: true, ref, url };
}

router.post('/video/projects/:id/attach-render', async (req, res) => {
  let tempPath = null;
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const orgId = orgOf(req, project);
    const b = req.body || {};
    const surface = contract.EDIT_SURFACES.includes(b.surface) ? b.surface : 'desktop';

    let outputUrl = null;
    let storedRef = null;
    let sizeBytes = null;
    let sha256 = null;

    const upload = decodeBase64Payload(b);
    if (upload && upload.error) return res.status(400).json({ error: upload.error });

    if (upload) {
      if (!upload.buffer.length) return res.status(422).json({ error: 'Rendered file is empty (0 bytes). The project was not marked ready.' });
      if (upload.buffer.length > MAX_ATTACH_BYTES) return res.status(413).json({ error: 'Rendered file exceeds the 512 MB attach limit. Upload it to storage and attach by ref.' });
      sha256 = crypto.createHash('sha256').update(upload.buffer).digest('hex');
      if (b.sha256 && String(b.sha256).toLowerCase() !== sha256) {
        return res.status(422).json({ error: 'Checksum mismatch: the uploaded render is corrupted.', expected: String(b.sha256), actual: sha256 });
      }
      fs.mkdirSync(MEDIA_OUT_DIR, { recursive: true });
      const filename = 'imperial_' + existing.id + '_' + Date.now() + extForMime(upload.mime);
      tempPath = path.join(MEDIA_OUT_DIR, filename);
      fs.writeFileSync(tempPath, upload.buffer);
      sizeBytes = fs.statSync(tempPath).size;
      if (!sizeBytes) return res.status(422).json({ error: 'Rendered file is empty (0 bytes). The project was not marked ready.' });
      const copied = await copyRenderToOrgStorage({
        orgId,
        projectName: project.brandName || project.name,
        folder: 'renders',
        localPath: tempPath,
        url: '/api/studio-media/' + filename,
        outputDir: MEDIA_OUT_DIR,
      });
      outputUrl = copied.url || '/api/studio-media/' + filename;
      storedRef = copied.ref || null;
    } else if (b.renderedMediaRef) {
      const ref = String(b.renderedMediaRef);
      if (refs.isRef(ref)) {
        const v = await validateCanonicalRef(orgId, ref);
        if (!v.ok) return res.status(400).json({ error: v.error });
        storedRef = ref;
        outputUrl = v.url || ref;
      } else if (/^\/api\/studio-media\/[a-zA-Z0-9._-]+$/.test(ref)) {
        const local = path.join(MEDIA_OUT_DIR, path.basename(ref));
        if (!fs.existsSync(local)) return res.status(404).json({ error: 'Rendered file not found in studio media.' });
        sizeBytes = fs.statSync(local).size;
        if (!sizeBytes) return res.status(422).json({ error: 'Rendered file is empty (0 bytes). The project was not marked ready.' });
        const copied = await copyRenderToOrgStorage({
          orgId,
          projectName: project.brandName || project.name,
          folder: 'renders',
          localPath: local,
          url: ref,
          outputDir: MEDIA_OUT_DIR,
        });
        outputUrl = copied.url || ref;
        storedRef = copied.ref || null;
      } else if (contract.isSignedMediaUrl(ref)) {
        const recovered = contract.refFromSignedMediaUrl(ref);
        if (!recovered) return res.status(400).json({ error: 'Signed media URL could not be resolved to a storage ref.' });
        storedRef = recovered;
        outputUrl = mintForRef(orgId, recovered) || recovered;
      } else {
        return res.status(400).json({ error: 'renderedMediaRef must be a canonical storage ref or a local studio-media path' });
      }
      if (b.sizeBytes !== undefined && Number(b.sizeBytes) <= 0) {
        return res.status(422).json({ error: 'Rendered file is empty (0 bytes). The project was not marked ready.' });
      }
      if (b.sha256) sha256 = String(b.sha256).slice(0, 128);
    } else {
      return res.status(400).json({ error: 'Provide dataUrl, fileBase64, or renderedMediaRef.' });
    }

    const mediaRefsPatch = { renderedMediaRef: storedRef || (outputUrl && !contract.isSignedMediaUrl(outputUrl) ? outputUrl : null) };
    if (b.thumbnailRef !== undefined) mediaRefsPatch.thumbnailRef = b.thumbnailRef;
    if (b.subtitleRef !== undefined) mediaRefsPatch.subtitleRef = b.subtitleRef;

    const storedJob = contract.getStoredVideoMeta(existing).desktopRenderJob;
    const meta = contract.mergeProjectMetadata(existing.metadataJson, {
      mediaRefs: mediaRefsPatch,
      pipelineStatus: 'ready',
      lastEditedBySurface: surface,
      renderInfo: { attachedAt: new Date().toISOString(), surface, sizeBytes, sha256, storedInOrgStorage: !!storedRef },
      desktopRenderJob: storedJob ? { ...storedJob, status: 'ready', finishedAt: new Date().toISOString() } : undefined,
    }, { bumpVersion: true, legacyStatus: existing.status });

    const updated = await casUpdate(existing, { status: 'ready', outputUrl: storedRef || outputUrl, metadataJson: JSON.stringify(meta) });
    if (!updated) {
      const current = await reload(existing);
      return conflict(res, current || existing, orgId, 'Project changed while attaching the render, retry');
    }

    // Mark any queued/claimed desktop job for this video as done.
    try {
      const jobs = await prisma.job.findMany({ where: { projectId: project.id, type: DESKTOP_JOB_TYPE }, orderBy: { createdAt: 'desc' }, take: 20 });
      for (const job of jobs) {
        const payload = safeJson(job.payload);
        if (payload.videoProjectId === existing.id && !['ready', 'failed', 'cancelled'].includes(job.status)) {
          await prisma.job.update({ where: { id: job.id }, data: { status: 'ready', result: JSON.stringify({ outputUrl: storedRef || outputUrl, sha256 }) } });
        }
      }
    } catch {
      /* job bookkeeping is best-effort */
    }

    try {
      await prisma.mediaAsset.create({
        data: {
          projectId: project.id,
          name: existing.title + ' (' + (surface === 'desktop' ? 'Desktop Render' : 'Render') + ')',
          url: storedRef || outputUrl,
          assetType: 'video',
          mimeType: 'video/mp4',
          tags: JSON.stringify([existing.mode, 'render', surface].filter(Boolean)),
          sizeBytes: sizeBytes || null,
        },
      });
    } catch {
      /* library entry is best-effort */
    }

    res.json({ ok: true, project: hydrateVideoProject(updated, orgId), sha256, sizeBytes, storedInOrgStorage: !!storedRef });
  } catch (e) {
    if (sendStorageUnavailableIfApplicable(res, e)) return;
    res.status(500).json({ error: e.message });
  } finally {
    if (tempPath) {
      // Keep the local copy only when it is the served fallback (platform storage).
      // Nothing to clean here: studio-media files are served from MEDIA_OUT_DIR.
    }
  }
});

function safeJson(raw) {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------
// Compliance & routing
// ---------------------------------------------------------------------------

router.get('/video/rules/catalog', async (_req, res) => {
  try {
    res.json({ ok: true, catalog: compliance.getRulesCatalog() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

async function persistAnalysis(existing, patch) {
  const meta = contract.mergeProjectMetadata(existing.metadataJson, patch, { legacyStatus: existing.status });
  const updated = await casUpdate(existing, { metadataJson: JSON.stringify(meta) });
  return updated || reload(existing);
}

router.post('/video/projects/:id/evaluate', async (req, res) => {
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const evaluation = compliance.evaluateCompliance(contract.normalizeVideoProjectRecord(existing));
    const saved = (req.body && req.body.persist === false) ? existing : await persistAnalysis(existing, { compliance: { score: evaluation.score, universalScore: evaluation.universalScore, originalityScore: evaluation.originalityScore, verdict: evaluation.verdict, passingPlatformCount: evaluation.passingPlatformCount, evaluatedAt: evaluation.evaluatedAt } });
    res.json({ ok: true, evaluation, project: hydrateVideoProject(saved || existing, orgOf(req, project)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/readcheck', async (req, res) => {
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const readcheck = compliance.runReadcheckQA(contract.normalizeVideoProjectRecord(existing));
    const saved = (req.body && req.body.persist === false) ? existing : await persistAnalysis(existing, { readcheck: { pass: readcheck.pass, score: readcheck.score, checkedAt: readcheck.checkedAt } });
    res.json({ ok: true, readcheck, project: hydrateVideoProject(saved || existing, orgOf(req, project)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/cue-sheet', async (req, res) => {
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const cueSheet = compliance.generateProductionCueSheet(contract.normalizeVideoProjectRecord(existing));
    const saved = (req.body && req.body.persist === false) ? existing : await persistAnalysis(existing, { cueSheet: { durationSec: cueSheet.durationSec, summary: cueSheet.summary, rows: cueSheet.rows.slice(0, 200), generatedAt: cueSheet.generatedAt } });
    res.json({ ok: true, cueSheet, project: hydrateVideoProject(saved || existing, orgOf(req, project)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/media-manifest', async (req, res) => {
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const manifest = compliance.buildMediaRoutingManifest(contract.normalizeVideoProjectRecord(existing), { budgetCapUsd: req.body && req.body.budgetCapUsd });
    const saved = (req.body && req.body.persist === false) ? existing : await persistAnalysis(existing, { mediaManifest: { totals: manifest.totals, estimatedCostUsd: manifest.estimatedCostUsd, budgetCapUsd: manifest.budgetCapUsd, slots: manifest.slots, generatedAt: manifest.generatedAt } });
    res.json({ ok: true, manifest, project: hydrateVideoProject(saved || existing, orgOf(req, project)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// Desktop render worker coordination (in-memory heartbeats + Job rows)
// ---------------------------------------------------------------------------

const desktopWorkers = new Map(); // projectId -> Map(workerId -> info)

function workersFor(projectId) {
  if (!desktopWorkers.has(projectId)) desktopWorkers.set(projectId, new Map());
  return desktopWorkers.get(projectId);
}

function workerStatus(projectId) {
  const now = Date.now();
  const map = workersFor(projectId);
  const workers = [];
  for (const [workerId, info] of map.entries()) {
    if (now - info.lastSeen > 10 * 60 * 1000) {
      map.delete(workerId);
      continue;
    }
    workers.push({ workerId, ...info, online: now - info.lastSeen < DESKTOP_ONLINE_WINDOW_MS, lastSeenAgoMs: now - info.lastSeen });
  }
  const online = workers.filter((w) => w.online);
  return {
    desktopOnline: online.length > 0,
    ffmpegAvailable: online.some((w) => w.ffmpegAvailable),
    workers,
  };
}

router.post('/video/workers/heartbeat', async (req, res) => {
  try {
    const project = await getProject(req);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const b = req.body || {};
    const workerId = String(b.workerId || '').slice(0, 80);
    if (!contract.isValidStudioId(workerId)) return res.status(400).json({ error: 'workerId is required (letters, numbers, _ or -)' });
    const caps = Array.isArray(b.capabilities) ? b.capabilities.map((c) => String(c).slice(0, 40)).slice(0, 30) : [];
    workersFor(project.id).set(workerId, {
      surface: 'desktop',
      ffmpegAvailable: !!b.ffmpegAvailable,
      capabilities: caps,
      version: b.version ? String(b.version).slice(0, 40) : null,
      lastSeen: Date.now(),
    });
    res.json({ ok: true, ...workerStatus(project.id), serverTime: new Date().toISOString() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/video/workers/status', async (req, res) => {
  try {
    const project = await getProject(req);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    res.json({ ok: true, ...workerStatus(project.id), onlineWindowMs: DESKTOP_ONLINE_WINDOW_MS });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

function jobView(job) {
  return { ...job, payload: safeJson(job.payload), result: safeJson(job.result) };
}

router.get('/video/jobs/desktop-queue', async (req, res) => {
  try {
    const project = await getProject(req);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const jobs = await prisma.job.findMany({
      where: { projectId: project.id, type: DESKTOP_JOB_TYPE, status: { in: ['queued', 'claimed'] } },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });
    const list = jobs.map(jobView).filter((j) => (j.payload.renderTarget || 'desktop') === 'desktop');
    res.json({ ok: true, jobs: list, ...workerStatus(project.id) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** Queue a render for the Desktop NLE worker. */
router.post('/video/projects/:id/render-desktop', async (req, res) => {
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const status = workerStatus(project.id);
    const job = await prisma.job.create({
      data: {
        type: DESKTOP_JOB_TYPE,
        projectId: project.id,
        status: 'queued',
        payload: JSON.stringify({ videoProjectId: existing.id, title: existing.title, renderTarget: 'desktop', queuedAt: new Date().toISOString() }),
      },
    });
    const meta = contract.mergeProjectMetadata(existing.metadataJson, {
      renderTarget: 'desktop',
      desktopRenderJob: { jobId: job.id, status: 'queued', queuedAt: new Date().toISOString() },
    }, { legacyStatus: existing.status });
    const updated = (await casUpdate(existing, { metadataJson: JSON.stringify(meta) })) || (await reload(existing));
    res.json({
      ok: true,
      job: jobView(job),
      project: hydrateVideoProject(updated, orgOf(req, project)),
      desktopOnline: status.desktopOnline,
      message: status.desktopOnline ? 'Queued for Desktop render.' : 'Queued for next Desktop launch.',
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

async function findOwnedJob(req) {
  const project = await getProject(req);
  if (!project) return { project: null, job: null };
  const job = await prisma.job.findFirst({ where: { id: req.params.jobId, projectId: project.id, type: { in: [DESKTOP_JOB_TYPE, 'lab-render'] } } });
  return { project, job };
}

router.post('/video/jobs/:jobId/claim', async (req, res) => {
  try {
    const { job } = await findOwnedJob(req);
    if (!job) return res.status(404).json({ error: 'Render job not found' });
    if (job.type !== DESKTOP_JOB_TYPE) return res.status(400).json({ error: 'Only Desktop render jobs can be claimed.' });
    const workerId = String((req.body && req.body.workerId) || '').slice(0, 80);
    if (!contract.isValidStudioId(workerId)) return res.status(400).json({ error: 'workerId is required' });
    const payload = safeJson(job.payload);
    if (job.status === 'claimed' && payload.claimedBy && payload.claimedBy !== workerId) {
      return res.status(409).json({ error: 'Job already claimed by another Desktop worker', job: jobView(job) });
    }
    if (!['queued', 'claimed'].includes(job.status)) return res.status(409).json({ error: 'Job is ' + job.status + ' and cannot be claimed', job: jobView(job) });
    const claimed = await prisma.job.updateMany({
      where: { id: job.id, status: job.status },
      data: { status: 'claimed', payload: JSON.stringify({ ...payload, claimedBy: workerId, claimedAt: new Date().toISOString(), progress: 5 }) },
    });
    if (claimed.count !== 1) return res.status(409).json({ error: 'Job changed concurrently, retry' });
    const fresh = await prisma.job.findFirst({ where: { id: job.id } });
    if (payload.videoProjectId) {
      const vp = await prisma.videoStudioProject.findFirst({ where: { id: payload.videoProjectId, projectId: job.projectId } });
      if (vp) {
        const meta = contract.mergeProjectMetadata(vp.metadataJson, { desktopRenderJob: { jobId: job.id, status: 'claimed', workerId } }, { legacyStatus: vp.status });
        await casUpdate(vp, { metadataJson: JSON.stringify(meta) });
      }
    }
    res.json({ ok: true, job: jobView(fresh) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

let completeLabRenderFn = null;
function setCompleteLabRender(fn) {
  completeLabRenderFn = fn;
}

router.post('/video/jobs/:jobId/fallback-cloud', async (req, res) => {
  try {
    const { project, job } = await findOwnedJob(req);
    if (!job) return res.status(404).json({ error: 'Render job not found' });
    if (job.type !== DESKTOP_JOB_TYPE) return res.status(400).json({ error: 'Only Desktop render jobs can fall back to cloud.' });
    if (['ready', 'cancelled'].includes(job.status)) return res.status(409).json({ error: 'Job is already ' + job.status, job: jobView(job) });
    const payload = safeJson(job.payload);
    const vp = payload.videoProjectId ? await prisma.videoStudioProject.findFirst({ where: { id: payload.videoProjectId, projectId: project.id } }) : null;
    if (!vp) return res.status(404).json({ error: 'Video project not found' });
    if (typeof completeLabRenderFn !== 'function') return res.status(503).json({ error: 'Cloud render is unavailable.' });

    await prisma.job.update({
      where: { id: job.id },
      data: { status: 'running', payload: JSON.stringify({ ...payload, renderTarget: 'cloud', fallbackFromDesktop: true, progress: 10 }) },
    });
    const meta = contract.mergeProjectMetadata(vp.metadataJson, {
      renderTarget: 'cloud',
      desktopRenderJob: { jobId: job.id, status: 'fallback_cloud' },
    }, { legacyStatus: vp.status });
    await casUpdate(vp, { status: 'rendering', metadataJson: JSON.stringify(meta) });

    res.json({ ok: true, job: { id: job.id, status: 'running', renderTarget: 'cloud', videoProjectId: vp.id } });

    setImmediate(async () => {
      try {
        const fresh = await prisma.videoStudioProject.findFirst({ where: { id: vp.id, projectId: project.id } });
        const outcome = await completeLabRenderFn(project, fresh);
        const ok = outcome.status === 200;
        if (ok) {
          const after = await prisma.videoStudioProject.findFirst({ where: { id: vp.id, projectId: project.id } });
          if (after) {
            const m = contract.mergeProjectMetadata(after.metadataJson, { pipelineStatus: 'ready', desktopRenderJob: { jobId: job.id, status: 'ready', renderTarget: 'cloud' } }, { bumpVersion: true, legacyStatus: 'ready' });
            await casUpdate(after, { metadataJson: JSON.stringify(m) });
          }
        } else {
          await prisma.videoStudioProject.updateMany({ where: { id: vp.id, projectId: project.id }, data: { status: fresh.status === 'ready' ? 'ready' : 'draft' } });
        }
        await prisma.job.update({
          where: { id: job.id },
          data: { status: ok ? 'ready' : 'failed', result: JSON.stringify(ok ? { rendered: outcome.body && outcome.body.rendered, progress: 100 } : { error: (outcome.body && outcome.body.error) || 'Cloud render failed', progress: 100 }) },
        });
      } catch (err) {
        await prisma.job.update({ where: { id: job.id }, data: { status: 'failed', result: JSON.stringify({ error: err.message, progress: 100 }) } }).catch(() => {});
      }
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------------------------------------------------------------------
// SSE render job stream
// ---------------------------------------------------------------------------

function progressFor(job, startedAt) {
  const result = safeJson(job.result);
  const payload = safeJson(job.payload);
  if (job.status === 'ready' || job.status === 'failed' || job.status === 'cancelled') return 100;
  if (Number.isFinite(Number(result.progress))) return Number(result.progress);
  if (Number.isFinite(Number(payload.progress))) return Number(payload.progress);
  if (job.status === 'queued' || job.status === 'pending') return 5;
  if (job.status === 'claimed') return 15;
  // running: ease toward 90% based on elapsed time
  const elapsed = (Date.now() - startedAt) / 1000;
  return Math.min(90, Math.round(20 + elapsed * 3));
}

router.get('/video/jobs/:jobId/stream', async (req, res) => {
  let timer = null;
  let ping = null;
  let closed = false;
  const cleanup = () => {
    closed = true;
    if (timer) clearInterval(timer);
    if (ping) clearInterval(ping);
  };
  try {
    const project = await getProject(req);
    const job = project ? await prisma.job.findFirst({ where: { id: req.params.jobId, projectId: project.id } }) : null;
    if (!job) return res.status(404).json({ error: 'Render job not found' });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    if (res.flushHeaders) res.flushHeaders();
    const startedAt = Date.now();
    const send = (event, data) => {
      if (closed) return;
      try {
        res.write('event: ' + event + '\n' + 'data: ' + JSON.stringify(data) + '\n\n');
      } catch {
        cleanup();
      }
    };
    req.on('close', cleanup);

    let lastKey = '';
    const tick = async () => {
      if (closed) return;
      try {
        const fresh = await prisma.job.findFirst({ where: { id: job.id, projectId: project.id } });
        if (!fresh) {
          send('error', { error: 'Render job no longer exists' });
          cleanup();
          return res.end();
        }
        const progress = progressFor(fresh, startedAt);
        const key = fresh.status + ':' + progress;
        const terminal = ['ready', 'failed', 'cancelled'].includes(fresh.status);
        if (key !== lastKey || terminal) {
          lastKey = key;
          const result = safeJson(fresh.result);
          send(terminal ? (fresh.status === 'ready' ? 'done' : 'error') : 'progress', {
            jobId: fresh.id,
            status: fresh.status,
            progress,
            renderTarget: safeJson(fresh.payload).renderTarget || (fresh.type === DESKTOP_JOB_TYPE ? 'desktop' : 'cloud'),
            error: fresh.status !== 'ready' && terminal ? contract.sanitizeWhiteLabelText(result.error || 'Render ' + fresh.status) : undefined,
          });
        }
        if (terminal || Date.now() - startedAt > 30 * 60 * 1000) {
          cleanup();
          return res.end();
        }
      } catch (e) {
        send('error', { error: e.message });
        cleanup();
        return res.end();
      }
    };
    ping = setInterval(() => {
      if (!closed) {
        try { res.write(': ping\n\n'); } catch { cleanup(); }
      }
    }, 15000);
    await tick();
    if (!closed) timer = setInterval(tick, 1000);
  } catch (e) {
    cleanup();
    if (!res.headersSent) res.status(500).json({ error: e.message });
    else res.end();
  }
});


// ---------------------------------------------------------------------------
// Video runtime gap-fill: finished-file originality, 3.2 s branded outro,
// hosted word-level caption timestamps, zero-repetition variation history,
// Discover remix -> video handoff, and runtime toolchain health.
// All routes resolve the tenant through ownVideo()/getProject() (session org only).
// ---------------------------------------------------------------------------

const runtimeWave2 = require('@si/core/src/videoRuntimeWave2');

/** Root-level metadata merge (keeps keys the contract whitelist would drop, e.g. remixSource). */
function readRootMeta(existing) {
  try {
    const v = existing && existing.metadataJson ? JSON.parse(existing.metadataJson) : {};
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (_) {
    return {};
  }
}

async function persistRootMeta(existing, patch) {
  const root = { ...readRootMeta(existing), ...patch };
  const updated = await casUpdate(existing, { metadataJson: JSON.stringify(root) });
  return updated || reload(existing);
}


function frozenRuntime(res) {
  if (process.env.SI_AUTOMATION_FREEZE === '1') {
    res.status(423).json({ ok: false, frozen: true, code: 'AUTOMATION_FROZEN', error: 'Automation freeze is active (SI_AUTOMATION_FREEZE=1).' });
    return true;
  }
  return false;
}

function localStudioMediaPath(ref) {
  if (typeof ref !== 'string' || !ref) return null;
  let name = null;
  const m = /^(?:https?:\/\/[^/]+)?\/api\/studio-media\/([a-zA-Z0-9._-]+)$/.exec(ref.trim());
  if (m) name = m[1];
  else if (/^imperial_[a-zA-Z0-9._-]+\.(mp4|mov|webm|m4a|mp3|wav)$/i.test(ref.trim())) name = ref.trim();
  if (!name || name.includes('..')) return null;
  const local = path.join(MEDIA_OUT_DIR, path.basename(name));
  return fs.existsSync(local) ? local : null;
}

function finishedFileFor(existing) {
  const meta = readRootMeta(existing);
  const refsToTry = [existing.outputUrl, meta.mediaRefs && meta.mediaRefs.renderedMediaRef, meta.renderedMediaRef];
  for (const ref of refsToTry) {
    const local = localStudioMediaPath(ref);
    if (local) return local;
  }
  return null;
}

function expectedDurationFor(existing) {
  const meta = readRootMeta(existing);
  const candidates = [meta.durationSec, meta.settings && meta.settings.durationSec, meta.renderInfo && meta.renderInfo.durationSec];
  for (const c of candidates) if (Number(c) > 0) return Number(c);
  try {
    const t = existing.transcriptJson ? JSON.parse(existing.transcriptJson) : [];
    if (Array.isArray(t) && t.length) {
      const end = Math.max(...t.filter((w) => w && !w.deleted).map((w) => Number(w.end) || 0));
      if (end > 0) return Math.round(end * 100) / 100;
    }
  } catch (_) { /* ignore */ }
  return null;
}

router.get('/video/runtime/health', async (req, res) => {
  try {
    const project = await getProject(req);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    res.json({ ok: true, ...runtimeWave2.getRuntimeToolchainHealth() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/finished-originality', async (req, res) => {
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const file = finishedFileFor(existing);
    if (!file) return res.status(409).json({ ok: false, code: 'finished_file_unavailable', error: 'No finished local render is attached to this project yet. Render or attach the MP4 first.' });
    const b = req.body || {};
    const result = runtimeWave2.scoreFinishedRender({
      filePath: file,
      expectedDurationSec: Number(b.expectedDurationSec) > 0 ? Number(b.expectedDurationSec) : expectedDurationFor(existing),
      expectedAspectRatio: existing.aspectRatio || null,
      targetPlatform: typeof b.targetPlatform === 'string' ? b.targetPlatform.slice(0, 40) : undefined,
    });
    if (!result.ok) return res.status(result.status || 500).json(result);
    let saved = existing;
    if (b.persist !== false) {
      saved = await persistRootMeta(existing, { finishedOriginality: { score: result.finishedFileOriginalityScore, technicalScore: result.technicalScore, verdict: result.verdict, durationSec: result.measured.durationSec, integratedLufs: result.measured.integratedLufs, scoredAt: new Date().toISOString() } }) || existing;
    }
    res.json({ ok: true, finishedOriginality: result, project: hydrateVideoProject(saved, orgOf(req, project)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/video/projects/:id/outro-plan', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const meta = readRootMeta(existing);
    const file = finishedFileFor(existing);
    const probe = file ? runtimeWave2.probeFinishedFile(file) : null;
    const settings = meta.settings || {};
    res.json({ ok: true, outro: runtimeWave2.buildOutroPlan({ autoOutro: settings.autoOutro, cta: (meta.endCard && meta.endCard.cta) || req.query.cta, brandName: req.query.brandName, durationSec: probe && probe.ok ? probe.durationSec : expectedDurationFor(existing) }), finishedFileAvailable: Boolean(file) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/outro', async (req, res) => {
  try {
    if (frozenRuntime(res)) return;
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const file = finishedFileFor(existing);
    if (!file) return res.status(409).json({ ok: false, code: 'finished_file_unavailable', error: 'No finished local render is attached to this project yet.' });
    const b = req.body || {};
    fs.mkdirSync(MEDIA_OUT_DIR, { recursive: true });
    const outName = 'imperial_' + existing.id + '_outro_' + Date.now() + '.mp4';
    const outPath = path.join(MEDIA_OUT_DIR, outName);
    const result = await runtimeWave2.appendBrandedOutro({ videoPath: file, outputPath: outPath, cta: b.cta });
    if (!result.ok) return res.status(result.status || 500).json(result);
    const outroUrl = '/api/studio-media/' + outName;
    const saved = await persistRootMeta(existing, { outro: { applied: true, seconds: result.outroSeconds, url: outroUrl, durationBeforeSec: result.durationBeforeSec, durationAfterSec: result.durationAfterSec, appliedAt: new Date().toISOString() } }) || existing;
    res.json({ ok: true, outro: { url: outroUrl, seconds: result.outroSeconds, durationBeforeSec: result.durationBeforeSec, durationAfterSec: result.durationAfterSec, hasAudio: result.hasAudio }, project: hydrateVideoProject(saved, orgOf(req, project)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/word-timestamps', async (req, res) => {
  try {
    if (frozenRuntime(res)) return;
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const b = req.body || {};
    const input = { language: typeof b.language === 'string' ? b.language : undefined };
    if (typeof b.audioUrl === 'string' && b.audioUrl.trim()) input.audioUrl = b.audioUrl.trim();
    else {
      const local = (typeof b.studioMedia === 'string' && localStudioMediaPath(b.studioMedia)) || finishedFileFor(existing);
      if (!local) return res.status(409).json({ ok: false, code: 'audio_source_unavailable', error: 'Provide a public HTTPS audioUrl or attach a finished render first.' });
      input.localPath = local;
    }
    const result = await runtimeWave2.transcribeWordTimestamps(input);
    if (!result.ok) return res.status(result.status || 500).json(result);
    let saved = existing;
    if (b.persist !== false) {
      const transcript = result.words.map((w, i) => ({ id: 'w_' + i, word: w.word, start: w.start, end: w.end, deleted: false }));
      const meta = { ...readRootMeta(existing), wordTimestamps: { source: result.source, wordCount: result.wordCount, generatedAt: new Date().toISOString() } };
      saved = await casUpdate(existing, { transcriptJson: JSON.stringify(transcript), metadataJson: JSON.stringify(meta) }) || await reload(existing) || existing;
    }
    res.json({ ok: true, transcript: { source: result.source, text: result.text, words: result.words, segments: result.segments, wordCount: result.wordCount }, project: hydrateVideoProject(saved, orgOf(req, project)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/video/projects/:id/variation-check', async (req, res) => {
  try {
    const { project, existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const b = req.body || {};
    const meta = readRootMeta(existing);
    const history = Array.isArray(meta.variationHistory) ? meta.variationHistory : [];
    const candidate = b.candidate && typeof b.candidate === 'object' ? b.candidate : { hook: b.hook || existing.title, format: existing.formatTemplate, genre: existing.mode, mediaIds: b.mediaIds };
    const check = runtimeWave2.checkVariation(candidate, history, { window: b.window });
    let saved = existing;
    let recorded = false;
    if (b.record === true) {
      if (frozenRuntime(res)) return;
      if (check.unique || b.allowRepeat === true) {
        saved = await persistRootMeta(existing, { variationHistory: runtimeWave2.recordVariation(history, candidate) }) || existing;
        recorded = true;
      }
    }
    res.json({ ok: true, variation: check, recorded, historySize: (readRootMeta(saved).variationHistory || []).length, project: hydrateVideoProject(saved, orgOf(req, project)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/video/projects/:id/remix-handoff', async (req, res) => {
  try {
    const { existing } = await ownVideo(req);
    if (!existing) return res.status(404).json({ error: 'Video project not found' });
    const meta = readRootMeta(existing);
    const handoff = runtimeWave2.buildRemixVideoHandoff({
      videoProjectId: existing.id,
      remix: { script: existing.scriptText, aspectRatio: existing.aspectRatio, hook: meta.remixSource && meta.remixSource.title },
      project: contract.normalizeVideoProjectRecord(existing),
      autoOutro: meta.settings && meta.settings.autoOutro,
    });
    res.json({ ok: true, remixSource: meta.remixSource || null, ...handoff });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
module.exports.hydrateVideoProject = hydrateVideoProject;
module.exports.casUpdate = casUpdate;
module.exports.setCompleteLabRender = setCompleteLabRender;
module.exports.workerStatus = workerStatus;
