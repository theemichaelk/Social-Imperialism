#!/usr/bin/env node
'use strict';
/**
 * Import external posting campaigns (Facebook Puzzles, r/technology Personal Brand Daily)
 * into Social Imperialism as campaigns with approval-gated draft posts.
 *
 * Writes the same stores the SI UI reads:
 *   - ProjectSetting 'campaigns'            (campaign switcher / Settings > Campaigns)
 *   - ProjectSetting 'scheduled_posts'      (calendar IPC store; drafts are never auto-published)
 *   - ProjectSetting 'linkedAccounts_<id>'  (copied from a source campaign so targets are attached)
 *   - ProjectSetting 'brandBrainAutomation_si_outbox' (Brand Brain > Bridge & Outbox approval queue)
 *   - "ScheduledPost" table                 (Content Hub > Posts Board, dashboard analytics)
 *
 * Safety: every imported post is status 'draft' + approvalStatus 'pending'. The due-post
 * scheduler skips drafts, so nothing publishes until a person approves it.
 *
 * Idempotent: a post is matched by id OR by its natural key
 *   campaignId | platform | scheduleTime | mediaUrl (fallback title)
 * so re-running, or importing a payload whose ids changed, updates the existing post
 * instead of adding a duplicate. Existing duplicates of imported posts are collapsed,
 * keeping an approved/published copy when there is one.
 *
 * NOTE: the running SI API keeps ProjectSetting values in an in-memory store cache
 * (packages/core/src/prismaStore.js, handler cache TTL 30 min). A direct database write to
 * 'scheduled_posts' can be overwritten by the next in-process save of that key (for example
 * the due-post scheduler tick). Verify the drafts are still present a few minutes later.
 *
 * Usage (from repo root, DATABASE_URL pointing at the SI database):
 *   node scripts/import-posting-campaigns.js --file <payload.json> [--project <projectId>] [--dry-run]
 *
 * Full brand campaigns (payload has campaignPlans):
 *   Writes campaigns (new ones Paused; existing keep identity and status, blank fields filled),
 *   campaignPlan_<id>, brandGuidelines_<id>, keywords and Brand Brain profiles.
 *   Posts are queued only with --include-posts, and only when rendered (mediaUrl) unless
 *   --allow-unrendered. Owner-held brands are skipped unless --include-held.
 */
const fs = require('fs');
const path = require('path');
const viral = require('../packages/core/src/commando/viralMechanics');

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const DRY = process.argv.includes('--dry-run');

function loadPrisma() {
  try { return require('@si/db').prisma; } catch (_) {}
  const { PrismaClient } = require('@prisma/client');
  return new PrismaClient();
}

function parseJson(raw, fallback) {
  if (!raw) return fallback;
  try { const v = JSON.parse(raw); return v == null ? fallback : v; } catch (_) { return fallback; }
}

function normTime(v) {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString();
}

/** Natural dedup key: same campaign, platform, slot and image/title is the same post. */
function naturalKey(p, campaignId) {
  const cid = p.campaignId || campaignId || '';
  const slot = normTime(p.scheduleTime || p.timestamp || p.scheduledFor);
  const media = p.mediaUrl || p.imageUrl || '';
  const tail = media || String(p.title || '').trim().toLowerCase();
  return [cid, String(p.platform || '').toLowerCase(), slot, tail].join('|');
}

function isLocked(p) {
  return !!p && (p.status === 'published' || p.status === 'scheduled' || p.approvalStatus === 'approved');
}

/**
 * Merge payload posts into an existing scheduled_posts list without duplicating.
 * Returns { posts, added, updated, skippedLocked, duplicatesRemoved }.
 */
