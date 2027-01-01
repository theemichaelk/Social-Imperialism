'use strict';

/**
 * Multi-Account Operations — recurring campaigns, staggered cross-account queues, approval gates,
 * pacing/quota guardrails, preflight compliance validator, run log + retry, ledger, blueprints,
 * viral template + character vault unification.
 */
const crypto = require('crypto');
const cs = require('../commandoStore');
const os_ = require('./opsStore');
const spintax = require('./spintax');
const windows = require('./windows');
const base = require('./operations');
const { createHttpError } = cs;
const { clean, guardInput, audit, loadState, settingsOf, platformCaps } = base;

const templateLibrary = require('../viralDeconstructor/templateLibrary');
const characterVault = require('../viralDeconstructor/characterVault');

const HOUR = 3600000;
const DAY = 86400000;

// ---------------------------------------------------------------- template + character unification
function recommendFor(scope, { topic, category, niche, limit = 3 }) {
  try {
    const r = templateLibrary.recommendTemplatesForTopic(topic || '', category || null, niche || '', { scope, limit, previews: false });
    return (r.recommendations || []).map((t) => ({ templateId: t.templateId, formatName: t.formatName, categories: t.categories, score: t.score }));
  } catch (_) { return []; }
}

/**
 * Assign category-matched viral templates and unique character scenes across accounts.
 * Each account gets a distinct outfit/setting combination (permanent uniqueCharacterSceneRule).
 */
function assignTemplatesAndScenes(scope, state, campaign, accounts, topic, opts = {}) {
  const group = campaign.brandGroupId ? state.groups.find((g) => g.id === campaign.brandGroupId) : null;
  const category = campaign.templateCategory || (group && group.category) || null;
  const niche = campaign.niche || (group && group.niche) || '';
  const recs = campaign.templateId
    ? [{ templateId: campaign.templateId }]
    : recommendFor(scope, { topic, category, niche, limit: Math.max(3, Math.min(10, accounts.length)) });
  const used = new Set(opts.usedScenes || []);
  return accounts.map((acc, i) => {
    const rec = recs.length ? recs[i % recs.length] : null;
    const templateId = rec ? rec.templateId : null;
    let character = null;
    if (templateId) {
      const c = characterVault.getCharacterForTemplate(templateId, { topic });
      if (c && c.ok) {
        let outfit = base.SCENE_OUTFITS[i % base.SCENE_OUTFITS.length];
        let setting = base.SCENE_SETTINGS[Math.floor(i / base.SCENE_OUTFITS.length + i) % base.SCENE_SETTINGS.length];
        let k = 0;
        while (used.has(outfit + '|' + setting) && k < 200) { k++; setting = base.SCENE_SETTINGS[(i + k) % base.SCENE_SETTINGS.length]; if (used.has(outfit + '|' + setting)) outfit = base.SCENE_OUTFITS[(i + k) % base.SCENE_OUTFITS.length]; }
        used.add(outfit + '|' + setting);
        character = {
          poseFolder: c.poseFolder,
          stylingMode: c.stylingMode,
          likenessReferences: (c.scene && c.scene.likenessReferences) || (c.alternatePoses || []).slice(0, 3).map((a) => a.path),
          sceneVariation: { outfit, setting, variantIndex: i + 1 },
          sceneDirective: 'Generate a unique scene of the character in a ' + outfit + ' at a ' + setting + ', 100% relevant to: ' + (topic || 'the post topic') + '. Use vault photos only as face likeness references; never reuse an outfit, location, or background used for another account.',
          uniqueCharacterSceneRule: c.uniqueCharacterSceneRule || null,
          ...(c.layoutRule ? { layoutRule: c.layoutRule } : {}),
          ...(c.whiteboardRule ? { whiteboardRule: c.whiteboardRule } : {}),
        };
      }
    }
    return { accountId: acc.id, templateId, formatName: rec ? rec.formatName || null : null, categories: rec ? rec.categories || [] : [], character };
  });
}

// ---------------------------------------------------------------- campaigns
function resolveCampaignAccounts(scope, state, body, existing = null) {
  const ids = new Set();
  const groupIds = body.brandGroupIds !== undefined ? cs.asArray(body.brandGroupIds) : body.brandGroupId ? [body.brandGroupId] : existing ? existing.brandGroupIds || [] : [];
  for (const gid of groupIds) {
    const g = os_.findOwned(scope, state, 'groups', gid, 'brandGroupId');
    for (const id of g.accountIds || []) ids.add(id);
  }
  const explicit = body.accountIds !== undefined ? cs.asArray(body.accountIds) : existing && body.brandGroupIds === undefined && !body.brandGroupId ? existing.accountIds : [];
  for (const id of explicit) ids.add(os_.findOwned(scope, state, 'accounts', id, 'accountId').id);
  return { accountIds: [...ids], brandGroupIds: groupIds.map(String), brandGroupId: groupIds.length ? String(groupIds[0]) : null };
}

