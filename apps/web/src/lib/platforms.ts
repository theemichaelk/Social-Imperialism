/** Canonical 23-platform list — single source for web UI (matches platformCatalog.js). */
export const PLATFORM_GROUPS = [
  {
    id: 'social',
    label: 'Social & Content',
    platforms: [
      'Facebook Business Page',
      'Facebook Pages',
      'Facebook',
      'Instagram',
      'Twitter',
      'YouTube Channel',
      'TikTok',
      'Pinterest',
      'Snapchat',
      'Threads',
      'Twitch',
      'Bluesky',
    ],
  },
  {
    id: 'professional',
    label: 'Professional & Community',
    platforms: [
      'LinkedIn',
      'LinkedIn Company Page',
      'Reddit',
      'Quora',
      'Google Business',
      'Discord',
    ],
  },
  {
    id: 'publishing',
    label: 'Publishing & Media',
    platforms: ['Tumblr', 'Flickr', 'Medium'],
  },
  {
    id: 'messaging',
    label: 'Messaging & Direct',
    platforms: ['WhatsApp', 'Telegram'],
  },
] as const;

export const ALL_PLATFORMS = PLATFORM_GROUPS.flatMap((g) => g.platforms);

export const BROWSE_PLATFORMS = ['All', ...ALL_PLATFORMS, 'News'] as const;

export const INTENT_TAGS = [
  { id: 'brand', label: 'Brand mentions' },
  { id: 'affiliate', label: 'Affiliate product' },
  { id: 'client', label: 'Client brand' },
  { id: 'qa', label: 'Q&A questions' },
] as const;

export function platformDisplayName(p: string): string {
  if (p === 'Twitter' || p === 'X') return 'X (Twitter)';
  return p;
}

export function normalizePlatformFilter(p: string): string {
  if (!p || p === 'All') return p;
  const compact = p.toLowerCase().replace(/[\s_-]+/g, '');
  if (compact === 'x' || compact === 'twitter' || compact === 'twitter/x') return 'Twitter';
  if (compact === 'facebookbusinesspage') return 'Facebook Business Page';
  if (compact === 'facebookpages' || compact === 'facebookpage') return 'Facebook Pages';
  if (compact === 'youtubechannel' || compact === 'youtube') return 'YouTube Channel';
  if (compact === 'linkedincompanypage') return 'LinkedIn Company Page';
  if (compact === 'googlebusiness' || compact === 'googlebusinessprofile') return 'Google Business';
  if (compact === 'tumblr') return 'Tumblr';
  if (compact === 'flickr') return 'Flickr';
  if (compact === 'medium') return 'Medium';
  if (compact === 'bluesky' || compact === 'bsky') return 'Bluesky';
  return p;
}

// ---------------------------------------------------------------------------
// Canonical 23-platform registry mirror (parity-checked against
// packages/core/src/platformRegistry.js by tests/all-23-platforms-automation.test.js)
// ---------------------------------------------------------------------------

export type PlatformAuthMethod =
  | 'oauth2'
  | 'oauth1a'
  | 'bot_token'
  | 'webhook'
  | 'app_password'
  | 'cloud_api'
  | 'browser_assisted';

export type PlatformDispatch = 'api' | 'api_or_browser' | 'browser_assisted' | 'handoff_queue';

export interface PlatformDefinition {
  id: string;
  label: string;
  catalogName: string;
  aliases: string[];
  parentPlatform: string | null;
  authMethod: PlatformAuthMethod;
  dispatch: PlatformDispatch;
  maxChars: number;
}

