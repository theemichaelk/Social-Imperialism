const PLATFORM_META = {
  Facebook: { icon: 'fab fa-facebook', color: '#1877f2', group: 'social' },
  'Facebook Business Page': { icon: 'fab fa-facebook-square', color: '#1877f2', group: 'social', note: 'Meta Business Suite' },
  'Facebook Pages': { icon: 'fab fa-facebook', color: '#2563eb', group: 'social', note: 'Pages & Fanpages' },
  Instagram: { icon: 'fab fa-instagram', color: '#e4405f', group: 'social' },
  WhatsApp: { icon: 'fab fa-whatsapp', color: '#25d366', group: 'messaging', note: 'Business API' },
  YouTube: { icon: 'fab fa-youtube', color: '#ff0000', group: 'social' },
  'YouTube Channel': { icon: 'fab fa-youtube', color: '#ef4444', group: 'social', note: 'Channels & Shorts' },
  TikTok: { icon: 'fab fa-tiktok', color: '#f8fafc', group: 'social' },
  Twitter: { icon: 'fab fa-x-twitter', color: '#f8fafc', group: 'social', displayName: 'X (Twitter)' },
  X: { icon: 'fab fa-x-twitter', color: '#f8fafc', group: 'social', displayName: 'X (Twitter)' },
  Pinterest: { icon: 'fab fa-pinterest', color: '#bd081c', group: 'social' },
  Snapchat: { icon: 'fab fa-snapchat', color: '#fffc00', group: 'social' },
  Threads: { icon: 'fas fa-at', color: '#f8fafc', group: 'social' },
  Twitch: { icon: 'fab fa-twitch', color: '#9146ff', group: 'social' },
  Tumblr: { icon: 'fab fa-tumblr', color: '#35465c', group: 'publishing', note: 'Blogs & Reblogs' },
  Flickr: { icon: 'fab fa-flickr', color: '#ff0084', group: 'publishing', note: 'Photo Streams' },
  Medium: { icon: 'fab fa-medium', color: '#f8fafc', group: 'publishing', note: 'Articles & Publications' },
  Bluesky: { icon: 'fas fa-cloud', color: '#38bdf8', group: 'social', note: 'AT Protocol' },
  LinkedIn: { icon: 'fab fa-linkedin', color: '#0a66c2', group: 'professional' },
  'LinkedIn Company Page': { icon: 'fab fa-linkedin', color: '#0284c7', group: 'professional', note: 'Organization Pages' },
  'Google Business': { icon: 'fab fa-google', color: '#4285f4', group: 'professional', note: 'Business Profile' },
  Reddit: { icon: 'fab fa-reddit-alien', color: '#ff4500', group: 'professional' },
  Quora: { icon: 'fab fa-quora', color: '#b92b27', group: 'professional', note: 'Q&A answers' },
  Discord: { icon: 'fab fa-discord', color: '#5865f2', group: 'professional', note: 'servers/channels' },
  Telegram: { icon: 'fab fa-telegram', color: '#26a5e4', group: 'messaging' },
};

const PLATFORM_GROUPS = [
  {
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
    label: 'Publishing & Media',
    platforms: ['Tumblr', 'Flickr', 'Medium'],
  },
  {
    label: 'Messaging & Direct',
    platforms: ['WhatsApp', 'Telegram'],
  },
];

const ALL_PLATFORMS = PLATFORM_GROUPS.flatMap((g) => g.platforms);

function normalizePlatform(name) {
  if (!name) return 'Unknown';
  const n = String(name).trim();
  const compact = n.toLowerCase().replace(/[\s_-]+/g, '');
  if (compact === 'x' || compact === 'twitter' || compact === 'twitter/x' || compact === 'x(twitter)') return 'Twitter';
  if (compact === 'facebookbusinesspage' || compact === 'fbbusinesspage') return 'Facebook Business Page';
  if (compact === 'facebookpages' || compact === 'facebookpage' || compact === 'fbpages') return 'Facebook Pages';
  if (compact === 'youtubechannel' || compact === 'ytchannel') return 'YouTube Channel';
  if (compact === 'linkedincompanypage' || compact === 'linkedincompany' || compact === 'linkedinpage') return 'LinkedIn Company Page';
  if (compact === 'googlebusiness' || compact === 'googlebusinessprofile' || compact === 'gbp') return 'Google Business';
  if (compact === 'tumblr') return 'Tumblr';
  if (compact === 'flickr') return 'Flickr';
  if (compact === 'medium') return 'Medium';
  if (compact === 'bluesky' || compact === 'bsky') return 'Bluesky';
  if (compact === 'threads') return 'Threads';
  return n.replace(/ Communities| Groups| Fanpages?/gi, '').trim() || n;
}

function getPlatformMeta(name) {
  const key = normalizePlatform(name);
  return PLATFORM_META[key] || { icon: 'fas fa-globe', color: '#94a3b8', group: 'other' };
}

function getPlatformDisplayName(name) {
  const meta = getPlatformMeta(name);
  return meta.displayName || normalizePlatform(name);
}

function platformIconHtml(name, size = '') {
  const meta = getPlatformMeta(name);
  const style = size ? `font-size:${size};` : '';
  return `<i class="${meta.icon}" style="color:${meta.color};${style}margin-right:6px;"></i>`;
}

function renderGroupedPlatformCheckboxes(selected = [], inputAttrs = '') {
  return PLATFORM_GROUPS.map((group) => {
    const chips = group.platforms.map((p) => {
      const meta = PLATFORM_META[p];
      const checked = selected.includes(p) ? 'checked' : '';
      const note = meta?.note ? ` <span style="opacity:0.6;font-size:0.7em;">(${meta.note})</span>` : '';
      const label = meta?.displayName || p;
      return `<label class="platform-toggle"><input type="checkbox" value="${p}" ${checked} ${inputAttrs}> ${platformIconHtml(p)}${label}${note}</label>`;
    }).join('');
    return `<div class="platform-group" style="margin-bottom:0.75rem;"><div style="font-size:0.7rem;color:#64748b;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:0.35rem;font-weight:600;">${group.label}</div><div style="display:flex;flex-wrap:wrap;gap:0.75rem;">${chips}</div></div>`;
  }).join('');
}

module.exports = {
  PLATFORM_GROUPS,
  PLATFORM_META,
  ALL_PLATFORMS,
  normalizePlatform,
  getPlatformMeta,
  getPlatformDisplayName,
  platformIconHtml,
  renderGroupedPlatformCheckboxes,
};