function parseWhen(v, fallbackMs) {
  if (v == null || v === '') return new Date(fallbackMs).toISOString();
  const ms = Date.parse(String(v));
  if (!Number.isFinite(ms)) throw createHttpError(400, 'INVALID_WHEN', 'when must be a valid date/time');
  return new Date(ms).toISOString();
}

function normalizeCampaign(scope, state, body, existing = null) {
  const c = existing ? { ...existing } : {};
  if (body.name !== undefined || !existing) {
    c.name = clean(body.name, 160);
    if (!c.name) throw createHttpError(400, 'NAME_REQUIRED', 'Campaign name is required');
  }
  const acc = resolveCampaignAccounts(scope, state, body, existing);
  c.accountIds = acc.accountIds;
  c.brandGroupIds = acc.brandGroupIds;
  c.brandGroupId = acc.brandGroupId;
  if (body.draftIds !== undefined || !existing) {
    c.draftIds = cs.asArray(body.draftIds).map((id) => os_.findOwned(scope, state, 'drafts', id, 'draftId').id);
  }
  if (!c.accountIds.length) throw createHttpError(400, 'ACCOUNTS_REQUIRED', 'Select at least one account or brand group');
  if (!c.draftIds.length) throw createHttpError(400, 'DRAFTS_REQUIRED', 'Select at least one draft');
  c.when = parseWhen(body.when !== undefined ? body.when : existing ? existing.when : null, Date.now());
  if (body.recurrence !== undefined || !existing) {
    const r = String(body.recurrence || 'once').toLowerCase();
    if (!base.RECURRENCES.includes(r)) throw createHttpError(400, 'INVALID_RECURRENCE', 'recurrence must be once, hourly, daily, or weekly');
    c.recurrence = r;
  }
  const s = settingsOf(state);
  if (body.staggerMinutes !== undefined || !existing) c.staggerMinutes = base.intIn(body.staggerMinutes, 0, 720, s.staggerMinutes);
  if (body.usePlatformWindows !== undefined || !existing) c.usePlatformWindows = body.usePlatformWindows !== false;
  if (body.timeZone !== undefined || !existing) {
    const tz = body.timeZone || s.timeZone;
    if (!windows.isValidTimeZone(String(tz))) throw createHttpError(400, 'INVALID_TIMEZONE', 'timeZone must be a valid IANA timezone');
    c.timeZone = String(tz);
  }
  for (const k of ['activeHoursStart', 'activeHoursEnd']) {
    if (body[k] !== undefined || !existing) {
      const v = body[k] || s[k];
      if (!base.hhmmOk(v)) throw createHttpError(400, 'INVALID_ACTIVE_HOURS', k + ' must be HH:MM');
      c[k] = v;
    }
  }
  if (body.topic !== undefined || !existing) c.topic = clean(body.topic, 240);
  if (body.templateCategory !== undefined) c.templateCategory = body.templateCategory ? clean(body.templateCategory, 60).toLowerCase() : null;
  if (body.niche !== undefined) c.niche = clean(body.niche, 120);
  if (body.templateId !== undefined) {
    if (body.templateId) {
      const id = characterVault.safeTemplateId(body.templateId);
      if (!id) throw createHttpError(400, 'INVALID_TEMPLATE', 'Invalid template id');
      try { templateLibrary.getTemplate(scope, id, { previews: false }); } catch (_) { throw createHttpError(404, 'TEMPLATE_NOT_FOUND', 'Viral template not found'); }
      c.templateId = id;
    } else c.templateId = null;
  }
  if (body.personaId !== undefined) c.personaId = body.personaId ? clean(body.personaId, 80) : null;
  if (body.blueprintId !== undefined) c.blueprintId = body.blueprintId ? clean(body.blueprintId, 80) : null;
  c.deliveryMode = 'local_outbox';
  return c;
}

function publicCampaign(c) { return cs.clone(c); }

function listCampaigns(scope, query = {}) {
  const state = loadState(scope);
  let list = state.campaigns;
  if (query && query.status && query.status !== 'all') list = list.filter((c) => c.status === String(query.status));
  return { ok: true, total: list.length, campaigns: list.map(publicCampaign) };
}

function getCampaign(scope, id) {
  const state = loadState(scope);
  const c = os_.findOwned(scope, state, 'campaigns', id, 'campaignId');
  return { ok: true, campaign: publicCampaign(c), queue: state.queue.filter((q) => q.campaignId === c.id).map((q) => cs.clone(q)), runs: state.runs.filter((r) => r.campaignId === c.id).slice(-50).map((r) => cs.clone(r)) };
}

