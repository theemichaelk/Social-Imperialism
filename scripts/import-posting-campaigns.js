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
 */
const fs = require('fs');
const path = require('path');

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

async function main() {
  const file = arg('--file');
  if (!file) throw new Error('--file <payload.json> is required');
  const payload = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  const prisma = loadPrisma();

  let projectId = arg('--project');
  if (!projectId) {
    const active = await prisma.project.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true }, take: 2 });
    if (active.length !== 1) throw new Error('Pass --project <projectId>: could not pick a single active project');
    projectId = active[0].id;
  }

  const summary = { projectId, dryRun: DRY, campaignsAdded: [], campaignsUpdated: [], postsAdded: 0, postsUpdated: 0, postsSkippedLocked: 0, duplicatesRemoved: 0, outboxAdded: 0, tableRows: 0, tableDuplicatesRemoved: 0 };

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

module.exports = { naturalKey, mergeScheduledPosts, isLocked };

if (require.main === module) {
  main().catch((e) => { console.error(e.message || e); process.exit(1); });
}
