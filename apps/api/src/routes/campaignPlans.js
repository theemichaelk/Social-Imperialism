'use strict';
/**
 * Campaign plans: goals (objective), KPIs, cadence and content calendar per campaign.
 * Stored in ProjectSetting 'campaignPlan_<campaignId>' (the key the brand campaign
 * importer already writes), so plans imported earlier show up without a migration.
 * Edits never schedule or publish anything; calendar rows are planning entries only.
 */
const express = require('express');
const { prisma } = require('@si/db');
const { resolveActiveProject } = require('../projectEnsure');
const path = require('path');
const viral = require(path.resolve(__dirname, '../../../../packages/core/src/commando/viralMechanics'));

const router = express.Router();
const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

function safeJson(raw, fallback) {
  if (raw && typeof raw === 'object') return raw;
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
function str(v, max = 2000) { return v === undefined || v === null ? '' : String(v).slice(0, max); }
function strList(v, max = 50) {
  if (Array.isArray(v)) return v.map((x) => str(x, 500)).filter(Boolean).slice(0, max);
  if (typeof v === 'string') return v.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, max);
  return [];
}

async function projectFor(req) {
  let orgId = req.user && (req.user.orgId || req.user.organizationId);
  if (!orgId && req.user && req.user.userId) {
    const m = await prisma.organizationMember.findFirst({ where: { userId: req.user.userId } });
    orgId = m && m.organizationId;
  }
  const pid = req.query.projectId || (req.body && req.body.projectId) || req.headers['x-project-id'];
  return resolveActiveProject(orgId, pid);
}

async function readSetting(projectId, key) {
  const row = await prisma.projectSetting.findUnique({ where: { projectId_key: { projectId, key } } });
  return row ? safeJson(row.value, null) : null;
}
async function writeSetting(projectId, key, value) {
  const v = JSON.stringify(value);
  await prisma.projectSetting.upsert({ where: { projectId_key: { projectId, key } }, update: { value: v }, create: { projectId, key, value: v } });
}

function normalizeKpis(list) {
  return (Array.isArray(list) ? list : []).slice(0, 30).map((k) => (typeof k === 'string'
    ? { metric: str(k, 200), target: '', basis: '' }
    : { metric: str(k && k.metric, 200), target: str(k && k.target, 200), basis: str(k && k.basis, 500) }))
    .filter((k) => k.metric);
}

function normalizeCadence(c) {
  const o = c && typeof c === 'object' ? c : {};
  const perWeek = Number(o.perWeek);
  return {
    timezone: str(o.timezone, 80) || 'America/Chicago',
    perWeek: Number.isFinite(perWeek) ? Math.max(0, Math.min(70, perWeek)) : null,
    slots: strList(o.slots, 70),
  };
}

function normalizeCalendar(list) {
  return (Array.isArray(list) ? list : []).slice(0, 500).map((e, i) => {
    const o = e && typeof e === 'object' ? e : {};
    return {
      ...o,
      id: str(o.id, 120) || 'plan_entry_' + (i + 1),
      date: str(o.date, 20),
      day: str(o.day, 10),
      time: str(o.time, 40),
      scheduleTime: str(o.scheduleTime, 40),
      pillar: str(o.pillar, 200),
      format: str(o.format, 80),
      title: str(o.title, 300),
      caption: str(o.caption, 8000),
    };
  }).sort((a, b) => String(a.scheduleTime || a.date).localeCompare(String(b.scheduleTime || b.date)));
}

/** Public shape used by the editor. */
function presentPlan(campaignId, stored) {
  const p = stored && typeof stored === 'object' ? stored : {};
  return {
    campaignId,
    exists: Boolean(stored),
    objective: str(p.objective, 2000),
    kpis: normalizeKpis(p.kpis),
    cadence: normalizeCadence(p.cadence),
    calendar: normalizeCalendar(p.calendar),
    pillars: strList(p.pillars),
    coreTopics: p.coreTopics || [],
    weeklyMix: Array.isArray(p.weeklyMix) ? p.weeklyMix : [],
    readiness: str(p.readiness, 60) || null,
    updatedAt: p.planEditedAt || null,
  };
}

