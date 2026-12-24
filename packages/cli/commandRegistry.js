/**
 * Social Imperialism — Official Unified CLI Command Registry (Imperial Studio CLI)
 * Shared by:
 *   1. Terminal CLI binary (`packages/cli/bin/si.js` / `si`)
 *   2. HTTP CLI Discovery & Execution API (`GET /api/cli` & `POST /api/cli/run`)
 *
 * Direct, scriptable CLI workflows against https://socialimperialism.com
 * (or any local/custom SI_API_URL).
 */

const CLI_COMMANDS = [
  {
    name: 'extract_brand_dna',
    cli: 'si brand extract <url>',
    category: 'Brand & Campaigns',
    description: 'Scrape a website URL and extract Brand DNA (logo, 3-color palette, audience, products, topics, rotating CTAs).',
    argsSchema: { url: 'string (required)' },
  },
  {
    name: 'generate_30day_campaign',
    cli: 'si campaign generate --days 30 [--url <url>]',
    category: 'Brand & Campaigns',
    description: 'Generate a 7-to-30-day branded social media campaign using Brand DNA and active Brand-Token Layouts.',
    argsSchema: { websiteUrl: 'string (optional)', days: 'number (default: 30)' },
  },
  {
    name: 'list_brand_layouts',
    cli: 'si brand layouts',
    category: 'Brand & Campaigns',
    description: 'List all 27+ Brand-Token Layouts (Using / Not Using pools across Graphic, Carousel, and 9:16 Video).',
    argsSchema: {},
  },
  {
    name: 'generate_notebook_infographic',
    cli: 'si notebook infographic --topic "<topic>" [--url <url>]',
    category: 'Creative Studio',
    description: 'Research a topic, notes, or URL through the Notebook Infographic Maker and produce a Brand-Token SVG Infographic plus optional AI Studio Poster.',
    argsSchema: { topic: 'string (required)', sourceUrl: 'string', sourceText: 'string', style: 'string', includeAiPoster: 'boolean' },
  },
  {
    name: 'generate_notebook_audio',
    cli: 'si notebook audio --title "<title>" [--url <url>]',
    category: 'Creative Studio',
    description: 'Synthesize a playable 2-host Notebook Audio Overview podcast (WAV) from any topic, brief, or website URL with chapters and promo caption.',
    argsSchema: { title: 'string (required)', sourceUrl: 'string', sourceText: 'string', tone: 'string' },
  },
  {
    name: 'url_to_video_ad',
    cli: 'si video url-to-ad <url> [--stage BOFU]',
    category: 'Video Studio',
    description: 'Scrape a product/landing page URL and generate batch Hook-Problem-Solution-CTA video ad scripts.',
    argsSchema: { url: 'string (required)', funnelStage: 'string (default: BOFU)' },
  },
  {
    name: 'create_video_project',
    cli: 'si video create --title "<title>" --script "<script>" [--mode talking_head]',
    category: 'Video Studio',
    description: 'Create a Talking-Head, Audiogram, AI Avatar, or Viral Format (tier_list, green_screen, do_dont, buy_pass) video project.',
    argsSchema: { title: 'string (required)', scriptText: 'string (required)', mode: 'string', formatTemplate: 'string', isAiGenerated: 'boolean' },
  },
  {
    name: 'discover_viral_outliers',
    cli: 'si video outliers "<query>" [--min-views 50000]',
    category: 'Video Studio',
    description: 'Search viral outlier short-form videos by topic and minimum view threshold.',
    argsSchema: { query: 'string (required)', minViews: 'number (default: 50000)' },
  },
  {
    name: 'evaluate_video_originality',
    cli: 'si video originality [--genre educational_explainer] [--platform youtube_shorts]',
    category: 'Video Studio',
    description: 'Run the deterministic 2026 7-Platform Originality & Pass-Everywhere evaluator (Originality Score >= 80, Universal Score >= 85, per-platform fixes).',
    argsSchema: { genre: 'string', targetPlatform: 'string', durationSec: 'number', rawClipPct: 'number', humanFacePct: 'number', voiceoverPct: 'number' },
  },
  {
    name: 'generate_viral_video_manifest',
    cli: 'si video blueprint --topic "<topic>" [--genre educational_explainer] [--aspect 9:16]',
    category: 'Video Studio',
    description: 'Run the 5-Agent Autonomous Media Director to produce a 10-genre V1-V5/A1-A6 cue sheet and Strict JSON Non-A-Roll Manifest (A_ROLL_AI_MANAGED protected, Free Stock first, Kie AI capped).',
    argsSchema: { topic: 'string (required)', script: 'string', genre: 'string', deliverable: 'string', aspectRatio: 'string', durationSec: 'number' },
  },
  {
    name: 'run_autonomous_video_crew',
    cli: 'si video crew --topic "<topic>" [--genre educational_explainer] [--auto-queue]',
    category: 'Video Studio',
    description: 'Hands-free 5-Agent autonomous video production: builds a 7-platform compliant blueprint, fetches Tier-1 free stock, and queues draft/scheduled post with AI disclosure.',
    argsSchema: { topic: 'string', genre: 'string', durationSec: 'number', autoQueue: 'boolean' },
  },
  {
    name: 'generate_code_motion_explainer',
    cli: 'si video explainer --topic "<topic>" [--style spatial-glass-tour] [--aspect 9:16]',
    category: 'Video Studio',
    description: 'Generate a deterministic 1080p pure-code explainer storyboard (24 styles, $0 AI video API cost), Visual Readcheck QA, procedural SFX cues, and standalone HTML5 scene.',
    argsSchema: { topic: 'string (required)', styleId: 'string', genre: 'string', aspectRatio: '9:16|16:9', durationSec: 'number' },
  },
  {
    name: 'run_code_motion_readcheck',
    cli: 'si video readcheck [--aspect 9:16]',
    category: 'Video Studio',
    description: 'Run automated Visual Readcheck QA (Safe Zone containment, pairwise text IoU overlap, WCAG AA contrast >= 4.5:1, and beat pacing).',
    argsSchema: { aspectRatio: '9:16|16:9', storyboard: 'object' },
  },
  {
    name: 'schedule_post_with_ai_disclosure',
    cli: 'si schedule --platforms instagram,youtube,linkedin --text "<caption...>" [--video <url>] [--ai-video]',
    category: 'Publishing & Inbox',
    description: 'Schedule or publish a multi-network post with mandatory Meta/YouTube/LinkedIn/TikTok AI Video Disclosure flags.',
    argsSchema: { content: 'string (required)', platforms: 'string[] (required)', mediaUrl: 'string', scheduledFor: 'string', isAiVideo: 'boolean', aiDisclosureConfirmed: 'boolean' },
  },
  {
    name: 'list_planner_posts',
    cli: 'si planner list [--status all]',
    category: 'Publishing & Inbox',
    description: 'List scheduled and published posts from the Imperial Content Planner.',
    argsSchema: { status: 'string (default: all)' },
  },
  {
    name: 'list_inbox_threads',
    cli: 'si inbox list [--status open]',
    category: 'Publishing & Inbox',
    description: 'List conversations in the Unified Social Inbox.',
    argsSchema: { status: 'string (default: open)' },
  },
  {
    name: 'reply_inbox_thread',
    cli: 'si inbox reply --thread <threadId> --body "<reply>"',
    category: 'Publishing & Inbox',
    description: 'Send a public reply or internal team note on an Inbox thread.',
    argsSchema: { threadId: 'string (required)', body: 'string (required)', direction: 'string (default: outbound)' },
  },
  {
    name: 'get_video_analytics',
    cli: 'si analytics',
    category: 'Analytics & Reports',
    description: 'Get cross-platform short-form video performance, hook-rate, retention, format, and funnel attribution.',
    argsSchema: {},
  },
  {
    name: 'get_white_label_report',
    cli: 'si report [--brand "<name>"]',
    category: 'Analytics & Reports',
    description: 'Fetch white-label cross-channel KPIs, best-time heatmap, and competitor benchmarks.',
    argsSchema: { brandName: 'string' },
  },
  {
    name: 'run_local_maps_lead_sweep',
    cli: 'si leads sweep --query "<niche>" --location "<city>" [--coverage quick] [--limit 10] [--emails]',
    category: 'Growth & Intelligence',
    description: 'Discover real local B2B business leads by niche and city or Geo-Grid, score 0-100 Local SEO gaps, and optionally enrich public website emails safely.',
    argsSchema: { query: 'string (required)', location: 'string (required)', coverage: 'quick|standard|grid', limit: 'number', radiusKm: 'number', extractEmails: 'boolean' },
  },
  {
    name: 'analyze_local_maps_leads',
    cli: 'si leads analyze --job <jobId>',
    category: 'Growth & Intelligence',
    description: 'Synthesize local market pain points, an authority social post, an infographic brief, and cold outreach first lines from a completed Local Maps job.',
    argsSchema: { jobId: 'string (required)' },
  },
  {
    name: 'run_seo_war_room_specialist',
    cli: 'si seo run --specialist seo-snippet-hunter --input "<topic or url>"',
    category: 'Growth & Intelligence',
    description: 'Run one of Social Imperialism\'s 10 SEO War Room specialists using brand memory.',
    argsSchema: { specialistId: 'string (default: seo-snippet-hunter)', input: 'string (required)' },
  },
  {
    name: 'ask_imperialism_brain',
    cli: 'si brain ask "<question>"',
    category: 'Growth & Intelligence',
    description: 'Query Social Imperialism\'s Blueprint Brain & Brand Memory for verified answers on modules, workflows, skills, and strategy.',
    argsSchema: { question: 'string (required)' },
  },
  {
    name: 'audit_all_isolated_profiles',
    cli: 'si profiles audit [--max 36]',
    category: 'Multi-Account Isolation',
    description: 'Run concurrent Bulk Audit across up to 36 isolated profiles (partitions, proxies, leak guard, standing rules).',
    argsSchema: { maxProfiles: 'number (default: 36)' },
  },
  {
    name: 'run_deepsleep_sweep',
    cli: 'si profiles sleep [--idle-minutes 10]',
    category: 'Multi-Account Isolation',
    description: 'Suspend idle isolated account sessions to reclaim RAM (wakes automatically on demand or @mention).',
    argsSchema: { idleMinutes: 'number (default: 10)', forceAllIdle: 'boolean' },
  },
  {
    name: 'list_approval_cards',
    cli: 'si approvals list [--status pending]',
    category: 'Multi-Account Isolation',
    description: 'List Cross-Room Account-Badged Approval Cards awaiting human Allow/Deny sign-off.',
    argsSchema: { status: 'pending|approved|denied|all' },
  },
  {
    name: 'webdav_encrypted_sync',
    cli: 'si webdav sync [--action status|test|push|pull]',
    category: 'Multi-Account Isolation',
    description: 'Manage AES-256-GCM encrypted WebDAV configuration backup and restore.',
    argsSchema: { action: 'status|test|push|pull' },
  },
  {
    name: 'ocr_engine_status',
    cli: 'si ocr status',
    category: 'Document Vision OCR',
    description: 'Inspect Imperial Document & Vision OCR engine tier (Desktop Local Offline vs Cloud Vision), supported formats, and telemetry.',
    argsSchema: {},
  },
  {
    name: 'ocr_scan_document',
    cli: 'si ocr scan --file <path> [--mode standard|brand_doc|competitor_teardown|thumbnail_audit] [--lang auto]',
    category: 'Document Vision OCR',
    description: 'Parse any image, PDF, menu, pricing table, competitor ad screenshot, or thumbnail into reading-order Markdown, structured tables, layout blocks, and teardown/audit scores.',
    argsSchema: { fileBase64: 'string', mimeType: 'string', fileName: 'string', rawText: 'string', mode: 'standard|brand_doc|competitor_teardown|thumbnail_audit', languageHint: 'string' },
  },
  {
    name: 'ocr_send_to_brand',
    cli: 'si ocr to-brand --scan <scanId>',
    category: 'Document Vision OCR',
    description: 'Chunk and push a completed OCR scan directly into Brand Command Center and Imperial Smart Memory (RAG).',
    argsSchema: { scanId: 'string (required)' },
  },
  {
    name: 'live_data_status',
    cli: 'si data status',
    category: 'Live Data Gateway',
    description: 'Check Social Imperialism Live Data Gateway routing mode (Own-Key First vs Metered), plan budget, and monthly spend.',
    argsSchema: {},
  },
  {
    name: 'live_data_seo',
    cli: 'si data seo --keyword "<keyword>" [--domain "<domain>"]',
    category: 'Live Data Gateway',
    description: 'Pull live Google SERP rankings, related queries, and domain rank telemetry via Own-Key First -> Metered Gateway.',
    argsSchema: { keyword: 'string', domain: 'string', limit: 'number' },
  },
  {
    name: 'live_data_enrich',
    cli: 'si data enrich --domain "<domain>" [--name "<fullName>"] [--email "<email>"]',
    category: 'Live Data Gateway',
    description: 'Find and live-verify a B2B work email address for a discovered lead with hard per-plan cost caps.',
    argsSchema: { fullName: 'string', domain: 'string', email: 'string', linkedinUrl: 'string' },
  },
  {
    name: 'live_data_ads',
    cli: 'si data ads --query "<topic or brand>" [--platform all|tiktok|instagram|youtube|meta]',
    category: 'Live Data Gateway',
    description: 'Pull live viral short-form video outliers and competitor Meta Ad Library creative signals into Video Studio.',
    argsSchema: { query: 'string (required)', platform: 'all|tiktok|instagram|youtube|meta', limit: 'number' },
  },
  {
    name: 'generate_production_cue_sheet',
    cli: 'si video cue-sheet <projectId>',
    category: 'Video Studio',
    description: 'Generate the production cue sheet (timed scenes, visuals, captions, audio) for a Video Studio project.',
    argsSchema: { projectId: 'string (required)' },
  },
  {
    name: 'generate_media_routing_manifest',
    cli: 'si video media-manifest <projectId>',
    category: 'Video Studio',
    description: 'Build the cost-optimized media routing manifest for a Video Studio project (own media and free stock first).',
    argsSchema: { projectId: 'string (required)' },
  },
  {
    name: 'search_free_stock_media',
    cli: 'si media stock <query>',
    category: 'Creative Studio',
    description: 'Search free stock media across configured stock libraries for B-roll and post visuals.',
    argsSchema: { query: 'string (optional)', aspectRatio: 'string (optional)' },
  },
  {
    name: 'cmo_calendar_plan',
    cli: 'si calendar plan --days 7',
    category: 'Publishing & Inbox',
    description: 'Generate a 7, 14, or 30-day AI content plan as draft calendar slots using the workspace Brand Context.',
    argsSchema: { days: '7 | 14 | 30 (optional)', platforms: 'string[] (optional)', timezone: 'IANA timezone (optional)' },
  },
  {
    name: 'check_video_compliance',
    cli: 'si video compliance <projectId>',
    category: 'Video Studio',
    description: 'Run the Compliance Gate and format blueprint checks for a Video Studio project.',
    argsSchema: { projectId: 'string (required)' },
  },
  {
    name: 'cos_command',
    description: 'Run a Chief of Staff executive directive (plan_only, execute, approve, reject, rollback)',
    argsSchema: { prompt: 'string (<= 4000 chars)', mode: 'plan_only|execute|approve|reject|rollback', runId: 'string (optional)', campaignId: 'string (optional)' },
  },
  {
    name: 'cos_morning_brief',
    description: 'Run the Chief of Staff Morning Command Brief proactive routine',
    argsSchema: { campaignId: 'string (optional)' },
  },
  {
    name: 'cos_live_diagnose',
    description: 'Run proactive LIVE SUPPORT diagnostics across OAuth, Verified Nodes, queues, and storage',
    argsSchema: { campaignId: 'string (optional)' },
  },
  {
    name: 'cos_routines',
    description: 'List, create, or run proactive Chief of Staff routines',
    argsSchema: { op: 'list|create|run', routineId: 'string (optional)', name: 'string (optional)', schedule: 'manual|hourly|6h|12h|daily|weekly', commandPrompt: 'string (<= 4000 chars)' },
  },
  {
    name: 'oauth_audit',
    cli: 'si oauth audit [--campaign <campaignId>]',
    category: 'OAuth Intelligence',
    description: 'Run the 6-point OAuth preflight & blocker matrix for a campaign',
    argsSchema: { campaignId: 'string (optional)', redirectUri: 'string (optional)' },
  },
  {
    name: 'oauth_discover',
    cli: 'si oauth discover [--campaign <campaignId>] [--apply]',
    category: 'OAuth Intelligence',
    description: 'Deep Account Discovery + Brand Group match preview (non-destructive; --apply saves additions)',
    argsSchema: { campaignId: 'string (optional)', apply: 'boolean (optional)' },
  },
  {
    name: 'oauth_test',
    cli: 'si oauth test [--campaign <campaignId>] [--mode read|draft|publish]',
    category: 'OAuth Intelligence',
    description: 'Run the E2E OAuth smoke test harness (draft/publish modes require Decision Card approval)',
    argsSchema: { campaignId: 'string (optional)', mode: 'read|draft|publish', approvalRunId: 'string (optional)' },
  },
  {
    name: 'oauth_setup_guide',
    cli: 'si oauth setup-guide [platform...]',
    category: 'OAuth Intelligence',
    description: 'Generate developer console setup guides (redirect URIs, scopes, env key names) from the canonical registry',
    argsSchema: { platforms: 'string[] (optional)', platform: 'string (optional)' },
  },
  {
    name: 'oauth_refresh',
    cli: 'si oauth refresh [--campaign <campaignId>]',
    category: 'OAuth Intelligence',
    description: 'Run a safe token refresh wave for expiring accounts (respects automation freeze)',
    argsSchema: { campaignId: 'string (optional)' },
  },
  {
    name: 'commando_watchlist',
    cli: 'si commando watchlist [list|create|update] [--id <watchlistId>]',
    category: 'Engagement Commando',
    description: 'Create, list or update campaign Commando watchlists (niches, keywords, brands, accounts, platforms, schedule)',
    argsSchema: { op: 'list|create|update', id: 'string (optional)', name: 'string (optional)', keywords: 'string[] (optional)', platforms: 'string[] (optional)', schedule: 'string (optional, @every 30m or 5-field cron)', mode: 'draft_first|auto_approved', confirmCritical: 'boolean (required true for auto_approved)' },
  },
  {
    name: 'commando_sweep',
    cli: 'si commando sweep <watchlistId> [--dry-run]',
    category: 'Engagement Commando',
    description: 'Trigger an immediate first-comment discovery and draft/reply sweep (423 when automation is frozen)',
    argsSchema: { watchlistId: 'string', dryRun: 'boolean (optional)', mode: 'draft_first|auto_approved', confirmCritical: 'boolean (required true for auto_approved)' },
  },
  {
    name: 'commando_queue',
    cli: 'si commando queue [--status pending|approved|rejected|all]',
    category: 'Engagement Commando',
    description: 'Inspect pending draft comments awaiting approval',
    argsSchema: { status: 'pending|approved|rejected|all', limit: 'number (optional)' },
  },
  {
    name: 'commando_approve',
    cli: 'si commando approve <draftId> [--reject] [--batch <draftId...>]',
    category: 'Engagement Commando',
    description: 'Approve or reject queued drafts (batch approval requires confirmCritical)',
    argsSchema: { draftId: 'string', draftIds: 'string[] (optional batch)', action: 'approve|reject', confirmCritical: 'boolean (required true for batch approve)' },
  },
  {
    name: 'commando_ledger',
    cli: 'si commando ledger [--platform <platform>]',
    category: 'Engagement Commando',
    description: 'Inspect deduplication and reply history with anti-spam stats',
    argsSchema: { platform: 'string (optional)', limit: 'number (optional)', offset: 'number (optional)' },
  },
  {
    name: 'commando_diagnose',
    cli: 'si commando diagnose',
    category: 'Engagement Commando',
    description: 'Run 23-platform readiness, OAuth/browser transport and rate-limit diagnostics',
    argsSchema: { campaignId: 'string (optional)' },
  },
  {
    name: 'commando_analytics',
    cli: 'si commando analytics [--range 7d|30d|90d]',
    category: 'Engagement Commando',
    description: 'Show campaign Commando metrics, Publish-to-Watch queue and shared rate-budget utilization',
    argsSchema: { range: '7d|30d|90d', platform: 'string (optional)' },
  },
  {
    name: 'commando_modules',
    cli: 'si commando modules [moduleId]',
    category: 'Engagement Commando',
    description: 'List the 32-module Commando capability map or show one module live Commando context',
    argsSchema: { moduleId: 'string (optional)' },
  },
  {
    name: 'commando_onboard',
    cli: 'si commando onboard <start|status|resume|launch> [--session <sessionId>]',
    category: 'Engagement Commando',
    description: 'Start, inspect, resume or launch an onboarding session. Never accepts secrets as arguments (use the secure-input dialog)',
    argsSchema: { op: 'start|status|resume|launch', sessionId: 'string (optional)', mode: 'draft_first|auto_approved', confirmCritical: 'boolean (required true for auto_approved)' },
  },
];

