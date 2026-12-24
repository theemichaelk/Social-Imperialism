'use strict';

/**
 * Commando canonical 23-platform registry: aliases, tone profiles, char limits,
 * pacing envelopes (jitter + hourly caps) and 3-tier transport priority.
 *
 * Tiers: 1 = official OAuth API, 2 = bot / business connector, 3 = signed-in browser-assisted.
 * White-label: client-facing labels only.
 */

const PLATFORMS = Object.freeze([
  { id: 'facebook_business_page', label: 'Facebook Business Page', aliases: ['facebook business page', 'facebook business', 'fb business'], primaryTier: 1, fallbackTier: 3, transport: 'meta', oauthPlatform: 'meta', tone: 'Warm, brand-consistent, conversation-sparking (1-3 sentences)', maxChars: 500, jitterSec: [60, 180], maxPerHour: 8, draftOnly: false },
  { id: 'facebook_pages', label: 'Facebook Pages', aliases: ['facebook', 'fb', 'facebook page', 'facebook pages', 'facebook fanpage', 'facebook group'], primaryTier: 1, fallbackTier: 3, transport: 'meta', oauthPlatform: 'meta', tone: 'Community-friendly, helpful, playful hook (1-3 sentences)', maxChars: 500, jitterSec: [60, 180], maxPerHour: 8, draftOnly: false },
  { id: 'facebook_personal', label: 'Facebook (Personal Profile)', aliases: ['facebook personal', 'facebook profile', 'facebook personal profile'], primaryTier: 3, fallbackTier: null, transport: 'browser', oauthPlatform: 'meta', tone: 'Warm, human, playful (supports puzzle-post tease mode)', maxChars: 400, jitterSec: [900, 2400], maxPerHour: 4, draftOnly: true },
  { id: 'instagram', label: 'Instagram', aliases: ['ig', 'insta'], primaryTier: 1, fallbackTier: 3, transport: 'meta', oauthPlatform: 'meta', tone: 'Punchy, visual-reactive, concise (1-2 sentences)', maxChars: 300, jitterSec: [90, 240], maxPerHour: 6, draftOnly: false },
  { id: 'twitter', label: 'X (Twitter)', aliases: ['x', 'twitter / x', 'x (twitter)', 'tweet'], primaryTier: 1, fallbackTier: 3, transport: 'twitter', oauthPlatform: 'twitter', tone: 'Crisp, sharp, reactive to hook (<= 240 chars)', maxChars: 240, jitterSec: [45, 120], maxPerHour: 10, draftOnly: false },
  { id: 'youtube', label: 'YouTube Channel', aliases: ['yt', 'youtube channel'], primaryTier: 1, fallbackTier: 3, transport: 'youtube', oauthPlatform: 'google', tone: 'Specific timestamp/takeaway praise + question (2-3 sentences)', maxChars: 500, jitterSec: [90, 240], maxPerHour: 6, draftOnly: false },
  { id: 'tiktok', label: 'TikTok', aliases: ['tik tok'], primaryTier: 1, fallbackTier: 3, transport: 'tiktok', oauthPlatform: 'tiktok', tone: 'Short, witty, trend-aware (1 sentence, <= 140 chars)', maxChars: 140, jitterSec: [120, 300], maxPerHour: 5, draftOnly: false },
  { id: 'pinterest', label: 'Pinterest', aliases: ['pin'], primaryTier: 1, fallbackTier: 3, transport: 'pinterest', oauthPlatform: 'pinterest', tone: 'Inspiring, practical tip or compliment (1-2 sentences)', maxChars: 300, jitterSec: [120, 240], maxPerHour: 5, draftOnly: false },
  { id: 'snapchat', label: 'Snapchat', aliases: ['snap'], primaryTier: 3, fallbackTier: null, transport: 'snapchat', oauthPlatform: 'snapchat', tone: 'Ultra-brief, casual, upbeat (1 sentence)', maxChars: 120, jitterSec: [180, 360], maxPerHour: 4, draftOnly: true },
  { id: 'threads', label: 'Threads', aliases: [], primaryTier: 1, fallbackTier: 3, transport: 'threads', oauthPlatform: 'threads', tone: 'Conversational, witty, debate-friendly (1-2 sentences)', maxChars: 400, jitterSec: [60, 150], maxPerHour: 8, draftOnly: false },
  { id: 'twitch', label: 'Twitch', aliases: [], primaryTier: 1, fallbackTier: 3, transport: 'twitch', oauthPlatform: 'twitch', tone: 'Live-chat concise, hype/respectful, zero spam (<= 140 chars)', maxChars: 140, jitterSec: [60, 180], maxPerHour: 6, draftOnly: false },
  { id: 'bluesky', label: 'Bluesky', aliases: ['bsky'], primaryTier: 1, fallbackTier: 3, transport: 'bluesky', oauthPlatform: 'bluesky', tone: 'Direct, authentic, discussion-forward (<= 260 chars)', maxChars: 260, jitterSec: [45, 120], maxPerHour: 10, draftOnly: false },
  { id: 'linkedin', label: 'LinkedIn (Personal)', aliases: ['linkedin personal', 'li'], primaryTier: 1, fallbackTier: 3, transport: 'linkedin', oauthPlatform: 'linkedin', tone: 'Concrete insight + sharp question, zero bare links (2-4 sentences)', maxChars: 900, jitterSec: [120, 300], maxPerHour: 5, draftOnly: false },
  { id: 'linkedin_company', label: 'LinkedIn Company Page', aliases: ['linkedin company', 'linkedin page', 'linkedin company page'], primaryTier: 1, fallbackTier: 3, transport: 'linkedin', oauthPlatform: 'linkedin', tone: 'Authoritative brand perspective, peer-level insight (2-4 sentences)', maxChars: 900, jitterSec: [120, 300], maxPerHour: 5, draftOnly: false },
  { id: 'quora', label: 'Quora', aliases: [], primaryTier: 3, fallbackTier: null, transport: 'quora', oauthPlatform: null, tone: 'Structured mini-answer with real takeaway (3-5 sentences)', maxChars: 1200, jitterSec: [180, 420], maxPerHour: 4, draftOnly: true },
  { id: 'google_business', label: 'Google Business Profile', aliases: ['gbp', 'google business profile', 'google_business_profile', 'google my business'], primaryTier: 2, fallbackTier: 3, transport: 'google', oauthPlatform: 'google', tone: 'Polite, specific, local-trust professional reply (reviews & Q&A)', maxChars: 600, jitterSec: [120, 300], maxPerHour: 6, draftOnly: false },
  { id: 'reddit', label: 'Reddit', aliases: [], primaryTier: 1, fallbackTier: 3, transport: 'reddit', oauthPlatform: 'reddit', tone: 'Subreddit-native, substantive, zero promo fluff (2-5 sentences)', maxChars: 1500, jitterSec: [180, 420], maxPerHour: 4, draftOnly: false },
  { id: 'discord', label: 'Discord', aliases: [], primaryTier: 2, fallbackTier: 3, transport: 'discord', oauthPlatform: 'discord', tone: 'Channel-culture native, helpful, concise (1-3 sentences)', maxChars: 500, jitterSec: [60, 180], maxPerHour: 8, draftOnly: false },
  { id: 'tumblr', label: 'Tumblr', aliases: [], primaryTier: 1, fallbackTier: 3, transport: 'tumblr', oauthPlatform: 'tumblr', tone: 'Creative, community-warm, tag-aware (1-3 sentences)', maxChars: 500, jitterSec: [90, 240], maxPerHour: 6, draftOnly: false },
  { id: 'flickr', label: 'Flickr', aliases: [], primaryTier: 1, fallbackTier: 3, transport: 'flickr', oauthPlatform: 'flickr', tone: 'Visual-craft appreciation, genuine photography note (1-2 sentences)', maxChars: 400, jitterSec: [120, 240], maxPerHour: 5, draftOnly: false },
  { id: 'medium', label: 'Medium', aliases: [], primaryTier: 3, fallbackTier: null, transport: 'medium', oauthPlatform: 'medium', tone: 'Thoughtful response referencing a specific idea (2-4 sentences)', maxChars: 900, jitterSec: [180, 360], maxPerHour: 4, draftOnly: true },
  { id: 'whatsapp', label: 'WhatsApp', aliases: ['whatsapp cloud', 'wa'], primaryTier: 2, fallbackTier: 3, transport: 'whatsapp', oauthPlatform: null, tone: 'Natural, respectful group/channel reply (1-2 sentences)', maxChars: 400, jitterSec: [120, 300], maxPerHour: 5, draftOnly: false },
  { id: 'telegram', label: 'Telegram', aliases: ['tg'], primaryTier: 2, fallbackTier: 3, transport: 'telegram', oauthPlatform: null, tone: 'Crisp community/channel discussion comment (1-2 sentences)', maxChars: 400, jitterSec: [60, 180], maxPerHour: 8, draftOnly: false },
].map((p) => Object.freeze({ ...p, aliases: Object.freeze(p.aliases), jitterSec: Object.freeze(p.jitterSec), dailyCap: p.maxPerHour * 8 })));