function viralSignature(e) { return [e.title || '', e.caption || '', e.pillar || '']; }

function applyEdits(stored, body) {
  const next = { ...(stored && typeof stored === 'object' ? stored : {}) };
  if (body.objective !== undefined) next.objective = str(body.objective, 2000);
  if (body.kpis !== undefined) next.kpis = normalizeKpis(body.kpis);
  if (body.cadence !== undefined) next.cadence = { ...(stored && stored.cadence && typeof stored.cadence === 'object' ? stored.cadence : {}), ...normalizeCadence(body.cadence) };
  if (body.calendar !== undefined) next.calendar = normalizeCalendar(body.calendar);
  if (body.pillars !== undefined) next.pillars = strList(body.pillars);
  if (body.coreTopics !== undefined) next.coreTopics = viral.defineLanes(body.coreTopics);
  if (next.coreTopics && (body.calendar !== undefined || body.coreTopics !== undefined)) {
    const rejected = [];
    const kept = [];
    const lanes = viral.defineLanes(next.coreTopics);
    for (const entry of next.calendar || []) {
      // Preserve untouched existing entries; reject changes that introduce off-lane content.
      const previous = ((stored && stored.calendar) || []).find((e) => e && String(e.id) === String(entry.id));
      const changed = !previous || JSON.stringify(viralSignature(previous)) !== JSON.stringify(viralSignature(entry));
      const text = [entry.title, entry.caption, entry.pillar].filter(Boolean).join('\n');
      const emptyPlaceholder = entry.archetype && !text;
      if (body.coreTopics === undefined && !changed || emptyPlaceholder || !text) { kept.push(entry); continue; }
      if (entry.status === 'published' || entry.approvalStatus === 'approved') { kept.push(entry); continue; }
      if (!viral.checkLane(text, lanes).ok) rejected.push({ id: entry.id, title: entry.title, reason: 'off_lane' });
      else kept.push(entry);
    }
    if (rejected.length) {
      const err = new Error('Campaign plan contains drafts outside its core topic lanes');
      err.status = 422;
      err.rejected = rejected;
      throw err;
    }
  }
  next.planEditedAt = new Date().toISOString();
  return next;
}

