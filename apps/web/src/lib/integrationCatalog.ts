export type IntegrationField = {
  key: string;
  label: string;
  placeholder?: string;
  type?: 'password' | 'text' | 'email' | 'url' | 'textarea';
  hint?: string;
  metric?: string;
};

export type IntegrationGroup = {
  id: string;
  title: string;
  icon: string;
  color: string;
  fields: IntegrationField[];
};

export const INTEGRATION_GROUPS: IntegrationGroup[] = [
  {
    id: 'ai',
    title: 'AI Engine',
    icon: '🧠',
    color: '#38bdf8',
    fields: [
      { key: 'gemini', label: 'Google Gemini API Key', placeholder: 'AIzaSy...', type: 'password', metric: 'Gemini AI' },
      { key: 'openai', label: 'OpenAI API Key (optional)', placeholder: 'sk-...', type: 'password' },
      { key: 'openrouter', label: 'OpenRouter API Key', placeholder: 'sk-or-...', type: 'password', metric: 'OpenRouter', hint: '100+ models through one key' },
      { key: 'advancedWorkflowKey', label: 'Advanced AI Workflow Key', placeholder: 'Workflow key', type: 'password', metric: 'AI Workflows' },
      { key: 'falKey', label: 'FAL AI Key (image + video gen)', placeholder: 'FAL key', type: 'password', metric: 'FAL', hint: 'Unlocks FLUX images, Kling/Veo/MiniMax video in Video Studio' },
      { key: 'contentStudioApiKey', label: 'ContentStudio API Key', placeholder: 'ContentStudio key', type: 'password', metric: 'Content Studio' },
      { key: 'pineconeApiKey', label: 'Imperial Smart Memory Key', placeholder: 'Smart Memory API key', type: 'password', metric: 'Imperial Smart Memory', hint: 'Powers private per-brand semantic memory for AI replies, Content Library, Prompt Vault, and Blueprint Brain Q&A' },
    ],
  },
  {
    id: 'social',
    title: 'Social OAuth & Tokens',
    icon: '🌐',
    color: '#34d399',
    fields: [
      { key: 'liId', label: 'LinkedIn Client ID', type: 'text', metric: 'LinkedIn', hint: 'LinkedIn Developer App → Auth. Required for OAuth Connect in Account Hub. Add redirect URI: https://www.socialimperialism.com/oauth/callback' },
      { key: 'liSecret', label: 'LinkedIn Client Secret', type: 'password', metric: 'LinkedIn', hint: 'Pair with Client ID for OAuth. Products: Sign In with LinkedIn + Share on LinkedIn / Community Management as needed.' },
      { key: 'linkedinAccessToken', label: 'LinkedIn Access Token (optional)', type: 'password', metric: 'LinkedIn', hint: 'Optional fallback if you already have a token (AQW…). Prefer OAuth Connect so tokens refresh correctly.' },
      { key: 'twId', label: 'Twitter / X Client ID', type: 'text', metric: 'Twitter / X' },
      { key: 'twSecret', label: 'Twitter / X Client Secret', type: 'password', metric: 'Twitter / X' },
      { key: 'twBearer', label: 'Twitter Bearer Token', type: 'password', metric: 'Twitter / X' },
      { key: 'twAccess', label: 'Twitter Access Token', type: 'password', metric: 'Twitter / X' },
      { key: 'twAccessSecret', label: 'Twitter Access Secret', type: 'password', metric: 'Twitter / X' },
      { key: 'rdId', label: 'Reddit Client ID', type: 'text', metric: 'Reddit OAuth' },
      { key: 'rdSecret', label: 'Reddit Client Secret', type: 'password', metric: 'Reddit OAuth' },
      { key: 'fbId', label: 'Meta App ID', type: 'text', metric: 'Meta / Facebook' },
      { key: 'fbSecret', label: 'Meta App Secret', type: 'password', metric: 'Meta / Facebook' },
      { key: 'metaLoginConfigId', label: 'Meta Login Configuration ID (optional)', type: 'text', metric: 'Meta / Facebook', hint: 'Facebook Login for Business configuration ID. When set, Facebook and Instagram connect with this configuration instead of individual permissions.' },
      { key: 'metaAccess', label: 'Meta Access Token', type: 'password', metric: 'Meta / Facebook' },
      { key: 'ytId', label: 'YouTube Client ID', type: 'text', metric: 'YouTube' },
      { key: 'ytSecret', label: 'YouTube Client Secret', type: 'password', metric: 'YouTube' },
      { key: 'youtubeApiKey', label: 'YouTube API Key', type: 'password', metric: 'YouTube' },
      { key: 'tkId', label: 'TikTok Client Key', type: 'text', metric: 'TikTok' },
      { key: 'tkSecret', label: 'TikTok Client Secret', type: 'password', metric: 'TikTok' },
      { key: 'pinterestAppId', label: 'Pinterest App ID', type: 'text' },
      { key: 'pinterestSecret', label: 'Pinterest App Secret', type: 'password' },
      { key: 'tumblrClientId', label: 'Tumblr OAuth Consumer Key (Client ID)', type: 'text', metric: 'Tumblr', hint: 'Tumblr app → OAuth Consumer Key. Add redirect URI: https://www.socialimperialism.com/oauth/callback' },
      { key: 'tumblrClientSecret', label: 'Tumblr OAuth Consumer Secret', type: 'password', metric: 'Tumblr' },
      { key: 'tumblrAccessToken', label: 'Tumblr Access Token (optional)', type: 'password', metric: 'Tumblr', hint: 'Optional fallback; prefer Connect Tumblr so tokens refresh automatically.' },
      { key: 'snapchatClientId', label: 'Snapchat Client ID', type: 'text' },
      { key: 'snapchatClientSecret', label: 'Snapchat Client Secret', type: 'password' },
      { key: 'discordClientId', label: 'Discord Client ID', type: 'text', metric: 'Discord' },
      { key: 'discordBotToken', label: 'Discord Bot Token', type: 'password', metric: 'Discord' },
      { key: 'telegramBotToken', label: 'Telegram Bot Token', type: 'password' },
      { key: 'whatsappPhoneNumberId', label: 'WhatsApp Phone Number ID', type: 'text' },
      { key: 'whatsappAccessToken', label: 'WhatsApp Access Token', type: 'password' },
      { key: 'twitchClientId', label: 'Twitch Client ID', type: 'text', metric: 'Twitch' },
      { key: 'twitchClientSecret', label: 'Twitch Client Secret', type: 'password', metric: 'Twitch' },
      { key: 'twitchStreamKey', label: 'Twitch Stream Key', type: 'password', metric: 'Twitch' },
    ],
  },
  {
    id: 'data',
    title: 'Data & Research',
    icon: '📊',
    color: '#f59e0b',
    fields: [
      { key: 'newsApiKey', label: 'NewsAPI Key', type: 'password', metric: 'NewsAPI' },
      { key: 'siSerpBaseUrl', label: 'Social Imperialism SERP — Base URL', type: 'url', metric: 'Social Imperialism SERP', placeholder: 'http://127.0.0.1:7000', hint: 'Local OpenSERP sidecar (Google, Bing, Yahoo, Yandex, Baidu, DuckDuckGo, Ecosia). Desktop auto-starts when SI_SERP_AUTOSTART=true. Preferred over SerpAPI when set.' },
      { key: 'siSerpApiKey', label: 'Social Imperialism SERP — API Key', type: 'password', metric: 'Social Imperialism SERP', hint: 'Optional bearer token for your SERP API host.' },
      { key: 'serpApiKey', label: 'SerpAPI Key (legacy fallback)', type: 'password', metric: 'SerpAPI' },
      { key: 'domDetailer', label: 'DomDetailer API Key', type: 'password', metric: 'DomDetailer' },
      { key: 'mozAccessId', label: 'MOZ Access ID', type: 'text', metric: 'MOZ' },
      { key: 'mozSecret', label: 'MOZ Secret', type: 'password', metric: 'MOZ' },
      { key: 'deeplKey', label: 'DeepL API Key', type: 'password', metric: 'DeepL' },
      { key: 'tinyurlApiKey', label: 'TinyURL API Key', type: 'password', metric: 'TinyURL' },
    ],
  },
  {
    id: 'media',
    title: 'Stock Media & CMS',
    icon: '📸',
    color: '#a855f7',
    fields: [
      { key: 'unsplashAccessKey', label: 'Unsplash Access Key', type: 'password', metric: 'Unsplash' },
      { key: 'unsplashAppId', label: 'Unsplash Application ID', type: 'text' },
      { key: 'pexelsKey', label: 'Pexels API Key', type: 'password', metric: 'Stock Media' },
      { key: 'pixabayKey', label: 'Pixabay API Key', type: 'password', metric: 'Stock Media' },
      { key: 'flickrKey', label: 'Flickr API Key', type: 'password', metric: 'Stock Media' },
      { key: 'flickrSecret', label: 'Flickr Secret', type: 'password', metric: 'Stock Media' },
      { key: 'contentfulSpaceId', label: 'Contentful Space ID', type: 'text', metric: 'Contentful' },
      { key: 'contentfulAccessToken', label: 'Contentful Access Token', type: 'password', metric: 'Contentful' },
      { key: 'playhtUserId', label: 'Play.ht User ID', type: 'text', metric: 'PlayHT' },
      { key: 'playhtSecretKey', label: 'Play.ht Secret Key', type: 'password', metric: 'PlayHT' },
    ],
  },
  {
    id: 'email',
    title: 'Email Marketing & SMTP',
    icon: '📧',
    color: '#22d3ee',
    fields: [
      { key: 'vboutApiKey', label: 'VBout API Key', type: 'password', metric: 'VBout' },
      { key: 'mailchimpApiKey', label: 'MailChimp API Key', type: 'password', metric: 'MailChimp', hint: 'Format: key-dc (e.g. …-us3)' },
      { key: 'smtpHost', label: 'Amazon SES SMTP Host', type: 'text', metric: 'Amazon SES', placeholder: 'email-smtp.us-east-1.amazonaws.com' },
      { key: 'smtpPort', label: 'SMTP Port', type: 'text', metric: 'Amazon SES', placeholder: '587' },
      { key: 'smtpUser', label: 'SMTP Username', type: 'password', metric: 'Amazon SES' },
      { key: 'smtpPass', label: 'SMTP Password', type: 'password', metric: 'Amazon SES' },
      { key: 'smtpFrom', label: 'From Email (SES verified)', type: 'email', metric: 'Amazon SES' },
      { key: 'smtpFromName', label: 'From Name', type: 'text', placeholder: 'Social Imperialism' },
      { key: 'acumbamailHost', label: 'Acumbamail SMTP Server', type: 'text', metric: 'Acumbamail', placeholder: 'smtp.acumbamail.com', hint: 'Port 587/25252/25 (StartTLS) or 2525/465 (TLS). Contact Acumbamail support to activate SMTP relay.' },
      { key: 'acumbamailPort', label: 'Acumbamail SMTP Port', type: 'text', metric: 'Acumbamail', placeholder: '587' },
      { key: 'acumbamailUser', label: 'Acumbamail Username', type: 'email', metric: 'Acumbamail' },
      { key: 'acumbamailPass', label: 'Acumbamail Password / Auth Token', type: 'password', metric: 'Acumbamail' },
      { key: 'acumbamailFrom', label: 'Acumbamail From Email', type: 'email', metric: 'Acumbamail' },
    ],
  },
  {
    id: 'notify',
    title: 'Notifications & Streaming',
    icon: '🔔',
    color: '#f472b6',
    fields: [
      { key: 'slackWebhook', label: 'Slack Webhook URL', type: 'url' },
      { key: 'discordWebhook', label: 'Discord Webhook URL', type: 'url' },
      { key: 'alertEmail', label: 'Alert Email', type: 'email' },
      { key: 'streamingKeys', label: 'Live Streaming Keys (RTMP bundle)', type: 'textarea', hint: 'YT/FB RTMP keys for automations' },
      { key: 'instagramSessions', label: 'Instagram Sessions', type: 'textarea' },
      { key: 'twitterKeys', label: 'Twitter Multi-Account Bundle', type: 'textarea' },
      { key: 'googleClients', label: 'Google Clients Bundle', type: 'textarea' },
    ],
  },
];

