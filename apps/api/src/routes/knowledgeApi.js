'use strict';

/**
 * Video Engineering Knowledge API (mounted at /api/knowledge, authenticated).
 *
 * Read-only knowledge lookups for Imperialism Brain, Live Support, THEE_MICHAEL,
 * the CLI and module panels, plus approval-gated knowledge pack import.
 *
 * Tenant isolation: organizationId always comes from the session; a caller-supplied
 * organizationId that disagrees returns 403. Mutations honor SI_AUTOMATION_FREEZE (423).
 */

const express = require('express');
const { prisma } = require('@si/db');
const { resolveActiveProject } = require('../projectEnsure');
const security = require('@si/core/src/chiefOfStaff/security');
const knowledge = require('@si/core/src/knowledge/videoEngineeringKnowledge');
const playbooks = require('@si/core/src/knowledge/platformFeaturePlaybooks');
const videoLinter = require('@si/core/src/videoPreRenderLinter');
const importer = require('@si/core/src/knowledge/knowledgePackImporter');

const router = express.Router();
const { createHttpError, redactSecrets } = security;

async function loadScope(req) {
  const organizationId = String(req.user?.orgId || req.user?.organizationId || '');
  if (!organizationId) throw createHttpError(401, 'AUTH_REQUIRED', 'Authentication required');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const query = req.query || {};
  const callerOrg = body.organizationId || body.orgId || query.organizationId || query.orgId;
  if (callerOrg && String(callerOrg) !== organizationId) {
    throw createHttpError(403, 'TENANT_SCOPE_MISMATCH', 'organizationId does not match the authenticated tenant');
  }
  const projectHint = body.projectId || query.projectId || req.headers['x-project-id'];
  const project = await resolveActiveProject(organizationId, projectHint);
  if (!project || !project.id) throw createHttpError(403, 'INVALID_PROJECT', 'Project is not available for this tenant');
  return { organizationId, projectId: project.id, body, query, user: req.user || {} };
}

async function isOrgAdmin(scope) {
  const userId = scope.user.userId || scope.user.id || scope.user.sub;
  if (scope.user.isPlatformAdmin === true || String(scope.user.role || '').toLowerCase() === 'platform_admin') return true;
  if (!userId) return false;
  try {
    const m = await prisma.organizationMember.findFirst({ where: { userId: String(userId), organizationId: scope.organizationId }, select: { role: true } });
    return ['owner', 'admin'].includes(String(m?.role || '').toLowerCase());
  } catch (_) {
    return false;
  }
}

function sendError(res, err) {
  let status = Number(err?.status) || 500;
  if (!err?.status && err?.code === 'INVALID_PROJECT') status = 403;
  const payload = { ok: false, status, code: err?.code || 'KNOWLEDGE_ERROR', error: redactSecrets(String(err?.message || 'Knowledge request failed')) };
  if (status === 423) payload.frozen = true;
  if (status === 428) payload.requiresApproval = true;
  res.status(status).json(payload);
}

function handler(fn, opts = {}) {
  return async (req, res) => {
    try {
      security.assertPayloadLimits(req.body || {}, { skipModeCheck: true, ...(opts.maxBytes ? { maxBytes: opts.maxBytes } : {}) });
      const scope = await loadScope(req);
      const out = await fn(scope, req);
      res.json(out && typeof out === 'object' && 'ok' in out ? out : { ok: true, ...(out || {}) });
    } catch (err) {
      sendError(res, err);
    }
  };
}

function notFrozen() {
  security.assertAutomationNotFrozen(null);
}

