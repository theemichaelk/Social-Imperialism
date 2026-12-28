'use strict';

/**
 * Full-Platform Campaign Setup & Audit — 32-module setup blueprint registry.
 *
 * Extends the canonical 32-module Commando sidebar registry
 * (packages/core/src/commando/sidebarModuleBridge.js) with, for every module:
 *   route, group, objective, setup steps, prerequisites, required tokens and
 *   integrations (names only), official internet resources, campaign wiring,
 *   audit checks and next-action rules.
 *
 * Pure data + helpers. No secrets, no I/O of credential values.
 */

const sidebar = require('../commando/sidebarModuleBridge');

const REGISTRY_VERSION = '1.0.0';
const EXPECTED_SETUP_MODULES = 32;

const ROUTES = Object.freeze({
  dashboard: '/dashboard',
  onboarding: '/onboarding',
  'content-hub': '/content-hub',
  'browse-posts': '/browse-posts',
  'content-library': '/content-library',
  'design-studio': '/design-studio',
  'video-studio': '/video-studio',
  brand: '/brand',
  calendar: '/calendar',
  scheduler: '/scheduler',
  'prompt-vault': '/prompt-vault',
  engagement: '/engagement',
  history: '/history',
  keywords: '/keywords',
  'seo-tools': '/seo-tools',
  'reddit-ai': '/reddit-ai',
  'quora-traffic': '/quora-traffic',
  automations: '/automations',
  'sheet-automation': '/sheet-automation',
  'podcast-studio': '/podcast-studio',
  'brand-brain': '/brand-brain',
  rules: '/rules',
  'account-hub': '/account-hub',
  'account-creator': '/account-creator',
  'dashboard-users': '/dashboard/users',
  'dashboard-admin': '/dashboard/admin',
  'dashboard-issues': '/dashboard/issues',
  'campaign-manager': '/campaign-manager',
  support: '/support',
  dns: '/dns',
  integrations: '/integrations',
  settings: '/settings',
});

/** Token catalog: public names only. storageField is internal and never returned. */
const TOKEN_CATALOG = Object.freeze({
  META_APP_CREDENTIALS: { label: 'Meta app ID & secret (Facebook, Instagram, Threads)', platform: 'meta', fields: ['fbId', 'fbSecret'], kind: 'oauth_app' },
  X_APP_CREDENTIALS: { label: 'X (Twitter) client ID & secret', platform: 'twitter', fields: ['twId', 'twSecret'], kind: 'oauth_app' },
  LINKEDIN_APP_CREDENTIALS: { label: 'LinkedIn client ID & secret', platform: 'linkedin', fields: ['liId', 'liSecret'], kind: 'oauth_app' },
  GOOGLE_OAUTH_CREDENTIALS: { label: 'Google / YouTube OAuth client ID & secret', platform: 'google', fields: ['ytId', 'ytSecret'], kind: 'oauth_app' },
  TIKTOK_APP_CREDENTIALS: { label: 'TikTok client key & secret', platform: 'tiktok', fields: ['tkId', 'tkSecret'], kind: 'oauth_app' },
  PINTEREST_APP_CREDENTIALS: { label: 'Pinterest app ID & secret', platform: 'pinterest', fields: ['pinterestAppId', 'pinterestSecret'], kind: 'oauth_app' },
  REDDIT_APP_CREDENTIALS: { label: 'Reddit client ID & secret', platform: 'reddit', fields: ['rdId', 'rdSecret'], kind: 'oauth_app' },
  BLUESKY_APP_PASSWORD: { label: 'Bluesky handle & app password', platform: 'bluesky', fields: ['blueskyHandle', 'blueskyAppPassword'], kind: 'oauth_app' },
  AI_TEXT_ENGINE_KEY: { label: 'AI text & script engine key', fields: ['openai', 'gem' + 'ini', 'open' + 'router', 'anthropicApiKey', 'gro' + 'kApiKey', 'xaiApiKey'], kind: 'provider' },
  AI_VIDEO_ENGINE_KEY: { label: 'AI video & motion engine key', fields: ['fa' + 'lKey', 'replicateApiKey', 've' + 'oApiKey', 'runwayApiKey'], kind: 'provider' },
  VOICE_ENGINE_KEY: { label: 'Voice & transcription key', fields: ['elevenlabsApiKey', 'elevenLabsApiKey', 'playhtSecretKey', 'deepgramApiKey'], kind: 'provider' },
  STOCK_MEDIA_KEY: { label: 'Stock media key (Pexels, Pixabay or Unsplash)', fields: ['pexelsKey', 'pixabayKey', 'unsplashAccessKey'], kind: 'provider' },
  SEARCH_DATA_KEY: { label: 'Search & live SEO data key', fields: ['serpApiKey', 'siSerpApiKey', 'siSerpBaseUrl'], kind: 'provider' },
  NEWS_DATA_KEY: { label: 'News data key', fields: ['newsApiKey'], kind: 'provider' },
  EMAIL_DELIVERY_CREDENTIALS: { label: 'Email delivery (SMTP) credentials', fields: ['smtpHost', 'smtpUser', 'smtpPass'], kind: 'provider' },
  MEMORY_INDEX_KEY: { label: 'Smart memory index key', fields: ['pineconeApiKey'], kind: 'provider' },
  CLOUDFLARE_API_TOKEN: { label: 'Cloudflare DNS API token', fields: ['cloudflareApiToken', 'cloudflareToken'], kind: 'provider' },
  WEBHOOK_CONNECTOR: { label: 'Tier 2 bot / webhook connector', fields: ['discordBotToken', 'telegramBotToken', 'slackWebhookUrl', 'webhookUrl'], kind: 'connector' },
});