function mergeScheduledPosts(existing, incoming) {
  const posts = Array.isArray(existing) ? existing.slice() : [];
  const result = { posts, added: 0, updated: 0, skippedLocked: 0, duplicatesRemoved: 0 };
  const incomingCampaigns = new Set((incoming || []).map((p) => p.campaignId).filter(Boolean));

  // Collapse duplicates already in the store for the campaigns being imported.
  const seenId = new Map();
  const seenKey = new Map();
  const kept = [];
  for (const p of posts) {
    if (!p || !incomingCampaigns.has(p.campaignId)) { kept.push(p); continue; }
    const key = naturalKey(p);
    const dupIdx = (p.id && seenId.has(p.id)) ? seenId.get(p.id) : (seenKey.has(key) ? seenKey.get(key) : -1);
    if (dupIdx >= 0) {
      if (isLocked(p) && !isLocked(kept[dupIdx])) kept[dupIdx] = p;
      result.duplicatesRemoved += 1;
      continue;
    }
    kept.push(p);
    const idx = kept.length - 1;
    if (p.id) seenId.set(p.id, idx);
    seenKey.set(key, idx);
  }

  for (const p of incoming || []) {
    assertHeld(p);
    let idx = kept.findIndex((x) => x && x.id === p.id);
    if (idx < 0) {
      const key = naturalKey(p);
      idx = kept.findIndex((x) => x && x.campaignId === p.campaignId && naturalKey(x) === key);
    }
    if (idx >= 0) {
      const cur = kept[idx];
      // Never downgrade a post a person already approved or that already published.
      if (isLocked(cur)) { result.skippedLocked += 1; continue; }
      kept[idx] = { ...cur, ...p, id: cur.id || p.id };
      result.updated += 1;
    } else {
      kept.push(p);
      result.added += 1;
    }
  }
  result.posts = kept;
  return result;
}

async function readSetting(prisma, projectId, key) {
  const row = await prisma.projectSetting.findUnique({ where: { projectId_key: { projectId, key } } });
  return row ? row.value : null;
}
async function writeSetting(prisma, projectId, key, value) {
  if (DRY) return;
  await prisma.projectSetting.upsert({
    where: { projectId_key: { projectId, key } },
    update: { value },
    create: { projectId, key, value },
  });
}

function assertHeld(post) {
  if (post.status !== 'draft' || post.approvalStatus !== 'pending') {
    throw new Error('Refusing to import ' + post.id + ': imported posts must be draft + pending approval');
  }
}


