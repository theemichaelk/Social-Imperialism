'use strict';

/**
 * Account setup: assign existing linked accounts to campaigns without re-auth,
 * bulk account -> campaign mapping import, shared account counting, honest
 * Account Hub health, and Account Matrix sync for Brand Groups.
 *
 * Linked accounts live per campaign under the store key linkedAccounts_<campaignId>.
 * Assigning copies the existing record (same id, same stored token fields) into the
 * target campaign list. Nothing is re-authenticated and no new account id is minted.
 */

const { listLinkedAccountKeys, accountStillReferenced } = require('./accountDisconnect');

function readJson(store, key, fallback) {
  try {
    const raw = store.getItem(key);
    if (raw == null || raw === '') return fallback;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return parsed == null ? fallback : parsed;
  } catch (e) {
    return fallback;
  }
}

function writeJson(store, key, value) {
  store.setItem(key, JSON.stringify(value));
}

function dedupe() {
  return require('./accountAutomation');
}

/** Shared count: the number of rows Account Hub shows for a campaign (deduplicated). */
function countCampaignAccounts(store, campaignId) {
  const id = campaignId || store.getItem('activeCampaignId') || 'default';
  const raw = readJson(store, 'linkedAccounts_' + id, []);
  const list = Array.isArray(raw) ? raw : [];
  let deduped = list;
  try {
    deduped = dedupe().dedupeLinkedAccounts(list).accounts;
  } catch (e) { /* fall back to raw */ }
  return { count: deduped.length, rawCount: list.length, duplicates: Math.max(0, list.length - deduped.length) };
}

function listCampaignAccounts(store, campaignId) {
  const id = campaignId || store.getItem('activeCampaignId') || 'default';
  const raw = readJson(store, 'linkedAccounts_' + id, []);
  const list = Array.isArray(raw) ? raw : [];
  try {
    return dedupe().dedupeLinkedAccounts(list).accounts;
  } catch (e) {
    return list;
  }
}

function getCampaigns(store) {
  const list = readJson(store, 'campaigns', []);
  return Array.isArray(list) ? list.filter((c) => c && c.id) : [];
}

function campaignName(c) {
  return String((c && (c.brandName || c.name || c.title)) || (c && c.id) || '');
}

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function compactName(value) {
  return normalizeName(value).replace(/\s+/g, '');
}

/** Campaign aliases: "The Stone Builders Rejected (TSBR)" -> ["the stone builders rejected", "tsbr"]. */
function nameVariants(value) {
  const raw = String(value || '');
  const out = new Set();
  const base = normalizeName(raw.replace(/\([^)]*\)/g, ' '));
  if (base) out.add(base);
  const full = normalizeName(raw);
  if (full) out.add(full);
  for (const m of raw.matchAll(/\(([^)]*)\)/g)) {
    const inner = normalizeName(m[1]);
    if (inner) out.add(inner);
  }
  return [...out];
}

function resolveCampaignRef(store, ref) {
  const campaigns = getCampaigns(store);
  const wanted = String(ref == null ? '' : ref).trim();
  if (!wanted) return { campaign: null, reason: 'empty' };
  const byId = campaigns.find((c) => String(c.id) === wanted);
  if (byId) return { campaign: byId };
  const variants = nameVariants(wanted);
  const exact = campaigns.filter((c) => {
    const names = [...nameVariants(campaignName(c)), String(c.id)];
    return names.some((n) => variants.includes(normalizeName(n)) || variants.map(compactName).includes(compactName(n)));
  });
  if (exact.length === 1) return { campaign: exact[0] };
  if (exact.length > 1) return { campaign: null, reason: 'ambiguous', matches: exact.map((c) => c.id) };
  const partial = campaigns.filter((c) => {
    const n = compactName(campaignName(c));
    return variants.some((v) => {
      const cv = compactName(v);
      return cv.length >= 3 && n.length >= 3 && (n.includes(cv) || cv.includes(n));
    });
  });
  if (partial.length === 1) return { campaign: partial[0] };
  if (partial.length > 1) return { campaign: null, reason: 'ambiguous', matches: partial.map((c) => c.id) };
  if (store.getItem('linkedAccounts_' + wanted) != null) return { campaign: { id: wanted, brandName: wanted } };
  return { campaign: null, reason: 'unknown' };
}

function allLinkedAccountKeys(store) {
  const keys = new Set(listLinkedAccountKeys(store));
  return [...keys];
}

function campaignsForKey(key) {
  return key.slice('linkedAccounts_'.length);
}