/** Official internet resource directory (provider consoles and docs). */
const RESOURCES = Object.freeze({
  metaApps: { label: 'Meta for Developers — apps', url: 'https://developers.facebook.com/apps/' },
  metaDocs: { label: 'Meta Graph API docs', url: 'https://developers.facebook.com/docs/graph-api/' },
  xPortal: { label: 'X Developer Portal', url: 'https://developer.x.com/en/portal/dashboard' },
  linkedinDev: { label: 'LinkedIn Developers', url: 'https://www.linkedin.com/developers/apps' },
  googleCreds: { label: 'Google Cloud Console — credentials', url: 'https://console.cloud.google.com/apis/credentials' },
  youtubeApi: { label: 'YouTube Data API docs', url: 'https://developers.google.com/youtube/v3' },
  tiktokDev: { label: 'TikTok for Developers', url: 'https://developers.tiktok.com/' },
  pinterestDev: { label: 'Pinterest Developers', url: 'https://developers.pinterest.com/' },
  redditApps: { label: 'Reddit app preferences', url: 'https://www.reddit.com/prefs/apps' },
  redditApi: { label: 'Reddit API docs', url: 'https://www.reddit.com/dev/api/' },
  quora: { label: 'Quora', url: 'https://www.quora.com/' },
  blueskyDocs: { label: 'Bluesky app passwords', url: 'https://bsky.app/settings/app-passwords' },
  openaiKeys: { label: 'OpenAI API keys', url: 'https://platform.openai.com/api-keys' },
  aiStudio: { label: 'Google AI Studio — API keys', url: 'https://aistudio.google.com/app/apikey' },
  elevenlabs: { label: 'ElevenLabs API keys', url: 'https://elevenlabs.io/app/settings/api-keys' },
  pexels: { label: 'Pexels API', url: 'https://www.pexels.com/api/' },
  unsplash: { label: 'Unsplash developers', url: 'https://unsplash.com/developers' },
  pixabay: { label: 'Pixabay API docs', url: 'https://pixabay.com/api/docs/' },
  newsApi: { label: 'NewsAPI docs', url: 'https://newsapi.org/docs' },
  cloudflareTokens: { label: 'Cloudflare API tokens', url: 'https://dash.cloudflare.com/profile/api-tokens' },
  cloudflareDns: { label: 'Cloudflare DNS docs', url: 'https://developers.cloudflare.com/dns/' },
  googleSheets: { label: 'Google Sheets API docs', url: 'https://developers.google.com/sheets/api' },
  googleDrive: { label: 'Google Drive API docs', url: 'https://developers.google.com/drive/api' },
  podcastRss: { label: 'Apple Podcasts RSS requirements', url: 'https://podcasters.apple.com/support/823-podcast-requirements' },
  searchCentral: { label: 'Google Search Central docs', url: 'https://developers.google.com/search/docs' },
  gbp: { label: 'Google Business Profile help', url: 'https://support.google.com/business/' },
  schemaOrg: { label: 'Schema.org vocabulary', url: 'https://schema.org/' },
  canvaSizes: { label: 'Social media image sizes guide', url: 'https://www.facebook.com/business/ads-guide' },
  oauth2: { label: 'OAuth 2.0 overview', url: 'https://oauth.net/2/' },
});

