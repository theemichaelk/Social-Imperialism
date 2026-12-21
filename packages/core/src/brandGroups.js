/**
 * Cross-Channel Brand Matching & Brand Groups Engine.
 * Normalizes social account display names/handles across platforms,
 * clusters matching accounts into Brand Groups without losing manual edits,
 * and strictly redacts tokens/secrets from Brand Group payloads.
 */
'use strict';

const GENERIC_SINGLE_TERMS = new Set([
  'news', 'official', 'media', 'tv', 'channel', 'page', 'pages', 'blog',
  'home', 'studio', 'studios', 'church', 'live', 'daily', 'video', 'videos',
  'shorts', 'social', 'post', 'posts', 'brand', 'company', 'group', 'team',
  'account', 'profile', 'user', 'admin', 'support', 'info', 'help', 'business',
  'network', 'digital', 'online', 'global', 'world', 'local', 'community',
  'hub', 'app', 'pro', 'plus', 'hq', 'inc', 'llc', 'ltd', 'corp', 'co',
]);

const STRIPPABLE_TRAILING_SUFFIXES = new Set([
  'official', 'tv', 'media', 'hq', 'inc', 'llc', 'ltd', 'corp', 'co',
  'channel', 'page', 'pages', 'profile', 'account', 'blog', 'group',
  'studio', 'studios', 'network', 'church', 'ministries', 'ministry',
]);

const PARENTHETICAL_PLATFORM_RE = /\s*\((?:@[^)]+|channel|page|pages|business|official|profile|blog|organization|company|youtube|facebook|instagram|linkedin|twitter|x|tiktok|tumblr|pinterest|reddit|threads|bluesky|snapchat|telegram|twitch|discord|quora|medium|flickr)[^)]*\)\s*/gi;

const PLATFORM_CANONICAL_MAP = {
  youtube: 'YouTube',
  'youtube channel': 'YouTube',
  facebook: 'Facebook',
  'facebook page': 'Facebook',
  'facebook pages': 'Facebook',
  'facebook business page': 'Facebook',
  instagram: 'Instagram',
  'instagram business': 'Instagram',
  linkedin: 'LinkedIn',
  'linkedin company page': 'LinkedIn',
  twitter: 'X',
  x: 'X',
  'twitter / x': 'X',
  'twitter/x': 'X',
  tiktok: 'TikTok',
  tumblr: 'Tumblr',
  pinterest: 'Pinterest',
  reddit: 'Reddit',
  threads: 'Threads',
  bluesky: 'Bluesky',
  snapchat: 'Snapchat',
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
  discord: 'Discord',
  twitch: 'Twitch',
  quora: 'Quora',
  medium: 'Medium',
  flickr: 'Flickr',
  'google business': 'Google Business',
  google_business: 'Google Business',
};

const SENSITIVE_FIELD_RE = /token|secret|password|apikey|api_key|credential|cookie|auth|bearer|privatekey|private_key/i;

function canonicalPlatform(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'Other';
  const low = s.toLowerCase();
  return PLATFORM_CANONICAL_MAP[low] || s;
}

function platformSlug(raw) {
  const p = canonicalPlatform(raw).toLowerCase();
  if (p === 'x' || p === 'twitter' || p === 'twitter / x') return 'x';
  if (p === 'google business') return 'google_business';
  return p.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'other';
}