/** Same account even when an older Facebook/Instagram record has a generated id. */
function equivalentAccount(a, b) {
  if (!a || !b) return false;
  if (a.id != null && b.id != null && String(a.id) === String(b.id)) return true;
  const fb = require('./facebookRelinkScope');
  if (!(fb.isMetaFamily(a) && fb.isMetaFamily(b))) return false;
  if ((platformKey(a.platform) === 'instagram') !== (platformKey(b.platform) === 'instagram')) return false;
  const pageA = a.pageId || a.facebookPageId;
  const pageB = b.pageId || b.facebookPageId;
  if (pageA && pageB && String(pageA) !== String(pageB)) return false;
  return Boolean(fb.sameMetaAccount(a, b));
}

function findAccountEntry(all, accountId) {
  const id = String(accountId);
  if (all.has(id)) return all.get(id);
  for (const entry of all.values()) if (entry.ids.has(id)) return entry;
  return undefined;
}

function recordMatchesEntry(acc, entry) {
  return Boolean(acc && acc.id != null && entry.ids.has(String(acc.id)));
}

function tokenPreference(acc) {
  const has = Boolean(acc.encryptedTokens || acc.accessToken || acc.pageAccessToken || acc.oauthTokens);
  if (!has) return -1;
  const st = accountTokenState(acc, Date.now()).state;
  return st === 'ok' || st === 'expiring' ? 2 : 1;
}

/** Every distinct linked account across all campaigns, with the campaigns holding it. */
function collectAllAccounts(store) {
  const byId = new Map();
  for (const key of allLinkedAccountKeys(store)) {
    const list = readJson(store, key, []);
    if (!Array.isArray(list)) continue;
    const campaignId = campaignsForKey(key);
    for (const acc of list) {
      if (!acc || acc.id == null) continue;
      const id = String(acc.id);
      let entry = findAccountEntry(byId, id);
      if (!entry) {
        for (const candidate of byId.values()) {
          if (equivalentAccount(candidate.record, acc)) { entry = candidate; break; }
        }
      }
      if (!entry) {
        entry = { id, ids: new Set([id]), record: acc, campaigns: new Set(), copies: [] };
        byId.set(id, entry);
      }
      entry.ids.add(id);
      entry.campaigns.add(campaignId);
      entry.copies.push({ campaignId, record: acc });
      // Prefer a working token, then the most recently linked copy.
      const nextScore = tokenPreference(acc);
      const prevScore = tokenPreference(entry.record);
      const recent = (a) => Date.parse(a.relinkedAt || a.refreshedAt || a.linkedAt || '') || 0;
      if (nextScore > prevScore || (nextScore > 0 && nextScore === prevScore && recent(acc) > recent(entry.record))) entry.record = acc;
    }
  }
  return byId;
}

function platformKey(platform) {
  const p = String(platform || '').toLowerCase();
  if (!p) return '';
  if (p === 'x' || p.includes('twitter')) return 'twitter';
  if (p.includes('facebook') || p === 'meta') return 'facebook';
  if (p.includes('instagram')) return 'instagram';
  if (p.includes('linkedin')) return 'linkedin';
  if (p.includes('youtube')) return 'youtube';
  if (p.includes('reddit')) return 'reddit';
  if (p.includes('tiktok')) return 'tiktok';
  if (p.includes('pinterest')) return 'pinterest';
  if (p.includes('snapchat')) return 'snapchat';
  if (p.includes('discord')) return 'discord';
  if (p.includes('twitch')) return 'twitch';
  if (p.includes('tumblr')) return 'tumblr';
  if (p.includes('threads')) return 'threads';
  if (p.includes('bluesky')) return 'bluesky';
  if (p.includes('telegram')) return 'telegram';
  if (p.includes('whatsapp')) return 'whatsapp';
  if (p.includes('medium')) return 'medium';
  if (p.includes('flickr')) return 'flickr';
  if (p.includes('quora')) return 'quora';
  if (p.includes('google')) return 'googlebusiness';
  return p.replace(/[^a-z0-9]/g, '');
}

/** Handle/name variants from a CSV cell such as "u/LongGuidance7867 (login username quantumpagesai)". */
function identityVariants(value) {
  const raw = String(value || '').trim();
  if (!raw) return [];
  const out = new Set();
  const push = (v) => {
    let s = String(v || '').toLowerCase().trim();
    s = s.replace(/^https?:\/\/(www\.)?/, '');
    s = s.replace(/^(linkedin\.com\/(in|company)\/|pinterest\.com\/)/, '');
    s = s.replace(/\.tumblr\.com.*$/, '');
    s = s.replace(/\s*\((page|profile|group|channel|business page|company page)\)\s*$/i, "");
    s = s.replace(/^[@/]+/, '').replace(/^u\//, '').replace(/^r\//, '');
    s = s.replace(/\/+$/, '').trim();
    if (s && !/handle not listed/.test(s)) out.add(s);
    const compact = s.replace(/[^a-z0-9]/g, '');
    if (compact && !/handlenotlisted/.test(compact)) out.add(compact);
  };
  push(raw.replace(/\([^)]*\)/g, ' '));
  for (const m of raw.matchAll(/\(([^)]*)\)/g)) {
    const inner = m[1].replace(/^(login\s+username|username|handle)\s*[:=]?\s*/i, '');
    push(inner);
    const url = inner.match(/(?:linkedin\.com\/(?:in|company)\/|pinterest\.com\/)([^\s/)]+)/i);
    if (url) push(url[1]);
  }
  const url = raw.match(/(?:linkedin\.com\/(?:in|company)\/|pinterest\.com\/)([^\s/)]+)/i);
  if (url) push(url[1]);
  return [...out];
}