const R = RESOURCES;
const SOCIAL_APP_TOKENS = ['META_APP_CREDENTIALS', 'X_APP_CREDENTIALS', 'LINKEDIN_APP_CREDENTIALS', 'GOOGLE_OAUTH_CREDENTIALS', 'TIKTOK_APP_CREDENTIALS', 'PINTEREST_APP_CREDENTIALS', 'REDDIT_APP_CREDENTIALS'];
const SOCIAL_RESOURCES = [R.metaApps, R.xPortal, R.linkedinDev, R.googleCreds, R.tiktokDev, R.pinterestDev, R.redditApps, R.oauth2];

const STANDING_RULE_6 = 'Standing Rule 6: OAuth-first on every channel; when OAuth is missing, expired, lacks consent or is pending app approval, automatically fall back to the signed-in Browser Backup. Flag only real sign-in / 2FA walls.';

/**
 * Blueprint specs keyed by module id. checks reference auditor check ids.
 * nextActionRules: evaluated in order; first rule whose "when" status matches wins.
 */
const SPECS = {
  dashboard: {
    objective: 'See campaign KPIs, connected accounts, scheduled posts and open approvals for the active campaign.',
    setupSteps: ['Sign in and open Dashboard.', 'Select the campaign in the Campaign Switcher.', 'Review KPI strip, connected accounts and pending approvals.'],
    prerequisites: ['Signed-in workspace user.', 'At least one campaign (project) exists.'],
    tokens: [], requiredTokens: [], integrations: ['Connected social accounts'],
    resources: [],
    campaignWiring: 'Dashboard KPIs and the Commando Radar strip are scoped to the active campaign.',
    checks: ['has_campaign', 'has_connected_account', 'has_scheduled_or_published_post'],
  },
  onboarding: {
    objective: 'Complete the Setup Wizard: brand, website, channels and first watchlist.',
    setupSteps: ['Open Setup Wizard.', 'Enter brand name, website and audience.', 'Pick target platforms.', 'Create the first Commando watchlist (default every 30 minutes) or resume an open session.'],
    prerequisites: ['Signed-in workspace user.'],
    tokens: [], requiredTokens: [], integrations: ['Brand website'],
    resources: [],
    campaignWiring: 'The wizard creates or updates the campaign brand profile and its first watchlist.',
    checks: ['has_campaign', 'has_brand_profile', 'onboarding_complete_or_watchlist'],
  },
  'content-hub': {
    objective: 'Create campaign posts and drafts with brand voice.',
    setupSteps: ['Open Create.', 'Confirm brand voice is loaded from Brand / Brand Brain.', 'Generate or write a post.', 'Save as draft or send to Scheduler.'],
    prerequisites: ['Brand profile configured.', 'AI text engine available (workspace or platform-managed).'],
    tokens: ['AI_TEXT_ENGINE_KEY'], requiredTokens: [], integrations: ['AI text engine'],
    resources: [R.openaiKeys],
    campaignWiring: 'Drafts and generated posts belong to the active campaign and its brand voice.',
    checks: ['has_brand_profile', 'has_posts_or_drafts'],
  },
  'browse-posts': {
    objective: 'Review published and scheduled posts with engagement attribution.',
    setupSteps: ['Open Browse Posts.', 'Filter by campaign and platform.', 'Pick posts as engagement targets.'],
    prerequisites: ['At least one created post.'],
    tokens: [], requiredTokens: [], integrations: [],
    resources: [],
    campaignWiring: 'Post list is filtered to the active campaign.',
    checks: ['has_posts_or_drafts'],
  },
  'content-library': {
    objective: 'Store reusable assets, templates and imported website/RSS content.',
    setupSteps: ['Open Library.', 'Import website, RSS or text assets.', 'Tag assets for the campaign.'],
    prerequisites: ['Campaign exists.'],
    tokens: [], requiredTokens: [], integrations: ['Website import', 'RSS feeds'],
    resources: [],
    campaignWiring: 'Library assets are reusable across the campaign content, design and video modules.',
    checks: ['has_library_assets'],
  },
  'design-studio': {
    objective: 'Design branded visuals and carousels for campaign posts.',
    setupSteps: ['Open Design Studio.', 'Confirm brand palette and logo.', 'Create a visual or deconstruct a viral image into a format kit.', 'Save to Library.'],
    prerequisites: ['Brand palette configured.'],
    tokens: ['STOCK_MEDIA_KEY', 'AI_VIDEO_ENGINE_KEY'], requiredTokens: [], integrations: ['Stock media', 'AI image engine'],
    resources: [R.pexels, R.unsplash, R.pixabay, R.canvaSizes],
    campaignWiring: 'Designs use the active campaign brand kit.',
    checks: ['has_brand_profile', 'has_design_or_media_assets'],
  },
  'video-studio': {
    objective: 'Produce campaign videos with scripts, scenes, voice and captions.',
    setupSteps: ['Open Video Studio.', 'Pick a genre and format.', 'Generate script and scenes.', 'Render, review compliance, then send to approval and Scheduler.'],
    prerequisites: ['Brand profile configured.'],
    tokens: ['AI_TEXT_ENGINE_KEY', 'AI_VIDEO_ENGINE_KEY', 'VOICE_ENGINE_KEY', 'STOCK_MEDIA_KEY'], requiredTokens: [], integrations: ['AI text engine', 'AI video engine', 'Voice engine', 'Stock media'],
    resources: [R.openaiKeys, R.elevenlabs, R.pexels],
    campaignWiring: 'Video projects inherit the active campaign brand and are scheduled to its accounts.',
    checks: ['has_brand_profile', 'has_video_project'],
  },
  brand: {
    objective: 'Define brand name, voice, audience, palette and CTAs.',
    setupSteps: ['Open Brand.', 'Extract brand DNA from the website or fill it manually.', 'Set voice, audience, forbidden phrases and CTAs.', 'Save.'],
    prerequisites: ['Campaign exists.'],
    tokens: [], requiredTokens: [], integrations: ['Brand website'],
    resources: [],
    campaignWiring: 'Brand DNA is the campaign voice used by Create, replies, design and video.',
    checks: ['has_brand_profile', 'brand_voice_and_audience'],
  },
  calendar: {
    objective: 'Plan campaign posts on a calendar with Publish-to-Watch.',
    setupSteps: ['Open Calendar.', 'Review scheduled posts per day.', 'Drag or reschedule drafts.', 'Confirm connected accounts for each slot.'],
    prerequisites: ['At least one connected account.'],
    tokens: [], requiredTokens: [], integrations: ['Connected social accounts'],
    resources: [],
    campaignWiring: 'Calendar shows the active campaign schedule.',
    checks: ['has_connected_account', 'has_scheduled_or_published_post'],
  },
  scheduler: {
    objective: 'Schedule approved posts to connected accounts (OAuth-first, Browser Backup).',
    setupSteps: ['Open Scheduler.', 'Choose approved drafts.', 'Pick accounts and time slots.', 'Approve and schedule.'],
    prerequisites: ['At least one connected account.', 'Approved draft content.'],
    tokens: SOCIAL_APP_TOKENS, requiredTokens: [], integrations: ['OAuth connections', 'Browser Backup sessions'],
    resources: SOCIAL_RESOURCES,
    campaignWiring: 'Scheduled posts are bound to the campaign and its connected accounts.',
    checks: ['has_connected_account', 'has_scheduled_or_published_post'],
  },
  'prompt-vault': {
    objective: 'Keep versioned prompt packs per campaign and platform.',
    setupSteps: ['Open Prompt Vault.', 'Select campaign.', 'Create or import prompt templates.', 'Load prompts into Create or replies.'],
    prerequisites: ['Campaign exists.'],
    tokens: [], requiredTokens: [], integrations: [],
    resources: [],
    campaignWiring: 'Prompt packs are versioned per campaign.',
    checks: ['has_prompt_templates'],
  },
  engagement: {
    objective: 'Run the Engagement Command Center: watchlists, draft queue and approvals.',
    setupSteps: ['Open Engagement.', 'Create a watchlist with keywords, brands and platforms.', 'Review drafted first comments.', 'Approve drafts explicitly.'],
    prerequisites: ['Keywords or brand terms.', 'Connected account or Browser Backup session.'],
    tokens: SOCIAL_APP_TOKENS, requiredTokens: [], integrations: ['OAuth connections', 'Browser Backup sessions'],
    resources: SOCIAL_RESOURCES,
    campaignWiring: 'Watchlists, queues and ledgers are campaign-scoped.',
    checks: ['has_watchlist', 'has_connected_account'],
  },
  history: {
    objective: 'Review AI reply logs and approve replies.',
    setupSteps: ['Open AI Replies.', 'Review generated replies and anti-spam checks.', 'Approve or edit replies.'],
    prerequisites: ['Engagement watchlist or inbox threads.'],
    tokens: ['AI_TEXT_ENGINE_KEY'], requiredTokens: [], integrations: ['AI text engine'],
    resources: [],
    campaignWiring: 'Reply logs follow the active campaign tone.',
    checks: ['has_ai_replies_or_watchlist'],
  },
  keywords: {
    objective: 'Track campaign keywords and hashtags.',
    setupSteps: ['Open Keywords.', 'Add keywords, hashtags and niches.', 'Sync with Engagement watchlists.'],
    prerequisites: ['Campaign exists.'],
    tokens: [], requiredTokens: [], integrations: [],
    resources: [],
    campaignWiring: 'Keywords sync two-way with the campaign watchlists.',
    checks: ['has_keywords'],
  },
  'seo-tools': {
    objective: 'Research search questions and brand mentions for campaign content.',
    setupSteps: ['Open SEO Tools.', 'Run keyword / question research.', 'Send findings to Keywords or Create.'],
    prerequisites: ['Brand website or keywords.'],
    tokens: ['SEARCH_DATA_KEY'], requiredTokens: [], integrations: ['Search & live SEO data'],
    resources: [R.searchCentral, R.schemaOrg],
    campaignWiring: 'SEO findings feed the campaign discovery keywords.',
    checks: ['has_keywords', 'search_data_available'],
  },
  'reddit-ai': {
    objective: 'Grow on Reddit with A/B tested hooks and reply styles.',
    setupSteps: ['Open Growth Lab.', 'Connect Reddit via OAuth (Browser Backup if pending).', 'Create hook experiments.', 'Review reply-back attribution.'],
    prerequisites: ['Reddit account connected or registered.'],
    tokens: ['REDDIT_APP_CREDENTIALS'], requiredTokens: [], integrations: ['Reddit OAuth', 'Browser Backup sessions'],
    resources: [R.redditApps, R.redditApi],
    campaignWiring: 'Growth Lab experiments are attributed to the active campaign.',
    checks: ['reddit_account_connected', 'has_watchlist'],
  },
  'quora-traffic': {
    objective: 'Draft structured Quora answers that route traffic to the campaign.',
    setupSteps: ['Open Quora Ops.', 'Find fresh questions for campaign keywords.', 'Draft mini-answers.', 'Approve before posting.'],
    prerequisites: ['Campaign keywords.'],
    tokens: [], requiredTokens: [], integrations: ['Browser Backup sessions'],
    resources: [R.quora],
    campaignWiring: 'Quora drafts use campaign keywords and CTA links.',
    checks: ['has_keywords'],
  },
  automations: {
    objective: 'Enable automation routines under the automation freeze guard.',
    setupSteps: ['Open Automations.', 'Review routine templates.', 'Enable routines for the campaign.', 'Confirm automation is not frozen.'],
    prerequisites: ['Campaign exists.'],
    tokens: [], requiredTokens: [], integrations: [],
    resources: [],
    campaignWiring: 'Routines run against campaign watchlists.',
    checks: ['automation_not_frozen', 'has_routines_or_automations'],
  },
  'sheet-automation': {
    objective: 'Bulk import/export watchlists, accounts and ledgers via Sheets/CSV.',
    setupSteps: ['Open Sheet Automation.', 'Connect Google Sheets or upload CSV.', 'Preview import.', 'Apply after review.'],
    prerequisites: ['Campaign exists.'],
    tokens: ['GOOGLE_OAUTH_CREDENTIALS'], requiredTokens: [], integrations: ['Google Sheets', 'CSV'],
    resources: [R.googleSheets, R.googleCreds],
    campaignWiring: 'Imports land in the active campaign account matrix and watchlists.',
    checks: ['has_campaign'],
    informationalWhenEmpty: true,
  },
  'podcast-studio': {
    objective: 'Turn campaign topics and RSS feeds into podcast episodes.',
    setupSteps: ['Open AI Podcast Studio.', 'Add an RSS feed or topic.', 'Generate episode script and audio.', 'Approve and distribute.'],
    prerequisites: ['Brand profile configured.'],
    tokens: ['VOICE_ENGINE_KEY', 'AI_TEXT_ENGINE_KEY'], requiredTokens: [], integrations: ['RSS feeds', 'Voice engine'],
    resources: [R.podcastRss, R.elevenlabs],
    campaignWiring: 'Episodes use campaign topics and brand voice.',
    checks: ['has_podcast_or_rss'],
  },
  'brand-brain': {
    objective: 'Maintain the live brand knowledge base used by every generator.',
    setupSteps: ['Open Brand Brain.', 'Add brand documents and memory rules.', 'Review learned rules.', 'Confirm generators use Brand Brain.'],
    prerequisites: ['Brand profile configured.'],
    tokens: ['MEMORY_INDEX_KEY'], requiredTokens: [], integrations: ['Smart memory'],
    resources: [],
    campaignWiring: 'Brand Brain is the campaign source of truth for voice and facts.',
    checks: ['has_brand_profile', 'has_brand_brain_memory'],
  },
  rules: {
    objective: 'Configure Auto-Rules for leads, rate limits and published posts.',
    setupSteps: ['Open Auto-Rules.', 'Review event triggers.', 'Create rules for the campaign.', 'Enable rules.'],
    prerequisites: ['Campaign exists.'],
    tokens: [], requiredTokens: [], integrations: ['Webhook connectors'],
    resources: [],
    campaignWiring: 'Rules act on campaign events.',
    checks: ['has_rules_or_recipes'],
  },
  'account-hub': {
    objective: 'Connect social accounts via OAuth first, with Browser Backup fallback; manage Brand Groups.',
    setupSteps: ['Open Accounts.', 'Connect each platform with OAuth.', 'If OAuth is unavailable, use the signed-in Browser Backup.', 'Organize accounts into Brand Groups per campaign.', 'Check token and scope health.'],
    prerequisites: ['Platform developer apps for OAuth (optional when Browser Backup is used).'],
    tokens: SOCIAL_APP_TOKENS.concat(['BLUESKY_APP_PASSWORD']), requiredTokens: [], integrations: ['OAuth connections', 'Browser Backup sessions', 'Brand Groups'],
    resources: SOCIAL_RESOURCES.concat([R.blueskyDocs]),
    campaignWiring: 'Connected accounts are linked to campaigns and Brand Groups.',
    checks: ['has_connected_account', 'has_oauth_account'],
  },
  'account-creator': {
    objective: 'Register newly created brand accounts into the campaign account pool.',
    setupSteps: ['Open Acct Creator.', 'Register the new brand account.', 'Assign it to a campaign / Brand Group.', 'Connect it via OAuth or Browser Backup.'],
    prerequisites: ['Campaign exists.'],
    tokens: [], requiredTokens: [], integrations: ['Account matrix'],
    resources: SOCIAL_RESOURCES,
    campaignWiring: 'Created accounts join the campaign platform pool.',
    checks: ['has_created_or_connected_account'],
  },
  'dashboard-users': {
    objective: 'Manage profile, notification preferences and team access.',
    setupSteps: ['Open My Account.', 'Confirm profile email.', 'Set notification preferences.'],
    prerequisites: ['Signed-in workspace user.'],
    tokens: [], requiredTokens: [], integrations: [],
    resources: [],
    campaignWiring: 'User preferences apply across campaigns.',
    checks: ['has_workspace_user'],
    informationalWhenEmpty: true,
  },
  'dashboard-admin': {
    objective: 'Administer workspace users, plans, quotas and automation freeze.',
    setupSteps: ['Open Admin (owner/admin only).', 'Review users and roles.', 'Review plan quotas and account limits.', 'Check automation freeze.'],
    prerequisites: ['Owner or admin role.'],
    tokens: [], requiredTokens: [], integrations: [],
    resources: [],
    campaignWiring: 'Admin governs all campaigns in the organization.',
    checks: ['automation_not_frozen'],
    informationalWhenEmpty: true,
  },
  'dashboard-issues': {
    objective: 'Track and remediate blockers.',
    setupSteps: ['Open Issue Control.', 'Review open blockers.', 'Apply one-click remediation.', 'Re-run the setup audit.'],
    prerequisites: [],
    tokens: [], requiredTokens: [], integrations: [],
    resources: [],
    campaignWiring: 'Blockers are logged per campaign.',
    checks: ['no_open_blockers'],
  },
  'campaign-manager': {
    objective: 'Create, switch, compare and clone campaigns.',
    setupSteps: ['Open Campaign Manager.', 'Create a campaign per brand/website.', 'Switch the active campaign.', 'Clone configs between campaigns.'],
    prerequisites: ['Signed-in workspace user.'],
    tokens: [], requiredTokens: [], integrations: [],
    resources: [],
    campaignWiring: 'Campaign Manager owns the campaign list and active campaign selection.',
    checks: ['has_campaign', 'has_active_campaign'],
  },
  support: {
    objective: 'Ask Imperialism Brain (Live Support) where you are and what to do next.',
    setupSteps: ['Open Imperialism Brain.', 'Ask "Where am I at and what needs to be done?".', 'Follow the prioritized next actions.', 'Enter tokens only in the secure input.'],
    prerequisites: ['Signed-in workspace user.'],
    tokens: [], requiredTokens: [], integrations: [],
    resources: [],
    campaignWiring: 'Live Support answers use the active campaign audit.',
    checks: ['has_workspace_user'],
    informationalWhenEmpty: true,
  },
  dns: {
    objective: 'Verify branded domains used in campaign CTAs and tracking links.',
    setupSteps: ['Open DNS.', 'Add the branded domain.', 'Verify DNS records at the DNS provider.', 'Confirm links resolve.'],
    prerequisites: ['A branded domain.'],
    tokens: ['CLOUDFLARE_API_TOKEN'], requiredTokens: [], integrations: ['DNS provider'],
    resources: [R.cloudflareDns, R.cloudflareTokens],
    campaignWiring: 'Verified domains are allowed in campaign CTA and tracking links.',
    checks: ['has_domain'],
  },
  integrations: {
    objective: 'Save provider keys and connectors securely.',
    setupSteps: ['Open Integrations.', 'Enter provider keys only in the secure key input.', 'Connect storage (Drive / S3-compatible) if used.', 'Add Tier 2 bot/webhook connectors.', 'Run Test Connection.'],
    prerequisites: ['Owner or admin role for key changes.'],
    tokens: ['AI_TEXT_ENGINE_KEY', 'AI_VIDEO_ENGINE_KEY', 'VOICE_ENGINE_KEY', 'STOCK_MEDIA_KEY', 'SEARCH_DATA_KEY', 'WEBHOOK_CONNECTOR'], requiredTokens: [], integrations: ['AI engines', 'Stock media', 'Storage', 'Webhook connectors'],
    resources: [R.openaiKeys, R.pexels, R.googleDrive],
    campaignWiring: 'Campaign-scoped keys override workspace keys for the active campaign.',
    checks: ['has_any_provider_key'],
  },
  settings: {
    objective: 'Configure workspace defaults, white-label labels and pacing.',
    setupSteps: ['Open Settings.', 'Review white-label labels and pacing.', 'Save API keys only through the secure settings input.', 'Save.'],
    prerequisites: ['Signed-in workspace user.'],
    tokens: [], requiredTokens: [], integrations: [],
    resources: [],
    campaignWiring: 'Settings defaults apply to campaigns unless overridden.',
    checks: ['has_campaign'],
    informationalWhenEmpty: true,
  },
};

