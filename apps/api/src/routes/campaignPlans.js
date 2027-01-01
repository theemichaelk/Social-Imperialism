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
    readiness: str(p.readiness, 60) || null,
    updatedAt: p.planEditedAt || null,
  };
}

function applyEdits(stored, body) {
  const next = { ...(stored && typeof stored === 'object' ? stored : {}) };
  if (body.objective !== undefined) next.objective = str(body.objective, 2000);
  if (body.kpis !== undefined) next.kpis = normalizeKpis(body.kpis);
  if (body.cadence !== undefined) next.cadence = { ...(stored && stored.cadence && typeof stored.cadence === 'object' ? stored.cadence : {}), ...normalizeCadence(body.cadence) };
  if (body.calendar !== undefined) next.calendar = normalizeCalendar(body.calendar);
  if (body.pillars !== undefined) next.pillars = strList(body.pillars);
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
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

module.exports = router;
module.exports.presentPlan = presentPlan;
module.exports.applyEdits = applyEdits;