function accountIdentities(acc) {
  const out = new Set();
  for (const field of ['handle', 'displayName', 'name', 'username', 'pageName']) {
    for (const v of identityVariants(acc && acc[field])) out.add(v);
  }
  return out;
}

function accountLabel(acc) {
  return String((acc && (acc.displayName || acc.handle || acc.name || acc.username)) || (acc && acc.id) || '');
}

// ---------------------------------------------------------------- assignments

function getAccountCampaignAssignments(store, payload = {}) {
  const accountId = String((payload && (payload.accountId || payload.id)) || '');
  if (!accountId) return { success: false, error: 'Account id required' };
  const all = collectAllAccounts(store);
  const entry = findAccountEntry(all, accountId);
  const active = store.getItem('activeCampaignId') || 'default';
  const campaigns = getCampaigns(store).map((c) => ({
    id: String(c.id),
    name: campaignName(c),
    assigned: Boolean(entry && entry.campaigns.has(String(c.id))),
    active: String(c.id) === String(active),
  }));
  // Include campaigns that hold the account but are missing from the campaigns list.
  if (entry) {
    for (const cid of entry.campaigns) {
      if (!campaigns.some((c) => c.id === cid)) campaigns.push({ id: cid, name: cid, assigned: true, active: cid === String(active), unlisted: true });
    }
  }
  return {
    success: true,
    accountId,
    found: Boolean(entry),
    label: entry ? accountLabel(entry.record) : null,
    platform: entry ? entry.record.platform || null : null,
    campaigns,
    assignedCampaignIds: entry ? [...entry.campaigns] : [],
  };
}

function cloneForCampaign(record, campaignId) {
  const copy = JSON.parse(JSON.stringify(record));
  copy.assignedFromCampaign = copy.assignedFromCampaign || null;
  copy.assignedAt = new Date().toISOString();
  copy.campaignId = campaignId;
  return copy;
}

