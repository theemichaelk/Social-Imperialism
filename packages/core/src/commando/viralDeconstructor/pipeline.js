'use strict';

/**
 * Viral Format Deconstructor — pipeline orchestration shared by REST, IPC and CLI.
 */
const fs = require('fs');
const path = require('path');
const cs = require('../commandoStore');
const ingest = require('./sourceIngest');
const { studyFormat } = require('./formatStudy');
const layers = require('./layerDecomposer');
const captions = require('./captionBlueprint');
const kitBuilder = require('./kitBuilder');
const variations = require('./variationGenerator');
const drive = require('./driveKitExporter');
const store = require('./deconstructorStore');
const ev = require('./deconstructorEvents');

const { createHttpError } = cs;
const PARTS = Object.freeze(['words', 'backgrounds', 'characters']);
const HANDOFF_TARGETS = Object.freeze({ library: 'content-library', design: 'design-studio', create: 'content-hub', scheduler: 'scheduler' });

function assertNotFrozen(scope, runtime = {}) {
  cs.security.assertAutomationNotFrozen({ ...scope, store: runtime.store });
}

function publicJob(job) {
  const j = cs.clone(job);
  delete j.sourceBytes;
  return cs.redactCommando(j);
}

async function startJob(scope, input = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  ingest.assertDepth(input);
  cs.assertNoScopeOverride(valid, input);
  assertNotFrozen(valid, runtime);
  const jobId = cs.newId('vjob');
  const kitId = cs.newId('vkit');
  const source = input.source && typeof input.source === 'object' ? input.source : input;
  const job = {
    jobId,
    kitId: null,
    status: 'ingested',
    steps: [],
    createdAt: cs.nowIso(),
    scope: { organizationId: valid.organizationId, projectId: valid.projectId, campaignId: valid.campaignId },
  };
  const mark = (s) => { job.status = s; job.steps.push({ step: s, at: cs.nowIso() }); };
  let result;
  try {
    result = await ingest.ingestSource({ ...source, captionText: source.captionText || input.captionText }, runtime);
  } catch (err) {
    store.recordDiagnostic(valid, 'failedIngest', { jobId, reason: err.code || 'ingest_failed' });
    throw err;
  }
  if (result.status === 'needs_upload') {
    job.status = 'needs_upload';
    job.reason = result.reason;
    job.source = { kind: 'url', sourceUrl: result.sourceUrl || null, finalUrl: result.finalUrl || null };
    job.message = 'The post could not be read automatically (' + result.reason + '). Upload a screenshot and paste the caption.';
    store.putJob(valid, job);
    store.recordDiagnostic(valid, 'failedIngest', { jobId, reason: result.reason });
    return { ok: true, status: 'needs_upload', job: publicJob(job) };
  }
  mark('ingested');
  const caption = cs.redactCommando(String(result.caption || ''));
  job.source = {
    kind: result.sourceKind,
    sourceUrl: result.sourceUrl || null,
    finalUrl: result.finalUrl || null,
    imageUrl: result.imageUrl || null,
    fileName: result.fileName,
    mime: result.image.mime,
    width: result.image.width,
    height: result.image.height,
    sizeBytes: result.image.bytes.length,
    metadataStripped: result.image.metadataStripped,
    caption,
    meta: result.meta || {},
    ext: ingest.extFor(result.image.mime),
    referenceOnly: true,
  };
  const study = await studyFormat({ caption, image: result.image, meta: result.meta, niches: input.niches }, runtime);
  mark('studied');
  job.study = study;
  job.distributionMechanic = require('../viralMechanics').winningMechanic({
    caption, winningMechanic: input.winningMechanic,
    metrics: result.metrics || input.metrics || (result.meta && result.meta.metrics) || {}
  });
  const decomposition = layers.decomposeLayers({ study, caption, image: result.image, meta: result.meta });
  mark('deconstructed');
  job.decomposition = decomposition;
  ev.emitViralEvent(valid, ev.VIRAL_EVENTS.FORMAT_DECONSTRUCTED, { jobId, formatFamily: study.formatFamily, words: decomposition.words.blocks.length, characters: decomposition.characters.present ? decomposition.characters.items.length : 0 });
  job.captionBlueprint = captions.buildCaptionBlueprint(caption, { formatFamily: study.formatFamily });
  job.kitId = kitId;
  store.putJob(valid, job);
  const kit = kitBuilder.buildKit(valid, { ...job, sourceBytes: result.image.bytes }, { formatName: input.formatName, batchName: input.batchName });
  mark('kit_built');
  store.putJob(valid, job);
  ev.emitViralEvent(valid, ev.VIRAL_EVENTS.FORMAT_KIT_BUILT, { jobId, kitId, rootFolderName: kit.rootFolderName });
  // Auto-update the Categorized Viral Template Library with every newly built kit (tenant-scoped).
  const templateLibraryUpdate = require('./templateLibrary').registerKitFromDeconstruction(valid, kit, { store: runtime.store, niches: input.niches });
  return { ok: true, status: job.status, job: publicJob(job), kit: kitSummary(kit), templateLibrary: templateLibraryUpdate };
}

