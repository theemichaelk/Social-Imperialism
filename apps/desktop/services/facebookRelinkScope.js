'use strict';

/**
 * Campaign-scoped Facebook re-link.
 *
 * A re-link started from a campaign that already has Facebook/Instagram records must
 * refresh tokens on those existing records only. Other Pages the Facebook user manages
 * are returned as an opt-in selection and are never auto-imported into the campaign.
 */

function platformText(acc) {
  return String((acc && acc.platform) || '').toLowerCase();
}

function isFacebookFamily(acc) {
  const p = platformText(acc);
  return p.includes('facebook') || p === 'meta';
}

function isInstagramFamily(acc) {
  return platformText(acc) === 'instagram';
}

function isMetaFamily(acc) {
  return isFacebookFamily(acc) || isInstagramFamily(acc);
}

function isMetaConnectPlatform(platform) {
  const p = String(platform || '').toLowerCase();
  return p.includes('facebook') || p === 'instagram' || p === 'meta';
}

function normalizeHandle(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s*\((page|profile|group)\)\s*$/i, '')
    .replace(/^@+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function idSet(acc) {
  const ids = new Set();
  if (!acc) return ids;
  for (const key of ['id', 'pageId', 'linkedFacebookPageId', 'igUserId', 'facebookPageId']) {
    const v = acc[key];
    if (v !== undefined && v !== null && String(v).trim() && !String(v).startsWith('acc_')) {
      ids.add(String(v).trim());
    }
  }
  return ids;
}

function sameMetaAccount(existing, discovered) {
  if (!existing || !discovered) return false;
  const a = idSet(existing);
  const b = idSet(discovered);
  for (const id of a) if (b.has(id)) return true;

  const sameFamily = (isFacebookFamily(existing) && isFacebookFamily(discovered))
    || (isInstagramFamily(existing) && isInstagramFamily(discovered));
  if (!sameFamily) return false;
  const ha = normalizeHandle(existing.handle || existing.displayName || existing.name);
  const hb = normalizeHandle(discovered.handle || discovered.displayName || discovered.name);
  if (!ha || !hb || ha !== hb) return false;
  const ta = String(existing.type || '').toLowerCase();
  const tb = String(discovered.type || '').toLowerCase();
  if (ta && tb && ta !== tb && !(ta.includes('page') && tb.includes('page'))) return false;
  return true;
}

function campaignMetaAccounts(accounts, platform) {
  const list = Array.isArray(accounts) ? accounts : [];
  const p = String(platform || '').toLowerCase();
  if (p === 'instagram') return list.filter(isInstagramFamily);
  // Facebook connect discovers Pages, the profile, groups and linked Instagram accounts.
  return list.filter(isMetaFamily);
}

/**
 * @returns {{ relink: boolean, matched: object[], fresh: object[], missing: object[] }}
 */
function planCampaignRelink(existingAccounts, discovered, platform) {
  const existing = campaignMetaAccounts(existingAccounts, platform);
  const found = Array.isArray(discovered) ? discovered : [];
  if (!existing.length) {
    return { relink: false, matched: found, fresh: [], missing: [] };
  }
  const matched = [];
  const fresh = [];
  for (const d of found) {
    if (existing.some((e) => sameMetaAccount(e, d))) matched.push(d);
    else fresh.push(d);
  }
  const missing = existing.filter((e) => !found.some((d) => sameMetaAccount(e, d)));
  return { relink: true, matched, fresh, missing };
}

function familyKey(acc) {
  return isInstagramFamily(acc) ? 'ig' : 'fb';
}

function handleKey(acc) {
  const h = normalizeHandle(acc && (acc.handle || acc.displayName || acc.name));
  if (!h) return '';
  const type = String((acc && acc.type) || '').toLowerCase();
  const kind = type.includes('page') ? 'page' : (type.includes('group') ? 'group' : (type.includes('profile') ? 'profile' : type));
  return 'h:' + familyKey(acc) + ':' + h + ':' + kind;
}

function duplicateKeys(acc) {
  const keys = [];
  for (const id of [...idSet(acc)].sort()) keys.push('id:' + id + ':' + familyKey(acc));
  const hk = handleKey(acc);
  if (hk) keys.push(hk);
  return keys;
}

/** Collapse duplicate Meta records for the same Page/profile inside one campaign. Keeps the earliest record id and the newest token fields. */
function collapseMetaDuplicates(accounts) {
  const list = Array.isArray(accounts) ? accounts : [];
  const out = [];
  const indexByKey = new Map();
  let removed = 0;
  for (const acc of list) {
    if (!isMetaFamily(acc)) {
      out.push(acc);
      continue;
    }
    const keys = duplicateKeys(acc);
    const hit = keys.find((k) => indexByKey.has(k));
    if (!hit) {
      const idxNew = out.length;
      for (const k of keys) indexByKey.set(k, idxNew);
      out.push(acc);
      continue;
    }
    const idx = indexByKey.get(hit);
    const kept = out[idx];
    const newer = String(acc.relinkedAt || acc.linkedAt || '') >= String(kept.relinkedAt || kept.linkedAt || '') ? acc : kept;
    out[idx] = {
      ...kept,
      ...newer,
      id: kept.id,
      linkedAt: kept.linkedAt || newer.linkedAt,
      settings: kept.settings || newer.settings,
    };
    for (const k of duplicateKeys(out[idx])) indexByKey.set(k, idx);
    removed += 1;
  }
  return { accounts: out, removed };
}

function publicAccount(acc) {
  if (!acc || typeof acc !== 'object') return acc;
  const { encryptedTokens, accessToken, refreshToken, encryptedPassword, oauthTokens, pageAccessToken, userAccessToken, ...pub } = acc;
  return pub;
}

module.exports = {
  isMetaConnectPlatform,
  isMetaFamily,
  sameMetaAccount,
  planCampaignRelink,
  collapseMetaDuplicates,
  publicAccount,
  normalizeHandle,
};