const BY_ID = new Map(PLATFORMS.map((p) => [p.id, p]));
const ALIAS_MAP = new Map();
for (const p of PLATFORMS) {
  ALIAS_MAP.set(p.id, p.id);
  ALIAS_MAP.set(p.label.toLowerCase(), p.id);
  for (const a of p.aliases) ALIAS_MAP.set(a.toLowerCase(), p.id);
}

const PLATFORM_IDS = Object.freeze(PLATFORMS.map((p) => p.id));

/** Tier 2 connector platforms (bot / business connectors). */
const TIER2_CONNECTORS = Object.freeze(['discord', 'telegram', 'whatsapp', 'google_business']);

/** Acct Creator profile-kit platforms (12). */
const ACCT_CREATOR_PLATFORMS = Object.freeze(['twitter', 'linkedin', 'facebook_pages', 'instagram', 'youtube', 'tiktok', 'pinterest', 'reddit', 'threads', 'twitch', 'telegram', 'discord']);

function resolvePlatformId(input) {
  if (input == null) return null;
  const key = String(input).trim().toLowerCase();
  if (!key) return null;
  if (ALIAS_MAP.has(key)) return ALIAS_MAP.get(key);
  const underscored = key.replace(/[\s-]+/g, '_');
  if (BY_ID.has(underscored)) return underscored;
  return null;
}