function kitSummary(kit) {
  return cs.redactCommando({
    kitId: kit.kitId,
    jobId: kit.jobId,
    formatName: kit.formatName,
    rootFolderName: kit.rootFolderName,
    batchFolderName: kit.batchFolderName,
    status: kit.status,
    variations: (kit.variations || []).length,
    drive: kit.drive ? { folderId: kit.drive.folderId, link: kit.drive.link, verified: kit.drive.verified } : null,
    createdAt: kit.createdAt,
  });
}

function listJobs(scope) {
  const valid = cs.scopeOf(scope);
  return { ok: true, jobs: store.listJobs(valid).map(publicJob), kits: store.listKits(valid).map(kitSummary) };
}

function getJob(scope, jobId) {
  const job = store.getJob(scope, jobId);
  const kit = job.kitId ? (() => { try { return kitSummary(store.getKit(scope, job.kitId)); } catch (_) { return null; } })() : null;
  return { ok: true, job: publicJob(job), kit };
}

function getKit(scope, kitId, opts = {}) {
  const valid = cs.scopeOf(scope);
  const kit = store.getKit(valid, kitId);
  if (opts && (opts.zip === true || opts.zip === '1' || opts.zip === 'true')) {
    const z = drive.exportZip(valid, kit.kitId);
    const buf = fs.readFileSync(z.zipPath);
    return { ok: true, kitId: kit.kitId, zip: { fileName: z.fileName, sizeBytes: z.sizeBytes, bytesBase64: buf.toString('base64') } };
  }
  return { ok: true, kit: cs.redactCommando({ ...kit, tree: kitBuilder.kitTree(valid, kit.kitId), manifest: kitBuilder.manifestOf(kit) }) };
}

function listComponents(scope, kitId, part) {
  const valid = cs.scopeOf(scope);
  const p = String(part || '').toLowerCase();
  if (!PARTS.includes(p)) throw createHttpError(400, 'INVALID_PART', 'part must be one of words, backgrounds, characters');
  const kit = store.getKit(valid, kitId);
  const dirName = { words: kitBuilder.WORDS_DIR, backgrounds: kitBuilder.BACKGROUND_DIR, characters: kitBuilder.CHARACTER_DIR }[p];
  const dir = path.join(store.kitDir(valid, kit.kitId), dirName);
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).sort().map((name) => ({ name, sizeBytes: fs.statSync(path.join(dir, name)).size })) : [];
  const dec = kit.decomposition || {};
  const metadata = p === 'words' ? dec.words : (p === 'backgrounds' ? dec.backgrounds : dec.characters);
  return { ok: true, kitId: kit.kitId, part: p, folder: dirName, files, metadata: cs.redactCommando(metadata || null) };
}

function generateVariations(scope, kitId, opts = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  ingest.assertDepth(opts);
  assertNotFrozen(valid, runtime);
  const out = variations.generateVariations(valid, kitId, opts);
  ev.emitViralEvent(valid, ev.VIRAL_EVENTS.VIRAL_VARIANT_GENERATED, { kitId: out.kit.kitId, count: out.variations.length, needsReview: out.stats.needsReview });
  return { ok: true, kitId: out.kit.kitId, status: out.kit.status, variations: out.variations, contactSheets: out.contactSheets, stats: out.stats };
}

function listVariations(scope, kitId) {
  const kit = store.getKit(scope, kitId);
  return { ok: true, kitId: kit.kitId, variations: kit.variations || [], contactSheets: kit.contactSheets || [], stats: kit.variationStats || null };
}