function createCampaign(scope, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const limits = base.planLimits(state, runtime, scope);
  if (state.campaigns.length >= limits.maxCampaigns) throw createHttpError(409, 'PLAN_LIMIT_CAMPAIGNS', 'Plan limit reached: ' + limits.maxCampaigns + ' campaigns');
  const c = normalizeCampaign(scope, state, body);
  c.id = cs.newId('opscamp');
  c.status = 'pending_approval';
  c.approvalRequired = true;
  c.approvedAt = null;
  c.lastRunAt = null;
  c.runCount = 0;
  c.createdAt = cs.nowIso();
  c.updatedAt = c.createdAt;
  state.campaigns.push(c);
  audit(state, 'campaign.created', { campaignId: c.id, status: c.status, accounts: c.accountIds.length, drafts: c.draftIds.length });
  os_.save(state);
  os_.indexPut(c.id, scope);
  return { ok: true, campaign: publicCampaign(c), message: 'Campaign saved as pending approval. Approve it before any run; every queued item still needs its own approval.' };
}

function updateCampaign(scope, id, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const c = os_.findOwned(scope, state, 'campaigns', id, 'campaignId');
  if (c.status === 'completed') throw createHttpError(409, 'CAMPAIGN_COMPLETED', 'Completed campaigns cannot be edited');
  const next = normalizeCampaign(scope, state, body, c);
  Object.assign(c, next);
  if (c.status !== 'paused') { c.status = 'pending_approval'; c.approvedAt = null; }
  c.updatedAt = cs.nowIso();
  audit(state, 'campaign.updated', { campaignId: c.id, status: c.status });
  os_.save(state);
  return { ok: true, campaign: publicCampaign(c) };
}

function approveCampaign(scope, id, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const c = os_.findOwned(scope, state, 'campaigns', id, 'campaignId');
  if (body.approved !== true) throw createHttpError(428, 'APPROVAL_REQUIRED', 'Approving a campaign requires approved: true', { requiresApproval: true });
  if (c.status === 'completed') throw createHttpError(409, 'CAMPAIGN_COMPLETED', 'Campaign is already completed');
  if (c.status === 'paused') throw createHttpError(409, 'CAMPAIGN_PAUSED', 'Resume the campaign before approving');
  c.status = 'approved';
  c.approvedAt = cs.nowIso();
  c.updatedAt = c.approvedAt;
  audit(state, 'campaign.approved', { campaignId: c.id });
  os_.save(state);
  return { ok: true, campaign: publicCampaign(c) };
}

function setCampaignPaused(scope, id, paused, input = {}, runtime = {}) {
  const state = loadState(scope);
  guardInput(input);
  os_.assertWritable(scope, state, runtime);
  const c = os_.findOwned(scope, state, 'campaigns', id, 'campaignId');
  if (paused) {
    if (c.status === 'completed') throw createHttpError(409, 'CAMPAIGN_COMPLETED', 'Completed campaigns cannot be paused');
    c.statusBeforePause = c.status;
    c.status = 'paused';
  } else {
    if (c.status !== 'paused') throw createHttpError(409, 'CAMPAIGN_NOT_PAUSED', 'Campaign is not paused');
    c.status = c.statusBeforePause === 'approved' || c.statusBeforePause === 'scheduled' ? 'pending_approval' : (c.statusBeforePause || 'pending_approval');
    c.approvedAt = null; // resuming requires re-approval
    delete c.statusBeforePause;
  }
  c.updatedAt = cs.nowIso();
  audit(state, paused ? 'campaign.paused' : 'campaign.resumed', { campaignId: c.id, status: c.status });
  os_.save(state);
  return { ok: true, campaign: publicCampaign(c), ...(paused ? {} : { message: 'Campaign resumed and returned to pending approval.' }) };
}

// ---------------------------------------------------------------- quota helpers
function countedStatuses(q) { return q.status === 'pending_approval' || q.status === 'approved' || q.status === 'released_to_outbox'; }

function usageFor(state, accountId, atMs, extra = []) {
  const items = [...state.queue, ...extra].filter((q) => q.accountId === accountId && countedStatuses(q));
  const day = items.filter((q) => Math.abs(Date.parse(q.scheduledAt) - atMs) < DAY && new Date(q.scheduledAt).toISOString().slice(0, 10) === new Date(atMs).toISOString().slice(0, 10)).length;
  const hour = items.filter((q) => Math.abs(Date.parse(q.scheduledAt) - atMs) < HOUR).length;
  return { day, hour };
}

function effectiveCaps(acc) {
  const pc = platformCaps(acc.platform);
  return {
    dailyCap: Math.min(acc.dailyCap == null ? pc.dailyCap : acc.dailyCap, pc.dailyCap),
    hourlyCap: Math.min(acc.hourlyCap == null ? pc.hourlyCap : acc.hourlyCap, pc.hourlyCap),
    platformDailyCap: pc.dailyCap,
    platformHourlyCap: pc.hourlyCap,
  };
}

