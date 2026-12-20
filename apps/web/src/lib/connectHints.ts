/** Platform connection guidance — mirrors apps/desktop/services/connectionService.js */
export const CONNECT_HINTS: Record<string, string> = {
  Twitter: 'Save password & connect stores your login for automations. For full API: add X Client ID + Secret, or paste access token as password.',
  X: 'Save password & connect stores login. Full API needs X Client ID + Secret or access token.',
  'Twitter / X': 'Save password & connect stores login. Full API needs X Client ID + Secret or access token.',
  YouTube: 'Enter Google email + password → Save password & connect pulls every channel when OAuth keys exist; credentials stay on file for automations.',
  'YouTube Channel': 'Use Google OAuth Connect to pull every YouTube Channel on your account, or enter Google email + API key (AIza…) + @handle.',
  TikTok: 'Enter email + password → Save password & connect. Add TikTok Client Key/Secret in Integrations for full OAuth publishing.',
  Pinterest: 'Enter email + password → Save password & connect. Add Pinterest App ID/Secret in Integrations for full v5 Boards & Pins API.',
  Snapchat: 'Enter email + password → Save password & connect. Add Snapchat Client ID/Secret in Integrations for OAuth.',
  Telegram: 'Password = @BotFather bot token. Optional username = @channel or chat ID.',
  WhatsApp: 'Email = Phone Number ID. Password = Meta Business Access Token (EAA…).',
  Facebook: 'Enter email + password → Save password & connect, paste Meta token (EAA…), or use Meta OAuth for full profile + pages.',
  'Facebook Business Page': 'Use Meta OAuth Connect (Meta App ID + Secret) to import Business Manager pages, or paste a Meta Business token (EAA…), or save login.',
  'Facebook Pages': 'Use Meta OAuth Connect to import every Facebook Page you manage, or paste a Meta Page token (EAA…), or save login.',
  Instagram: 'Connects via Meta Business Login (Graph v21.0) with Meta App ID/Secret, or paste Meta token (EAA…), or save login.',
  Threads: 'Connects via Threads OAuth (graph.threads.net), or paste Threads/Meta token, or save login.',
  Twitch: 'Enter email + password → Save password & connect. Add Twitch Client ID/Secret in Integrations for Helix OAuth.',
  Reddit: 'Username + password (or token) → Save password & connect. Client ID/Secret enables password grant + subreddit discovery.',
  Quora: 'Email + password → Save password & connect to link your Quora profile for Q&A automation.',
  LinkedIn: 'Email + password → Save password & connect opens browser when OAuth is ready, or paste AQW… token.',
  'LinkedIn Company Page': 'Use LinkedIn OAuth Connect (Organization Admin scope) to pull every LinkedIn Company Page you manage, or paste an AQW… token.',
  Tumblr: 'Use Tumblr OAuth 2.0 Connect (Client ID + Secret) to pull all Tumblr blogs, or paste a Tumblr Bearer token / save login.',
  Flickr: 'Enter your Flickr username or email and paste your Flickr API key / token (or save FLICKR_API_KEY in Integrations).',
  Medium: 'Paste your Medium Integration Token (Medium → Settings → Security & Apps) to pull your author profile & Publications, or use OAuth.',
  Bluesky: 'Enter your Bluesky handle (e.g. brand.bsky.social) + an App Password from Bluesky Settings → App Passwords.',
  'Google Business': 'Use Google OAuth Connect (Google Client ID + Secret) to connect Google Business Profile locations, or save login.',
  Discord: 'Email + password or bot token → Save password & connect. OAuth Client ID for full server/channel import.',
};

export function connectHintFor(platform: string): string {
  return CONNECT_HINTS[platform] || 'Use OAuth for app authorization, or Email & Password for direct login / API tokens.';
}
