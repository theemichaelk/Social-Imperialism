'use strict';
/**
 * RSS -> Jogg video drafts for Social Imperialism.
 *
 * Creates approval-gated video drafts (status 'draft', approvalStatus 'pending') for
 * articles found in the brand RSS feeds. Pure logic over the SI key/value store
 * (store.getItem / store.setItem) plus an injected ScheduledPost table writer, so the
 * same code runs behind the API route and in unit tests.
 *
 * Safety rules:
 * - Drafts only. A request that asks for any other status or approval state is refused.
 * - Existing approved, scheduled, published (or otherwise non-draft) posts are never changed.
 * - The 5 owner-paused brands are always blocked, plus SI's live qpRssAutoPost_exclusions.
 * - Campaigns that are paused, held, archived, pending setup, or blocked are rejected.
 * - Targets must be the campaign's own connected accounts, matched by exact account id.
 * - Uses its own ledger (rssVideo_videoLedger). Never writes qpRssAutoPost_postedLedger.
 */

const crypto = require('crypto');
const qp = require('./qpRssAutoPost');

const KEYS = Object.freeze({
  VIDEO_LEDGER: 'rssVideo_videoLedger',
  RSS_POSTED_LEDGER: 'qpRssAutoPost_postedLedger',
  OUTBOX: 'brandBrainAutomation_si_outbox',
  SCHEDULED: 'scheduled_posts',
});

const HARD_EXCLUDED_BRANDS = Object.freeze([
  'Chrystal Beauty',
  'Chrystal Beauty Lazer',
  'Chrystal Learning Center',
  'CellStop HEB',
  'Travelers Blog Site',
]);

const SOURCE = 'rss_video_draft';
const DEFAULT_VARIANT = 'default';
const VARIANT_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const NOT_CONNECTED_RE = /not connected|disconnected|revoked|expired|pending|not confirmed|signed out|restriction|to create/i;
const CONNECTED_RE = /connected|linked/i;

class RssVideoError extends Error {
  constructor(statusCode, code, message, extra = {}) {
    super(message || code);
    this.statusCode = statusCode;
    this.code = code;
    this.extra = extra;
  }
}

// ------------------------------------------------------------------ helpers
function readJson(store, key, fallback) {
  try {
    const raw = store && typeof store.getItem === 'function' ? store.getItem(key) : null;
    if (!raw) return fallback;
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return fallback;
  }
}

function writeJson(store, key, value) {
  store.setItem(key, JSON.stringify(value));
}

/** Same normalization as qpRssAutoPost.canonicalItemUrl (not exported there). */
function canonicalArticleUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    u.hash = '';
    const pathname = u.pathname.replace(/\/+$/, '') || '/';
    return u.protocol + '//' + u.hostname.toLowerCase().replace(/^www\./, '') + pathname + u.search;
  } catch {
    return s.toLowerCase().replace(/\/+$/, '');
  }
}

function compactNorm(raw) {
  return String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function exclusionKey(raw) {
  return compactNorm(String(raw || '').toLowerCase().replace(/\b(center|llc|inc|ltd|corp|official|site|website)\b/g, ' '));
}

function hardExclusionMatch(brandName, domain) {
  const nameKey = exclusionKey(brandName);
  const domainKey = exclusionKey(qp.normalizeDomain ? qp.normalizeDomain(domain) : String(domain || '').replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].replace(/\.[a-z]{2,}$/, ''));
  for (const ex of HARD_EXCLUDED_BRANDS) {
    const exKey = exclusionKey(ex);
    if (nameKey && (nameKey === exKey || nameKey.startsWith(exKey) || exKey.startsWith(nameKey))) return ex;
    if (domainKey && domainKey.includes(exKey)) return ex;
  }
  return null;
}

function normPlatform(p) {
  const s = String(p || '').toLowerCase();
  if (s.includes('facebook')) return 'facebook';
  if (s.includes('instagram')) return 'instagram';
  if (s === 'x' || s.includes('twitter')) return 'x';
  if (s.includes('linkedin')) return 'linkedin';
  if (s.includes('tumblr')) return 'tumblr';
  if (s.includes('pinterest')) return 'pinterest';
  if (s.includes('youtube')) return 'youtube';
  if (s.includes('tiktok')) return 'tiktok';
  if (s.includes('reddit')) return 'reddit';
  if (s.includes('threads')) return 'threads';
  return s.trim();
}