// ---------------------------------------------------------------- preflight + planning
function planCampaign(scope, state, campaign, opts = {}) {
  const nowMs = opts.nowMs || Date.now();
  const issues = [];
  const skipped = [];
  const planned = [];
  if (state.emergencyFreeze && state.emergencyFreeze.active) issues.push({ level: 'blocker', code: 'OPS_EMERGENCY_FREEZE', message: 'Workspace emergency freeze is active' });
  if (campaign.status === 'paused') issues.push({ level: 'blocker', code: 'CAMPAIGN_PAUSED', message: 'Campaign is paused' });
  if (campaign.status !== 'approved' && campaign.status !== 'scheduled') issues.push({ level: opts.forRun ? 'blocker' : 'warning', code: 'CAMPAIGN_PENDING_APPROVAL', message: 'Campaign is ' + campaign.status + '; approve it before running' });
  const accounts = campaign.accountIds.map((id) => state.accounts.find((a) => a.id === id)).filter(Boolean);
  const missingAccounts = campaign.accountIds.length - accounts.length;
  if (missingAccounts) issues.push({ level: 'warning', code: 'ACCOUNT_MISSING', message: missingAccounts + ' account(s) no longer exist' });
  const drafts = campaign.draftIds.map((id) => state.drafts.find((d) => d.id === id)).filter(Boolean);
  const approvedDrafts = drafts.filter((d) => d.status === 'approved');
  for (const d of drafts) if (d.status !== 'approved') skipped.push({ draftId: d.id, reason: 'draft_' + d.status, message: 'Draft "' + d.title + '" is ' + d.status + '; only approved drafts are queued' });
  if (!approvedDrafts.length) issues.push({ level: 'blocker', code: 'NO_APPROVED_DRAFTS', message: 'No approved drafts in this campaign' });
  const readyAccounts = [];
  for (const a of accounts) {
    if (a.status !== 'ready') skipped.push({ accountId: a.id, reason: 'account_' + a.status, message: a.name + ' is ' + a.status.replace('_', ' ') });
    else readyAccounts.push(a);
  }
  if (!readyAccounts.length) issues.push({ level: 'blocker', code: 'NO_READY_ACCOUNTS', message: 'No ready accounts (needs-auth and paused accounts never enter a run)' });
  const startMs = Math.max(Date.parse(campaign.when) || nowMs, opts.nowMs && opts.dueOnly ? 0 : 0);
  const active = { start: campaign.activeHoursStart, end: campaign.activeHoursEnd };
  const assignments = assignTemplatesAndScenes(scope, state, campaign, readyAccounts, campaign.topic || (approvedDrafts[0] && approvedDrafts[0].title) || campaign.name);
  const extra = [];
  const seenText = new Map();
  readyAccounts.forEach((acc, ai) => {
    const tz = windows.isValidTimeZone(acc.timeZone) && acc.timeZone !== 'UTC' ? acc.timeZone : campaign.timeZone;
    const caps = effectiveCaps(acc);
    approvedDrafts.forEach((d, di) => {
      const offsetMin = (ai * (campaign.staggerMinutes || 0)) + di * Math.max(1, Math.round((campaign.staggerMinutes || 0) / 2));
      let at = startMs + offsetMin * 60000;
      let slot = { at, inWindow: true, timeZone: tz };
      if (campaign.usePlatformWindows) {
        slot = windows.nextWindowSlot(acc.platform, at, tz, active);
        at = slot.at;
      } else if (!windows.withinActiveHours(at, windows.isValidTimeZone(tz) ? tz : 'UTC', active.start, active.end)) {
        skipped.push({ accountId: acc.id, draftId: d.id, reason: 'outside_active_hours', message: acc.name + ': planned time is outside active hours' });
        return;
      }
      const usage = usageFor(state, acc.id, at, extra);
      if (caps.dailyCap <= 0 || usage.day >= caps.dailyCap) {
        skipped.push({ accountId: acc.id, draftId: d.id, reason: 'daily_cap', message: acc.name + ' reached its daily cap of ' + caps.dailyCap });
        return;
      }
      if (usage.hour >= caps.hourlyCap) {
        skipped.push({ accountId: acc.id, draftId: d.id, reason: 'hourly_cap', message: acc.name + ' reached the hourly cap of ' + caps.hourlyCap + ' for ' + acc.platform });
        return;
      }
      const seed = campaign.id + '|' + acc.id + '|' + d.id;
      const title = spintax.resolveForAccount(d.title || '', seed);
      const text = spintax.resolveForAccount(d.body || '', seed + '|body');
      const pc = platformCaps(acc.platform);
      const warnings = [];
      if (text.length > pc.maxChars) warnings.push('Text exceeds the ' + pc.maxChars + '-character guidance for ' + pc.label);
      if (pc.draftOnly) warnings.push(pc.label + ' is draft-only: release stays in the local outbox for manual posting');
      if (!slot.inWindow) warnings.push('No preferred platform window found within 21 days; using the planned time');
      const key = (title + '\n' + text).trim().toLowerCase();
      if (seenText.has(key) && spintax.countSpintaxVariations((d.title || '') + (d.body || '')) > 1) warnings.push('Variant duplicates the copy for account ' + seenText.get(key));
      else if (seenText.has(key) && readyAccounts.length > 1) warnings.push('Same copy as account ' + seenText.get(key) + '; add Spintax variants to differentiate accounts');
      else seenText.set(key, acc.name);
      const assign = assignments.find((x) => x.accountId === acc.id) || {};
      const item = {
        accountId: acc.id, accountName: acc.name, platform: acc.platform, draftId: d.id,
        scheduledAt: new Date(at).toISOString(), timeZone: slot.timeZone || tz, inPlatformWindow: slot.inWindow,
        renderedTitle: title, renderedBody: text, templateId: assign.templateId || null, character: assign.character || null,
        warnings, status: 'pending_approval',
      };
      planned.push(item);
      extra.push({ accountId: acc.id, scheduledAt: item.scheduledAt, status: 'pending_approval' });
    });
  });
  const scenes = planned.map((p) => p.character && p.character.sceneVariation).filter(Boolean).map((s) => s.outfit + '|' + s.setting);
  if (new Set(scenes).size !== scenes.length) issues.push({ level: 'warning', code: 'SCENE_REPEAT', message: 'Character scene variations repeat across accounts' });
  return { issues, skipped, planned, templateAssignments: assignments };
}