router.get('/campaign-plans', async (req, res) => {
  try {
    const project = await projectFor(req);
    const campaigns = (await readSetting(project.id, 'campaigns')) || [];
    const rows = await prisma.projectSetting.findMany({ where: { projectId: project.id, key: { startsWith: 'campaignPlan_' } }, select: { key: true } });
    const withPlan = new Set(rows.map((r) => r.key.slice('campaignPlan_'.length)));
    res.json({
      ok: true,
      campaigns: (Array.isArray(campaigns) ? campaigns : []).filter((c) => c && c.id).map((c) => ({
        id: String(c.id), name: c.name || c.brandName || String(c.id), domain: c.domain || '', status: c.status || null, hasPlan: withPlan.has(String(c.id)),
      })),
    });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

router.get('/campaign-plans/:campaignId', async (req, res) => {
  try {
    const id = String(req.params.campaignId || '');
    if (!ID_RE.test(id)) return res.status(400).json({ error: 'Invalid campaign id' });
    const project = await projectFor(req);
    const stored = await readSetting(project.id, 'campaignPlan_' + id);
    res.json({ ok: true, plan: presentPlan(id, stored) });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

router.put('/campaign-plans/:campaignId', async (req, res) => {
  try {
    const id = String(req.params.campaignId || '');
    if (!ID_RE.test(id)) return res.status(400).json({ error: 'Invalid campaign id' });
    const project = await projectFor(req);
    const campaigns = (await readSetting(project.id, 'campaigns')) || [];
    if (!Array.isArray(campaigns) || !campaigns.some((c) => c && String(c.id) === id)) return res.status(404).json({ error: 'Campaign not found in this project' });
    const key = 'campaignPlan_' + id;
    const stored = await readSetting(project.id, key);
    const next = applyEdits(stored, req.body || {});
    next.campaignId = id;
    await writeSetting(project.id, key, next);
    res.json({ ok: true, plan: presentPlan(id, next) });
  } catch (e) { res.status(e.status || 500).json({ error: e.message, ...(e.rejected ? { rejected: e.rejected } : {}) }); }
});

// Build and save a brand's weekly content plan. Planning entries remain drafts.
router.post('/campaign-plans/:campaignId/viral-plan', async (req, res) => {
  try {
    const id = String(req.params.campaignId || '');
    if (!ID_RE.test(id)) return res.status(400).json({ error: 'Invalid campaign id' });
    const project = await projectFor(req);
    const campaigns = (await readSetting(project.id, 'campaigns')) || [];
    const campaign = Array.isArray(campaigns) ? campaigns.find((c) => c && String(c.id) === id) : null;
    if (!campaign) return res.status(404).json({ error: 'Campaign not found in this project' });
    const key = 'campaignPlan_' + id;
    const stored = await readSetting(project.id, key);
    const body = req.body || {};
    const generated = viral.planCampaign(
      { ...campaign, ...(stored && stored.coreTopics ? { coreTopics: stored.coreTopics } : {}) },
      { ...body, pillars: body.pillars || (stored && stored.pillars) || [], kpis: body.kpis || (stored && stored.kpis) || [] }
    );
    if (generated.rejected.length) return res.status(422).json({ error: 'Campaign plan contains drafts outside its core topic lanes', rejected: generated.rejected });
    if (body.dryRun === true) return res.status(200).json({ ok: true, dryRun: true, plan: generated });
    const stamp = new Date().toISOString();
    if (stored) await writeSetting(project.id, 'campaignPlanBackup_' + id, { savedAt: stamp, plan: stored });
    const existing = stored && Array.isArray(stored.calendar) ? stored.calendar : [];
    const prefix = 'viral_' + (body.weekStart || stamp.slice(0, 10)) + '_';
    const additions = generated.calendar.map((e, i) => ({ ...e, id: prefix + String(e.id || i) }));
    if (existing.some((e) => e && additions.some((a) => a.id === e.id))) {
      return res.status(409).json({ error: 'A weekly plan for this week already exists; edit the existing plan instead' });
    }
    const next = { ...(stored || {}), campaignId: id, coreTopics: generated.coreTopics, kpis: generated.kpis,
      weeklyMix: generated.weeklyMix, calendar: normalizeCalendar([...existing, ...additions]), planEditedAt: stamp };
    await writeSetting(project.id, key, next);
    return res.json({ ok: true, plan: presentPlan(id, next) });
  } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
});


// Draft-only content operations for the six content skills.
router.post('/campaign-plans/:campaignId/content-review', async (req, res) => {
  try {
    const id = String(req.params.campaignId || '');
    if (!ID_RE.test(id)) return res.status(400).json({ error: 'Invalid campaign id' });
    const project = await projectFor(req);
    const campaigns = (await readSetting(project.id, 'campaigns')) || [];
    const campaign = Array.isArray(campaigns) ? campaigns.find((c) => c && String(c.id) === id) : null;
    if (!campaign) return res.status(404).json({ error: 'Campaign not found in this project' });
    const body = req.body || {};
    const plan = (await readSetting(project.id, 'campaignPlan_' + id)) || {};
    const posts = (await readSetting(project.id, 'scheduled_posts')) || [];
    const history = Array.isArray(posts) ? posts.filter((p) => p && p.layout) : [];
    let result;
    switch (body.operation) {
      case 'lint':
        result = viral.lintImport((Array.isArray(body.posts) ? body.posts : []).map((p) => ({ ...p, campaignId: id })), { campaigns: [campaign], plans: { [id]: plan }, history });
        break;
      case 'drive-draft':
        result = viral.driveDraft({ ...(body.draft || {}), campaignId: id, campaign });
        break;
      case 'drive-review': {
        const draft = viral.driveDraft({ ...(body.draft || {}), campaignId: id, campaign });
        result = viral.reviewDriveDraft(draft, body.answers || {}, (req.user && (req.user.id || req.user.userId)) || '');
        break;
      }
      case 'puzzles':
        result = viral.planPuzzleDay({ ...(body.puzzles || {}), history: (body.puzzles && body.puzzles.history) || history });
        break;
      case 'reddit':
        result = require(path.resolve(__dirname, '../../../../packages/core/src/commando/viralDeconstructor/redditPersonalBrandPipeline')).buildPersonalBrandDraft(body.draft || {});
        break;
      case 'layout-template':
        result = viral.winningMechanic(body.source || {});
        break;
      case 'footer-experiment':
        result = viral.footerExperiment(body.caption, body.postId, body.experiment || null);
        break;
      default:
        return res.status(400).json({ error: 'Unknown content review operation' });
    }
    return res.json({ ok: true, result, canPublish: false });
  } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
});

// Keep measured analytics separate from the scheduler's cached post store.
router.post('/campaign-plans/:campaignId/distribution-metrics', async (req, res) => {
  try {
    const id = String(req.params.campaignId || '');
    if (!ID_RE.test(id)) return res.status(400).json({ error: 'Invalid campaign id' });
    const project = await projectFor(req);
    const body = req.body || {};
    const posts = (await readSetting(project.id, 'scheduled_posts')) || [];
    const post = Array.isArray(posts) ? posts.find((p) => p && String(p.id) === String(body.postId) && String(p.campaignId) === id) : null;
    if (!post) return res.status(404).json({ error: 'Post not found in this campaign' });
    if (post.status !== 'published') return res.status(409).json({ error: 'Metrics can only be recorded for a published post' });
    const key = 'distributionMetrics_' + id;
    const stored = (await readSetting(project.id, key)) || {};
    const previous = stored[post.id];
    const updated = recordMetricsFor(post, previous, body.metrics || {});
    stored[post.id] = {
      id: post.id, campaignId: id, skill: post.skill || post.source || body.skill || 'unknown',
      account: post.account || post.accountId || null, platform: post.platform || null,
      distributionMetrics: updated.distributionMetrics,
      distributionMetricSnapshots: updated.distributionMetricSnapshots,
      footerVariant: post.footerVariant || null,
    };
    await writeSetting(project.id, key, stored);
    return res.json({ ok: true, metrics: stored[post.id] });
  } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
});

router.get('/campaign-plans/:campaignId/distribution-metrics', async (req, res) => {
  try {
    const id = String(req.params.campaignId || '');
    if (!ID_RE.test(id)) return res.status(400).json({ error: 'Invalid campaign id' });
    const project = await projectFor(req);
    const campaigns = (await readSetting(project.id, 'campaigns')) || [];
    if (!Array.isArray(campaigns) || !campaigns.some((c) => c && String(c.id) === id)) return res.status(404).json({ error: 'Campaign not found in this project' });
    const stored = (await readSetting(project.id, 'distributionMetrics_' + id)) || {};
    const rows = Object.values(stored);
    return res.json({ ok: true, posts: rows, report: viral.medianReport(rows) });
  } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
});

function recordMetricsFor(post, previous, metrics) {
  return viral.recordMetrics({
    ...post,
    ...(previous ? { distributionMetrics: previous.distributionMetrics, distributionMetricSnapshots: previous.distributionMetricSnapshots } : {}),
  }, metrics);
}

module.exports = router;
module.exports.presentPlan = presentPlan;
module.exports.applyEdits = applyEdits;