function normDomain(v) {
  return String(v || '').trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').split(/[/?#]/)[0].replace(/^www\./, '').replace(/\.+$/, '');
}
function normName(v) { return String(v || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function isBlank(v) {
  if (v == null) return true;
  if (typeof v === 'string') return !v.trim();
  if (Array.isArray(v)) return !v.length;
  if (typeof v === 'object') return !Object.keys(v).length;
  return false;
}

const PROTECTED_FIELDS = ['id', 'brandName', 'name', 'domain', 'status', 'createdAt', 'targets'];

/**
 * Merge full campaign records. Existing campaigns keep their identity and status;
 * only blank fields are filled unless overwrite is set. Returns idMap payloadId -> storedId.
 */
function mergeCampaigns(existing, incoming, opts = {}) {
  const campaigns = Array.isArray(existing) ? existing.slice() : [];
  const res = { campaigns, added: [], updated: [], idMap: {}, identityMismatch: [] };
  const noDomain = new Set(opts.noDomainMatch || []);
  const claimed = new Set((incoming || []).map((c) => c.id));
  for (let c of incoming || []) {
    const payloadId = c.id;
    let idx = campaigns.findIndex((x) => x && x.id === c.id);
    const guard = (opts.verifyIdentity || {})[c.id];
    if (idx >= 0 && guard) {
      const cur = campaigns[idx];
      const seen = normName([cur.brandName, cur.name, cur.domain].join(' '));
      if (!seen.includes(normName(guard))) {
        idx = -1;
        res.identityMismatch.push(c.id);
        c = { ...c, id: c.fallbackId || c.id + '_new' };
      }
    }
    if (idx < 0 && !noDomain.has(c.id) && normDomain(c.domain)) {
      idx = campaigns.findIndex((x) => x && !claimed.has(x.id) && normDomain(x.domain) === normDomain(c.domain));
    }
    if (idx < 0) idx = campaigns.findIndex((x) => x && !claimed.has(x.id) && normName(x.brandName) && normName(x.brandName) === normName(c.brandName));
    if (idx >= 0) {
      const cur = campaigns[idx];
      const next = { ...cur };
      for (const [k, v] of Object.entries(c)) {
        if (PROTECTED_FIELDS.includes(k)) { if (isBlank(next[k]) && k !== 'id' && !isBlank(v)) next[k] = v; continue; }
        if (k === 'fallbackId') continue;
        if (k === 'campaignPlanKey' || k === 'campaignReadiness') { next[k] = v; continue; }
        if (opts.overwrite || isBlank(next[k])) next[k] = v;
      }
      next.campaignPlanKey = 'campaignPlan_' + cur.id;
      campaigns[idx] = next;
      res.updated.push(cur.id);
      res.idMap[payloadId] = cur.id;
      claimed.add(cur.id);
    } else {
      const { fallbackId, ...clean } = c;
      const rec = { ...clean, status: 'Paused', autoPost: false, approvalMode: true, approvalRequired: true, campaignPlanKey: 'campaignPlan_' + c.id };
      campaigns.push(rec);
      res.added.push(c.id);
      res.idMap[payloadId] = c.id;
      claimed.add(c.id);
    }
  }
  return res;
}

function mergeKeywords(existing, campaignId, incoming) {
  const list = Array.isArray(existing) ? existing.slice() : [];
  let added = 0;
  for (const kw of incoming || []) {
    const term = String(kw.term || '').trim();
    if (!term) continue;
    if (list.some((k) => k && k.campaignId === campaignId && String(k.term || '').toLowerCase() === term.toLowerCase())) continue;
    list.push({
      id: 'kw_' + campaignId + '_' + normName(term).slice(0, 40),
      campaignId, term,
      platforms: kw.platforms || ['Facebook', 'Twitter', 'LinkedIn', 'Reddit'],
      customPrompt: '', intent: kw.intent || 'mentions', intentTags: [kw.intent || 'mentions'],
      metrics: { searchVolume: null, momentum: null, redditPosts: null, twitterPosts: null, liveSignals: null, source: 'si-brand-campaign-builder' },
    });
    added += 1;
  }
  return { keywords: list, added };
}

function guidelinesFor(c, prev = {}, now) {
  const g = c.brandGuidelines || {};
  const next = {
    ...prev,
    brandName: c.brandName || '', domain: c.domain || '',
    voice: c.tone || c.description || '', description: c.description || '',
    tone: c.tone || '', audience: c.audience || '',
    doList: g.doList || '', dontList: g.dontList || '',
    sampleMessages: c.sampleMessages || '', disallowedTopics: c.disallowedTopics || '',
    affiliateLinks: c.affiliateLinks || '', updatedAt: now,
  };
  for (const [k, v] of Object.entries(prev || {})) if (k !== 'updatedAt' && !isBlank(v)) next[k] = v;
  return next;
}

const BRAIN_FIELDS = ['summary', 'target_audience', 'offers_and_products', 'voice_and_tone', 'content_pillars', 'hashtags', 'default_ctas', 'visual_rules'];

/**
 * Upsert a Brand Brain profile by domain. New profiles get no feed_sources, so no
 * listener starts generating drafts. Existing profiles keep feeds, group and owner edits.
 */
function mergeBrandBrain(existing, incoming, now) {
  const brains = Array.isArray(existing) ? existing.slice() : [];
  if (!incoming || !incoming.domain) return { brains, action: 'skipped' };
  const dom = normDomain(incoming.domain);
  let idx = brains.findIndex((b) => b && normDomain(b.domain) === dom);
  if (idx < 0) idx = brains.findIndex((b) => b && !b.domain && b.site_id === incoming.site_id);
  if (idx >= 0) {
    const cur = brains[idx];
    const owned = new Set(cur.owner_edited_fields || []);
    const next = { ...cur };
    for (const f of BRAIN_FIELDS) {
      if (owned.has(f) || isBlank(incoming[f])) continue;
      next[f] = f === 'visual_rules' ? { ...(cur.visual_rules || {}), ...incoming[f] } : incoming[f];
    }
    if (!owned.has('social_targets') && incoming.social_targets && incoming.social_targets.length) next.social_targets = incoming.social_targets;
    next.updated_at = now;
    brains[idx] = next;
    return { brains, action: 'updated' };
  }
  let siteId = incoming.site_id || dom.replace(/[^a-z0-9]+/g, '_');
  if (brains.some((b) => b && b.site_id === siteId)) siteId = dom.replace(/[^a-z0-9]+/g, '_');
  brains.push({
    ...incoming, site_id: siteId, domain: dom, feed_sources: [],
    social_targets: incoming.social_targets || [],
    live_fetch_status: { status: 'not_checked' }, observed: null, seeded: false, owner_edited_fields: [],
    created_at: now, updated_at: now,
  });
  return { brains, action: 'added' };
}

function platKey(v) {
  const p = normName(v);
  return p === 'x' || p.startsWith('twitter') ? 'twitter' : p;
}

function findLinkedAccount(accounts, platform, label, id) {
  if (!Array.isArray(accounts)) return null;
  const plat = platKey(platform);
  const pool = accounts.filter((a) => a && platKey(a.platform) === plat);
  if (id) {
    const byId = pool.find((a) => String(a.id) === String(id));
    if (byId) return byId;
  }
  const want = normName(String(label || '').split(' (')[0]);
  if (!want) return null;
  const hits = pool.filter((a) => [a.name, a.username, a.pageName, a.handle, a.displayName, a.brandName, a.profile && a.profile.name].some((n) => n && normName(n) === want));
  return hits.length === 1 ? hits[0] : null;
}

function resolveAccountId(accounts, post) {
  const hit = findLinkedAccount(accounts, post.platform, post.accountLabel, post.accountId);
  return hit ? hit.id : null;
}

async function importFullCampaigns(prisma, projectId, payload, opts = {}) {
  const now = opts.now || new Date().toISOString();
  const plans = (payload.campaignPlans || []).filter((p) => opts.includeHeld || !p.held);
  const held = (payload.campaignPlans || []).filter((p) => p.held && !opts.includeHeld).map((p) => p.campaignId);
  const allowed = new Set(plans.map((p) => p.campaignId));
  const summary = { projectId, dryRun: DRY, mode: 'full-campaigns', heldSkipped: held, campaignsAdded: [], campaignsUpdated: [], plansWritten: 0, keywordsAdded: 0, keywordsHeld: 0, accountsLinked: 0, postsUnresolvedAccount: 0, brainsAdded: 0, brainsUpdated: 0, missingEnrichTargets: [], postsQueued: 0, postsHeldUnrendered: 0 };

  const existing = parseJson(await readSetting(prisma, projectId, 'campaigns'), []);
  const incoming = (payload.campaigns || []).filter((c) => allowed.has(c.id));
  const merged = mergeCampaigns(existing, incoming, { overwrite: opts.overwrite, noDomainMatch: plans.filter((p) => p.matchDomain === false).map((p) => p.campaignId), verifyIdentity: Object.fromEntries(plans.filter((p) => p.verifyIdentity).map((p) => [p.campaignId, p.verifyIdentity])) });
  summary.identityMismatch = merged.identityMismatch;
  summary.campaignsAdded = merged.added;
  summary.campaignsUpdated = merged.updated;

  for (const p of plans.filter((x) => x.enrichOnly)) {
    const idx = merged.campaigns.findIndex((c) => c.id === p.campaignId);
    if (idx < 0) { summary.missingEnrichTargets.push(p.campaignId); continue; }
    const next = { ...merged.campaigns[idx] };
    for (const [k, v] of Object.entries(p.fields || {})) if (isBlank(next[k])) next[k] = v;
    next.campaignPlanKey = 'campaignPlan_' + next.id;
    next.campaignReadiness = p.plan.readiness;
    merged.campaigns[idx] = next;
    merged.idMap[p.campaignId] = next.id;
    summary.campaignsUpdated.push(next.id);
  }
  await writeSetting(prisma, projectId, 'campaigns', JSON.stringify(merged.campaigns));

  let keywords = parseJson(await readSetting(prisma, projectId, 'keywords'), []);
  let brains = parseJson(await readSetting(prisma, projectId, 'brandBrainAutomation_brand_brains'), []);
  const accountsBy = {};
  for (const p of plans) {
    const id = merged.idMap[p.campaignId];
    if (!id) continue;
    const c = merged.campaigns.find((x) => x.id === id);
    const previousPlan = parseJson(await readSetting(prisma, projectId, 'campaignPlan_' + id), null);
    const nextPlan = { campaignId: id, ...p.plan };
    if (nextPlan.coreTopics !== undefined) nextPlan.coreTopics = viral.defineLanes(nextPlan.coreTopics);
    else if (previousPlan && previousPlan.coreTopics) nextPlan.coreTopics = previousPlan.coreTopics;
    if (!previousPlan && (nextPlan.coreTopics || opts.defaultViralPlan)) {
      const defaults = viral.resolveCampaignLanes(c || {}, nextPlan);
      if (defaults.length) nextPlan.coreTopics = defaults;
      if (!nextPlan.weeklyMix) nextPlan.weeklyMix = viral.weeklyMix();
      nextPlan.kpis = viral.withEngagementKpis(nextPlan.kpis || []);
    }
    if (previousPlan && JSON.stringify(previousPlan) !== JSON.stringify(nextPlan)) {
      await writeSetting(prisma, projectId, 'campaignPlanBackup_' + id, JSON.stringify({ savedAt: now, plan: previousPlan }));
      summary.planBackups = (summary.planBackups || 0) + 1;
    }
    await writeSetting(prisma, projectId, 'campaignPlan_' + id, JSON.stringify(nextPlan));
    summary.plansWritten += 1;
    const prevG = parseJson(await readSetting(prisma, projectId, 'brandGuidelines_' + id), {});
    await writeSetting(prisma, projectId, 'brandGuidelines_' + id, JSON.stringify(guidelinesFor(c, prevG, now)));
    // Keywords feed the live-feed and automation workers, so running campaigns only get them on request.
    const live = !['paused', 'draft', 'pending_setup'].includes(String(c.status || '').toLowerCase());
    if (live && !opts.includeLiveKeywords) { summary.keywordsHeld += (p.keywords || []).length; }
    const km = mergeKeywords(keywords, id, live && !opts.includeLiveKeywords ? [] : p.keywords);
    keywords = km.keywords; summary.keywordsAdded += km.added;
    if (p.brandBrain && brains.length) {
      const bm = mergeBrandBrain(brains, p.brandBrain, now);
      brains = bm.brains;
      if (bm.action === 'added') summary.brainsAdded += 1;
      if (bm.action === 'updated') summary.brainsUpdated += 1;
    }
    let accounts = parseJson(await readSetting(prisma, projectId, 'linkedAccounts_' + id), []);
    if (p.copyLinkedAccountsFrom && !accounts.length) {
      const from = parseJson(await readSetting(prisma, projectId, 'linkedAccounts_' + p.copyLinkedAccountsFrom), []);
      const picked = [];
      for (const ch of p.plan.channels || []) {
        const planned = incoming.find((x) => x.id === p.campaignId) || {};
        const t = (planned.targets || []).find((x) => x.platform === ch.platform) || {};
        const hit = findLinkedAccount(from, ch.platform, ch.account, t.accountId);
        if (hit && !picked.includes(hit)) picked.push(hit);
      }
      if (picked.length) {
        accounts = picked;
        await writeSetting(prisma, projectId, 'linkedAccounts_' + id, JSON.stringify(picked));
        summary.accountsLinked += picked.length;
      }
    }
    accountsBy[id] = accounts;
  }
  await writeSetting(prisma, projectId, 'keywords', JSON.stringify(keywords));
  if (summary.brainsAdded || summary.brainsUpdated) await writeSetting(prisma, projectId, 'brandBrainAutomation_brand_brains', JSON.stringify(brains));

  const candidates = (payload.posts || []).filter((p) => merged.idMap[p.campaignId]).map((p) => {
    assertHeld(p);
    const campaignId = merged.idMap[p.campaignId];
    return { ...p, campaignId, accountId: resolveAccountId(accountsBy[campaignId], p) };
  });
  // The publisher falls back to the first account on a platform, so never queue an unresolved post.
  const ready = opts.includePosts ? candidates.filter((p) => p.mediaUrl || opts.allowUnrendered) : [];
  const queue = ready.filter((p) => p.accountId);
  summary.postsUnresolvedAccount = ready.length - queue.length;
  summary.postsHeldUnrendered = candidates.length - ready.length;
  summary.postsQueued = queue.length;
  return { summary, queue, campaigns: merged.campaigns.filter((c) => Object.values(merged.idMap).includes(c.id)) };
}

/** Lint an import before writing anything. Existing rows are never rewritten here. */
async function preflightImport(prisma, projectId, payload) {
  const stored = parseJson(await readSetting(prisma, projectId, 'campaigns'), []);
  const campaigns = (Array.isArray(stored) ? stored : []).map((c) => ({ ...c }));
  for (const c of payload.campaigns || []) {
    if (!c) continue;
    // Keep the incoming id as the lookup key even when the stored campaign uses another id.
    let existing = campaigns.find((x) => x && String(x.id) === String(c.id));
    const matched = existing || campaigns.find((x) => x && c.brandName && String(x.brandName || '').toLowerCase() === String(c.brandName).toLowerCase());
    if (existing) Object.assign(existing, c, { brandName: c.brandName || existing.brandName });
    else if (matched) {
      // An incoming campaign will be merged elsewhere; lint against the stored identity.
      campaigns.push({ ...matched, ...c, brandName: matched.brandName || c.brandName,
        domain: matched.domain || c.domain, _storedId: matched.id });
    } else campaigns.push({ ...c });
  }
  const plans = {};
  const ids = new Set((payload.posts || []).map((p) => String(p.campaignId || '')));
  for (const id of ids) {
    if (!id) continue;
    const c = campaigns.find((x) => String(x.id) === id);
    const storedId = c && c._storedId ? c._storedId : id;
    plans[id] = parseJson(await readSetting(prisma, projectId, 'campaignPlan_' + storedId), {}) || {};
  }
  for (const p of payload.campaignPlans || []) {
    if (p && p.plan) plans[p.campaignId] = { ...(plans[p.campaignId] || {}), ...p.plan };
  }
  const incoming = payload.posts || [];
  for (const p of incoming) assertHeld(p);
  const storedPosts = parseJson(await readSetting(prisma, projectId, 'scheduled_posts'), []);
  const idsIncoming = new Set(incoming.map((p) => p.id));
  const history = (Array.isArray(storedPosts) ? storedPosts : []).filter((p) => p && p.layout && !idsIncoming.has(p.id));
  return viral.lintImport(incoming, { campaigns, plans, history });
}

async function main() {
  const file = arg('--file');
  if (!file) throw new Error('--file <payload.json> is required');
  let payload = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  const prisma = loadPrisma();

  let projectId = arg('--project');
  if (!projectId) {
    const active = await prisma.project.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true }, take: 2 });
    if (active.length !== 1) throw new Error('Pass --project <projectId>: could not pick a single active project');
    projectId = active[0].id;
  }

  const lint = await preflightImport(prisma, projectId, payload);
  if (lint.rejected.length && process.argv.includes('--strict-lint')) {
    throw new Error('Import refused by pre-import lint: ' + JSON.stringify(lint.rejected));
  }
  payload = { ...payload, posts: lint.accepted };
  if (Array.isArray(payload.campaignPlans)) {
    const full = await importFullCampaigns(prisma, projectId, payload, {
      includeHeld: process.argv.includes('--include-held'),
      includePosts: process.argv.includes('--include-posts'),
      allowUnrendered: process.argv.includes('--allow-unrendered'),
      overwrite: process.argv.includes('--overwrite'),
      includeLiveKeywords: process.argv.includes('--include-live-keywords'),
      defaultViralPlan: true,
    });
    full.summary.postsRejectedByLint = lint.rejected;
    console.log(JSON.stringify(full.summary, null, 2));
    if (!full.queue.length) { await prisma.$disconnect(); return; }
    payload = { campaigns: full.campaigns.map((c) => ({ id: c.id, brandName: c.brandName })), posts: full.queue };
  }

  const summary = { projectId, dryRun: DRY, campaignsAdded: [], campaignsUpdated: [], postsAdded: 0, postsUpdated: 0, postsSkippedLocked: 0, duplicatesRemoved: 0, outboxAdded: 0, tableRows: 0, tableDuplicatesRemoved: 0 };

  summary.postsRejectedByLint = lint.rejected;
  // 1. campaigns (match by id first, then by brand name)
  const campaigns = parseJson(await readSetting(prisma, projectId, 'campaigns'), []);
  for (const c of payload.campaigns || []) {
    let idx = campaigns.findIndex((x) => x.id === c.id);
    if (idx < 0) idx = campaigns.findIndex((x) => String(x.brandName || '').toLowerCase() === String(c.brandName).toLowerCase());
    if (idx >= 0) { campaigns[idx] = { ...campaigns[idx], ...c, id: campaigns[idx].id }; summary.campaignsUpdated.push(campaigns[idx].id); }
    else { campaigns.push(c); summary.campaignsAdded.push(c.id); }
  }
  await writeSetting(prisma, projectId, 'campaigns', JSON.stringify(campaigns));

  // 2. linked accounts copied from the source campaign (tokens stay inside the DB)
  const src = payload.copyLinkedAccountsFrom;
  if (src) {
    const srcAccounts = await readSetting(prisma, projectId, 'linkedAccounts_' + src);
    if (srcAccounts) {
      for (const c of payload.campaigns || []) {
        const key = 'linkedAccounts_' + c.id;
        const existing = await readSetting(prisma, projectId, key);
        if (!existing) await writeSetting(prisma, projectId, key, srcAccounts);
      }
    }
  }

  // 3. scheduled posts store (drafts), deduped by id or natural key
  const posts = parseJson(await readSetting(prisma, projectId, 'scheduled_posts'), []);
  const merged = mergeScheduledPosts(posts, payload.posts || []);
  summary.postsAdded = merged.added;
  summary.postsUpdated = merged.updated;
  summary.postsSkippedLocked = merged.skippedLocked;
  summary.duplicatesRemoved = merged.duplicatesRemoved;
  await writeSetting(prisma, projectId, 'scheduled_posts', JSON.stringify(merged.posts));

  const byCampaign = {};
  for (const p of payload.posts || []) {
    (byCampaign[p.campaignId] = byCampaign[p.campaignId] || []).push(p);
  }

  // 4. Brand Brain outbox approval queue: one row per campaign per local day
  const OUTBOX = 'brandBrainAutomation_si_outbox';
  const outbox = parseJson(await readSetting(prisma, projectId, OUTBOX), []);
  const campName = Object.fromEntries((payload.campaigns || []).map((c) => [c.id, c.brandName]));
  for (const [cid, list] of Object.entries(byCampaign)) {
    const days = {};
    for (const p of list) {
      const day = String(p.localSlot || p.scheduleTime).slice(0, 10);
      (days[day] = days[day] || []).push(p);
    }
    for (const [day, dayPosts] of Object.entries(days)) {
      const id = 'outbox_' + cid + '_' + day.replace(/-/g, '');
      if (outbox.some((r) => r.id === id || r.idempotency_key === id)) continue;
      const uniq = [...new Map(dayPosts.map((p) => [p.mediaUrl + '|' + p.title, p])).values()];
      outbox.unshift({
        id,
        idempotency_key: id,
        brand_group: campName[cid] || cid,
        trigger_type: 'external_campaign_import',
        mode: 'approval_queue',
        status: 'draft',
        source: 'chief-of-staff-import',
        campaignId: cid,
        note: uniq.length + ' post(s) for ' + day + ' awaiting approval',
        post_ids: dayPosts.map((p) => p.id),
        created_at: new Date().toISOString(),
        job: { text: (campName[cid] || cid) + ' - ' + day + ': ' + uniq.map((p) => p.title).join(' | '), targets: [...new Set(dayPosts.map((p) => p.platform))].map((pl) => ({ platform: pl })) },
      });
      summary.outboxAdded += 1;
    }
  }
  await writeSetting(prisma, projectId, OUTBOX, JSON.stringify(outbox.slice(0, 2000)));

  // 5. ScheduledPost table mirror (drafts) for Posts Board + analytics
  const importedRows = await prisma.scheduledPost.findMany({
    where: { projectId, metadata: { contains: 'import-posting-campaigns' } },
    select: { id: true, platform: true, scheduledFor: true, mediaUrl: true, status: true, metadata: true },
  });
  const rowKey = (r) => {
    const m = parseJson(r.metadata, {});
    return naturalKey({ campaignId: m.campaignId, platform: r.platform, scheduleTime: r.scheduledFor, mediaUrl: r.mediaUrl, title: m.title });
  };
  for (const p of payload.posts || []) {
    const data = {
      // ScheduledPost.campaignId is a FK to the "Campaign" table; logical camp_* ids live in metadata.
      campaignId: null,
      platform: p.platform,
      accountId: p.accountId || null,
      content: p.content,
      mediaUrl: p.mediaUrl || null,
      scheduledFor: new Date(p.scheduleTime),
      status: 'draft',
      firstComment: p.firstComment || null,
      metadata: JSON.stringify({ campaignId: p.campaignId, title: p.title, source: p.source, approvalStatus: 'pending', requiresApproval: true, localSlot: p.localSlot, pinTitle: p.pinTitle, pinDescription: p.pinDescription, importedBy: 'import-posting-campaigns' }),
    };
    const key = naturalKey(p);
    const sameKey = importedRows.filter((r) => rowKey(r) === key);
    let existing = await prisma.scheduledPost.findUnique({ where: { id: p.id } });
    if (!existing && sameKey.length) existing = await prisma.scheduledPost.findUnique({ where: { id: sameKey[0].id } });
    // Remove extra table rows that duplicate this post under another id.
    const extras = sameKey.filter((r) => !existing || r.id !== existing.id).filter((r) => !isLocked(r));
    if (extras.length && !DRY) {
      await prisma.scheduledPost.deleteMany({ where: { id: { in: extras.map((r) => r.id) }, projectId } });
    }
    summary.tableDuplicatesRemoved += extras.length;
    if (!DRY) {
      if (existing && isLocked(existing)) { summary.tableRows += 1; continue; }
      if (existing) await prisma.scheduledPost.update({ where: { id: existing.id }, data });
      else await prisma.scheduledPost.create({ data: { id: p.id, projectId, ...data } });
    }
    summary.tableRows += 1;
  }

  console.log(JSON.stringify(summary, null, 2));
  await prisma.$disconnect();
}

module.exports = { naturalKey, mergeScheduledPosts, isLocked, mergeCampaigns, mergeKeywords, mergeBrandBrain, guidelinesFor, resolveAccountId, importFullCampaigns, preflightImport };

if (require.main === module) {
  main().catch((e) => { console.error(e.message || e); process.exit(1); });
}