function preflight(scope, id, input = {}) {
  guardInput(input);
  const state = loadState(scope);
  const c = os_.findOwned(scope, state, 'campaigns', id, 'campaignId');
  const plan = planCampaign(scope, state, c, { forRun: false });
  const blockers = plan.issues.filter((i) => i.level === 'blocker');
  return cs.redactCommando({
    ok: true, dryRun: true, campaignId: c.id, campaignStatus: c.status,
    compliant: blockers.length === 0 && plan.planned.length > 0,
    issues: plan.issues, skipped: plan.skipped, plannedItems: plan.planned, templateAssignments: plan.templateAssignments,
    guardrails: { approvalRequired: true, deliveryMode: 'local_outbox', officialConnectorsOnly: true, publishesLive: false },
  });
}

// ---------------------------------------------------------------- runs
function executeRun(scope, state, c, runtime, trigger) {
  const plan = planCampaign(scope, state, c, { forRun: true });
  const blockers = plan.issues.filter((i) => i.level === 'blocker');
  const runId = cs.newId('opsrun');
  const at = cs.nowIso();
  const runRecords = [];
  if (blockers.length) {
    for (const b of blockers) runRecords.push({ id: cs.newId('opsrunrec'), runId, campaignId: c.id, accountId: null, draftId: null, status: 'blocked', message: b.message, code: b.code, at, trigger });
  }
  for (const s of plan.skipped) runRecords.push({ id: cs.newId('opsrunrec'), runId, campaignId: c.id, accountId: s.accountId || null, draftId: s.draftId || null, status: 'skipped', message: s.message, code: s.reason, at, trigger });
  const items = [];
  if (!blockers.length) {
    for (const p of plan.planned) {
      const item = { id: cs.newId('opsq'), runId, campaignId: c.id, ...p, approvalRequired: true, delivery: 'local_outbox', publishesLive: false, createdAt: at, resolvedAt: null };
      items.push(item);
      runRecords.push({ id: cs.newId('opsrunrec'), runId, campaignId: c.id, accountId: p.accountId, draftId: p.draftId, queueItemId: item.id, status: 'queued_pending_approval', message: 'Queued for approval at ' + p.scheduledAt, at, trigger });
    }
  }
  state.queue.push(...items);
  state.runs.push(...runRecords);
  os_.indexPut([...items.map((i) => i.id), ...runRecords.map((r) => r.id)], scope);
  c.lastRunAt = at;
  c.runCount = (c.runCount || 0) + 1;
  if (items.length) {
    const next = windows.nextRecurrence(Math.max(Date.parse(c.when) || Date.now(), Date.now() - 1), c.recurrence);
    if (next) { c.when = new Date(next).toISOString(); c.status = 'pending_approval'; c.approvedAt = null; }
    else c.status = 'completed';
  }
  c.updatedAt = at;
  audit(state, 'campaign.run', { campaignId: c.id, runId, queued: items.length, skipped: plan.skipped.length, blocked: blockers.length, trigger }, blockers.length ? 'warn' : 'info');
  return { runId, items, runRecords, blockers, skipped: plan.skipped, issues: plan.issues };
}