function releaseProxyIfUnused(store, accountId) {
  if (accountStillReferenced(store, accountId, null)) return false;
  try {
    require('./proxyManager').releaseProxyForAccount(store, accountId);
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * Set which campaigns hold an existing linked account.
 * payload: { accountId, campaignIds: string[], confirmRemoveAll?: boolean }
 * Adds the existing record (with its stored tokens) to newly selected campaigns and
 * removes it only from campaigns that were deselected. Shared proxies are released
 * only when no campaign references the account any more (same rule as disconnect).
 */
function setAccountCampaigns(store, payload = {}) {
  const accountId = String((payload && (payload.accountId || payload.id)) || '');
  if (!accountId) return { success: false, error: 'Account id required' };
  if (!Array.isArray(payload.campaignIds)) return { success: false, error: 'campaignIds must be a list' };
  const all = collectAllAccounts(store);
  const entry = findAccountEntry(all, accountId);
  if (!entry) return { success: false, error: 'Account not found in any campaign' };

  const known = new Set(getCampaigns(store).map((c) => String(c.id)));
  for (const cid of entry.campaigns) known.add(cid);
  const desired = [];
  const unknownCampaigns = [];
  for (const raw of payload.campaignIds) {
    const cid = String(raw);
    if (!known.has(cid)) unknownCampaigns.push(cid);
    else if (!desired.includes(cid)) desired.push(cid);
  }
  if (unknownCampaigns.length) return { success: false, error: 'Unknown campaign: ' + unknownCampaigns.join(', '), unknownCampaigns };

  const current = [...entry.campaigns];
  const toAdd = desired.filter((cid) => !current.includes(cid));
  const toRemove = current.filter((cid) => !desired.includes(cid));
  if (!desired.length && toRemove.length && payload.confirmRemoveAll !== true) {
    return {
      success: false,
      needsConfirmation: true,
      error: 'This would remove the account from every campaign. Confirm to continue, or use Disconnect.',
    };
  }

  for (const cid of toAdd) {
    const key = 'linkedAccounts_' + cid;
    const list = readJson(store, key, []);
    const arr = Array.isArray(list) ? list : [];
    if (!arr.some((a) => a && (recordMatchesEntry(a, entry) || equivalentAccount(a, entry.record)))) {
      const copy = cloneForCampaign(entry.record, cid);
      copy.assignedFromCampaign = entry.copies[0] ? entry.copies[0].campaignId : null;
      arr.push(copy);
      writeJson(store, key, arr);
    }
  }
  for (const cid of toRemove) {
    const key = 'linkedAccounts_' + cid;
    const list = readJson(store, key, []);
    if (!Array.isArray(list)) continue;
    writeJson(store, key, list.filter((a) => !recordMatchesEntry(a, entry)));
  }
  let proxyReleased = false;
  if (toRemove.length) {
    for (const id of entry.ids) if (releaseProxyIfUnused(store, id)) proxyReleased = true;
  }
  const matrix = syncMatrixQuietly(store, [...toAdd, ...toRemove]);
  return {
    success: true,
    accountId,
    added: toAdd,
    removed: toRemove,
    unchanged: desired.filter((cid) => current.includes(cid)),
    campaignIds: desired,
    proxyReleased,
    matrix,
  };
}

/** Add one account to one campaign (idempotent). */
function assignAccountToCampaign(store, accountId, campaignId) {
  const all = collectAllAccounts(store);
  const entry = findAccountEntry(all, accountId);
  if (!entry) return { changed: false, reason: 'account_not_found' };
  if (entry.campaigns.has(String(campaignId))) return { changed: false, reason: 'already_assigned' };
  const res = setAccountCampaigns(store, { accountId, campaignIds: [...entry.campaigns, String(campaignId)] });
  return { changed: Boolean(res.success && res.added.length), reason: res.success ? 'assigned' : res.error };
}

// ---------------------------------------------------------------- CSV mapping import

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

/**
 * Accepts the account matrix export format: name,handle,platform,group,market,language,dailyCap
 * (group = target campaign / brand), and generic account,campaign columns.
 */
function parseMappingCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) return { rows: [], error: 'CSV is empty' };
  const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9_]/g, ''));
  const idx = (...names) => headers.findIndex((h) => names.includes(h));
  const col = {
    name: idx('name', 'account', 'account_name', 'accountname'),
    handle: idx('handle', 'account_handle'),
    platform: idx('platform'),
    group: idx('group', 'campaign', 'campaign_name', 'brand', 'brand_group'),
    accountId: idx('account_id', 'accountid', 'id'),
    campaignId: idx('campaign_id', 'campaignid'),
  };
  if (col.group < 0 && col.campaignId < 0) return { rows: [], error: 'CSV needs a group or campaign column' };
  if (col.name < 0 && col.handle < 0 && col.accountId < 0) return { rows: [], error: 'CSV needs a name, handle, or account_id column' };
  const out = rows.slice(1).map((cells, i) => {
    const get = (c) => (c >= 0 && cells[c] != null ? String(cells[c]).trim() : '');
    return {
      line: i + 2,
      name: get(col.name),
      handle: get(col.handle),
      platform: get(col.platform),
      group: get(col.group),
      accountId: get(col.accountId),
      campaignId: get(col.campaignId),
    };
  });
  return { rows: out, headers };
}

function matchAccounts(all, row) {
  const entries = [...all.entries()];
  if (row.accountId) {
    const hit = findAccountEntry(all, row.accountId);
    return hit ? [{ id: hit.id, entry: hit }] : [];
  }
  const wantPlatform = platformKey(row.platform);
  const wanted = new Set([...identityVariants(row.handle), ...identityVariants(row.name)]);
  if (!wanted.size) return [];
  const hits = [];
  for (const [id, entry] of entries) {
    const ids = accountIdentities(entry.record);
    let match = false;
    for (const w of wanted) if (ids.has(w)) { match = true; break; }
    if (!match) continue;
    if (wantPlatform) {
      const p = platformKey(entry.record.platform);
      const type = String(entry.record.type || '').toLowerCase();
      // A LinkedIn company page may be stored as "LinkedIn Page"; platformKey folds both to linkedin.
      if (p !== wantPlatform && !(wantPlatform === 'facebook' && type.includes('page') && p === 'facebook')) continue;
    }
    hits.push({ id, entry });
  }
  return hits;
}

/**
 * Plan or apply a bulk mapping. Dry-run unless options.apply === true.
 * Additive and idempotent: rows only attach accounts to campaigns; nothing is removed.
 */