function getPlatformProfile(input) {
  const id = resolvePlatformId(input);
  return id ? BY_ID.get(id) : null;
}

function listPlatformProfiles() {
  return PLATFORMS.map((p) => ({ ...p, aliases: [...p.aliases], jitterSec: [...p.jitterSec] }));
}

function normalizePlatformList(list) {
  const out = [];
  const unknown = [];
  const items = Array.isArray(list) ? list : (typeof list === 'string' ? list.split(',') : []);
  for (const item of items) {
    const id = resolvePlatformId(item);
    if (!id) { unknown.push(String(item).slice(0, 40)); continue; }
    if (!out.includes(id)) out.push(id);
  }
  return { platforms: out, unknown };
}

/** Tier order for fallback attempts: primary, then fallback if distinct. */
function transportTiers(input) {
  const p = getPlatformProfile(input);
  if (!p) return [];
  const tiers = [p.primaryTier];
  if (p.fallbackTier && p.fallbackTier !== p.primaryTier) tiers.push(p.fallbackTier);
  return tiers;
}

/** Human-like pacing delay (ms) inside the platform jitter envelope. */
function pacingDelayMs(input, random = Math.random) {
  const p = getPlatformProfile(input);
  if (!p) return 60000;
  const [lo, hi] = p.jitterSec;
  return Math.round((lo + random() * (hi - lo)) * 1000);
}

module.exports = {
  PLATFORMS,
  PLATFORM_IDS,
  TIER2_CONNECTORS,
  ACCT_CREATOR_PLATFORMS,
  resolvePlatformId,
  getPlatformProfile,
  listPlatformProfiles,
  normalizePlatformList,
  transportTiers,
  pacingDelayMs,
};