const PLATFORM_LABELS = Object.freeze({
  facebook: 'Facebook', instagram: 'Instagram', x: 'X', linkedin: 'LinkedIn', tumblr: 'Tumblr',
  pinterest: 'Pinterest', youtube: 'YouTube', tiktok: 'TikTok', reddit: 'Reddit', threads: 'Threads',
});

function platformLabel(p) {
  const n = normPlatform(p);
  return PLATFORM_LABELS[n] || String(p || '');
}

function isLocked(p) {
  if (!p) return false;
  const status = String(p.status || '').toLowerCase();
  const approval = String(p.approvalStatus || '').toLowerCase();
  if (approval === 'approved') return true;
  if (status && status !== 'draft') return true;
  if (approval && approval !== 'pending') return true;
  return false;
}

function shortHash(s) {
  return crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 16);
}

function chicagoDay(iso) {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = (t) => (parts.find((x) => x.type === t) || {}).value;
  return get('year') + '-' + get('month') + '-' + get('day');
}

// ------------------------------------------------------------------ campaigns & brands
function listCampaigns(store) {
  const raw = readJson(store, 'campaigns', []);
  return Array.isArray(raw) ? raw : [];
}

function checkBrandAllowed(store, campaign) {
  const names = [campaign.brandName, campaign.name].filter(Boolean);
  const domain = campaign.domain || campaign.website || '';
  for (const n of names.length ? names : ['']) {
    const hard = hardExclusionMatch(n, domain);
    if (hard) return { allowed: false, code: 'brand_excluded', matched: hard, source: 'hard_exclusion' };
    const live = qp.isBrandExcluded(store, n, domain);
    if (live && live.excluded) return { allowed: false, code: 'brand_excluded', matched: live.matchedExclusion, source: 'qpRssAutoPost_exclusions' };
  }
  if (!names.length) {
    const hard = hardExclusionMatch('', domain);
    if (hard) return { allowed: false, code: 'brand_excluded', matched: hard, source: 'hard_exclusion' };
  }
  const status = String(campaign.status || '');
  if (/paused|held|archived/i.test(status)) return { allowed: false, code: 'campaign_paused', status };
  if (campaign.autoCreatedFromQpRss || /pending_setup/i.test(status)) return { allowed: false, code: 'campaign_pending_setup', status };
  if (/blocked|offline/i.test(String(campaign.campaignReadiness || ''))) return { allowed: false, code: 'campaign_blocked', readiness: campaign.campaignReadiness };
  const settings = readJson(store, qp.KEYS.CAMPAIGN_SETTINGS, {});
  if (settings[campaign.id] && settings[campaign.id].autoPostOptOut === true) return { allowed: false, code: 'campaign_opted_out' };
  return { allowed: true };
}

// ------------------------------------------------------------------ accounts
function accountIds(a) {
  return [a.id, a.accountId, a.account_id].filter((v) => v != null && String(v) !== '').map(String);
}

function linkedAccountConnected(a) {
  const st = String(a.status || 'connected').toLowerCase();
  if (['disconnected', 'revoked', 'error', 'expired', 'pending'].includes(st)) return false;
  return a.enabled !== false;
}

function targetConnected(t) {
  const st = String(t.status || '').trim();
  if (!st) return false;
  if (NOT_CONNECTED_RE.test(st)) return false;
  return CONNECTED_RE.test(st);
}

/**
 * The campaign's own accounts: linkedAccounts_<campaignId> plus campaign.targets.
 * A target without an accountId is usable only when exactly one linked account on the
 * same platform matches its name. Never falls back to another campaign's accounts.
 */