function runCampaign(scope, id, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const c = os_.findOwned(scope, state, 'campaigns', id, 'campaignId');
  if (body.dryRun === true) return preflight(scope, id, {});
  if (c.status === 'paused') throw createHttpError(409, 'CAMPAIGN_PAUSED', 'Resume the campaign before running');
  if (c.status === 'completed') throw createHttpError(409, 'CAMPAIGN_COMPLETED', 'Campaign is already completed');
  if (c.status !== 'approved' && c.status !== 'scheduled') throw createHttpError(428, 'CAMPAIGN_APPROVAL_REQUIRED', 'Campaign is pending approval; approve it before running', { requiresApproval: true });
  const out = executeRun(scope, state, c, runtime, 'manual');
  os_.save(state);
  return cs.redactCommando({ ok: true, runId: out.runId, queued: out.items.length, items: out.items, skipped: out.skipped, blocked: out.blockers, campaign: publicCampaign(c), message: out.items.length ? 'Queued ' + out.items.length + ' item(s) as pending approval. Nothing is published until each item is approved.' : 'Nothing queued. See skipped/blocked records.' });
}

/** Run due recurring campaigns: only approved/scheduled campaigns; items still land pending_approval. */
function runDueCampaigns(scope, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const now = body.now ? Date.parse(String(body.now)) : Date.now();
  if (!Number.isFinite(now)) throw createHttpError(400, 'INVALID_NOW', 'now must be a valid date/time');
  const due = state.campaigns.filter((c) => (c.status === 'approved' || c.status === 'scheduled') && Date.parse(c.when) <= now);
  const results = due.map((c) => { const r = executeRun(scope, state, c, runtime, 'scheduler'); return { campaignId: c.id, runId: r.runId, queued: r.items.length, skipped: r.skipped.length, blocked: r.blockers.length }; });
  const waiting = state.campaigns.filter((c) => c.status === 'pending_approval' && Date.parse(c.when) <= now).length;
  os_.save(state);
  return { ok: true, due: due.length, results, pendingApprovalSkipped: waiting };
}

function listQueue(scope, query = {}) {
  const state = loadState(scope);
  let list = state.queue;
  if (query && query.status && query.status !== 'all') list = list.filter((q) => q.status === String(query.status));
  if (query && query.campaignId) list = list.filter((q) => q.campaignId === String(query.campaignId));
  if (query && query.accountId) list = list.filter((q) => q.accountId === String(query.accountId));
  return { ok: true, total: list.length, items: list.slice().reverse().slice(0, 500).map((q) => cs.clone(q)) };
}

function resolveQueueItem(scope, itemId, action, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const q = os_.findOwned(scope, state, 'queue', itemId, 'queueItemId');
  if (q.status !== 'pending_approval') throw createHttpError(409, 'ALREADY_RESOLVED', 'Queue item is already ' + q.status);
  if (action === 'approve') {
    if (body.approved !== true) throw createHttpError(428, 'APPROVAL_REQUIRED', 'Approving a queued item requires approved: true', { requiresApproval: true });
    const acc = state.accounts.find((a) => a.id === q.accountId);
    if (!acc || acc.status !== 'ready') throw createHttpError(409, 'ACCOUNT_NOT_READY', 'Account is no longer ready');
    q.status = 'released_to_outbox';
    q.outbox = { recordedAt: cs.nowIso(), delivery: 'local_outbox', note: 'Approved and recorded in the local outbox for the official connector / scheduler. Nothing was published by operations.' };
  } else {
    q.status = 'rejected';
  }
  q.resolvedAt = cs.nowIso();
  state.runs.push({ id: cs.newId('opsrunrec'), runId: q.runId, campaignId: q.campaignId, accountId: q.accountId, draftId: q.draftId, queueItemId: q.id, status: q.status, message: action === 'approve' ? 'Approved by user; recorded to local outbox' : 'Rejected by user', at: q.resolvedAt, trigger: 'approval' });
  audit(state, 'queue.' + q.status, { queueItemId: q.id });
  os_.save(state);
  return { ok: true, item: cs.clone(q) };
}

function listRuns(scope, query = {}) {
  const state = loadState(scope);
  let list = state.runs;
  if (query && query.campaignId) list = list.filter((r) => r.campaignId === String(query.campaignId));
  if (query && query.status && query.status !== 'all') list = list.filter((r) => r.status === String(query.status));
  return { ok: true, total: list.length, runs: list.slice().reverse().slice(0, 500).map((r) => cs.clone(r)) };
}