export const PLATFORM_REGISTRY: PlatformDefinition[] = [
  { id: 'facebook_business_page', label: 'Facebook Business Page', catalogName: 'Facebook Business Page', aliases: ['facebook business page', 'fb business page', 'facebook business', 'meta business suite', 'business page'], parentPlatform: 'facebook', authMethod: 'oauth2', dispatch: 'api', maxChars: 63206 },
  { id: 'facebook_pages', label: 'Facebook Pages', catalogName: 'Facebook Pages', aliases: ['facebook pages', 'facebook page', 'fb pages', 'fb page', 'fanpage', 'facebook fanpage', 'fanpages'], parentPlatform: 'facebook', authMethod: 'oauth2', dispatch: 'api', maxChars: 63206 },
  { id: 'facebook', label: 'Facebook', catalogName: 'Facebook', aliases: ['facebook', 'fb', 'facebook profile', 'facebook personal', 'facebook group', 'facebook stories', 'facebook story'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api_or_browser', maxChars: 63206 },
  { id: 'instagram', label: 'Instagram', catalogName: 'Instagram', aliases: ['instagram', 'ig', 'instagram business', 'instagram reels', 'instagram stories'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 2200 },
  { id: 'x', label: 'X (Twitter)', catalogName: 'Twitter', aliases: ['x', 'twitter', 'twitter / x', 'twitter/x', 'x (twitter)', 'x(twitter)', 'x twitter'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 280 },
  { id: 'youtube_channel', label: 'YouTube Channel', catalogName: 'YouTube Channel', aliases: ['youtube channel', 'youtube', 'yt', 'yt channel', 'youtube shorts', 'youtube_shorts'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 5000 },
  { id: 'tiktok', label: 'TikTok', catalogName: 'TikTok', aliases: ['tiktok', 'tik tok', 'tiktok business'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 2200 },
  { id: 'pinterest', label: 'Pinterest', catalogName: 'Pinterest', aliases: ['pinterest', 'pin'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 500 },
  { id: 'snapchat', label: 'Snapchat', catalogName: 'Snapchat', aliases: ['snapchat', 'snap', 'snapchat public profile'], parentPlatform: null, authMethod: 'browser_assisted', dispatch: 'handoff_queue', maxChars: 250 },
  { id: 'threads', label: 'Threads', catalogName: 'Threads', aliases: ['threads', 'threads.net'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 500 },
  { id: 'twitch', label: 'Twitch', catalogName: 'Twitch', aliases: ['twitch', 'twitch channel'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 500 },
  { id: 'bluesky', label: 'Bluesky', catalogName: 'Bluesky', aliases: ['bluesky', 'bsky', 'bsky.app', 'atproto'], parentPlatform: null, authMethod: 'app_password', dispatch: 'api', maxChars: 300 },
  { id: 'linkedin', label: 'LinkedIn', catalogName: 'LinkedIn', aliases: ['linkedin', 'linked in', 'linkedin profile', 'linkedin personal'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 3000 },
  { id: 'linkedin_company_page', label: 'LinkedIn Company Page', catalogName: 'LinkedIn Company Page', aliases: ['linkedin company page', 'linkedin company', 'linkedin page', 'linkedin organization', 'linkedin org'], parentPlatform: 'linkedin', authMethod: 'oauth2', dispatch: 'api', maxChars: 3000 },
  { id: 'quora', label: 'Quora', catalogName: 'Quora', aliases: ['quora', 'quora space', 'quora spaces'], parentPlatform: null, authMethod: 'browser_assisted', dispatch: 'browser_assisted', maxChars: 10000 },
  { id: 'google_business', label: 'Google Business', catalogName: 'Google Business', aliases: ['google business', 'gbp', 'google business profile', 'google my business', 'gmb'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 1500 },
  { id: 'reddit', label: 'Reddit', catalogName: 'Reddit', aliases: ['reddit', 'subreddit'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 40000 },
  { id: 'discord', label: 'Discord', catalogName: 'Discord', aliases: ['discord', 'discord server', 'discord channel'], parentPlatform: null, authMethod: 'bot_token', dispatch: 'api', maxChars: 2000 },
  { id: 'tumblr', label: 'Tumblr', catalogName: 'Tumblr', aliases: ['tumblr'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 4096 },
  { id: 'flickr', label: 'Flickr', catalogName: 'Flickr', aliases: ['flickr'], parentPlatform: null, authMethod: 'oauth1a', dispatch: 'api', maxChars: 2000 },
  { id: 'medium', label: 'Medium', catalogName: 'Medium', aliases: ['medium', 'medium publication'], parentPlatform: null, authMethod: 'oauth2', dispatch: 'api', maxChars: 100000 },
  { id: 'whatsapp', label: 'WhatsApp', catalogName: 'WhatsApp', aliases: ['whatsapp', 'whatsapp business', 'whatsapp cloud api', 'wa'], parentPlatform: null, authMethod: 'cloud_api', dispatch: 'api', maxChars: 4096 },
  { id: 'telegram', label: 'Telegram', catalogName: 'Telegram', aliases: ['telegram', 'telegram channel', 'telegram bot', 'tg'], parentPlatform: null, authMethod: 'bot_token', dispatch: 'api', maxChars: 4096 },
];

export const PLATFORM_IDS: string[] = PLATFORM_REGISTRY.map((p) => p.id);

function compactPlatformKey(value: string): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_\-./()]+/g, '');
}

const PLATFORM_ALIAS_INDEX: Map<string, string> = (() => {
  const index = new Map<string, string>();
  for (const p of PLATFORM_REGISTRY) {
    for (const k of [p.id, p.label, p.catalogName, ...p.aliases]) {
      const c = compactPlatformKey(k);
      if (c && !index.has(c)) index.set(c, p.id);
    }
  }
  return index;
})();

/** Resolve any spelling / alias to a canonical platform id (null when unknown). */
export function resolvePlatformId(value: string | null | undefined): string | null {
  const c = compactPlatformKey(value ?? '');
  if (!c) return null;
  return PLATFORM_ALIAS_INDEX.get(c) ?? null;
}

export function getPlatformDefinition(value: string | null | undefined): PlatformDefinition | null {
  const id = resolvePlatformId(value);
  return id ? PLATFORM_REGISTRY.find((p) => p.id === id) ?? null : null;
}

/**
 * Suite / composer network ids. Platforms that already had a suite id keep it
 * ('youtube' for YouTube Channel) so saved posts, drafts and recipes keep matching.
 */
export function suiteNetworkId(platformId: string): string {
  return platformId === 'youtube_channel' ? 'youtube' : platformId;
}

/** Canonical ids for pickers that use lowercase ids (brand brain, wizard, governance, calendar). */
export const AUTOMATION_PLATFORM_IDS: string[] = PLATFORM_IDS.map(suiteNetworkId);

export function platformLabelById(id: string): string {
  const def = getPlatformDefinition(id);
  return def ? def.label : id;
}