function campaignOwnAccounts(store, campaign, projectId) {
  const linked = [];
  const arr = readJson(store, 'linkedAccounts_' + campaign.id, []);
  if (Array.isArray(arr)) for (const a of arr) if (a && typeof a === 'object') linked.push(a);
  const out = [];
  for (const a of linked) {
    for (const id of accountIds(a)) {
      out.push({ accountId: id, platform: normPlatform(a.platform), name: a.name || a.handle || a.username || '', connected: linkedAccountConnected(a), via: 'linkedAccounts' });
    }
  }
  const targets = Array.isArray(campaign.targets) ? campaign.targets : [];
  for (const t of targets) {
    if (!t || typeof t !== 'object') continue;
    const platform = normPlatform(t.platform);
    const connected = targetConnected(t);
    if (t.accountId) {
      out.push({ accountId: String(t.accountId), platform, name: t.account || '', connected, via: 'campaign.targets' });
      continue;
    }
    const tName = compactNorm(t.account);
    const samePlatform = linked.filter((a) => normPlatform(a.platform) === platform);
    const named = samePlatform.filter((a) => [a.name, a.handle, a.username, a.pageName].some((n) => n && compactNorm(n) === tName));
    const pick = named.length === 1 ? named[0] : (samePlatform.length === 1 && !tName ? samePlatform[0] : null);
    if (pick) {
      for (const id of accountIds(pick)) out.push({ accountId: id, platform, name: t.account || '', connected: connected && linkedAccountConnected(pick), via: 'campaign.targets->linkedAccounts' });
    } else {
      out.push({ accountId: null, platform, name: t.account || '', connected, via: 'campaign.targets', unresolved: true });
    }
  }
  return out;
}

function resolveTargetAccount(own, target) {
  const wantedId = String(target.accountId || '').trim();
  const platform = normPlatform(target.platform);
  if (!wantedId) return { ok: false, code: 'account_id_required' };
  if (!platform) return { ok: false, code: 'platform_required' };
  const matches = own.filter((a) => a.accountId && a.accountId === wantedId && a.platform === platform);
  if (!matches.length) return { ok: false, code: 'account_not_in_campaign' };
  if (!matches.some((a) => a.connected)) return { ok: false, code: 'account_not_connected' };
  return { ok: true, account: matches.find((a) => a.connected) };
}

// ------------------------------------------------------------------ read state
function getState(store, projectId) {
  const campaigns = listCampaigns(store);
  const feeds = qp.listRegisteredQpFeeds(store).map((f) => {
    const campaign = campaigns.find((c) => c && c.id === f.campaignId) || null;
    const gate = campaign ? checkBrandAllowed(store, campaign) : { allowed: false, code: 'campaign_missing' };
    return { ...f, campaignStatus: campaign ? campaign.status || null : null, videoAllowed: gate.allowed, videoBlockedReason: gate.allowed ? null : gate.code };
  });
  return {
    projectId: projectId || store.projectId || null,
    feeds,
    exclusions: qp.getExcludedBrands(store),
    hardExclusions: [...HARD_EXCLUDED_BRANDS],
    rssPostedLedger: readJson(store, KEYS.RSS_POSTED_LEDGER, {}),
    videoLedger: readJson(store, KEYS.VIDEO_LEDGER, {}),
    campaigns: campaigns.map((c) => {
      const gate = checkBrandAllowed(store, c);
      return {
        id: c.id,
        brandName: c.brandName || c.name || '',
        domain: c.domain || '',
        status: c.status || null,
        videoAllowed: gate.allowed,
        videoBlockedReason: gate.allowed ? null : gate.code,
        accounts: campaignOwnAccounts(store, c, projectId).map((a) => ({ accountId: a.accountId, platform: a.platform, name: a.name, connected: a.connected, via: a.via })),
      };
    }),
  };
}