/** Retry one account+draft pair: re-checks readiness, approval, duplicates and caps; queues pending_approval. */
function retryOne(scope, state, c, rec, draftId, at) {
  const acc = state.accounts.find((a) => a.id === rec.accountId);
  const d = state.drafts.find((x) => x.id === draftId);
  const fail = (msg, code) => {
    const r = { id: cs.newId('opsrunrec'), runId: rec.runId, campaignId: c.id, accountId: rec.accountId, draftId, status: 'skipped', message: 'Retry: ' + msg, code, at, trigger: 'retry', retryOf: rec.id };
    state.runs.push(r);
    os_.indexPut(r.id, scope);
    return { item: null, record: r };
  };
  if (!acc || acc.status !== 'ready') return fail('account is not ready', 'account_not_ready');
  if (!d || d.status !== 'approved') return fail('draft is not approved', 'draft_not_approved');
  if (state.queue.some((q) => q.campaignId === c.id && q.accountId === acc.id && q.draftId === d.id && ['pending_approval', 'released_to_outbox'].includes(q.status) && q.runId === rec.runId)) return fail('already queued for this run', 'already_queued');
  const caps = effectiveCaps(acc);
  const scheduledMs = Math.max(Date.now(), Date.parse(c.when) || 0);
  const scheduledUsage = usageFor(state, acc.id, scheduledMs);
  if (caps.dailyCap <= 0 || scheduledUsage.day >= caps.dailyCap) return fail('daily cap of ' + caps.dailyCap + ' reached on the scheduled day', 'daily_cap');
  if (scheduledUsage.hour >= caps.hourlyCap) return fail('hourly cap of ' + caps.hourlyCap + ' reached on the scheduled hour', 'hourly_cap');
  const seed = c.id + '|' + acc.id + '|' + d.id;
  const item = {
    id: cs.newId('opsq'), runId: rec.runId, campaignId: c.id, accountId: acc.id, accountName: acc.name, platform: acc.platform, draftId: d.id,
    scheduledAt: new Date(scheduledMs).toISOString(), renderedTitle: spintax.resolveForAccount(d.title || '', seed), renderedBody: spintax.resolveForAccount(d.body || '', seed + '|body'),
    templateId: null, character: null, warnings: [], status: 'pending_approval', approvalRequired: true, delivery: 'local_outbox', publishesLive: false, createdAt: at, resolvedAt: null, retryOf: rec.id,
  };
  const usedScenes = state.queue.filter((q) => q.campaignId === c.id && q.character && q.character.sceneVariation && q.status !== 'rejected').map((q) => q.character.sceneVariation.outfit + '|' + q.character.sceneVariation.setting);
  const assign = assignTemplatesAndScenes(scope, state, c, [acc], c.topic || d.title, { usedScenes })[0];
  if (assign) { item.templateId = assign.templateId; item.character = assign.character; }
  state.queue.push(item);
  const r = { id: cs.newId('opsrunrec'), runId: rec.runId, campaignId: c.id, accountId: acc.id, draftId: d.id, queueItemId: item.id, status: 'queued_pending_approval', message: 'Retry: queued for approval', at, trigger: 'retry', retryOf: rec.id };
  state.runs.push(r);
  os_.indexPut([item.id, r.id], scope);
  return { item, record: r };
}

function retryRun(scope, runRecordId, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const rec = os_.findOwned(scope, state, 'runs', runRecordId, 'runRecordId');
  if (!['skipped', 'blocked', 'failed'].includes(rec.status)) throw createHttpError(409, 'NOT_RETRYABLE', 'Only skipped, blocked, or failed run records can be retried');
  const c = state.campaigns.find((x) => x.id === rec.campaignId);
  if (!c) throw createHttpError(404, 'NOT_FOUND', 'Campaign no longer exists');
  if (c.status === 'paused') throw createHttpError(409, 'CAMPAIGN_PAUSED', 'Resume the campaign before retrying');
  if (!rec.accountId) throw createHttpError(409, 'RETRY_REQUIRES_RERUN', 'This record blocked the whole run; fix the issue and run the campaign again');
  const at = cs.nowIso();
  // Account-level skips (e.g. account was needs_auth) carry no draftId: retry every campaign draft for that account.
  const draftIds = rec.draftId ? [rec.draftId] : c.draftIds.slice();
  const items = [];
  const records = [];
  for (const did of draftIds) {
    const out = retryOne(scope, state, c, rec, did, at);
    if (out.item) items.push(out.item);
    records.push(out.record);
  }
  audit(state, 'run.retried', { runRecordId: rec.id, queued: items.length });
  os_.save(state);
  void body;
  return cs.redactCommando({ ok: true, retried: items.length > 0, queued: items.length, items: items.map((x) => cs.clone(x)), item: items[0] ? cs.clone(items[0]) : null, records: records.map((x) => cs.clone(x)), record: records[0] ? cs.clone(records[0]) : null });
}