function importAccountCampaignMapping(store, input, options = {}) {
  const text = typeof input === 'string' ? input : (input && (input.csv || input.text)) || '';
  const apply = options.apply === true || (input && typeof input === 'object' && input.apply === true);
  const parsed = parseMappingCsv(text);
  if (parsed.error) return { success: false, error: parsed.error };
  const all = collectAllAccounts(store);
  const results = [];
  const unknownAccounts = [];
  const unknownCampaigns = [];
  const ambiguous = [];
  let toAssign = 0;
  let alreadyAssigned = 0;
  const planned = new Set();
  const touchedCampaigns = new Set();

  for (const row of parsed.rows) {
    const campaignRef = row.campaignId || row.group;
    const resolved = resolveCampaignRef(store, campaignRef);
    const hits = matchAccounts(all, row);
    const base = { line: row.line, account: row.handle || row.name || row.accountId, platform: row.platform, campaign: campaignRef };
    if (!resolved.campaign) {
      unknownCampaigns.push({ ...base, reason: resolved.reason, matches: resolved.matches });
      results.push({ ...base, status: 'unknown_campaign' });
      continue;
    }
    if (!hits.length) {
      unknownAccounts.push(base);
      results.push({ ...base, status: 'unknown_account', campaignId: resolved.campaign.id });
      continue;
    }
    const campaignId = String(resolved.campaign.id);
    for (const hit of hits) {
      const key = hit.id + '::' + campaignId;
      const has = hit.entry.campaigns.has(campaignId) || planned.has(key);
      if (has) {
        alreadyAssigned += 1;
        results.push({ ...base, status: 'already_assigned', accountId: hit.id, campaignId });
        continue;
      }
      planned.add(key);
      toAssign += 1;
      results.push({ ...base, status: apply ? 'assigned' : 'would_assign', accountId: hit.id, campaignId });
      if (apply) {
        const listKey = 'linkedAccounts_' + campaignId;
        const list = readJson(store, listKey, []);
        const arr = Array.isArray(list) ? list : [];
        if (!arr.some((a) => a && String(a.id) === hit.id)) {
          const copy = cloneForCampaign(hit.entry.record, campaignId);
          copy.assignedFromCampaign = hit.entry.copies[0] ? hit.entry.copies[0].campaignId : null;
          copy.assignedBy = 'mapping_import';
          arr.push(copy);
          writeJson(store, listKey, arr);
          hit.entry.campaigns.add(campaignId);
          touchedCampaigns.add(campaignId);
        }
      }
    }
    if (hits.length > 1) ambiguous.push({ ...base, accountIds: hits.map((h) => h.id), note: 'Matched more than one linked account record; all matching records were included.' });
  }
  const matrix = apply && touchedCampaigns.size ? syncMatrixQuietly(store, [...touchedCampaigns]) : null;
  return {
    success: true,
    dryRun: !apply,
    rows: parsed.rows.length,
    toAssign,
    assigned: apply ? toAssign : 0,
    alreadyAssigned,
    unknownAccounts,
    unknownCampaigns,
    ambiguous,
    results,
    matrix,
  };
}

// ---------------------------------------------------------------- health banner

function storedTokenMeta(acc) {
  // OAuth saves expiry inside the stored token blob (encryptedTokens). Read metadata only; never return token values.
  try {
    const t = require('./intelligenceProfile').parseTokens(acc);
    return t && typeof t === 'object' ? t : null;
  } catch (e) {
    return null;
  }
}

function tokenExpiryMs(acc) {
  const candidates = [acc.expiresAt, acc.tokenExpiresAt, acc.tokenExpiry];
  if (acc.oauthTokens && typeof acc.oauthTokens === 'object') candidates.push(acc.oauthTokens.expiresAt);
  const meta = storedTokenMeta(acc);
  if (meta) {
    candidates.push(meta.expiresAt, meta.expires_at, meta.tokenExpiresAt, meta.data_access_expires_at);
    const obtained = meta.obtainedAt || meta.obtained_at || meta.issuedAt;
    if (!meta.expiresAt && meta.expires_in && obtained) {
      const base = typeof obtained === 'number' ? (obtained < 1e12 ? obtained * 1000 : obtained) : Date.parse(obtained);
      if (Number.isFinite(base)) candidates.push(base + Number(meta.expires_in) * 1000);
    }
  }
  for (const c of candidates) {
    if (c == null || c === '' || c === 0 || c === '0') continue; // Meta uses 0 for tokens that do not expire.
    const numeric = typeof c === 'string' && /^[0-9]+$/.test(c.trim()) ? Number(c) : c;
    const ms = typeof numeric === 'number' ? (numeric < 1e12 ? numeric * 1000 : numeric) : Date.parse(c);
    if (Number.isFinite(ms)) return ms;
  }
  return NaN;
}