export type LiveIntegrationTest = {
  id: string;
  label: string;
  channel: string;
  args?: unknown[];
  metric?: string;
  category: 'feed' | 'media' | 'seo' | 'ai' | 'social' | 'utility';
};

export const LIVE_INTEGRATION_TESTS: LiveIntegrationTest[] = [
  { id: 'status', label: 'Full API Scan', channel: 'test-all-connections', category: 'utility', metric: 'All' },
  { id: 'news', label: 'NewsAPI Headlines', channel: 'get-live-news', args: ['technology'], category: 'feed', metric: 'NewsAPI' },
  { id: 'trending', label: 'Trending Topics', channel: 'get-trending-topics', category: 'feed' },
  { id: 'stock', label: 'Stock Photo Search', channel: 'search-stock-photo', args: ['business technology'], category: 'media', metric: 'Unsplash' },
  { id: 'serp', label: 'SERP Research (Social Imperialism / SerpAPI)', channel: 'serp-search', args: [{ query: 'social media automation', limit: 5 }], category: 'seo', metric: 'Social Imperialism SERP' },
  { id: 'domain', label: 'DomDetailer Metrics', channel: 'get-domain-metrics', args: ['google.com'], category: 'seo', metric: 'DomDetailer' },
  { id: 'youtube', label: 'YouTube Channels', channel: 'get-youtube-channels', category: 'social', metric: 'YouTube' },
  { id: 'tinyurl', label: 'TinyURL Shorten', channel: 'shorten-url', args: ['https://example.com/test'], category: 'utility', metric: 'TinyURL' },
  { id: 'email', label: 'Email Providers (SES/VBout/MailChimp)', channel: 'test-email-connections', category: 'utility', metric: 'Amazon SES' },
  { id: 'email-send', label: 'Send Test Email', channel: 'send-email', args: [{ to: 'theesaintmichael@gmail.com', subject: 'Social Imperialism — Live Email Test', html: '<p>Your email integrations are live.</p>', shortenLinks: false }], category: 'utility' },
  { id: 'deepl', label: 'DeepL Translate', channel: 'deepl-translate', args: ['Hello world', 'ES'], category: 'utility', metric: 'DeepL' },
  { id: 'contentful', label: 'Contentful CMS', channel: 'contentful-fetch', category: 'media', metric: 'Contentful' },
  { id: 'keyword', label: 'Keyword Research', channel: 'research-keyword', args: ['content marketing'], category: 'seo', metric: 'SerpAPI' },
  { id: 'streaming', label: 'Streaming Keys', channel: 'get-streaming-keys', category: 'social' },
  { id: 'payment', label: 'Payment Gateways', channel: 'test-payment-connections', category: 'utility' },
  { id: 'grok', label: 'Grok Session', channel: 'grok-get-status', category: 'ai' },
  { id: 'grok-imagine', label: 'Grok Imagine (Edge)', channel: 'grok-get-status', category: 'ai', metric: 'Grok Imagine' },
];