function stripDiacritics(str) {
  return String(str || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
}

function cleanHandleValue(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  // Extract handle from URLs like https://www.youtube.com/@upperroomdfw or https://upperroomdfw.tumblr.com
  const tumblrMatch = s.match(/^https?:\/\/([a-z0-9-]+)\.tumblr\.com/i);
  if (tumblrMatch) return tumblrMatch[1].toLowerCase();
  const urlHandleMatch = s.match(/^https?:\/\/[^/]+\/(?:@|c\/|user\/|in\/|company\/)?([a-z0-9._-]+)/i);
  if (urlHandleMatch && !/^channel$/i.test(urlHandleMatch[1])) {
    s = urlHandleMatch[1];
  }
  // Extract parenthetical @handle if present: "Upper Room DFW (@upperroomdfw)"
  const parenAt = s.match(/\(@([a-z0-9._-]+)\)/i);
  if (parenAt) return parenAt[1].toLowerCase();
  s = s.replace(/^@+/, '').trim();
  // If it looks like a single handle token without spaces, return it
  if (/^[a-z0-9._-]+$/i.test(s)) return s.toLowerCase();
  return s.replace(PARENTHETICAL_PLATFORM_RE, ' ').trim();
}

function extractDisplayName(account) {
  if (!account || typeof account !== 'object') return '';
  const candidates = [
    account.brandName,
    account.displayName,
    account.channelName,
    account.pageName,
    account.blogTitle,
    account.name,
    account.title,
    account.profile?.name,
    account.profile?.title,
    account.profile?.displayName,
    account.handle,
    account.username,
  ];
  for (const c of candidates) {
    if (typeof c !== 'string') continue;
    const cleaned = c
      .replace(PARENTHETICAL_PLATFORM_RE, ' ')
      .replace(/^@+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned) return cleaned;
  }
  return String(account.id || 'Account');
}

function extractHandle(account) {
  if (!account || typeof account !== 'object') return '';
  const candidates = [
    account.customUrl,
    account.username,
    account.blogName,
    account.profile?.username,
    account.profile?.handle,
    account.handle,
    account.url,
  ];
  for (const c of candidates) {
    if (typeof c !== 'string' || !c.trim()) continue;
    const h = cleanHandleValue(c);
    if (h) return h;
  }
  return '';
}

function normalizeBrandName(raw) {
  let s = stripDiacritics(String(raw || ''))
    .replace(PARENTHETICAL_PLATFORM_RE, ' ')
    .replace(/^@+/, '')
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  if (!s) return '';

  let tokens = s.split(' ').filter(Boolean);
  // Strip leading "the" when meaningful tokens remain
  if (tokens.length > 1 && tokens[0] === 'the') {
    tokens = tokens.slice(1);
  }
  // Strip trailing generic suffixes only while at least 1 non-generic or >= 2 tokens remain
  while (tokens.length > 1 && STRIPPABLE_TRAILING_SUFFIXES.has(tokens[tokens.length - 1])) {
    const candidate = tokens.slice(0, -1);
    const joined = candidate.join('');
    if (joined.length < 3) break;
    if (candidate.length === 1 && GENERIC_SINGLE_TERMS.has(candidate[0])) break;
    tokens = candidate;
  }

  return tokens.join(' ').trim();
}

function toBrandSlug(raw) {
  const norm = normalizeBrandName(raw);
  if (norm) return norm.replace(/[^a-z0-9]+/g, '');
  return stripDiacritics(String(raw || ''))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function toRawCompact(raw) {
  return stripDiacritics(String(raw || ''))
    .replace(PARENTHETICAL_PLATFORM_RE, '')
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function tokenizeBrand(normalized) {
  if (!normalized) return [];
  return normalized
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

function isGenericBrand(normalized) {
  if (!normalized) return true;
  const tokens = tokenizeBrand(normalized);
  if (!tokens.length) return true;
  if (tokens.length === 1 && (GENERIC_SINGLE_TERMS.has(tokens[0]) || tokens[0].length < 3)) {
    return true;
  }
  return tokens.every((t) => GENERIC_SINGLE_TERMS.has(t));
}

function buildAccountSignature(account) {
  const displayName = extractDisplayName(account);
  const handle = extractHandle(account);
  const normalizedName = normalizeBrandName(displayName);
  const nameSlug = toBrandSlug(displayName);
  const rawNameSlug = toRawCompact(displayName);
  const handleNormalized = normalizeBrandName(handle.replace(/[._-]+/g, ' '));
  const handleSlug = toRawCompact(handle);
  const normalizedHandleSlug = toBrandSlug(handle.replace(/[._-]+/g, ' '));
  const tokens = tokenizeBrand(normalizedName);
  const meaningfulTokens = tokens.filter((t) => !GENERIC_SINGLE_TERMS.has(t));

  return {
    accountId: String(account.id || ''),
    platform: canonicalPlatform(account.platform),
    platformSlug: platformSlug(account.platform),
    displayName,
    handle,
    normalizedName,
    nameSlug,
    rawNameSlug,
    handleNormalized,
    handleSlug,
    normalizedHandleSlug,
    tokens,
    meaningfulTokens,
    isGeneric: isGenericBrand(normalizedName),
  };
}

/**
 * Compare two account signatures and return { matched, reason, confidence } or null.
 */
function matchAccountSignatures(sigA, sigB) {
  if (!sigA || !sigB) return null;

  // 1. Exact normalized brand name match (non-generic)
  if (sigA.normalizedName && sigB.normalizedName && sigA.normalizedName === sigB.normalizedName) {
    if (!sigA.isGeneric && !sigB.isGeneric) {
      return { matched: true, reason: 'exact_name', confidence: 1.0 };
    }
  }

  // 2. Compact slug match (e.g., "Upper Room DFW" vs "upperroomdfw")
  const slugsA = new Set([sigA.nameSlug, sigA.rawNameSlug].filter((s) => s && s.length >= 4 && !GENERIC_SINGLE_TERMS.has(s)));
  const slugsB = new Set([sigB.nameSlug, sigB.rawNameSlug].filter((s) => s && s.length >= 4 && !GENERIC_SINGLE_TERMS.has(s)));
  for (const s of slugsA) {
    if (slugsB.has(s)) {
      return { matched: true, reason: 'compact_slug', confidence: 0.95 };
    }
  }

  // 3. Handle-to-name or handle-to-handle match (e.g., "@upperroomdfw" vs "The Upper Room DFW")
  const handleSlugsA = new Set([sigA.handleSlug, sigA.normalizedHandleSlug].filter((s) => s && s.length >= 4 && !GENERIC_SINGLE_TERMS.has(s)));
  const handleSlugsB = new Set([sigB.handleSlug, sigB.normalizedHandleSlug].filter((s) => s && s.length >= 4 && !GENERIC_SINGLE_TERMS.has(s)));
  for (const h of handleSlugsA) {
    if (slugsB.has(h) || handleSlugsB.has(h)) {
      return { matched: true, reason: 'handle_to_name', confidence: 0.92 };
    }
  }
  for (const h of handleSlugsB) {
    if (slugsA.has(h)) {
      return { matched: true, reason: 'handle_to_name', confidence: 0.92 };
    }
  }

  // 4. Token containment / Jaccard similarity for multi-word brands
  if (!sigA.isGeneric && !sigB.isGeneric && sigA.meaningfulTokens.length >= 2 && sigB.meaningfulTokens.length >= 2) {
    const setA = new Set(sigA.meaningfulTokens);
    const setB = new Set(sigB.meaningfulTokens);
    let intersection = 0;
    for (const t of setA) {
      if (setB.has(t)) intersection++;
    }
    if (intersection >= 2) {
      const union = new Set([...setA, ...setB]).size;
      const jaccard = union > 0 ? intersection / union : 0;
      const minSize = Math.min(setA.size, setB.size);
      const containment = minSize > 0 ? intersection / minSize : 0;
      if (containment === 1.0 && minSize >= 2 && jaccard >= 0.5) {
        return { matched: true, reason: 'token_containment', confidence: Number((0.8 + 0.1 * jaccard).toFixed(2)) };
      }
      if (jaccard >= 0.65) {
        return { matched: true, reason: 'token_similarity', confidence: Number((0.75 + 0.15 * jaccard).toFixed(2)) };
      }
    }
  }

  // 5. Compact slug containment for handle vs multi-word brand (e.g., "@upperroomdfwchurch" vs "Upper Room DFW")
  const longA = sigA.nameSlug.length >= 7 ? sigA.nameSlug : '';
  const longB = sigB.nameSlug.length >= 7 ? sigB.nameSlug : '';
  if (longA && longB && !sigA.isGeneric && !sigB.isGeneric) {
    if (longA.includes(longB) || longB.includes(longA)) {
      const ratio = Math.min(longA.length, longB.length) / Math.max(longA.length, longB.length);
      if (ratio >= 0.68) {
        return { matched: true, reason: 'slug_containment', confidence: Number((0.78 + 0.12 * ratio).toFixed(2)) };
      }
    }
  }

  return null;
}

/**
 * Strip any sensitive tokens/secrets so Brand Group payloads are 100% safe for UI/API.
 */
function sanitizeChannelForBrandGroup(account, matchInfo = null) {
  const sig = buildAccountSignature(account);
  const safe = {
    accountId: String(account.id || ''),
    platform: sig.platform,
    platformSlug: sig.platformSlug,
    name: sig.displayName,
    handle: sig.handle ? (sig.handle.startsWith('@') ? sig.handle : '@' + sig.handle) : '',
    accountType: String(account.type || account.accountType || 'Account'),
    status: String(account.status || 'connected'),
    parentEmail: account.parentEmail || account.loginEmail || null,
    parentAccountId: account.parentAccountId || account.connectionId || null,
    discoveredAt: account.discoveredAt || account.linkedAt || null,
    matchReason: matchInfo?.reason || 'primary',
    matchConfidence: typeof matchInfo?.confidence === 'number' ? matchInfo.confidence : 1.0,
  };
  // Defensive belt-and-suspenders check
  for (const key of Object.keys(safe)) {
    if (SENSITIVE_FIELD_RE.test(key)) delete safe[key];
  }
  return safe;
}

function chooseGroupDisplayName(accounts) {
  // Prefer the cleanest, properly cased multi-word display name over a raw handle
  const names = accounts
    .map((a) => extractDisplayName(a))
    .filter((n) => n && n.trim().length > 0);
  if (!names.length) return 'Unnamed Brand';
  const scored = names.map((name) => {
    let score = 0;
    if (name.includes(' ')) score += 3;
    if (/[A-Z]/.test(name) && /[a-z]/.test(name)) score += 2;
    if (!/^@/.test(name)) score += 1;
    // Slight preference for concise canonical names (not overly long subtitles)
    score -= Math.abs(name.length - 18) * 0.05;
    return { name, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].name;
}

function makeStableBrandGroupId(slug) {
  const clean = String(slug || 'brand').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 32) || 'brand';
  return 'bg_auto_' + clean;
}

/**
 * Cluster an array of social accounts into Brand Groups via Union-Find.
 */
function buildBrandGroups(accounts = []) {
  const seenAccountIds = new Set();
  const valid = (Array.isArray(accounts) ? accounts : []).filter((a) => {
    if (!a || a.id == null) return false;
    const id = String(a.id).trim();
    if (!id || seenAccountIds.has(id)) return false;
    seenAccountIds.add(id);
    return true;
  });
  if (!valid.length) return [];

  const sigs = valid.map((a) => buildAccountSignature(a));
  const parent = valid.map((_, i) => i);
  const bestMatchByIdx = new Map();

  function find(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }

  function union(i, j) {
    const ri = find(i);
    const rj = find(j);
    if (ri !== rj) parent[rj] = ri;
  }

  for (let i = 0; i < sigs.length; i++) {
    for (let j = i + 1; j < sigs.length; j++) {
      const m = matchAccountSignatures(sigs[i], sigs[j]);
      if (m && m.matched) {
        union(i, j);
        const prevI = bestMatchByIdx.get(i);
        if (!prevI || m.confidence > prevI.confidence) bestMatchByIdx.set(i, m);
        const prevJ = bestMatchByIdx.get(j);
        if (!prevJ || m.confidence > prevJ.confidence) bestMatchByIdx.set(j, m);
      }
    }
  }

  const clusters = new Map();
  for (let i = 0; i < valid.length; i++) {
    const root = find(i);
    if (!clusters.has(root)) clusters.set(root, []);
    clusters.get(root).push({ account: valid[i], sig: sigs[i], match: bestMatchByIdx.get(i) || null });
  }

  const now = new Date().toISOString();
  const usedIds = new Set();
  const groups = [];

  for (const entries of clusters.values()) {
    const clusterAccounts = entries.map((e) => e.account);
    const name = chooseGroupDisplayName(clusterAccounts);
    const slug = toBrandSlug(name) || toRawCompact(name) || ('brand' + groups.length);
    let id = makeStableBrandGroupId(slug);
    if (usedIds.has(id)) {
      id = id + '_' + (groups.length + 1);
    }
    usedIds.add(id);

    const channels = entries.map((e, idx) =>
      sanitizeChannelForBrandGroup(
        e.account,
        idx === 0 && entries.length === 1 ? { reason: 'single_channel', confidence: 1.0 } : (e.match || { reason: 'cluster_member', confidence: 0.9 })
      )
    );
    const accountIds = [...new Set(channels.map((c) => c.accountId))];
    const platforms = [...new Set(channels.map((c) => c.platform))];

    groups.push({
      id,
      name,
      slug,
      accountIds,
      platforms,
      channels,
      autoMatched: true,
      manuallyEdited: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  // Sort multi-channel brands first, then alphabetically
  groups.sort((a, b) => {
    if (b.channels.length !== a.channels.length) return b.channels.length - a.channels.length;
    return a.name.localeCompare(b.name);
  });

  return groups;
}

/**
 * Merge newly auto-matched Brand Groups with existing saved groups without clobbering
 * manual groups or manually edited groups.
 */
function mergeBrandGroups(existingGroups = [], autoGroups = [], accounts = []) {
  const existing = Array.isArray(existingGroups) ? existingGroups : [];
  const auto = Array.isArray(autoGroups) ? autoGroups : [];
  const accountById = new Map();
  for (const acc of (Array.isArray(accounts) ? accounts : [])) {
    if (acc && acc.id != null) accountById.set(String(acc.id), acc);
  }

  const now = new Date().toISOString();
  const preservedManual = [];
  const manualClaimedSlugs = new Set();
  const existingAutoById = new Map();

  for (const g of existing) {
    if (!g || !g.id) continue;
    if (g.autoMatched === false || g.manuallyEdited === true) {
      const validIds = [...new Set((g.accountIds || []).map(String).filter((id) => accountById.has(id)))];
      const channels = validIds.map((id) =>
        sanitizeChannelForBrandGroup(accountById.get(id), { reason: 'manual', confidence: 1.0 })
      );
      preservedManual.push({
        ...g,
        slug: g.slug || toBrandSlug(g.name),
        accountIds: validIds,
        platforms: [...new Set(channels.map((c) => c.platform))],
        channels,
        updatedAt: g.updatedAt || now,
      });
      if (g.slug) manualClaimedSlugs.add(g.slug);
    } else {
      existingAutoById.set(g.id, g);
    }
  }

  const mergedAuto = [];
  for (const ag of auto) {
    if (manualClaimedSlugs.has(ag.slug)) continue;
    const prev = existingAutoById.get(ag.id);
    mergedAuto.push({
      ...ag,
      createdAt: prev?.createdAt || ag.createdAt || now,
      updatedAt: now,
    });
  }

  const combined = [...preservedManual, ...mergedAuto];
  combined.sort((a, b) => {
    if (b.channels.length !== a.channels.length) return b.channels.length - a.channels.length;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
  return combined;
}

function getBrandGroupsStorageKey(campaignId) {
  const cid = String(campaignId || 'default').trim() || 'default';
  return 'brandGroups_' + cid;
}

function loadBrandGroups(store, campaignId) {
  if (!store || typeof store.getItem !== 'function') return [];
  const cid = campaignId || store.getItem('activeCampaignId') || 'default';
  try {
    const raw = store.getItem(getBrandGroupsStorageKey(cid));
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveBrandGroups(store, campaignId, groups) {
  if (!store || typeof store.setItem !== 'function') return [];
  const cid = campaignId || store.getItem('activeCampaignId') || 'default';
  const clean = (Array.isArray(groups) ? groups : []).map((g) => ({
    ...g,
    channels: Array.isArray(g.channels)
      ? g.channels.map((ch) => {
          const out = { ...ch };
          for (const k of Object.keys(out)) {
            if (SENSITIVE_FIELD_RE.test(k)) delete out[k];
          }
          return out;
        })
      : [],
  }));
  store.setItem(getBrandGroupsStorageKey(cid), JSON.stringify(clean));
  return clean;
}

function createBrandGroupRecord({ name, accountIds = [], description = '', accounts = [] }) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new Error('Brand group name is required.');
  if (trimmed.length > 120) throw new Error('Brand group name must be 120 characters or fewer.');
  const accountById = new Map();
  for (const acc of (Array.isArray(accounts) ? accounts : [])) {
    if (acc && acc.id != null) accountById.set(String(acc.id), acc);
  }
  const uniqueIds = [...new Set((Array.isArray(accountIds) ? accountIds : []).map(String).filter(Boolean))];
  const channels = uniqueIds
    .filter((id) => accountById.has(id))
    .map((id) => sanitizeChannelForBrandGroup(accountById.get(id), { reason: 'manual', confidence: 1.0 }));
  const now = new Date().toISOString();
  return {
    id: 'bg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    name: trimmed,
    slug: toBrandSlug(trimmed) || ('brand_' + Date.now()),
    description: String(description || '').trim(),
    accountIds: uniqueIds,
    platforms: [...new Set(channels.map((c) => c.platform))],
    channels,
    autoMatched: false,
    manuallyEdited: true,
    createdAt: now,
    updatedAt: now,
  };
}

function updateBrandGroupRecord(existing, updates = {}, accounts = []) {
  if (!existing) throw new Error('Brand group not found.');
  const accountById = new Map();
  for (const acc of (Array.isArray(accounts) ? accounts : [])) {
    if (acc && acc.id != null) accountById.set(String(acc.id), acc);
  }
  const nextName = updates.name != null ? String(updates.name).trim() : existing.name;
  if (!nextName) throw new Error('Brand group name cannot be empty.');
  if (nextName.length > 120) throw new Error('Brand group name must be 120 characters or fewer.');
  const nextIds = Array.isArray(updates.accountIds)
    ? [...new Set(updates.accountIds.map(String).filter(Boolean))]
    : (existing.accountIds || []).map(String);
  const channels = nextIds
    .filter((id) => accountById.has(id))
    .map((id) => sanitizeChannelForBrandGroup(accountById.get(id), { reason: 'manual', confidence: 1.0 }));
  return {
    ...existing,
    name: nextName,
    slug: toBrandSlug(nextName) || existing.slug,
    description: updates.description != null ? String(updates.description).trim() : (existing.description || ''),
    accountIds: nextIds,
    platforms: [...new Set(channels.map((c) => c.platform))],
    channels,
    manuallyEdited: true,
    updatedAt: new Date().toISOString(),
  };
}

module.exports = {
  GENERIC_SINGLE_TERMS,
  STRIPPABLE_TRAILING_SUFFIXES,
  canonicalPlatform,
  platformSlug,
  extractDisplayName,
  extractHandle,
  normalizeBrandName,
  toBrandSlug,
  isGenericBrand,
  buildAccountSignature,
  matchAccountSignatures,
  sanitizeChannelForBrandGroup,
  buildBrandGroups,
  mergeBrandGroups,
  getBrandGroupsStorageKey,
  loadBrandGroups,
  saveBrandGroups,
  createBrandGroupRecord,
  updateBrandGroupRecord,
};