function planDriveExport(scope, kitId, opts = {}) {
  const valid = cs.scopeOf(scope);
  ingest.assertDepth(opts);
  const plan = drive.buildExportPlan(valid, kitId, opts);
  ev.emitViralEvent(valid, ev.VIRAL_EVENTS.FORMAT_KIT_EXPORT_PLANNED, { kitId: plan.kitId, planId: plan.planId, fileCount: plan.fileCount });
  return { ok: true, plan };
}

async function executeDriveExport(scope, kitId, body = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  ingest.assertDepth(body);
  assertNotFrozen(valid, runtime);
  const out = await drive.executeExport(valid, kitId, body, runtime);
  if (out.status === 'exported') ev.emitViralEvent(valid, ev.VIRAL_EVENTS.FORMAT_KIT_EXPORTED, { kitId, folderId: out.drive && out.drive.folderId, verified: out.drive && out.drive.verified });
  return out;
}

function zipKit(scope, kitId) {
  return { ok: true, ...drive.exportZip(scope, kitId) };
}

/** Hand approved variations to Library / Design Studio / Create / Scheduler as drafts only. */
function handoff(scope, kitId, body = {}, runtime = {}) {
  const valid = cs.scopeOf(scope);
  ingest.assertDepth(body);
  assertNotFrozen(valid, runtime);
  const kit = store.getKit(valid, kitId);
  const targets = cs.asArray(body.to || body.targets || 'library').map((t) => String(t).toLowerCase());
  for (const t of targets) if (!HANDOFF_TARGETS[t]) throw createHttpError(400, 'INVALID_HANDOFF_TARGET', 'to must be library, design, create or scheduler');
  const ids = Array.isArray(body.variationIds) ? body.variationIds.map(String) : null;
  const chosen = (kit.variations || []).filter((v) => (!ids || ids.includes(v.id)) && v.status !== 'needs_review');
  if (!chosen.length) throw createHttpError(409, 'NO_VARIATIONS', 'No ready variations to hand off; generate variations first');
  const drafts = [];
  for (const t of targets) {
    for (const v of chosen) {
      drafts.push({
        draftId: cs.newId('vdraft'),
        target: t,
        moduleId: HANDOFF_TARGETS[t],
        kitId: kit.kitId,
        variationId: v.id,
        file: kit.batchFolderName + '/' + v.file,
        caption: v.caption,
        altText: v.altText,
        layout: v.layout || null,
        distributionMechanic: kit.distributionMechanic || null,
        approvalStatus: 'pending',
        requiresApproval: true,
        approvalChecklist: v.approvalChecklist || require('../viralMechanics').approvalChecklist({ content: v.caption }),
        pinnedFirstComment: v.pinnedFirstComment,
        status: 'draft',
        scheduled: false,
        published: false,
        createdAt: cs.nowIso(),
      });
    }
  }
  kit.handoffs = [...(kit.handoffs || []), ...drafts];
  kit.status = 'handed_off';
  kit.updatedAt = cs.nowIso();
  store.putKit(valid, kit);
  ev.emitViralEvent(valid, ev.VIRAL_EVENTS.FORMAT_KIT_HANDED_OFF, { kitId: kit.kitId, targets, drafts: drafts.length, draftOnly: true });
  return cs.redactCommando({ ok: true, kitId: kit.kitId, status: 'handed_off', draftOnly: true, published: false, scheduled: false, drafts });
}

function supportDiagnostics(scope) {
  const valid = cs.scopeOf(scope);
  const d = store.diagnostics(valid);
  let driveConnected = d.driveStatus ? Boolean(d.driveStatus.connected) : null;
  return cs.redactCommando({
    kits: store.listKits(valid).length,
    driveConnected,
    lastExportVerification: d.lastExportVerification,
    failedIngests: d.failedIngests.slice(-10),
    uniquenessRejections: d.uniquenessRejections.length,
  });
}

module.exports = {
  PARTS, HANDOFF_TARGETS,
  startJob, listJobs, getJob, getKit, listComponents,
  generateVariations, listVariations, planDriveExport, executeDriveExport, zipKit, handoff,
  supportDiagnostics, kitSummary,
};