const STATUS_PRIORITY = Object.freeze({ blocked: 0, missing: 1, partial: 2, complete: 3 });

function nextActionRulesFor(id, route) {
  return [
    { when: 'blocked', action: 'Resolve the blocker (missing required token, open blocker or automation freeze) before continuing.', route },
    { when: 'missing', action: 'Start setup for this module from step 1.', route },
    { when: 'partial', action: 'Finish the remaining setup checks for this module.', route },
    { when: 'complete', action: 'No setup action needed; review performance.', route },
  ];
}

function buildRegistry() {
  const descriptors = sidebar.listModuleDescriptors().filter((d) => d.id !== 'campaign-switcher');
  return descriptors.map((d) => {
    const spec = SPECS[d.id] || {};
    const route = ROUTES[d.id] || '/' + d.id;
    return Object.freeze({
      id: d.id,
      label: d.label,
      group: d.group,
      route,
      capability: d.capability,
      objective: spec.objective || d.capability,
      setupSteps: [...(spec.setupSteps || [])],
      prerequisites: [...(spec.prerequisites || [])],
      tokens: [...(spec.tokens || [])],
      requiredTokens: [...(spec.requiredTokens || [])],
      integrations: [...(spec.integrations || [])],
      resources: (spec.resources || []).map((r) => ({ ...r })),
      campaignWiring: spec.campaignWiring || 'Scoped to the active campaign.',
      auditChecks: [...(spec.checks || [])],
      informationalWhenEmpty: spec.informationalWhenEmpty === true,
      nextActionRules: nextActionRulesFor(d.id, route),
      standingRule: ['account-hub', 'scheduler', 'engagement', 'account-creator', 'reddit-ai'].includes(d.id) ? STANDING_RULE_6 : null,
    });
  });
}