function accountTokenState(acc, now, allAccounts) {
  const status = String(acc.status || '').toLowerCase();
  const profile = acc.profile && typeof acc.profile === 'object' ? acc.profile : {};
  if (profile.needsRelink) return { state: 'expired', reason: profile.authStatus || 'Re-link required' };
  if (status === 'expired' || status === 'invalid' || status === 'revoked' || acc.oauthError || acc.tokenInvalid) {
    return { state: 'expired', reason: acc.oauthError ? String(acc.oauthError).slice(0, 120) : 'Token ' + (status || 'invalid') };
  }
  const exp = tokenExpiryMs(acc);
  if (Number.isFinite(exp) && exp <= now) {
    const m = storedTokenMeta(acc);
    // An expired access token with a refresh token is renewed automatically on publish.
    if (!(m && m.refresh_token)) return { state: 'expired', reason: 'Token expired ' + new Date(exp).toISOString().slice(0, 10) };
  }
  let hasToken = Boolean(acc.encryptedTokens || acc.accessToken || acc.pageAccessToken || acc.oauthTokens || acc.hasApiToken);
  if (!hasToken && Array.isArray(allAccounts) && (acc.parentAccountId || acc.connectionId)) {
    // Child Pages/channels publish with the parent login's token (same rule as metaTokenResolver).
    const parent = allAccounts.find((p) => p && String(p.id) !== String(acc.id) && (
      (acc.parentAccountId && String(p.id) === String(acc.parentAccountId))
      || (acc.connectionId && p.connectionId === acc.connectionId && (p.encryptedTokens || p.accessToken || p.encryptedPassword))
    ));
    if (parent) {
      const ps = accountTokenState({ ...parent, parentAccountId: null, connectionId: null }, now);
      if (ps.state === 'expired') return { state: 'expired', reason: 'Parent login: ' + (ps.reason || 'token expired') };
      if (ps.state !== 'no_credentials') hasToken = true;
      if (hasToken && ps.state === 'expiring') return ps;
    }
  }
  const hasLogin = Boolean(acc.encryptedPassword || acc.hasSavedLogin || acc.authMethod === 'browser' || acc.browserSession);
  const statusNotReady = ['configured', 'action_required', 'pending_review', 'needs_auth', 'disconnected'].includes(status);
  if (!hasToken && !hasLogin) {
    return { state: 'no_credentials', reason: statusNotReady ? 'Not connected yet (status: ' + status + ')' : 'No token or saved login' };
  }
  if (Number.isFinite(exp) && exp <= now + 3 * 24 * 60 * 60 * 1000) {
    const meta = storedTokenMeta(acc);
    const refreshable = Boolean(meta && meta.refresh_token);
    if (!refreshable) return { state: 'expiring', reason: 'Token expires ' + new Date(exp).toISOString().slice(0, 10) };
  }
  return { state: 'ok' };
}

/**
 * Honest Account Hub health for one campaign.
 * level: empty | attention | partial | healthy
 */
