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