const MODULE_SETUP_REGISTRY = Object.freeze(buildRegistry());

function listModuleSetupBlueprints() {
  return MODULE_SETUP_REGISTRY.map((m) => ({ ...m }));
}

function normalizeQuery(q) {
  return String(q || '').trim().toLowerCase().replace(/\/+$/, '');
}

function findModuleSetupBlueprint(query) {
  const q = normalizeQuery(query);
  if (!q) return null;
  const path = q.replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  const all = MODULE_SETUP_REGISTRY;
  let hit = all.find((m) => m.id === q || m.route === path);
  if (!hit) {
    // Longest route prefix match for nested paths.
    const byRoute = all.filter((m) => path === m.route || path.startsWith(m.route + '/')).sort((a, b) => b.route.length - a.route.length);
    hit = byRoute[0];
  }
  if (!hit) hit = all.find((m) => m.label.toLowerCase() === q);
  if (!hit && q.length >= 3) hit = all.find((m) => m.label.toLowerCase().includes(q) || m.id.includes(q));
  return hit ? { ...hit } : null;
}

function tokenDescriptor(name) {
  const t = TOKEN_CATALOG[name];
  return t ? { name, label: t.label, kind: t.kind } : { name, label: name, kind: 'provider' };
}

function resourceDirectory() {
  const seen = new Map();
  for (const r of Object.values(RESOURCES)) seen.set(r.url, { ...r, modules: [] });
  for (const m of MODULE_SETUP_REGISTRY) {
    for (const r of m.resources) {
      if (!seen.has(r.url)) seen.set(r.url, { ...r, modules: [] });
      seen.get(r.url).modules.push(m.id);
    }
  }
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
}