function computeAccountHubHealth(store, campaignId, options = {}) {
  const id = campaignId || store.getItem('activeCampaignId') || 'default';
  const now = Number(options.now) || Date.now();
  const accounts = listCampaignAccounts(store, id);
  const counts = countCampaignAccounts(store, id);
  if (!accounts.length) {
    return {
      campaignId: id,
      level: 'empty',
      headline: 'No accounts linked to this campaign yet.',
      detail: 'Connect a platform below, or use Assign to campaigns on an account linked in another campaign.',
      cta: { label: 'Connect a platform', target: 'connect' },
      accounts: 0,
      platforms: 0,
      healthy: 0,
      needsRelink: [],
      missingCredentials: [],
      expiring: [],
      duplicates: 0,
    };
  }
  const needsRelink = [];
  const missingCredentials = [];
  const expiring = [];
  const platforms = new Set();
  const healthyPlatforms = new Set();
  for (const acc of accounts) {
    const platform = String(acc.platform || 'Unknown');
    platforms.add(platformKey(platform) || platform);
    const st = accountTokenState(acc, now, accounts);
    const item = { accountId: String(acc.id), platform, account: accountLabel(acc), reason: st.reason || null };
    if (st.state === 'expired') needsRelink.push(item);
    else if (st.state === 'no_credentials') missingCredentials.push(item);
    else {
      healthyPlatforms.add(platformKey(platform) || platform);
      if (st.state === 'expiring') expiring.push(item);
    }
  }
  const healthy = accounts.length - needsRelink.length - missingCredentials.length;
  let level = 'healthy';
  let headline = 'All ' + accounts.length + ' linked account' + (accounts.length === 1 ? '' : 's') + ' in this campaign look connected.';
  if (needsRelink.length || missingCredentials.length) {
    level = healthy > 0 ? 'partial' : 'attention';
    const parts = [];
    if (needsRelink.length) parts.push(needsRelink.length + ' need' + (needsRelink.length === 1 ? 's' : '') + ' re-link');
    if (missingCredentials.length) parts.push(missingCredentials.length + ' ha' + (missingCredentials.length === 1 ? 's' : 've') + ' no token or saved login');
    headline = healthy + ' of ' + accounts.length + ' linked accounts ready — ' + parts.join(', ') + '.';
  } else if (expiring.length) {
    level = 'partial';
    headline = accounts.length + ' linked accounts connected; ' + expiring.length + ' token' + (expiring.length === 1 ? '' : 's') + ' expire within 3 days.';
  }
  const campaign = getCampaigns(store).find((c) => String(c.id) === String(id)) || {};
  const configured = [campaign.platforms, campaign.targetPlatforms, campaign.selectedPlatforms]
    .find((v) => Array.isArray(v) && v.length && v.every((p) => typeof p === 'string'));
  let supported = [];
  try { supported = require('./platformCatalog').ALL_PLATFORMS || []; } catch (e) { /* report connected platforms only */ }
  const missingPlatforms = configured ? [...new Set(configured)].filter((p) => !healthyPlatforms.has(platformKey(p))) : [];
  const totalSupported = new Set(supported.map(platformKey)).size;
  let coverage;
  if (configured) {
    const total = new Set(configured.map(platformKey)).size;
    coverage = 'Covers ' + (total - new Set(missingPlatforms.map(platformKey)).size) + ' of ' + total + ' platforms selected for this campaign.';
    if (missingPlatforms.length) {
      coverage += ' Not ready: ' + missingPlatforms.join(', ') + '.';
      if (level === 'healthy') level = 'partial';
    }
  } else {
    coverage = (totalSupported > healthyPlatforms.size ? 'Partial platform coverage: ' : '') + healthyPlatforms.size + ' platform'
      + (healthyPlatforms.size === 1 ? '' : 's') + ' ready in this campaign'
      + (totalSupported > healthyPlatforms.size ? ' out of ' + totalSupported + ' supported.' : '.');
  }
  return {
    campaignId: id,
    level,
    headline,
    coverage,
    missingPlatforms,
    detail: (level === 'healthy' ? 'Checked from stored token status and expiry for this campaign.' : 'Review the accounts listed below before publishing.') + ' ' + coverage,
    cta: needsRelink.length ? { label: 'Re-link', target: 'relink' } : (missingCredentials.length ? { label: 'Connect a platform', target: 'connect' } : null),
    accounts: accounts.length,
    platforms: platforms.size,
    healthyPlatforms: healthyPlatforms.size,
    healthy,
    needsRelink,
    missingCredentials,
    expiring,
    duplicates: counts.duplicates,
  };
}

// ---------------------------------------------------------------- Account Matrix sync

function matrixPlatform(acc) {
  const p = platformKey(acc.platform);
  if (!p) return '';
  try {
    const profiles = require('../../../packages/core/src/commando/platformProfiles');
    const resolved = profiles.resolvePlatformId(acc.platform) || profiles.resolvePlatformId(p === 'googlebusiness' ? 'google_business' : p);
    if (resolved) return resolved;
  } catch (e) { /* use normalized platform */ }
  return p === 'googlebusiness' ? 'google_business' : p;
}

function syncMatrixQuietly(store, campaignIds) {
  try {
    return syncLinkedAccountsToMatrix(store, { campaignIds, apply: true, quiet: true });
  } catch (e) {
    return { success: false, error: e.message };
  }
}

function storeScopeIds(store) {
  const organizationId = String(store.organizationId || readJson(store, 'saasOrgId', '') || 'default-org').replace(/^"|"$/g, '') || 'default-org';
  const projectId = String(store.projectId || readJson(store, 'saasProjectId', '') || 'default-project').replace(/^"|"$/g, '') || 'default-project';
  return { organizationId, projectId };
}

/**
 * Feed linked accounts into the Multi-Account Operations Account Matrix so Brand Groups can pick members.
 * Idempotent: rows are keyed by linkedAccountId. Dry-run unless options.apply.
 */