// ---------------------------------------------------------------- ledger / health
function ledger(scope, query = {}) {
  const state = loadState(scope);
  const accounts = state.accounts.map((a) => {
    const caps = effectiveCaps(a);
    const u = usageFor(state, a.id, Date.now());
    const recs = state.runs.filter((r) => r.accountId === a.id);
    const failures = recs.filter((r) => r.status === 'failed' || r.status === 'blocked').length;
    const skipped = recs.filter((r) => r.status === 'skipped').length;
    return {
      accountId: a.id, name: a.name, platform: a.platform, status: a.status, brandGroupId: a.brandGroupId || null,
      health: a.status === 'ready' ? (failures ? 'warning' : 'healthy') : a.status === 'needs_auth' ? 'needs_auth' : 'paused',
      quota: { usedToday: u.day, dailyCap: caps.dailyCap, usedThisHour: u.hour, hourlyCap: caps.hourlyCap, remainingToday: Math.max(0, caps.dailyCap - u.day) },
      failures, skipped,
    };
  });
  let auditLog = state.ledger;
  if (query && query.action) auditLog = auditLog.filter((l) => l.action === String(query.action));
  return cs.redactCommando({
    ok: true,
    frozen: Boolean(state.emergencyFreeze && state.emergencyFreeze.active),
    emergencyFreeze: cs.clone(state.emergencyFreeze),
    accounts,
    errors: state.runs.filter((r) => ['failed', 'blocked'].includes(r.status)).slice(-100).map((r) => cs.clone(r)),
    audit: auditLog.slice().reverse().slice(0, 200).map((l) => cs.clone(l)),
  });
}

// ---------------------------------------------------------------- blueprints
function listBlueprints(scope) {
  const state = loadState(scope);
  return { ok: true, total: state.blueprints.length, blueprints: state.blueprints.map((b) => cs.clone(b)) };
}

function saveBlueprint(scope, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const name = clean(body.name, 160);
  if (!name) throw createHttpError(400, 'NAME_REQUIRED', 'Blueprint name is required');
  const recurrence = String(body.recurrence || 'once').toLowerCase();
  if (!base.RECURRENCES.includes(recurrence)) throw createHttpError(400, 'INVALID_RECURRENCE', 'recurrence must be once, hourly, daily, or weekly');
  const bp = {
    id: cs.newId('opsbp'), name, description: clean(body.description, 600),
    brandGroupIds: cs.asArray(body.brandGroupIds).map((id) => os_.findOwned(scope, state, 'groups', id, 'brandGroupId').id),
    recurrence, staggerMinutes: base.intIn(body.staggerMinutes, 0, 720, settingsOf(state).staggerMinutes),
    usePlatformWindows: body.usePlatformWindows !== false,
    templateCategory: body.templateCategory ? clean(body.templateCategory, 60).toLowerCase() : null,
    templateId: body.templateId ? characterVault.safeTemplateId(body.templateId) : null,
    niche: clean(body.niche, 120), topic: clean(body.topic, 240),
    schedulingTemplateId: body.schedulingTemplateId && windows.SCHEDULING_TEMPLATES.some((t) => t.id === body.schedulingTemplateId) ? body.schedulingTemplateId : null,
    approvalRequired: true, createdAt: cs.nowIso(),
  };
  state.blueprints.push(bp);
  audit(state, 'blueprint.saved', { blueprintId: bp.id });
  os_.save(state);
  os_.indexPut(bp.id, scope);
  return { ok: true, blueprint: cs.clone(bp) };
}

function applyBlueprint(scope, blueprintId, input = {}, runtime = {}) {
  const body = guardInput(input);
  const state = loadState(scope);
  os_.assertWritable(scope, state, runtime);
  const bp = os_.findOwned(scope, state, 'blueprints', blueprintId, 'blueprintId');
  const created = createCampaign(scope, {
    name: body.name || bp.name,
    brandGroupIds: body.brandGroupIds || bp.brandGroupIds,
    accountIds: body.accountIds,
    draftIds: body.draftIds,
    when: body.when,
    recurrence: bp.recurrence,
    staggerMinutes: bp.staggerMinutes,
    usePlatformWindows: bp.usePlatformWindows,
    templateCategory: bp.templateCategory,
    templateId: bp.templateId,
    niche: bp.niche,
    topic: body.topic || bp.topic,
  }, runtime);
  const st = loadState(scope);
  const c = st.campaigns.find((x) => x.id === created.campaign.id);
  if (c) { c.blueprintId = bp.id; os_.save(st); }
  return { ...created, campaign: c ? publicCampaign(c) : created.campaign, blueprintId: bp.id };
}

module.exports = {
  recommendFor, assignTemplatesAndScenes,
  listCampaigns, getCampaign, createCampaign, updateCampaign, approveCampaign, setCampaignPaused,
  preflight, planCampaign, runCampaign, runDueCampaigns, listQueue, resolveQueueItem, listRuns, retryRun, ledger,
  listBlueprints, saveBlueprint, applyBlueprint,
};