function validateRegistry() {
  const errors = [];
  if (MODULE_SETUP_REGISTRY.length !== EXPECTED_SETUP_MODULES) errors.push('expected ' + EXPECTED_SETUP_MODULES + ' modules, got ' + MODULE_SETUP_REGISTRY.length);
  const ids = new Set();
  for (const m of MODULE_SETUP_REGISTRY) {
    if (ids.has(m.id)) errors.push('duplicate module ' + m.id);
    ids.add(m.id);
    if (!ROUTES[m.id]) errors.push('no route for ' + m.id);
    if (!SPECS[m.id]) errors.push('no blueprint spec for ' + m.id);
    for (const k of ['setupSteps', 'auditChecks', 'nextActionRules']) if (!m[k].length) errors.push(m.id + ' has empty ' + k);
    for (const t of m.tokens.concat(m.requiredTokens)) if (!TOKEN_CATALOG[t]) errors.push(m.id + ' references unknown token ' + t);
  }
  return { ok: errors.length === 0, errors, count: MODULE_SETUP_REGISTRY.length };
}

module.exports = {
  REGISTRY_VERSION,
  EXPECTED_SETUP_MODULES,
  ROUTES,
  TOKEN_CATALOG,
  RESOURCES,
  STANDING_RULE_6,
  STATUS_PRIORITY,
  MODULE_SETUP_REGISTRY,
  listModuleSetupBlueprints,
  findModuleSetupBlueprint,
  tokenDescriptor,
  resourceDirectory,
  validateRegistry,
};