function syncLinkedAccountsToMatrix(store, options = {}) {
  const opsStore = require('../../../packages/core/src/commando/operations/opsStore');
  const cs = require('../../../packages/core/src/commando/commandoStore');
  const apply = options.apply === true;
  const derived = storeScopeIds(store);
  // Matrix reads must use the authenticated request's tenant scope.
  const organizationId = options.scope && (options.scope.organizationId || options.scope.orgId)
    ? String(options.scope.organizationId || options.scope.orgId) : derived.organizationId;
  const projectId = options.scope && options.scope.projectId ? String(options.scope.projectId) : derived.projectId;
  const campaigns = getCampaigns(store).map((c) => String(c.id));
  let ids = Array.isArray(options.campaignIds) && options.campaignIds.length ? options.campaignIds.map(String) : campaigns;
  if (!ids.length) ids = [String(store.getItem('activeCampaignId') || 'default')];
  const now = Date.now();
  const report = { success: true, dryRun: !apply, campaigns: [] };
  for (const campaignId of ids) {
    const scope = { organizationId, projectId, campaignId };
    const row = { campaignId, added: 0, updated: 0, unchanged: 0, markedUnlinked: 0, skippedPlatform: 0, linked: 0 };
    let state;
    try { state = opsStore.load(scope); } catch (e) { row.error = e.message; report.campaigns.push(row); continue; }
    if (apply) {
      try { opsStore.assertWritable(scope, state, { store }); } catch (e) {
        row.frozen = true;
        report.campaigns.push(row);
        continue;
      }
    }
    const linked = listCampaignAccounts(store, campaignId);
    row.linked = linked.length;
    const seen = new Set();
    let dirty = false;
    for (const acc of linked) {
      const linkedId = String(acc.id);
      seen.add(linkedId);
      const platform = matrixPlatform(acc);
      const tokenState = accountTokenState(acc, now);
      const connected = tokenState.state === 'ok' || tokenState.state === 'expiring';
      const name = accountLabel(acc).slice(0, 120) || linkedId;
      const handle = String(acc.handle || acc.username || '').slice(0, 120);
      let existing = state.accounts.find((a) => a && String(a.linkedAccountId || '') === linkedId);
      let adoptedNow = false;
      if (!existing && platform && handle && !/handle not listed/i.test(handle)) {
        // Reuse a manually created matrix row for the same platform and handle.
        const manual = state.accounts.filter((a) => a && !a.linkedAccountId && a.platform === platform
          && String(a.handle || '').trim().toLowerCase() === handle.trim().toLowerCase());
        if (manual.length === 1) {
          existing = manual[0];
          existing.linkedAccountId = linkedId;
          dirty = true;
          adoptedNow = true;
        }
      }
      if (!existing) {
        if (!platform) { row.skippedPlatform += 1; continue; }
        const rec = {
          id: cs.newId('opsacct'),
          linkedAccountId: linkedId,
          source: 'linked_account',
          name,
          handle,
          platform,
          group: '',
          market: 'US',
          language: 'English',
          timeZone: 'UTC',
          connectorType: 'local',
          officialConnected: connected,
          status: connected ? 'ready' : 'needs_auth',
          dailyCap: 10,
          hourlyCap: 4,
          brandGroupId: null,
          notes: 'Synced from Account Hub',
          createdAt: cs.nowIso(),
        };
        state.accounts.push(rec);
        if (apply) opsStore.indexPut([rec.id], scope);
        row.added += 1;
        dirty = true;
        continue;
      }
      const nextStatus = existing.status === 'paused' && !existing.unlinkedFromCampaign ? 'paused' : (connected ? 'ready' : 'needs_auth');
      if (existing.source !== 'linked_account') {
        // Preserve user-entered details on manually created matrix rows.
        if (adoptedNow || existing.officialConnected !== connected || (existing.status !== 'paused' && existing.status !== nextStatus)) {
          existing.officialConnected = connected;
          if (existing.status !== 'paused') existing.status = nextStatus;
          row.updated += 1;
          dirty = true;
        } else row.unchanged += 1;
        continue;
      }
      const fixPlatform = Boolean(platform && existing.platform !== platform);
      if (existing.name !== name || existing.handle !== handle || existing.officialConnected !== connected || existing.status !== nextStatus || existing.unlinkedFromCampaign || fixPlatform) {
        if (fixPlatform) existing.platform = platform;
        existing.name = name;
        existing.handle = handle;
        existing.officialConnected = connected;
        existing.status = nextStatus;
        delete existing.unlinkedFromCampaign;
        row.updated += 1;
        dirty = true;
      } else row.unchanged += 1;
    }
    for (const a of state.accounts) {
      if (a && a.source === 'linked_account' && a.linkedAccountId && !seen.has(String(a.linkedAccountId)) && !a.unlinkedFromCampaign) {
        a.unlinkedFromCampaign = true;
        a.status = 'paused';
        row.markedUnlinked += 1;
        dirty = true;
      }
    }
    if (apply && dirty) opsStore.save(state);
    report.campaigns.push(row);
  }
  report.totals = report.campaigns.reduce((t, r) => {
    for (const k of ['added', 'updated', 'unchanged', 'markedUnlinked', 'skippedPlatform', 'linked']) t[k] = (t[k] || 0) + (r[k] || 0);
    return t;
  }, {});
  return report;
}

module.exports = {
  countCampaignAccounts,
  listCampaignAccounts,
  getAccountCampaignAssignments,
  setAccountCampaigns,
  assignAccountToCampaign,
  parseMappingCsv,
  importAccountCampaignMapping,
  computeAccountHubHealth,
  accountTokenState,
  syncLinkedAccountsToMatrix,
  resolveCampaignRef,
  collectAllAccounts,
  platformKey,
  identityVariants,
};