function num(v) {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function bool(v) {
  return v === true || v === 'true' || v === '1' || v === 1;
}

// ---- read-only ----
router.get('/summary', handler(async () => knowledge.knowledgeSummary()));
router.get('/packs', handler(async () => ({ packs: knowledge.listPacks() })));
router.get('/packs/:name', handler(async (scope, req) => {
  const pack = knowledge.getPack(req.params.name || scope.query.name || '');
  if (!pack) throw createHttpError(404, 'PACK_NOT_FOUND', 'Unknown knowledge pack');
  return { pack };
}));
router.get('/modules', handler(async (scope) => ({ modules: knowledge.moduleKnowledge(), requested: scope.query.route ? knowledge.moduleKnowledge(scope.query.route) : undefined })));
router.get('/modules/resolve', handler(async (scope) => ({ module: knowledge.moduleKnowledge(scope.query.route || scope.query.module || '') })));
router.get('/reconciliation', handler(async () => ({ reconciliation: knowledge.RECONCILIATION })));
router.get('/grounding', handler(async (scope) => ({ grounding: knowledge.plannerGrounding(scope.query.q || ''), rules: knowledge.PLANNER_RULES })));

router.post('/pacing', handler(async (scope) => {
  const b = scope.body;
  if (Array.isArray(b.batch)) {
    if (b.batch.length > 500) throw createHttpError(413, 'BATCH_TOO_LARGE', 'Batch is limited to 500 rows');
    return { results: b.batch.map((row) => knowledge.planPacing(row || {})) };
  }
  return { pacing: knowledge.planPacing({ genre: b.genre, durationSec: num(b.durationSec ?? b.duration), platform: b.platform }) };
}));

router.post('/score', handler(async (scope) => ({ result: knowledge.scoreOriginality(scope.body || {}) })));

router.post('/pass-everywhere', handler(async (scope) => {
  const b = scope.body;
  if (Array.isArray(b.batch)) {
    if (b.batch.length > 500) throw createHttpError(413, 'BATCH_TOO_LARGE', 'Batch is limited to 500 rows');
    return { results: b.batch.map((row) => knowledge.passEverywhere(row || {})) };
  }
  return { result: knowledge.passEverywhere(b || {}) };
}));

router.post('/triage', handler(async (scope) => {
  const b = scope.body || {};
  return {
    triage: knowledge.triageRetention({
      hold3sPct: num(b.hold3sPct),
      drop0to15sPct: num(b.drop0to15sPct ?? b.drop15),
      sawtoothMidRoll: bool(b.sawtoothMidRoll ?? b.sawtooth),
      rewindSpikeSec: num(b.rewindSpikeSec ?? b.rewind),
      final10sDropPct: num(b.final10sDropPct ?? b.finalDrop),
      isPaidAd: bool(b.isPaidAd ?? b.paid),
      platform: b.platform,
      durationSec: num(b.durationSec),
      completionPct: num(b.completionPct),
    }),
  };
}));

router.get('/shot-sheets', handler(async () => ({ shotSheets: knowledge.getPack('shotSheets').items.map((s) => ({ id: s.id, title: s.title, durationSec: s.durationSec, aspectRatio: s.aspectRatio, beats: s.beats.length })) })));
router.post('/shot-sheet', handler(async (scope) => ({ shotSheet: knowledge.buildShotSheet(scope.body.template || scope.body.templateId, { topic: scope.body.topic, durationSec: num(scope.body.durationSec) }) })));

router.post('/lint-video', handler(async (scope) => ({
  lint: videoLinter.lintVideoSpec(scope.body || {}),
})));

router.post('/diagnose-error', handler(async (scope) => {
  const msg = String(scope.body.error || scope.body.message || scope.body.q || '');
  if (msg.length > 2000) throw createHttpError(400, 'MESSAGE_TOO_LONG', 'Error message exceeds 2000 characters');
  const diagnosis = videoLinter.diagnoseRenderOrProviderError(msg);
  return { matched: Boolean(diagnosis), diagnosis };
}));

router.post('/support-answer', handler(async (scope) => {
  const q = String(scope.body.question || scope.body.q || '');
  if (q.length > 1000) throw createHttpError(400, 'QUESTION_TOO_LONG', 'Question exceeds 1000 characters');
  const answer = knowledge.answerSupportQuestion(q);
  if (answer) return { matched: true, ...answer };
  const diagnosis = videoLinter.diagnoseRenderOrProviderError(q);
  if (diagnosis) {
    return {
      matched: true,
      grounded: true,
      topic: 'render_or_provider_diagnosis',
      diagnosis,
      answer: `**${diagnosis.title}** (\`${diagnosis.code}\`)\n${diagnosis.rootCause}\n\n**Fix:** ${diagnosis.fix}`,
      openIn: { label: 'Video Studio & Support', href: diagnosis.category === 'ffmpeg_render' ? '/video-studio' : '/support' },
    };
  }
  const howTo = playbooks.answerFeatureHowTo(q);
  if (howTo) return { matched: true, ...howTo };
  try {
    const setupAnswer = require('@si/core/src/campaignSetup').answerSetupSupportQuestion(q, null);
    if (setupAnswer) return { matched: true, ...setupAnswer };
  } catch (_) { /* setup knowledge optional */ }
  return { matched: false };
}));

router.get('/playbooks', handler(async (scope) => {
  const items = playbooks.listPlaybooks({ q: scope.query.q || '', category: scope.query.category || '' });
  const categories = [...new Set(playbooks.PLATFORM_FEATURE_PLAYBOOKS.map((p) => p.category))];
  return { version: playbooks.PLAYBOOK_VERSION, count: items.length, categories, playbooks: items };
}));

router.get('/playbooks/:id', handler(async (_scope, req) => {
  const item = playbooks.getPlaybookById(req.params.id);
  if (!item) throw createHttpError(404, 'PLAYBOOK_NOT_FOUND', 'Unknown feature playbook');
  return { version: playbooks.PLAYBOOK_VERSION, playbook: item };
}));

router.post('/how-to', handler(async (scope) => {
  const q = String(scope.body.question || scope.body.q || scope.body.topic || '').trim();
  if (q.length > 1000) throw createHttpError(400, 'QUESTION_TOO_LONG', 'Question exceeds 1000 characters');
  const direct = playbooks.answerFeatureHowTo(q);
  if (direct) return { matched: true, ...direct };
  const best = playbooks.findBestPlaybook(q);
  if (best) return { matched: true, ...playbooks.formatPlaybookAnswer(best) };
  return { matched: false, playbooks: playbooks.listPlaybooks() };
}));

router.post('/campaign-matrix', handler(async (scope) => ({ matrix: knowledge.campaignMatrix(scope.body || {}) })));

// ---- knowledge import (dry-run proposals; admin approval to apply) ----
router.get('/import/proposals', handler(async (scope) => importer.listProposals(scope)));

router.post('/import', handler(async (scope) => {
  notFrozen();
  const b = scope.body || {};
  const proposal = importer.proposeImport(scope, { filename: b.filename, base64: b.base64, persist: true });
  return { proposal, applied: false, requiresApproval: true, message: 'Dry-run diff prepared. An organization admin must approve before anything is applied.' };
}, { maxBytes: 8 * 1024 * 1024 }));

router.post('/import/:id/approve', handler(async (scope, req) => {
  notFrozen();
  const admin = await isOrgAdmin(scope);
  const proposal = importer.approveProposal(scope, req.params.id, { isAdmin: admin, approved: scope.body.approved === true, actor: scope.user.email || scope.user.userId });
  return { proposal };
}));

router.post('/import/:id/reject', handler(async (scope, req) => {
  notFrozen();
  const admin = await isOrgAdmin(scope);
  const proposal = importer.rejectProposal(scope, req.params.id, { isAdmin: admin });
  return { proposal };
}));

module.exports = router;