export const ALL_FIELD_KEYS = INTEGRATION_GROUPS.flatMap((g) => g.fields.map((f) => f.key));

/** Per-metric live probe for field-level "Test" buttons in Settings API Keys tab */
export const METRIC_PROBE_MAP: Record<string, { channel: string; args?: unknown[] }> = {
  'NewsAPI': { channel: 'get-live-news', args: ['technology'] },
  'Unsplash': { channel: 'search-stock-photo', args: ['business technology'] },
  'Stock Media': { channel: 'search-stock-photo', args: ['marketing'] },
  'SerpAPI': { channel: 'serp-search', args: [{ query: 'social media automation', limit: 5 }] },
  'Social Imperialism SERP': { channel: 'serp-search', args: [{ query: 'social media automation', limit: 5, extract: 1 }] },
  'DomDetailer': { channel: 'get-domain-metrics', args: ['google.com'] },
  'YouTube': { channel: 'get-youtube-channels' },
  'TinyURL': { channel: 'shorten-url', args: ['https://example.com/test'] },
  'DeepL': { channel: 'deepl-translate', args: ['Hello world', 'ES'] },
  'Contentful': { channel: 'contentful-fetch' },
  'PlayHT': { channel: 'check-api-status' },
  'VBout': { channel: 'test-email-connections' },
  'MailChimp': { channel: 'test-email-connections' },
  'Amazon SES': { channel: 'test-email-connections' },
  'Acumbamail': { channel: 'test-email-connections' },
  'Gemini AI': { channel: 'check-api-status' },
  'OpenRouter': { channel: 'check-api-status' },
  'LinkedIn': { channel: 'check-api-status' },
  'Twitter / X': { channel: 'check-api-status' },
  'Reddit OAuth': { channel: 'check-api-status' },
  'Meta / Facebook': { channel: 'check-api-status' },
  'Twitch': { channel: 'check-api-status' },
  'Discord': { channel: 'check-api-status' },
  'MOZ': { channel: 'check-api-status' },
  'FAL': { channel: 'check-api-status' },
  'AI Workflows': { channel: 'check-api-status' },
  'Content Studio': { channel: 'check-api-status' },
  'TikTok': { channel: 'check-api-status' },
  'Grok Imagine': { channel: 'grok-get-status' },
  'Grok Session': { channel: 'grok-get-status' },
};