// ------------------------------------------------------------------ validation
function validateDraftRequest(body) {
  const b = body && typeof body === 'object' ? body : {};
  if (b.status != null && String(b.status).toLowerCase() !== 'draft') {
    throw new RssVideoError(422, 'pending_drafts_only', 'This route only creates drafts. status must be "draft".');
  }
  if (b.approvalStatus != null && String(b.approvalStatus).toLowerCase() !== 'pending') {
    throw new RssVideoError(422, 'pending_drafts_only', 'This route only creates drafts. approvalStatus must be "pending".');
  }
  // Omitted or null variant keeps the original single draft per campaign + article.
  // "default" is the same legacy variant. Named variants (short-9x16, long-16x9, ...) are separate drafts.
  let variant = DEFAULT_VARIANT;
  if (b.variant != null) {
    if (typeof b.variant !== 'string') throw new RssVideoError(400, 'variant_invalid', 'variant must be a string such as "short-9x16" or "long-16x9".');
    variant = b.variant.trim().toLowerCase();
    if (!VARIANT_RE.test(variant) || variant === '__proto__' || variant === 'constructor' || variant === 'prototype') {
      throw new RssVideoError(400, 'variant_invalid', 'variant must be 1-32 characters: lowercase letters, digits and hyphens, starting with a letter or digit.');
    }
  }
  const campaignId = String(b.campaignId || '').trim();
  if (!campaignId) throw new RssVideoError(400, 'campaign_id_required', 'campaignId is required.');
  const articleUrl = String(b.articleUrl || '').trim();
  const canonicalUrl = canonicalArticleUrl(articleUrl);
  if (!/^https?:\/\//.test(canonicalUrl)) throw new RssVideoError(400, 'article_url_invalid', 'articleUrl must be an http(s) URL.');
  const videoUrl = String(b.videoUrl || b.mediaUrl || '').trim();
  if (!videoUrl) throw new RssVideoError(400, 'video_required', 'videoUrl is required (upload it first).');
  const when = new Date(String(b.scheduleTime || ''));
  if (!b.scheduleTime || Number.isNaN(when.getTime())) throw new RssVideoError(400, 'schedule_time_invalid', 'scheduleTime must be a valid date/time.');
  const targets = Array.isArray(b.targets) ? b.targets : [];
  if (!targets.length) throw new RssVideoError(400, 'targets_required', 'targets must list at least one platform and exact accountId.');
  if (targets.length > 10) throw new RssVideoError(400, 'too_many_targets', 'targets can list at most 10 platform/account pairs.');
  const captions = b.captions && typeof b.captions === 'object' ? b.captions : {};
  const normTargets = targets.map((t) => {
    const platform = normPlatform(t && t.platform);
    const caption = String((t && t.caption) || captions[platform] || captions[t && t.platform] || b.caption || '').trim();
    if (!caption) throw new RssVideoError(400, 'caption_required', 'Each target needs a caption (targets[].caption or captions[platform]).');
    return { platform, accountId: String((t && t.accountId) || '').trim(), caption };
  });
  const seen = new Set();
  for (const t of normTargets) {
    const k = t.platform + '|' + t.accountId;
    if (seen.has(k)) throw new RssVideoError(400, 'duplicate_target', 'Duplicate target ' + k);
    seen.add(k);
  }
  return {
    campaignId,
    articleUrl,
    canonicalUrl,
    variant,
    rssGuid: b.rssGuid ? String(b.rssGuid) : null,
    title: String(b.title || '').trim().slice(0, 160),
    videoUrl,
    coverUrl: b.coverUrl ? String(b.coverUrl).trim() : null,
    firstComment: b.firstComment != null ? String(b.firstComment) : null,
    scheduleTime: when.toISOString(),
    targets: normTargets,
    aspectRatio: b.aspectRatio ? String(b.aspectRatio) : null,
    joggVideoId: b.joggVideoId ? String(b.joggVideoId) : null,
  };
}

// ------------------------------------------------------------------ draft creation
function postVariant(p) {
  return p && p.variant ? String(p.variant) : DEFAULT_VARIANT;
}

function matchesVariant(p, campaignId, canonicalUrl, variant) {
  return !!(p && p.campaignId === campaignId && p.rssUrl && canonicalArticleUrl(p.rssUrl) === canonicalUrl && postVariant(p) === variant);
}

function findExistingPosts(scheduled, campaignId, canonicalUrl, variant = DEFAULT_VARIANT) {
  return scheduled.filter((p) => matchesVariant(p, campaignId, canonicalUrl, variant));
}

function ledgerEntry(bucket, canonicalUrl, variant) {
  const items = variant === DEFAULT_VARIANT
    ? bucket.items
    : (bucket.variants && bucket.variants[variant]);
  return (items && Object.prototype.hasOwnProperty.call(items, canonicalUrl) && items[canonicalUrl]) || null;
}

/**
 * Create (or return) the pending video draft for one brand + article + variant.
 * deps.table: { findByIds(ids), upsertDraft(row), deleteDrafts(ids) } or null.
 */
async function createVideoDraft(store, body, deps = {}) {
  const req = validateDraftRequest(body);
  const projectId = deps.projectId || store.projectId || null;
  const campaigns = listCampaigns(store);
  const campaign = campaigns.find((c) => c && c.id === req.campaignId);
  if (!campaign) throw new RssVideoError(404, 'campaign_missing', 'Campaign not found: ' + req.campaignId);
  const gate = checkBrandAllowed(store, campaign);
  if (!gate.allowed) throw new RssVideoError(409, gate.code, 'Campaign is not open for video drafts: ' + gate.code, gate);

  const own = campaignOwnAccounts(store, campaign, projectId);
  const resolved = [];
  const rejected = [];
  for (const t of req.targets) {
    const r = resolveTargetAccount(own, t);
    if (!r.ok) rejected.push({ platform: t.platform, accountId: t.accountId, reason: r.code });
    else resolved.push({ ...t, accountName: r.account.name || null });
  }
  if (rejected.length) throw new RssVideoError(422, 'target_account_rejected', 'Every target must be an exact, connected account of this campaign.', { rejected });

  let scheduled = readJson(store, KEYS.SCHEDULED, []);
  if (!Array.isArray(scheduled)) scheduled = [];
  const ledger = readJson(store, KEYS.VIDEO_LEDGER, {});
  const bucket = ledger[req.campaignId] || { urls: [], items: {} };
  const entry = ledgerEntry(bucket, req.canonicalUrl, req.variant);
  const named = req.variant !== DEFAULT_VARIANT;
  const dedupeKey = req.campaignId + '|' + req.canonicalUrl + (named ? '|variant:' + req.variant : '');

  const existing = findExistingPosts(scheduled, req.campaignId, req.canonicalUrl, req.variant).filter((p) => p.source === SOURCE);
  const entryIds = entry && Array.isArray(entry.postIds) ? entry.postIds : [];
  const tableRows = deps.table && entryIds.length ? await deps.table.findByIds(entryIds) : [];
  const lockedTable = tableRows.filter((r) => String(r.status || '').toLowerCase() !== 'draft');
  const lockedPosts = existing.filter(isLocked);

  if (lockedPosts.length || lockedTable.length) {
    return {
      created: false,
      duplicate: true,
      locked: true,
      reason: 'existing_post_not_draft',
      campaignId: req.campaignId,
      canonicalUrl: req.canonicalUrl,
      variant: req.variant,
      dedupeKey,
      postIds: [...new Set([...existing.map((p) => p.id), ...entryIds])],
    };
  }

  const now = new Date(deps.now == null ? Date.now() : deps.now).toISOString();
  // Default variant keeps the original ids so existing drafts are updated, not duplicated.
  const groupId = 'rssvid_' + shortHash(dedupeKey) + (named ? '_' + req.variant : '');
  const wanted = resolved.map((t) => ({ ...t, id: groupId + '_' + t.platform + '_' + shortHash(t.accountId).slice(0, 8) }));

  const buildRecord = (t, prev) => ({
    ...(prev || {}),
    id: t.id,
    campaignId: req.campaignId,
    platform: platformLabel(t.platform),
    accountId: t.accountId,
    strictAccountMatch: true,
    title: req.title,
    content: t.caption,
    mediaUrl: req.videoUrl,
    hasMedia: true,
    postMode: 'video',
    contentType: 'video',
    mediaType: 'video',
    coverUrl: req.coverUrl,
    thumbnailUrl: req.coverUrl,
    firstComment: req.firstComment,
    timestamp: req.scheduleTime,
    scheduleTime: req.scheduleTime,
    status: 'draft',
    approvalStatus: 'pending',
    requiresApproval: true,
    aiLabel: true,
    facebookAiLabel: true,
    isAiGenerated: true,
    isAiVideo: true,
    aiDisclosureConfirmed: true,
    source: SOURCE,
    rssUrl: req.articleUrl,
    rssCanonicalUrl: req.canonicalUrl,
    rssGuid: req.rssGuid,
    rssVideoGroupId: groupId,
    ...(named ? { variant: req.variant } : {}),
    aspectRatio: req.aspectRatio,
    joggVideoId: req.joggVideoId,
    createdAt: prev && prev.createdAt ? prev.createdAt : now,
    updatedAt: now,
  });

  const isUpdate = existing.length > 0 || entryIds.length > 0;
  const wantedIds = new Set(wanted.map((t) => t.id));
  const nextScheduled = [];
  const removedIds = [];
  for (const p of scheduled) {
    const mine = p && p.source === SOURCE && matchesVariant(p, req.campaignId, req.canonicalUrl, req.variant);
    if (mine && !wantedIds.has(p.id)) {
      if (isLocked(p)) { nextScheduled.push(p); continue; }
      removedIds.push(p.id);
      continue;
    }
    nextScheduled.push(p);
  }
  const records = [];
  for (const t of wanted) {
    const idx = nextScheduled.findIndex((p) => p && p.id === t.id);
    if (idx >= 0) {
      if (isLocked(nextScheduled[idx])) { records.push(nextScheduled[idx]); continue; }
      nextScheduled[idx] = buildRecord(t, nextScheduled[idx]);
      records.push(nextScheduled[idx]);
    } else {
      const rec = buildRecord(t, null);
      nextScheduled.push(rec);
      records.push(rec);
    }
  }

  // Outbox: one approval row per campaign per Chicago day; never touch a row that is no longer a draft.
  let outbox = readJson(store, KEYS.OUTBOX, []);
  if (!Array.isArray(outbox)) outbox = [];
  const day = chicagoDay(req.scheduleTime);
  const outboxKey = 'rss_video_' + req.campaignId + '_' + day.replace(/-/g, '');
  const postIds = records.map((r) => r.id);
  let row = outbox.find((r) => r && (r.idempotency_key === outboxKey || r.id === outboxKey));
  let outboxNote = null;
  if (!row) {
    row = {
      id: outboxKey,
      idempotency_key: outboxKey,
      brand_group: campaign.brandName || campaign.name || req.campaignId,
      trigger_type: 'rss_video_draft',
      mode: 'approval_queue',
      status: 'draft',
      source: SOURCE,
      campaignId: req.campaignId,
      note: 'RSS video drafts for ' + day + ' awaiting approval',
      post_ids: [...postIds],
      created_at: now,
      updated_at: now,
      job: { text: (campaign.brandName || campaign.name || req.campaignId) + ' video drafts for ' + day, targets: resolved.map((t) => ({ platform: t.platform, account_id: t.accountId })) },
    };
    outbox.unshift(row);
  } else if (String(row.status || 'draft') === 'draft') {
    const ids = new Set(Array.isArray(row.post_ids) ? row.post_ids : []);
    for (const id of removedIds) ids.delete(id);
    for (const id of postIds) ids.add(id);
    row.post_ids = [...ids];
    row.updated_at = now;
  } else {
    // The day's row was already approved/rejected: add a separate draft row for this article.
    const altKey = outboxKey + '_' + shortHash(named ? req.canonicalUrl + '|variant:' + req.variant : req.canonicalUrl).slice(0, 8);
    row = outbox.find((r) => r && r.idempotency_key === altKey) || null;
    if (!row) {
      row = {
        id: altKey, idempotency_key: altKey, brand_group: campaign.brandName || campaign.name || req.campaignId,
        trigger_type: 'rss_video_draft', mode: 'approval_queue', status: 'draft', source: SOURCE, campaignId: req.campaignId,
        note: 'RSS video draft awaiting approval', post_ids: [...postIds], created_at: now, updated_at: now,
        job: { text: req.title || req.canonicalUrl, targets: resolved.map((t) => ({ platform: t.platform, account_id: t.accountId })) },
      };
      outbox.unshift(row);
    } else if (String(row.status || 'draft') !== 'draft') {
      outboxNote = 'outbox_row_not_draft';
    } else if (named) {
      const ids = new Set(Array.isArray(row.post_ids) ? row.post_ids : []);
      for (const id of removedIds) ids.delete(id);
      for (const id of postIds) ids.add(id);
      row.post_ids = [...ids];
      row.updated_at = now;
    }
  }

  // Ledger (video only).
  if (!ledger[req.campaignId]) ledger[req.campaignId] = { urls: [], items: {} };
  const lb = ledger[req.campaignId];
  if (!Array.isArray(lb.urls)) lb.urls = [];
  if (!lb.items || typeof lb.items !== 'object') lb.items = {};
  if (!lb.urls.includes(req.canonicalUrl)) lb.urls.push(req.canonicalUrl);
  let ledgerItems = lb.items;
  if (named) {
    if (!lb.variants || typeof lb.variants !== 'object' || Array.isArray(lb.variants)) lb.variants = {};
    if (!lb.variants[req.variant] || typeof lb.variants[req.variant] !== 'object') lb.variants[req.variant] = {};
    ledgerItems = lb.variants[req.variant];
  }
  ledgerItems[req.canonicalUrl] = {
    canonicalUrl: req.canonicalUrl,
    variant: req.variant,
    dedupeKey,
    articleUrl: req.articleUrl,
    rssGuid: req.rssGuid,
    title: req.title,
    videoUrl: req.videoUrl,
    coverUrl: req.coverUrl,
    scheduleTime: req.scheduleTime,
    postIds,
    outboxId: row.id,
    state: 'draft_pending',
    createdAt: entry && entry.createdAt ? entry.createdAt : now,
    updatedAt: now,
  };

  store.setItem(KEYS.SCHEDULED, JSON.stringify(nextScheduled));
  // Never truncate: older rows can belong to other campaigns (imported camp_* drafts).
  store.setItem(KEYS.OUTBOX, JSON.stringify(outbox));
  store.setItem(KEYS.VIDEO_LEDGER, JSON.stringify(ledger));
  if (typeof store.flush === 'function') await store.flush();

  // ScheduledPost table mirror (Posts Board, calendar planner, reports).
  const table = { written: 0, removed: 0, skipped: !deps.table };
  if (deps.table) {
    if (removedIds.length) table.removed = await deps.table.deleteDrafts(removedIds);
    for (const rec of records) {
      if (isLocked(rec)) continue;
      await deps.table.upsertDraft({
        id: rec.id,
        projectId,
        platform: rec.platform,
        accountId: rec.accountId,
        content: rec.content,
        mediaUrl: rec.mediaUrl,
        scheduledFor: rec.scheduleTime,
        firstComment: rec.firstComment,
        metadata: {
          campaignId: rec.campaignId,
          title: rec.title,
          source: SOURCE,
          approvalStatus: 'pending',
          requiresApproval: true,
          status: 'draft',
          accountId: rec.accountId,
          strictAccountMatch: true,
          coverUrl: rec.coverUrl,
          firstComment: rec.firstComment,
          rssUrl: rec.rssUrl,
          rssCanonicalUrl: rec.rssCanonicalUrl,
          ...(named ? { variant: req.variant } : {}),
          aiLabel: true,
          facebookAiLabel: true,
          isAiGenerated: true,
          isAiVideo: true,
          aiDisclosureConfirmed: true,
          importedBy: SOURCE,
        },
      });
      table.written += 1;
    }
  }

  return {
    created: !isUpdate,
    duplicate: isUpdate,
    locked: false,
    campaignId: req.campaignId,
    canonicalUrl: req.canonicalUrl,
    variant: req.variant,
    dedupeKey,
    groupId,
    outboxId: row.id,
    outboxNote,
    postIds,
    posts: records.map((r) => ({ id: r.id, variant: req.variant, platform: r.platform, accountId: r.accountId, status: r.status, approvalStatus: r.approvalStatus, scheduleTime: r.scheduleTime })),
    removedPostIds: removedIds,
    table,
  };
}

/** Record uploaded media in the video ledger's media index (optional bookkeeping). */
async function recordUpload(store, info) {
  const ledger = readJson(store, KEYS.VIDEO_LEDGER, {});
  if (!ledger._uploads || !Array.isArray(ledger._uploads)) ledger._uploads = [];
  ledger._uploads.unshift({ ...info, at: new Date().toISOString() });
  ledger._uploads = ledger._uploads.slice(0, 500);
  store.setItem(KEYS.VIDEO_LEDGER, JSON.stringify(ledger));
  if (typeof store.flush === 'function') await store.flush();
}

module.exports = {
  KEYS,
  DEFAULT_VARIANT,
  SOURCE,
  HARD_EXCLUDED_BRANDS,
  RssVideoError,
  canonicalArticleUrl,
  checkBrandAllowed,
  campaignOwnAccounts,
  getState,
  validateDraftRequest,
  createVideoDraft,
  recordUpload,
  isLocked,
};