async function executeCliCommand(name, args = {}, apiCall) {
  switch (name) {
    case 'commando_watchlist': {
      const op = String(args.op || 'list').toLowerCase();
      if (op === 'create') return apiCall('/api/commando/watchlists', 'POST', args);
      if (op === 'update') return apiCall('/api/commando/watchlists/' + encodeURIComponent(String(args.id || args.watchlistId || '')), 'PATCH', args);
      return apiCall('/api/commando/watchlists' + (args.campaignId ? '?campaignId=' + encodeURIComponent(args.campaignId) : ''), 'GET');
    }
    case 'commando_sweep':
      return apiCall('/api/commando/watchlists/' + encodeURIComponent(String(args.watchlistId || args.id || '')) + '/run', 'POST', { dryRun: args.dryRun === true, mode: typeof args.mode === 'string' ? args.mode : undefined, confirmCritical: args.confirmCritical === true ? true : undefined, candidates: args.candidates });
    case 'commando_queue':
      return apiCall('/api/commando/queue?status=' + encodeURIComponent(String(args.status || 'pending')), 'GET');
    case 'commando_approve': {
      const reject = String(args.action || '').toLowerCase() === 'reject' || args.reject === true;
      const id = encodeURIComponent(String(args.draftId || args.id || (Array.isArray(args.draftIds) ? args.draftIds[0] : '') || ''));
      return apiCall('/api/commando/queue/' + id + '/' + (reject ? 'reject' : 'approve'), 'POST', { draftIds: Array.isArray(args.draftIds) ? args.draftIds : undefined, confirmCritical: args.confirmCritical === true ? true : undefined });
    }
    case 'commando_ledger':
      return apiCall('/api/commando/ledger' + (args.platform ? '?platform=' + encodeURIComponent(String(args.platform)) : ''), 'GET');
    case 'commando_diagnose':
      return apiCall('/api/commando/diagnostics', 'GET');
    case 'commando_analytics':
      return apiCall('/api/commando/analytics?range=' + encodeURIComponent(String(args.range || '30d')), 'GET');
    case 'commando_modules':
      if (args.moduleId) return apiCall('/api/commando/modules/' + encodeURIComponent(String(args.moduleId)), 'GET');
      return apiCall('/api/commando/modules/campaign-switcher', 'GET');
    case 'commando_onboard': {
      const secretArg = Object.keys(args || {}).find((k) => /(secret|token|password|api_?key|client_?id|credential)/i.test(k));
      if (secretArg) throw new Error('Secrets are not accepted as CLI arguments. Use the secure-input dialog.');
      const op = String(args.op || 'status').toLowerCase();
      const sid = encodeURIComponent(String(args.sessionId || ''));
      if (op === 'start') return apiCall('/api/commando/onboarding/start', 'POST', { source: 'cli' });
      if (op === 'resume') return apiCall('/api/commando/onboarding/' + sid + '/provision', 'POST', {});
      if (op === 'launch') return apiCall('/api/commando/onboarding/' + sid + '/launch', 'POST', { mode: typeof args.mode === 'string' ? args.mode : undefined, confirmCritical: args.confirmCritical === true ? true : undefined });
      return apiCall('/api/commando/onboarding/' + sid, 'GET');
    }
    case 'extract_brand_dna':
      return apiCall('/api/studio/brand-dna/extract', 'POST', { url: args.url });
    case 'generate_30day_campaign':
      return apiCall('/api/studio/campaigns/generate-30-day', 'POST', args);
    case 'list_brand_layouts':
      return apiCall('/api/studio/layouts', 'GET');
    case 'generate_notebook_infographic':
      return apiCall('/api/studio/infographic/generate', 'POST', args);
    case 'generate_notebook_audio':
      return apiCall('/api/studio/notebook-audio/generate', 'POST', args);
    case 'url_to_video_ad':
      return apiCall('/api/studio/video/url-to-ad', 'POST', args);
    case 'create_video_project':
      return apiCall('/api/studio/video/projects', 'POST', args);
    case 'discover_viral_outliers':
      return apiCall(`/api/studio/video/outliers?q=${encodeURIComponent(args.query || 'marketing')}&minViews=${args.minViews || 50000}`, 'GET');
    case 'evaluate_video_originality':
      return apiCall('/api/invoke/evaluate-video-originality', 'POST', { args: [args] });
    case 'generate_viral_video_manifest':
      return apiCall('/api/invoke/generate-viral-video-blueprint', 'POST', { args: [args] });
    case 'run_autonomous_video_crew':
      return apiCall('/api/invoke/run-autonomous-video-crew', 'POST', { args: [args] });
    case 'generate_code_motion_explainer':
      return apiCall('/api/invoke/generate-code-motion-explainer', 'POST', { args: [args] });
    case 'run_code_motion_readcheck':
      return apiCall('/api/invoke/run-code-motion-readcheck', 'POST', { args: [args] });
    case 'schedule_post_with_ai_disclosure':
      return apiCall('/api/suite/composer/publish', 'POST', { mode: 'schedule', ...args });
    case 'list_planner_posts':
      return apiCall(`/api/suite/planner/posts?status=${encodeURIComponent(args.status || 'all')}`, 'GET');
    case 'list_inbox_threads':
      return apiCall(`/api/suite/inbox/threads?status=${encodeURIComponent(args.status || 'open')}`, 'GET');
    case 'reply_inbox_thread':
      return apiCall(`/api/suite/inbox/threads/${encodeURIComponent(args.threadId || '')}/messages`, 'POST', { body: args.body, direction: args.direction || 'outbound' });
    case 'get_video_analytics':
      return apiCall('/api/studio/video/analytics', 'GET');
    case 'get_white_label_report':
      return apiCall(`/api/suite/reports/summary?brandName=${encodeURIComponent(args.brandName || '')}`, 'GET');
    case 'run_local_maps_lead_sweep':
      return apiCall('/api/invoke/start-local-maps-job', 'POST', { args: [{ ...args, wait: true }] });
    case 'analyze_local_maps_leads':
      return apiCall('/api/invoke/analyze-local-maps-leads', 'POST', { args: [{ jobId: args.jobId }] });
    case 'run_seo_war_room_specialist':
      return apiCall('/api/invoke/run-seo-specialist', 'POST', {
        args: [{ specialistId: args.specialistId || 'seo-snippet-hunter', input: args.input }],
      });
    case 'ask_imperialism_brain':
      return apiCall('/api/invoke/ask-pinecone-brain', 'POST', { args: [{ question: args.question }] });
    case 'audit_all_isolated_profiles':
      return apiCall('/api/invoke/audit-all-isolated-profiles', 'POST', { args: [args] });
    case 'run_deepsleep_sweep':
      return apiCall('/api/invoke/run-deepsleep-sweep', 'POST', { args: [args] });
    case 'list_approval_cards':
      return apiCall('/api/invoke/list-approval-cards', 'POST', { args: [args] });
    case 'webdav_encrypted_sync':
      return apiCall('/api/invoke/webdav-encrypted-sync', 'POST', { args: [args] });
    case 'ocr_engine_status':
      return apiCall('/api/invoke/ocr-engine-status', 'POST', { args: [args] });
    case 'ocr_scan_document':
      return apiCall('/api/invoke/ocr-scan-document', 'POST', { args: [args] });
    case 'ocr_send_to_brand':
      return apiCall('/api/invoke/ocr-send-to-brand', 'POST', { args: [args] });
    case 'live_data_status':
      return apiCall('/api/invoke/live-data-gateway-status', 'POST', { args: [args] });
    case 'live_data_seo':
      return apiCall('/api/invoke/live-data-seo-pulse', 'POST', { args: [args] });
    case 'live_data_enrich':
      return apiCall('/api/invoke/live-data-enrich-lead', 'POST', { args: [args] });
    case 'live_data_ads':
      return apiCall('/api/invoke/live-data-viral-ads', 'POST', { args: [args] });
    case 'generate_production_cue_sheet':
      return apiCall('/api/studio/video/projects/' + encodeURIComponent(args.projectId || '') + '/cue-sheet', 'POST', { persist: args.persist !== false });
    case 'generate_media_routing_manifest':
      return apiCall('/api/studio/video/projects/' + encodeURIComponent(args.projectId || '') + '/media-manifest', 'POST', { persist: args.persist !== false });
    case 'search_free_stock_media':
      return apiCall('/api/suite/media/stock?q=' + encodeURIComponent(args.query || 'studio') + (args.aspectRatio ? '&aspectRatio=' + encodeURIComponent(args.aspectRatio) : ''), 'GET');
    case 'cmo_calendar_plan':
      return apiCall('/api/suite/planner/cmo-generate', 'POST', args);
    case 'check_video_compliance':
      return apiCall('/api/studio/video/projects/' + encodeURIComponent(args.projectId || '') + '/evaluate', 'POST', { persist: args.persist !== false });
    case 'cos_command': {
      const prompt = String(args.prompt || '').trim();
      if (prompt.length > 4000) throw new Error('prompt exceeds 4000 character limit');
      if (process.env.SI_AUTOMATION_FREEZE === '1' && args.mode !== 'plan_only') {
        throw new Error('Automation freeze active: cos_command execution blocked');
      }
      return apiCall('/api/chief-of-staff/command', 'POST', {
        prompt,
        mode: args.mode || 'execute',
        runId: args.runId,
        reason: args.reason,
        confirmCritical: args.confirmCritical === true || args.confirmCritical === 'true',
        campaignId: args.campaignId || 'default',
      });
    }
    case 'cos_morning_brief':
      if (process.env.SI_AUTOMATION_FREEZE === '1') {
        throw new Error('Automation freeze active: cos_morning_brief blocked');
      }
      return apiCall('/api/chief-of-staff/routines/morning_command_brief/run', 'POST', {
        campaignId: args.campaignId || 'default',
      });
    case 'cos_live_diagnose':
      return apiCall('/api/chief-of-staff/live-support/diagnose', 'POST', {
        campaignId: args.campaignId || 'default',
      });
    case 'cos_routines': {
      const op = String(args.op || 'list').toLowerCase();
      const validSchedules = ['manual', 'hourly', '6h', '12h', 'daily', 'weekly'];
      if (op === 'create') {
        const schedule = String(args.schedule || 'daily').toLowerCase();
        if (!validSchedules.includes(schedule)) throw new Error('Invalid schedule: ' + schedule);
        if (String(args.commandPrompt || '').length > 4000) throw new Error('commandPrompt exceeds 4000 character limit');
        return apiCall('/api/chief-of-staff/routines', 'POST', {
          name: args.name,
          schedule,
          commandPrompt: args.commandPrompt,
          campaignId: args.campaignId || 'default',
        });
      }
      if (op === 'run') {
        if (process.env.SI_AUTOMATION_FREEZE === '1') throw new Error('Automation freeze active: routine run blocked');
        return apiCall('/api/chief-of-staff/routines/' + encodeURIComponent(args.routineId || '') + '/run', 'POST', {
          campaignId: args.campaignId || 'default',
        });
      }
      return apiCall('/api/chief-of-staff/routines?campaignId=' + encodeURIComponent(args.campaignId || 'default'), 'GET');
    }
    case 'oauth_audit': {
      const q = args.campaignId ? '?campaignId=' + encodeURIComponent(args.campaignId) : '';
      return apiCall('/api/oauth/intelligence/preflight' + q, 'POST', {
        campaignId: args.campaignId,
        redirectUri: args.redirectUri,
      });
    }
    case 'oauth_discover':
      return apiCall('/api/oauth/intelligence/discover', 'POST', {
        campaignId: args.campaignId,
        apply: args.apply === true || args.apply === 'true',
      });
    case 'oauth_test': {
      // Mirror the REST smoke-test contract: string-only mode, trimmed, case-insensitive (' read' -> 'read'); ['read'] is rejected.
      if (args.mode !== undefined && args.mode !== null && typeof args.mode !== 'string') throw new Error('Invalid mode: mode must be read, draft or publish');
      const mode = (typeof args.mode === 'string' && args.mode.trim() ? args.mode.trim() : 'read').toLowerCase();
      if (!['read', 'draft', 'publish'].includes(mode)) throw new Error('Invalid mode: ' + mode);
      if (process.env.SI_AUTOMATION_FREEZE === '1' && mode !== 'read') {
        throw new Error('Automation freeze active: oauth_test write modes blocked');
      }
      return apiCall('/api/oauth/intelligence/smoke-test', 'POST', {
        campaignId: args.campaignId,
        mode,
        approvalRunId: args.approvalRunId,
      });
    }
    case 'oauth_setup_guide': {
      if (args.platform && !args.platforms) {
        return apiCall('/api/oauth/intelligence/console-blueprint/' + encodeURIComponent(String(args.platform)), 'GET');
      }
      const platforms = Array.isArray(args.platforms)
        ? args.platforms
        : (typeof args.platforms === 'string' && args.platforms ? args.platforms.split(',').map((s) => s.trim()).filter(Boolean) : undefined);
      return apiCall('/api/oauth/intelligence/setup-guide', 'POST', { platforms });
    }
    case 'oauth_refresh':
      if (process.env.SI_AUTOMATION_FREEZE === '1') {
        throw new Error('Automation freeze active: oauth_refresh blocked');
      }
      return apiCall('/api/oauth/intelligence/refresh', 'POST', { campaignId: args.campaignId });
    default:
      throw new Error(`Unknown CLI command: ${name}`);
  }
}

module.exports = { CLI_COMMANDS, executeCliCommand };
