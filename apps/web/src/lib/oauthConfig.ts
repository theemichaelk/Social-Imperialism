export const OAUTH_REDIRECT_URIS = [
  'https://www.socialimperialism.com/oauth/callback',
  'https://socialimperialism.com/oauth/callback',
] as const;

export const OAUTH_PRIMARY_REDIRECT = OAUTH_REDIRECT_URIS[0];

export const OAUTH_DESKTOP_REDIRECT = 'social-imperialism://oauth-callback';

export const OAUTH_PLATFORM_SETUP = [
  { platform: 'X / Twitter', console: 'https://developer.x.com/en/portal/dashboard', appType: 'Native or Web App', keys: 'TWITTER_CLIENT_ID, TWITTER_CLIENT_SECRET' },
  { platform: 'LinkedIn', console: 'https://www.linkedin.com/developers/apps', appType: 'Web application', keys: 'LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET' },
  { platform: 'Meta (FB/IG/Threads)', console: 'https://developers.facebook.com/apps', appType: 'Business — Facebook Login', keys: 'META_APP_ID, META_APP_SECRET' },
  { platform: 'YouTube (Google)', console: 'https://console.cloud.google.com/apis/credentials', appType: 'Web application', keys: 'GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET' },
  { platform: 'TikTok', console: 'https://developers.tiktok.com/', appType: 'Web', keys: 'TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET' },
  { platform: 'Pinterest', console: 'https://developers.pinterest.com/', appType: 'Web', keys: 'PINTEREST_APP_ID, PINTEREST_APP_SECRET' },
  { platform: 'Reddit', console: 'https://www.reddit.com/prefs/apps', appType: 'web app', keys: 'REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET' },
  { platform: 'Discord', console: 'https://discord.com/developers/applications', appType: 'OAuth2', keys: 'DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET' },
  { platform: 'Twitch', console: 'https://dev.twitch.tv/console/apps', appType: 'Web', keys: 'TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET' },
  { platform: 'Tumblr', console: 'https://www.tumblr.com/oauth/apps', appType: 'Web', keys: 'TUMBLR_CLIENT_ID, TUMBLR_CLIENT_SECRET' },
  { platform: 'Threads', console: 'https://developers.facebook.com/apps', appType: 'Meta app — Threads API use case', keys: 'META_APP_ID, META_APP_SECRET' },
  { platform: 'Snapchat', console: 'https://kit.snapchat.com/portal', appType: 'Login Kit — Web', keys: 'SNAPCHAT_CLIENT_ID, SNAPCHAT_CLIENT_SECRET' },
  { platform: 'Medium', console: 'https://medium.com/me/applications', appType: 'Web', keys: 'MEDIUM_CLIENT_ID, MEDIUM_CLIENT_SECRET' },
  { platform: 'Bluesky', console: 'https://bsky.app/settings/app-passwords', appType: 'App password', keys: 'BLUESKY_HANDLE, BLUESKY_APP_PASSWORD' },
  { platform: 'Flickr', console: 'https://www.flickr.com/services/apps/create/', appType: 'OAuth 1.0a app', keys: 'FLICKR_API_KEY, FLICKR_API_SECRET' },
] as const;

export type OAuthPlatformSetupEntry = {
  id?: string;
  platform: string;
  console: string;
  appType: string;
  keys: string;
  scopes?: string[];
  redirectUris?: string[];
  reviewGates?: string[];
  refreshStrategy?: string;
};

/**
 * Load canonical platform setup metadata from GET /api/oauth/setup (registryPlatforms,
 * generated from packages/core/src/oauthIntelligence/platformRegistry.js).
 * Falls back to the static list when the API is unreachable.
 */
export async function loadOAuthPlatformSetup(apiBase = ''): Promise<OAuthPlatformSetupEntry[]> {
  try {
    const res = await fetch(apiBase + '/api/oauth/setup', { credentials: 'include' });
    if (!res.ok) throw new Error('setup unavailable');
    const data = (await res.json()) as { registryPlatforms?: OAuthPlatformSetupEntry[] };
    if (Array.isArray(data.registryPlatforms) && data.registryPlatforms.length > 0) return data.registryPlatforms;
  } catch {
    /* fall back to static metadata */
  }
  return OAUTH_PLATFORM_SETUP.map((p) => ({ ...p }));
}