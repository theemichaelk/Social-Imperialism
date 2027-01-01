'use strict';

/**
 * Canonical Social Platform Registry — single source of truth for the 23
 * social platforms / targets Social Imperialism automates.
 *
 * Consumed by:
 *  - apps/desktop/services/publisher.js            (dispatch routing)
 *  - apps/desktop/services/platformCatalog.js      (desktop platform catalog)
 *  - apps/desktop/services/contentAutomation.js    (RSS copy limits)
 *  - apps/desktop/services/brandBrainAutomation.js (brand brain variants)
 *  - packages/core/src/imperialSuiteEngine.js      (composer / bulk CSV networks)
 *  - apps/api routes (growth flow, planner, channel sets)
 *  - apps/web/src/lib/platforms.ts                 (parity-checked web mirror)
 *
 * Metadata only — never holds credentials or secret values.
 */

const AUTOMATION_SURFACES = Object.freeze([
  'schedule', 'sheets', 'rss', 'podcast', 'video', 'stories', 'brandGroups', 'routines', 'bulk', 'comments',
]);

function caps(overrides = {}) {
  const out = {};
  for (const k of AUTOMATION_SURFACES) out[k] = true;
  return Object.freeze({ ...out, ...overrides });
}

const PLATFORMS = [
  {
    id: 'facebook_business_page', label: 'Facebook Business Page', catalogName: 'Facebook Business Page',
    aliases: ['facebook business page', 'fb business page', 'facebook business', 'meta business suite', 'business page'],
    parentPlatform: 'facebook', authMethod: 'oauth2', dispatch: 'api', api: 'Meta Graph API (Page access token)',
    supportedFormats: ['text', 'image', 'video', 'reel', 'story', 'link', 'carousel'], maxChars: 63206,
    automationCapabilities: caps(),
  },
  {
    id: 'facebook_pages', label: 'Facebook Pages', catalogName: 'Facebook Pages',
    aliases: ['facebook pages', 'facebook page', 'fb pages', 'fb page', 'fanpage', 'facebook fanpage', 'fanpages'],
    parentPlatform: 'facebook', authMethod: 'oauth2', dispatch: 'api', api: 'Meta Graph API (Page access token)',
    supportedFormats: ['text', 'image', 'video', 'reel', 'story', 'link', 'carousel'], maxChars: 63206,
    automationCapabilities: caps(),
  },
  {
    id: 'facebook', label: 'Facebook', catalogName: 'Facebook',
    aliases: ['facebook', 'fb', 'facebook profile', 'facebook personal', 'facebook group', 'facebook stories', 'facebook story'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api_or_browser',
    api: 'Meta Graph API (Pages); personal profiles use signed-in browser publishing',
    supportedFormats: ['text', 'image', 'video', 'reel', 'story', 'link', 'carousel'], maxChars: 63206,
    automationCapabilities: caps(),
  },
  {
    id: 'instagram', label: 'Instagram', catalogName: 'Instagram',
    aliases: ['instagram', 'ig', 'instagram business', 'instagram reels', 'instagram stories'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'Instagram Content Publishing API (Meta Graph)',
    supportedFormats: ['image', 'video', 'reel', 'story', 'carousel'], maxChars: 2200,
    automationCapabilities: caps(), mediaRequired: true,
  },
  {
    id: 'x', label: 'X (Twitter)', catalogName: 'Twitter',
    aliases: ['x', 'twitter', 'twitter / x', 'twitter/x', 'x (twitter)', 'x(twitter)', 'x twitter'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'X API v2 (OAuth 2.0 PKCE or OAuth 1.0a user tokens)',
    supportedFormats: ['text', 'image', 'video', 'link'], maxChars: 280,
    automationCapabilities: caps(),
  },
  {
    id: 'youtube_channel', label: 'YouTube Channel', catalogName: 'YouTube Channel',
    aliases: ['youtube channel', 'youtube', 'yt', 'yt channel', 'youtube shorts', 'youtube_shorts'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'YouTube Data API v3 (videos.insert)',
    supportedFormats: ['video', 'short'], maxChars: 5000,
    automationCapabilities: caps({ stories: false }), mediaRequired: true,
  },
  {
    id: 'tiktok', label: 'TikTok', catalogName: 'TikTok',
    aliases: ['tiktok', 'tik tok', 'tiktok business'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'TikTok Content Posting API',
    supportedFormats: ['video', 'image', 'carousel'], maxChars: 2200,
    automationCapabilities: caps({ stories: false }), mediaRequired: true,
  },
  {
    id: 'pinterest', label: 'Pinterest', catalogName: 'Pinterest',
    aliases: ['pinterest', 'pin'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'Pinterest API v5 (pins)',
    supportedFormats: ['image', 'video', 'carousel', 'link'], maxChars: 500,
    automationCapabilities: caps({ stories: false }), mediaRequired: true,
  },
  {
    id: 'snapchat', label: 'Snapchat', catalogName: 'Snapchat',
    aliases: ['snapchat', 'snap', 'snapchat public profile'],
    parentPlatform: null, authMethod: 'browser_assisted', dispatch: 'handoff_queue',
    api: 'No public organic posting API for third-party servers; queued for browser-assisted / manual dispatch',
    supportedFormats: ['image', 'video', 'story', 'short'], maxChars: 250,
    automationCapabilities: caps({ comments: false }),
  },
  {
    id: 'threads', label: 'Threads', catalogName: 'Threads',
    aliases: ['threads', 'threads.net'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'Threads API (Meta)',
    supportedFormats: ['text', 'image', 'video', 'carousel'], maxChars: 500,
    automationCapabilities: caps({ stories: false }),
  },
  {
    id: 'twitch', label: 'Twitch', catalogName: 'Twitch',
    aliases: ['twitch', 'twitch channel'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'Twitch Helix API (chat announcements / chat messages)',
    supportedFormats: ['text', 'message', 'link'], maxChars: 500,
    automationCapabilities: caps({ stories: false, video: false }),
  },
  {
    id: 'bluesky', label: 'Bluesky', catalogName: 'Bluesky',
    aliases: ['bluesky', 'bsky', 'bsky.app', 'atproto'],
    parentPlatform: null, authMethod: 'app_password', dispatch: 'api', api: 'AT Protocol com.atproto.repo.createRecord',
    supportedFormats: ['text', 'image', 'video', 'link'], maxChars: 300,
    automationCapabilities: caps({ stories: false }),
  },
  {
    id: 'linkedin', label: 'LinkedIn', catalogName: 'LinkedIn',
    aliases: ['linkedin', 'linked in', 'linkedin profile', 'linkedin personal'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'LinkedIn Posts API (member URN)',
    supportedFormats: ['text', 'image', 'video', 'article', 'link', 'carousel'], maxChars: 3000,
    automationCapabilities: caps({ stories: false }),
  },
  {
    id: 'linkedin_company_page', label: 'LinkedIn Company Page', catalogName: 'LinkedIn Company Page',
    aliases: ['linkedin company page', 'linkedin company', 'linkedin page', 'linkedin organization', 'linkedin org'],
    parentPlatform: 'linkedin', authMethod: 'oauth2', dispatch: 'api', api: 'LinkedIn Posts API (urn:li:organization)',
    supportedFormats: ['text', 'image', 'video', 'article', 'link', 'carousel'], maxChars: 3000,
    automationCapabilities: caps({ stories: false }),
  },
  {
    id: 'quora', label: 'Quora', catalogName: 'Quora',
    aliases: ['quora', 'quora space', 'quora spaces'],
    parentPlatform: null, authMethod: 'browser_assisted', dispatch: 'browser_assisted',
    api: 'No public posting API; signed-in browser automation or queued handoff draft',
    supportedFormats: ['text', 'article', 'image'], maxChars: 10000,
    automationCapabilities: caps({ stories: false }),
  },
  {
    id: 'google_business', label: 'Google Business', catalogName: 'Google Business',
    aliases: ['google business', 'gbp', 'google business profile', 'google my business', 'gmb'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'Google Business Profile API (accounts.locations.localPosts)',
    supportedFormats: ['text', 'image', 'link'], maxChars: 1500,
    automationCapabilities: caps({ stories: false }),
  },
  {
    id: 'reddit', label: 'Reddit', catalogName: 'Reddit',
    aliases: ['reddit', 'subreddit'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'Reddit OAuth API (/api/submit)',
    supportedFormats: ['text', 'image', 'video', 'link'], maxChars: 40000,
    automationCapabilities: caps({ stories: false }),
  },
  {
    id: 'discord', label: 'Discord', catalogName: 'Discord',
    aliases: ['discord', 'discord server', 'discord channel'],
    parentPlatform: null, authMethod: 'bot_token', dispatch: 'api', api: 'Discord API channel messages / incoming webhooks',
    supportedFormats: ['text', 'image', 'video', 'message', 'link'], maxChars: 2000,
    automationCapabilities: caps({ stories: false }),
  },
  {
    id: 'tumblr', label: 'Tumblr', catalogName: 'Tumblr',
    aliases: ['tumblr'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'Tumblr API v2 (/blog/{id}/posts)',
    supportedFormats: ['text', 'image', 'video', 'audio', 'link'], maxChars: 4096,
    automationCapabilities: caps({ stories: false }),
  },
  {
    id: 'flickr', label: 'Flickr', catalogName: 'Flickr',
    aliases: ['flickr'],
    parentPlatform: null, authMethod: 'oauth1a', dispatch: 'api', api: 'Flickr Upload API (OAuth 1.0a signed multipart)',
    supportedFormats: ['image', 'video'], maxChars: 2000,
    automationCapabilities: caps({ stories: false, comments: false }), mediaRequired: true,
  },
  {
    id: 'medium', label: 'Medium', catalogName: 'Medium',
    aliases: ['medium', 'medium publication'],
    parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', api: 'Medium API (/v1/users/{authorId}/posts)',
    supportedFormats: ['article', 'text'], maxChars: 100000,
    automationCapabilities: caps({ stories: false, comments: false }),
  },
  {
    id: 'whatsapp', label: 'WhatsApp', catalogName: 'WhatsApp',
    aliases: ['whatsapp', 'whatsapp business', 'whatsapp cloud api', 'wa'],
    parentPlatform: null, authMethod: 'cloud_api', dispatch: 'api', api: 'WhatsApp Cloud API (/{phoneNumberId}/messages)',
    supportedFormats: ['message', 'text', 'image', 'video', 'audio'], maxChars: 4096,
    automationCapabilities: caps({ stories: false, comments: false }),
  },
  {
    id: 'telegram', label: 'Telegram', catalogName: 'Telegram',
    aliases: ['telegram', 'telegram channel', 'telegram bot', 'tg'],
    parentPlatform: null, authMethod: 'bot_token', dispatch: 'api', api: 'Telegram Bot API (sendMessage / sendPhoto / sendVideo)',
    supportedFormats: ['message', 'text', 'image', 'video', 'audio'], maxChars: 4096,
    automationCapabilities: caps({ stories: false, comments: false }),
  },
];

const PLATFORM_IDS = Object.freeze(PLATFORMS.map((p) => p.id));
const BY_ID = new Map(PLATFORMS.map((p) => [p.id, Object.freeze(p)]));

function compactKey(value) {
  return String(value == null ? '' : value)
    .trim()
    .toLowerCase()
    .replace(/[\s_\-./()]+/g, '');
}

const ALIAS_INDEX = (() => {
  const index = new Map();
  for (const p of PLATFORMS) {
    const keys = [p.id, p.label, p.catalogName, ...(p.aliases || [])];
    for (const k of keys) {
      const c = compactKey(k);
      if (c && !index.has(c)) index.set(c, p.id);
    }
  }
  return index;
})();

/** Resolve any natural spelling to a canonical platform id, or null when unknown. */
function resolvePlatformId(value) {
  const c = compactKey(value);
  if (!c) return null;
  return ALIAS_INDEX.get(c) || null;
}

function getPlatform(value) {
  const id = resolvePlatformId(value);
  return id ? BY_ID.get(id) : null;
}

function isSupportedPlatform(value) {
  return resolvePlatformId(value) !== null;
}

/** All 23 platforms (plain copies). */
function listPlatforms() {
  return PLATFORMS.map((p) => ({ ...p, aliases: [...p.aliases], supportedFormats: [...p.supportedFormats] }));
}

/**
 * Normalize a list of platform spellings to unique canonical ids.
 * Unknown entries are returned separately so callers can report them honestly.
 */
function normalizePlatformList(list) {
  const ids = [];
  const unknown = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const id = resolvePlatformId(raw);
    if (!id) {
      if (String(raw || '').trim()) unknown.push(String(raw).trim());
    } else if (!ids.includes(id)) {
      ids.push(id);
    }
  }
  return { ids, unknown };
}

/** Platforms that accept automation on a given surface. */
function platformsForAutomation(surface) {
  return PLATFORMS.filter((p) => p.automationCapabilities[surface] !== false).map((p) => p.id);
}

/** Truncate without splitting surrogate pairs. */
function truncateText(text, max) {
  const s = String(text == null ? '' : text);
  if (!Number.isFinite(max) || s.length <= max) return s;
  let cut = s.slice(0, Math.max(0, max - 1));
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return cut.trimEnd() + '\u2026';
}

/** Adapt copy to a platform's character limit. */
function formatContentForPlatform(content, platform) {
  const p = getPlatform(platform);
  const max = p ? p.maxChars : 2000;
  return truncateText(String(content == null ? '' : content).trim(), max);
}

/** Check whether the post carries media the platform can use. */
function validateMediaForPlatform(post, platform) {
  const p = getPlatform(platform);
  if (!p) return { ok: false, reason: 'unknown_platform' };
  const hasMedia = Boolean(
    post && (post.mediaUrl || post.videoPath || post.mediaPath || post.imageUrl || post.videoUrl
      || (Array.isArray(post.mediaUrls) && post.mediaUrls.length) || (Array.isArray(post.media) && post.media.length)),
  );
  if (p.mediaRequired && !hasMedia) {
    return { ok: false, reason: 'media_required', message: p.label + ' requires an image or video attachment.' };
  }
  return { ok: true };
}

module.exports = {
  AUTOMATION_SURFACES,
  PLATFORMS: Object.freeze(PLATFORMS.map((p) => Object.freeze(p))),
  PLATFORM_IDS,
  compactKey,
  resolvePlatformId,
  getPlatform,
  isSupportedPlatform,
  listPlatforms,
  normalizePlatformList,
  platformsForAutomation,
  truncateText,
  formatContentForPlatform,
  validateMediaForPlatform,
};
