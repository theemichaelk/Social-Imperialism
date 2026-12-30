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
  {
    name: 'commando_deconstruct',
    cli: 'si run commando_deconstruct [--image <path> | --url <url>] [--caption <text>] [--campaign <id>] [--json]',
    category: 'Engagement Commando',
    description: 'Viral Format Studio: deconstruct a viral image or public post URL into Words, Backgrounds and Characters and build a local format kit',
    argsSchema: { image: 'string (optional local image path)', url: 'string (optional public http(s) URL)', caption: 'string (optional)', campaignId: 'string (optional)', formatName: 'string (optional)' },
  },
  {
    name: 'commando_format_kit',
    cli: 'si run commando_format_kit <list|show|components|export-plan|export|zip> [kitId] [words|backgrounds|characters] [--approve]',
    category: 'Engagement Commando',
    description: 'Viral Format Studio: list or show format kits, list kit components, plan a Google Drive export, export after explicit --approve, or write a local zip',
    argsSchema: { op: 'list|show|components|export-plan|export|zip', kitId: 'string (optional)', part: 'words|backgrounds|characters (optional)', approve: 'boolean (required true for export)' },
  },
  {
    name: 'commando_format_variations',
    cli: 'si run commando_format_variations <generate|list|handoff> <kitId> [--count 35] [--niche <n>] [--to library|design|create|scheduler]',
    category: 'Engagement Commando',
    description: 'Viral Format Studio: generate unique variations of a format kit, list them with uniqueness/QA results, or hand them off as drafts (never publishes)',
    argsSchema: { op: 'generate|list|handoff', kitId: 'string', count: 'number (optional, default 35)', niche: 'string (optional)', to: 'library|design|create|scheduler (optional)' },
  },
  {
    name: 'commando_templates',
    cli: 'si run commando_templates <list|recommend|upsert|add-example|categories> [templateId] [--category <c>] [--search <q>] [--topic <t>] [--niche <n>] [--image <path>] [--categories a,b] [--name <formatName>]',
    category: 'Engagement Commando',
    description: 'Categorized Viral Template Library: list or filter templates by category/search, recommend templates for an SEO, AI or News topic, upsert a template, attach a categorized example image, or update categories',
    argsSchema: { op: 'list|recommend|upsert|add-example|categories', templateId: 'string (optional)', category: 'string (optional)', search: 'string (optional)', topic: 'string (optional)', niche: 'string (optional)', image: 'string (optional local image path)', categories: 'comma-separated (optional)', name: 'string (optional)' },
  },
  {
    name: 'commando_sourcing',
    cli: 'si run commando_sourcing <overview|analyze-profile|profiles|profile|deconstruct-winner|reproduce|feeds|connect-feed|update-feed|delete-feed|poll|poll-due|rules|create-rule|rule|update-rule|delete-rule|preview|run|queue|approve|reject|extension-token-issue|extension-token-revoke|extension-token-status|extension-capture-profile|extension-capture-post> [id] [--url <url>] [--payload <json>] [--dry-run]',
    category: 'Engagement Commando',
    description: 'Content Sourcing & Publishing: analyze a public profile link style and top viral posts, deconstruct a winner into a Viral Template, reproduce a style for a Brand Group, connect and poll RSS/Atom feeds, and manage Auto-Source & Publish rules (templates, time slots, timezone, cadence, Approval Queue by default)',
    argsSchema: { op: 'overview|analyze-profile|profiles|profile|deconstruct-winner|reproduce|feeds|connect-feed|update-feed|delete-feed|poll|poll-due|rules|create-rule|rule|update-rule|delete-rule|preview|run|queue|approve|reject', id: 'string (profileId, feedId, ruleId or itemId)', url: 'string (optional)', dryRun: 'boolean (optional)', payload: 'object (optional rule/feed/profile fields)' },
  },
  {
    name: 'commando_research',
    cli: 'si run commando_research <overview|capture|posts|post|profiles|profile|groups|discovery|compare|search|folders|bookmarks|swipes|analyze|hooks|remix|remix-draft|remix-video|export|prompts|clients|benchmarks|drafts|stats> [id] [--payload <json>] [--format csv|json|markdown] [--profile-ids a,b]',
    category: 'Engagement Commando',
    description: 'Research Library & Outlier Scoring: capture posts into the tenant research library, score them against the profile median (reactions + comments x3 + shares x5), list outliers and the top-1% discovery slice, compare profiles, manage folders and bookmarks, analyze posts, write 3 hook rewrites, remix into Approval Queue drafts or video projects, and export CSV/JSON/Markdown',
    argsSchema: { op: 'overview|capture|posts|post|profiles|profile|groups|discovery|compare|search|folders|bookmarks|swipes|analyze|hooks|remix|remix-draft|remix-video|export|prompts|clients|benchmarks|drafts|stats', id: 'string (optional postId, profileId or folderId)', payload: 'object (optional)', format: 'csv|json|markdown (optional)', profileIds: 'comma-separated profile ids for compare' },
  },
  {
    name: 'commando_ops',
    cli: 'si run commando_ops <overview|accounts|account|create-account|update-account|delete-account|import-accounts|export-accounts|groups|create-group|update-group|delete-group|spintax|personas|create-persona|update-persona|delete-persona|projects|create-project|playbooks|run-playbook|drafts|create-draft|update-draft|approve-draft|reject-draft|campaigns|campaign|create-campaign|update-campaign|approve-campaign|preflight|run-campaign|run-due|pause-campaign|resume-campaign|queue|approve-item|reject-item|runs|retry-run|ledger|blueprints|save-blueprint|apply-blueprint|reader|readings|monitors|create-monitor|delete-monitor|poll-monitor|inbox|reply-draft|workers|save-worker|ping-worker|windows|connectors|settings|update-settings|freeze|unfreeze|openapi> [id] [--payload <json>] [--format csv|json] [--dry-run] [--approved] [--confirm-critical]',
    category: 'Engagement Commando',
    description: 'Multi-Account Operations: account matrix (groups, markets, languages, status, daily/hourly caps) with CSV/JSON import/export, brand groups, Spintax preview with per-account variants, personas, AI Team projects, skill playbooks, review drafts, recurring campaigns (once/hourly/daily/weekly) with staggered approval-gated queues, dry-run preflight compliance checks, run log and retry, health/quota/audit ledger, reusable campaign blueprints, desk reader, monitors with saved reply drafts, worker registry, platform windows, pause/resume and emergency freeze. Official connectors or local outbox only; approvals are always explicit.',
    argsSchema: { op: 'overview|accounts|account|create-account|update-account|delete-account|import-accounts|export-accounts|groups|create-group|update-group|delete-group|spintax|personas|create-persona|update-persona|delete-persona|projects|create-project|playbooks|run-playbook|drafts|create-draft|update-draft|approve-draft|reject-draft|campaigns|campaign|create-campaign|update-campaign|approve-campaign|preflight|run-campaign|run-due|pause-campaign|resume-campaign|queue|approve-item|reject-item|runs|retry-run|ledger|blueprints|save-blueprint|apply-blueprint|reader|readings|monitors|create-monitor|delete-monitor|poll-monitor|inbox|reply-draft|workers|save-worker|ping-worker|windows|connectors|settings|update-settings|freeze|unfreeze|openapi', id: 'string (optional record id)', payload: 'object (optional)', format: 'csv|json (optional)', dryRun: 'boolean (optional)' },
  },
  {
    name: 'video_pacing',
    cli: 'si video pacing --genre <id> --duration <sec> [--platform <id>] | --batch <projects.csv> [--out <file.json>]',
    category: 'Video Studio',
    description: 'Genre pacing plan from the canonical 10-genre knowledge: estimated cuts, A/B-roll seconds, hook window, 3s hold target and length-banded completion target. Supports CSV batch mode.',
    argsSchema: { genre: 'string', durationSec: 'number', platform: 'string (optional)', batch: 'string (optional CSV path)', out: 'string (optional output path)' },
  },
  {
    name: 'video_genres',
    cli: 'si video genres [--tab <tab>] [--genre <id>] [--preflight] [--json]',
    category: 'Video Studio',
    description: 'Show the canonical 10-genre telemetry table with per-genre shooting guidance (frame rate, lens, lighting, color, hook archetype), plus every genre in the six video tabs and their readiness.',
    argsSchema: { json: 'boolean (optional)', tab: 'string (optional)', genre: 'string (optional)', preflight: 'boolean (optional)', topic: 'string (optional)' },
  },
  {
    name: 'video_platforms',
    cli: 'si video platforms [--json]',
    category: 'Video Studio',
    description: 'Show the 7-platform policy table with strictest-overlap thresholds, safe zones, bitrate and disqualification triggers.',
    argsSchema: { json: 'boolean (optional)' },
  },
  {
    name: 'video_components',
    cli: 'si video components [--layer narrative|visual|audio|technical|provenance]',
    category: 'Video Studio',
    description: 'List the 16 universal components (C-01 to C-16) and the 24-technique production taxonomy, optionally filtered by layer.',
    argsSchema: { layer: 'narrative|visual|audio|technical|provenance (optional)' },
  },
  {
    name: 'video_shot_sheet',
    cli: 'si video shot-sheet --template affiliate-45|howto-90 [--topic "..."] [--duration <sec>]',
    category: 'Video Studio',
    description: 'Build a timecoded ready-to-shoot shot sheet from a built-in template (45s affiliate 9:16 or 90s dual-angle how-to). Draft only.',
    argsSchema: { template: 'affiliate-45|howto-90', topic: 'string (optional)', durationSec: 'number (optional)' },
  },
  {
    name: 'video_triage',
    cli: 'si video triage --hold3s <pct> --drop15 <pct> [--sawtooth] [--rewind <sec>] [--final-drop <pct>] [--paid] [--platform <id>] [--duration <sec>]',
    category: 'Video Studio',
    description: 'Diagnose a post-publish retention curve (Cliff Drop, Context Slump, Sawtooth Bleed, Valley Dip + Spike, Terminal Plunge, paid-social kill rule) and recommend a recut draft.',
    argsSchema: { hold3s: 'number', drop15: 'number', sawtooth: 'boolean', rewind: 'number', finalDrop: 'number', paid: 'boolean', platform: 'string', durationSec: 'number' },
  },
  {
    name: 'video_pass_everywhere',
    cli: 'si video pass-everywhere [--genre <id>] [--duration <sec>] [--json] | --batch <renders.csv> [--out <file.json>]',
    category: 'Video Studio',
    description: 'Strictest-overlap verdict across all 7 platforms with originality score, universal score and per-platform fixes. Supports CSV batch mode.',
    argsSchema: { genre: 'string', durationSec: 'number', batch: 'string (optional CSV path)', out: 'string (optional output path)' },
  },
  {
    name: 'knowledge',
    cli: 'si knowledge list | show <pack> | diff <file.xlsx|file.docx|file.csv> | import <file.xlsx|file.docx|file.csv> --dry-run',
    category: 'Knowledge',
    description: 'Inspect the unified video engineering knowledge packs (list, show) and preview proposed pack changes from a sheet or document (diff/import are always dry-run; applying requires admin approval in Sheet Automation).',
    argsSchema: { op: 'list|show|diff|import', target: 'string (pack name or file path)' },
  },
  {
    name: 'campaign_setup_audit',
    cli: 'si run campaign_setup_audit [--route </path>] [--campaignId <id>]',
    category: 'Brand & Campaigns',
    description: 'Full-platform campaign setup audit across all 32 sidebar modules: % readiness, per-module status (complete | partial | missing | blocked), current position, prioritized next actions, accounts inventory (OAuth vs Browser Backup) and missing tokens by name only. Read-only, draft-first.',
    argsSchema: { route: 'string (optional current page path)', campaignId: 'string (optional)' },
  },
  {
    name: 'where_am_i',
    cli: 'si run where_am_i [--route </path>]',
    category: 'Brand & Campaigns',
    description: 'Where am I at / what needs to be done: current module, its setup status, readiness % and the top next actions for the active campaign.',
    argsSchema: { route: 'string (optional current page path)', campaignId: 'string (optional)' },
  },
  {
    name: 'token_vault_status',
    cli: 'si run token_vault_status [--campaignId <id>]',
    category: 'Brand & Campaigns',
    description: 'Token and integration key presence by public name only (present | missing). Never accepts, returns or logs token values; enter tokens only in the secure Integrations / Vault / Settings input.',
    argsSchema: { campaignId: 'string (optional)' },
  },
  {
    name: 'accounts_inventory',
    cli: 'si run accounts_inventory [--campaignId <id>]',
    category: 'Brand & Campaigns',
    description: 'Inventory of created and connected accounts per platform with delivery mode (OAuth vs Browser Backup, Standing Rule 6). No credentials are returned.',
    argsSchema: { campaignId: 'string (optional)' },
  },
  {
    name: 'module_setup_guide',
    cli: 'si run module_setup_guide [--module <id|route|label>] [--resources <query>]',
    category: 'Brand & Campaigns',
    description: 'Setup and campaign blueprint for one of the 32 modules (steps, prerequisites, tokens by name, official resources, campaign wiring, audit checks, next-action rules), or the list of all modules. With --resources, looks up the official internet resource directory.',
    argsSchema: { module: 'string (optional module id, route or label)', resources: 'string (optional resource query)' },
  },
  {
    name: 'campaign_matrix',
    cli: 'si campaign matrix --brief "..." [--channels a,b,c] [--pillars "p1|p2"]',
    category: 'Brand & Campaigns',
    description: 'Turn a campaign brief into a topic x channel coverage matrix of draft assets for the Approval Queue. Planning only; nothing is published.',
    argsSchema: { brief: 'string (required)', channels: 'comma-separated (optional)', pillars: 'pipe-separated (optional)' },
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
    case 'commando_deconstruct': {
      const secretArg = Object.keys(args || {}).find((k) => /(secret|token|password|api_?key|credential)/i.test(k));
      if (secretArg) throw new Error('Secrets are not accepted as CLI arguments.');
      const body = { campaignId: typeof args.campaignId === 'string' ? args.campaignId : (typeof args.campaign === 'string' ? args.campaign : undefined) };
      if (args.caption) body.captionText = String(args.caption);
      if (args.formatName) body.formatName = String(args.formatName);
      if (args.image) {
        const fs = require('fs');
        const imagePath = String(args.image);
        const stat = fs.statSync(imagePath);
        if (!stat.isFile()) throw new Error('Image path must be a file');
        if (stat.size > 15 * 1024 * 1024) throw new Error('Image exceeds the 15 MB limit');
        const buf = fs.readFileSync(imagePath);
        body.kind = 'upload';
        body.bytesBase64 = buf.toString('base64');
        body.fileName = String(args.image).split(/[\\/]/).pop();
      } else if (args.url) {
        body.kind = 'url';
        body.url = String(args.url);
      } else {
        throw new Error('Usage: commando_deconstruct --image <path> | --url <url> [--caption <text>]');
      }
      return apiCall('/api/commando/deconstruct/jobs', 'POST', body);
    }
    case 'commando_format_kit': {
      const op = String(args.op || 'list').toLowerCase();
      const kid = encodeURIComponent(String(args.kitId || args.id || ''));
      const q = args.campaignId ? '?campaignId=' + encodeURIComponent(String(args.campaignId)) : '';
      if (op === 'list') return apiCall('/api/commando/deconstruct/jobs' + q, 'GET');
      if (!kid) throw new Error('kitId is required');
      if (op === 'show') return apiCall('/api/commando/deconstruct/kits/' + kid + q, 'GET');
      if (op === 'components') {
        const part = String(args.part || 'words').toLowerCase();
        if (!['words', 'backgrounds', 'characters'].includes(part)) throw new Error('part must be words, backgrounds or characters');
        return apiCall('/api/commando/deconstruct/kits/' + kid + '/components/' + part + q, 'GET');
      }
      if (op === 'export-plan') return apiCall('/api/commando/deconstruct/kits/' + kid + '/drive-export/plan', 'POST', {});
      if (op === 'export') return apiCall('/api/commando/deconstruct/kits/' + kid + '/drive-export', 'POST', { approved: args.approve === true || args.approved === true });
      if (op === 'zip') {
        return apiCall('/api/commando/deconstruct/kits/' + kid + '?zip=1' + (args.campaignId ? '&campaignId=' + encodeURIComponent(String(args.campaignId)) : ''), 'GET');
      }
      throw new Error('Unknown op: ' + op);
    }
    case 'commando_sourcing': {
      const secretArg = Object.keys(args || {}).find((k) => /(secret|token|password|api_?key|credential)/i.test(k));
      if (secretArg) throw new Error('Secrets are not accepted as CLI arguments.');
      const op = String(args.op || 'overview').toLowerCase();
      const id = encodeURIComponent(String(args.id || args.profileId || args.feedId || args.ruleId || args.itemId || ''));
      const { op: _op, id: _id, ...rest } = args;
      const body = { ...rest };
      if (typeof body.payload === 'object' && body.payload) Object.assign(body, body.payload);
      delete body.payload;
      if (args.dryRun === true) body.dryRun = true;
      const need = () => { if (!id) throw new Error('id is required for ' + op); return id; };
      const B = '/api/commando/sourcing';
      switch (op) {
        case 'overview': return apiCall(B + '/overview', 'GET');
        case 'analyze-profile':
          if (!body.url) throw new Error('Usage: commando_sourcing analyze-profile --url <profileUrl>');
          return apiCall(B + '/profiles/analyze', 'POST', body);
        case 'profiles': return apiCall(B + '/profiles', 'GET');
        case 'profile': return apiCall(B + '/profiles/' + need(), 'GET');
        case 'deconstruct-winner': return apiCall(B + '/profiles/' + need() + '/deconstruct-winner', 'POST', body);
        case 'reproduce': return apiCall(B + '/profiles/' + need() + '/reproduce', 'POST', body);
        case 'feeds': return apiCall(B + '/feeds', 'GET');
        case 'connect-feed':
          if (!body.url) throw new Error('Usage: commando_sourcing connect-feed --url <feedUrl>');
          return apiCall(B + '/feeds', 'POST', body);
        case 'update-feed': return apiCall(B + '/feeds/' + need(), 'PATCH', body);
        case 'delete-feed': return apiCall(B + '/feeds/' + need(), 'DELETE');
        case 'poll': return apiCall(B + '/feeds/' + need() + '/poll', 'POST', body);
        case 'poll-due': return apiCall(B + '/poll-due', 'POST', body);
        case 'rules': return apiCall(B + '/rules', 'GET');
        case 'create-rule': return apiCall(B + '/rules', 'POST', body);
        case 'rule': return apiCall(B + '/rules/' + need(), 'GET');
        case 'update-rule': return apiCall(B + '/rules/' + need(), 'PATCH', body);
        case 'delete-rule': return apiCall(B + '/rules/' + need(), 'DELETE');
        case 'preview': return apiCall(B + '/rules/' + need() + '/preview', 'POST', body);
        case 'run': return apiCall(B + '/rules/' + need() + '/run', 'POST', body);
        case 'queue': return apiCall(B + '/queue' + (args.status ? '?status=' + encodeURIComponent(String(args.status)) : ''), 'GET');
        case 'approve': return apiCall(B + '/queue/' + need() + '/resolve', 'POST', { ...body, action: 'approve' });
        case 'reject': return apiCall(B + '/queue/' + need() + '/resolve', 'POST', { ...body, action: 'reject' });
        case 'extension-token-issue': return apiCall(B + '/extension/token/issue', 'POST', body);
        case 'extension-token-revoke': return apiCall(B + '/extension/token/revoke', 'POST', { ...body, tokenId: args.tokenId || args.id || undefined });
        case 'extension-token-status': return apiCall(B + '/extension/token/status', 'GET');
        case 'extension-capture-profile':
        case 'extension-capture-post': {
          const extTok = String(process.env.SI_EXTENSION_TOKEN || '');
          if (!/^six_[A-Za-z0-9_-]{43}$/.test(extTok)) throw new Error('extension capture requires the SI_EXTENSION_TOKEN environment variable (six_...)');
          const capBody = { ...body };
          return apiCall('/api/commando/sourcing/extension/' + (op === 'extension-capture-profile' ? 'capture-profile' : 'capture-post'), 'POST', capBody, { headers: { Authorization: 'Bearer ' + extTok } });
        }
        default: throw new Error('Unknown op: ' + op);
      }
    }
    case 'commando_format_variations': {
      const op = String(args.op || 'list').toLowerCase();
      const kid = encodeURIComponent(String(args.kitId || args.id || ''));
      if (!kid) throw new Error('kitId is required');
      if (op === 'generate') return apiCall('/api/commando/deconstruct/kits/' + kid + '/variations', 'POST', { count: args.count ? Number(args.count) : undefined, niches: args.niche ? [String(args.niche)] : (Array.isArray(args.niches) ? args.niches : undefined) });
      if (op === 'handoff') return apiCall('/api/commando/deconstruct/kits/' + kid + '/handoff', 'POST', { to: args.to || 'library' });
      return apiCall('/api/commando/deconstruct/kits/' + kid + '/variations', 'GET');
    }
    case 'commando_templates': {
      const secretArg = Object.keys(args || {}).find((k) => /(secret|token|password|api_?key|credential)/i.test(k));
      if (secretArg) throw new Error('Secrets are not accepted as CLI arguments.');
      const op = String(args.op || 'list').toLowerCase();
      const tid = encodeURIComponent(String(args.templateId || args.id || ''));
      const cats = typeof args.categories === 'string' ? args.categories.split(',').map((c) => c.trim()).filter(Boolean) : (Array.isArray(args.categories) ? args.categories : undefined);
      if (op === 'list' || op === 'recommend') {
        const sp = new URLSearchParams();
        for (const k of ['category', 'search', 'topic', 'niche']) if (args[k]) sp.set(k, String(args[k]));
        if (op === 'recommend' && !args.topic && !args.niche && !args.category) throw new Error('Usage: commando_templates recommend --topic <t> [--category <c>] [--niche <n>]');
        const q = sp.toString();
        return apiCall('/api/commando/deconstruct/templates' + (q ? '?' + q : ''), 'GET');
      }
      if (op === 'upsert') {
        const body = { templateId: args.templateId ? String(args.templateId) : undefined, formatName: args.name || args.formatName ? String(args.name || args.formatName) : undefined, categories: cats };
        return apiCall('/api/commando/deconstruct/templates', 'POST', body);
      }
      if (!tid) throw new Error('templateId is required');
      if (op === 'categories') {
        if (!cats) throw new Error('Usage: commando_templates categories <templateId> --categories a,b [--mode replace|add|remove]');
        return apiCall('/api/commando/deconstruct/templates/' + tid + '/categories', 'PATCH', { categories: cats, mode: args.mode ? String(args.mode) : undefined });
      }
      if (op === 'add-example') {
        if (!args.image) throw new Error('Usage: commando_templates add-example <templateId> --image <path> [--categories a,b]');
        const fs = require('fs');
        const stat = fs.statSync(String(args.image));
        if (!stat.isFile()) throw new Error('Image path must be a file');
        if (stat.size > 15 * 1024 * 1024) throw new Error('Image exceeds the 15 MB limit');
        const buf = fs.readFileSync(String(args.image));
        return apiCall('/api/commando/deconstruct/templates/' + tid + '/examples', 'POST', { bytesBase64: buf.toString('base64'), fileName: String(args.image).split(/[\\/]/).pop(), categories: cats });
      }
      throw new Error('Unknown op: ' + op);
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
    case 'generate_viral_video_manifest': {
      const reg = require('../core/src/videoGenres');
      const g = args && args.genre ? reg.getGenre('script', args.genre) : null;
      const payload = g && g.directorGenreId !== args.genre ? { ...args, genre: g.directorGenreId, genreId: g.id } : args;
      return apiCall('/api/invoke/generate-viral-video-blueprint', 'POST', { args: [payload] });
    }
    case 'run_autonomous_video_crew':
      return apiCall('/api/invoke/run-autonomous-video-crew', 'POST', { args: [args] });
    case 'generate_code_motion_explainer': {
      const reg = require('../core/src/videoGenres');
      const g = args && args.styleId ? reg.getGenre('explainer', args.styleId) : null;
      const payload = g ? { ...args, styleId: g.id, genre: !args.genre || args.genre === 'educational_explainer' ? g.directorGenreId : args.genre } : args;
      return apiCall('/api/invoke/generate-code-motion-explainer', 'POST', { args: [payload] });
    }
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
    case 'commando_research': {
      const secretArg = Object.keys(args || {}).find((k) => /(secret|token|password|api_?key|credential)/i.test(k));
      if (secretArg) throw new Error('Secrets are not accepted as CLI arguments.');
      const op = String(args.op || 'overview').toLowerCase();
      const id = encodeURIComponent(String(args.id || args.postId || args.profileId || ''));
      const { op: _op, id: _id, ...rest } = args;
      const body = { ...rest };
      if (typeof body.payload === 'string') { try { Object.assign(body, JSON.parse(body.payload)); } catch (_) { throw new Error('--payload must be valid JSON'); } }
      else if (typeof body.payload === 'object' && body.payload) Object.assign(body, body.payload);
      delete body.payload;
      const need = () => { if (!id) throw new Error('id is required for ' + op); return id; };
      const B = '/api/commando/research';
      const q = (obj) => { const sp = new URLSearchParams(); for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null && v !== '' && typeof v !== 'object') sp.set(k, String(v)); const t = sp.toString(); return t ? '?' + t : ''; };
      switch (op) {
        case 'overview': return apiCall(B + '/overview', 'GET');
        case 'capture': return apiCall(B + '/capture', 'POST', body);
        case 'posts': return apiCall(B + '/posts' + q(body), 'GET');
        case 'post': return apiCall(B + '/posts/' + need(), 'GET');
        case 'profiles': return apiCall(B + '/profiles' + q(body), 'GET');
        case 'profile': return apiCall(B + '/profiles/' + need(), 'GET');
        case 'groups': return apiCall(B + '/groups', 'GET');
        case 'discovery': return apiCall(B + '/discovery' + q(body), 'GET');
        case 'compare': return apiCall(B + '/compare' + q({ profileIds: Array.isArray(body.profileIds) ? body.profileIds.join(',') : body.profileIds }), 'GET');
        case 'search': return apiCall(B + '/search' + q({ q: body.q || body.query }), 'GET');
        case 'folders': return apiCall(B + '/folders', 'GET');
        case 'bookmarks': return apiCall(B + '/bookmarks', 'GET');
        case 'swipes': return apiCall(B + '/swipes', 'GET');
        case 'analyze': return apiCall(B + '/analyze', 'POST', { ...body, postId: body.postId || args.id });
        case 'hooks': return apiCall(B + '/hooks', 'POST', { ...body, postId: body.postId || args.id });
        case 'remix': return apiCall(B + '/remix', 'POST', { ...body, postId: body.postId || args.id });
        case 'remix-draft': return apiCall(B + '/remix/draft', 'POST', { ...body, postId: body.postId || args.id });
        case 'remix-video': return apiCall(B + '/remix/video', 'POST', { ...body, postId: body.postId || args.id });
        case 'export': return apiCall(B + '/export', 'POST', { ...body, format: body.format || 'json' });
        case 'prompts': return apiCall(B + '/prompts', 'GET');
        case 'clients': return apiCall(B + '/clients', 'GET');
        case 'benchmarks': return apiCall(B + '/benchmarks', 'GET');
        case 'drafts': return apiCall(B + '/drafts', 'GET');
        case 'stats': return apiCall(B + '/stats', 'GET');
        default: throw new Error('Unknown op: ' + op);
      }
    }
    case 'commando_ops': {
      const secretArg = Object.keys(args || {}).find((k) => /(secret|token|password|api_?key|credential)/i.test(k));
      if (secretArg) throw new Error('Secrets are not accepted as CLI arguments.');
      const op = String(args.op || 'overview').toLowerCase();
      const id = encodeURIComponent(String(args.id || ''));
      const { op: _op, id: _id, ...rest } = args;
      const body = { ...rest };
      if (typeof body.payload === 'string') { try { Object.assign(body, JSON.parse(body.payload)); } catch (_) { throw new Error('--payload must be valid JSON'); } }
      else if (typeof body.payload === 'object' && body.payload) Object.assign(body, body.payload);
      delete body.payload;
      if (args.dryRun === true || args['dry-run'] === true) body.dryRun = true;
      if (args.approved === true) body.approved = true;
      if (args.confirmCritical === true || args['confirm-critical'] === true) body.confirmCritical = true;
      const need = () => { if (!id) throw new Error('id is required for ' + op); return id; };
      const B = '/api/commando/ops';
      switch (op) {
        case 'overview': return apiCall(B + '/overview', 'GET');
        case 'accounts': return apiCall(B + '/accounts', 'GET');
        case 'account': return apiCall(B + '/accounts/' + need(), 'GET');
        case 'create-account': return apiCall(B + '/accounts', 'POST', body);
        case 'update-account': return apiCall(B + '/accounts/' + need(), 'PATCH', body);
        case 'delete-account': return apiCall(B + '/accounts/' + need(), 'DELETE', body);
        case 'import-accounts': return apiCall(B + '/accounts/import', 'POST', body);
        case 'export-accounts': return apiCall(B + '/accounts/export', 'POST', { ...body, format: body.format || 'csv' });
        case 'groups': return apiCall(B + '/groups', 'GET');
        case 'create-group': return apiCall(B + '/groups', 'POST', body);
        case 'update-group': return apiCall(B + '/groups/' + need(), 'PATCH', body);
        case 'delete-group': return apiCall(B + '/groups/' + need(), 'DELETE', body);
        case 'spintax': return apiCall(B + '/spintax/preview', 'POST', { ...body, text: body.text || args.id });
        case 'personas': return apiCall(B + '/personas', 'GET');
        case 'create-persona': return apiCall(B + '/personas', 'POST', body);
        case 'update-persona': return apiCall(B + '/personas/' + need(), 'PATCH', body);
        case 'delete-persona': return apiCall(B + '/personas/' + need(), 'DELETE', body);
        case 'projects': return apiCall(B + '/projects', 'GET');
        case 'create-project': return apiCall(B + '/projects', 'POST', body);
        case 'playbooks': return apiCall(B + '/playbooks', 'GET');
        case 'run-playbook': return apiCall(B + '/playbooks/' + need() + '/run', 'POST', body);
        case 'drafts': return apiCall(B + '/drafts', 'GET');
        case 'create-draft': return apiCall(B + '/drafts', 'POST', body);
        case 'update-draft': return apiCall(B + '/drafts/' + need(), 'PATCH', body);
        case 'approve-draft': return apiCall(B + '/drafts/' + need() + '/approve', 'POST', body);
        case 'reject-draft': return apiCall(B + '/drafts/' + need() + '/reject', 'POST', body);
        case 'campaigns': return apiCall(B + '/campaigns', 'GET');
        case 'campaign': return apiCall(B + '/campaigns/' + need(), 'GET');
        case 'create-campaign': return apiCall(B + '/campaigns', 'POST', body);
        case 'update-campaign': return apiCall(B + '/campaigns/' + need(), 'PATCH', body);
        case 'approve-campaign': return apiCall(B + '/campaigns/' + need() + '/approve', 'POST', body);
        case 'preflight': return apiCall(B + '/campaigns/' + need() + '/preflight', 'POST', body);
        case 'run-campaign': return apiCall(B + '/campaigns/' + need() + '/run', 'POST', body);
        case 'run-due': return apiCall(B + '/campaigns/run-due', 'POST', body);
        case 'pause-campaign': return apiCall(B + '/campaigns/' + need() + '/pause', 'POST', body);
        case 'resume-campaign': return apiCall(B + '/campaigns/' + need() + '/resume', 'POST', body);
        case 'queue': return apiCall(B + '/queue', 'GET');
        case 'approve-item': return apiCall(B + '/queue/' + need() + '/approve', 'POST', body);
        case 'reject-item': return apiCall(B + '/queue/' + need() + '/reject', 'POST', body);
        case 'runs': return apiCall(B + '/runs', 'GET');
        case 'retry-run': return apiCall(B + '/runs/' + need() + '/retry', 'POST', body);
        case 'ledger': return apiCall(B + '/ledger', 'GET');
        case 'blueprints': return apiCall(B + '/blueprints', 'GET');
        case 'save-blueprint': return apiCall(B + '/blueprints', 'POST', body);
        case 'apply-blueprint': return apiCall(B + '/blueprints/' + need() + '/apply', 'POST', body);
        case 'reader': return apiCall(B + '/reader', 'POST', body);
        case 'readings': return apiCall(B + '/reader', 'GET');
        case 'monitors': return apiCall(B + '/monitors', 'GET');
        case 'create-monitor': return apiCall(B + '/monitors', 'POST', body);
        case 'delete-monitor': return apiCall(B + '/monitors/' + need(), 'DELETE', body);
        case 'poll-monitor': return apiCall(B + '/monitors/' + need() + '/poll', 'POST', body);
        case 'inbox': return apiCall(B + '/inbox', 'GET');
        case 'reply-draft': return apiCall(B + '/inbox/' + need() + '/reply-draft', 'POST', body);
        case 'workers': return apiCall(B + '/workers', 'GET');
        case 'save-worker': return apiCall(B + '/workers', 'POST', body);
        case 'ping-worker': return apiCall(B + '/workers/' + need() + '/ping', 'POST', body);
        case 'windows': return apiCall(B + '/windows', 'GET');
        case 'connectors': return apiCall(B + '/connectors', 'GET');
        case 'settings': return apiCall(B + '/settings', 'GET');
        case 'update-settings': return apiCall(B + '/settings', 'PATCH', body);
        case 'freeze': return apiCall(B + '/freeze', 'POST', body);
        case 'unfreeze': return apiCall(B + '/unfreeze', 'POST', body);
        case 'openapi': return apiCall(B + '/openapi.json', 'GET');
        default: throw new Error('Unknown op: ' + op);
      }
    }
    case 'video_genres': {
      const a = args || {};
      const base = await runKnowledgeCliCommand(name, a);
      const reg = require('../core/src/videoGenres');
      const tab = a.tab ? reg.getTab(a.tab) : null;
      if (a.tab && !tab) return { ok: false, error: 'Unknown video tab. Use one of: ' + reg.listTabs().map((t) => t.id).join(', ') };
      const genreId = a.genre || a.genreId;
      if (a.produce === true || a.produce === 'true') {
        if (!tab || tab.endpoint !== '/video/produce-mode') return { ok: false, error: 'Producing from the CLI supports the script, animated-doc and explainer tabs.' };
        if (!a.topic) return { ok: false, error: 'topic is required.' };
        const r = reg.resolveGenre(tab.id, genreId, a.topic);
        if (r.source === 'fallback') return { ok: false, error: 'Unknown genre for ' + tab.id };
        return apiCall('/api/studio/video/produce-mode', 'POST', { mode: tab.mode, topic: a.topic, genreId: r.genre.id, durationSec: a.durationSec, aspectRatio: a.aspectRatio, formatId: a.formatId });
      }
      if (a.preflight === true || a.preflight === 'true') {
        const qs = [];
        if (tab) qs.push('tab=' + encodeURIComponent(tab.id));
        if (tab && genreId) qs.push('genreId=' + encodeURIComponent(genreId));
        if (a.topic) qs.push('topic=' + encodeURIComponent(a.topic));
        if (typeof apiCall === 'function') {
          try { return await apiCall('/api/studio/video/genres/readiness' + (qs.length ? '?' + qs.join('&') : ''), 'GET'); } catch { /* fall back to this host */ }
        }
        const local = tab && genreId ? { genre: reg.preflight(tab.id, genreId, { topic: a.topic || '' }) } : reg.readinessReport({ tab: tab ? tab.id : undefined });
        return { ok: true, scope: 'local', ...local };
      }
      if (tab && genreId) {
        const g = reg.getGenre(tab.id, genreId);
        return g ? { ok: true, genre: reg.publicGenre(g) } : { ok: false, error: 'Unknown genre for ' + tab.id };
      }
      const tabs = reg.listTabs().filter((t) => !tab || t.id === tab.id).map((t) => ({ ...t, genres: reg.listGenres(t.id).map(reg.publicGenre) }));
      return { ...base, tabs };
    }
    case 'video_pacing':
    case 'video_platforms':
    case 'video_components':
    case 'video_shot_sheet':
    case 'video_triage':
    case 'video_pass_everywhere':
    case 'knowledge':
      return runKnowledgeCliCommand(name, args || {});
    case 'campaign_matrix':
      return runKnowledgeCliCommand(name, args || {});
    case 'campaign_setup_audit':
    case 'where_am_i':
    case 'token_vault_status':
    case 'accounts_inventory':
    case 'module_setup_guide': {
      const secretArg = Object.keys(args || {}).find((k) => /(secret|token|password|api_?key|client_?id|credential|^value$)/i.test(k));
      if (secretArg) throw new Error('Secrets are not accepted as CLI arguments. Enter tokens only in the secure Integrations / Vault / Settings input.');
      const setup = require('../core/src/campaignSetup');
      if (name === 'module_setup_guide') {
        if (args.resources !== undefined) return { ...setup.resourceLookup(args.resources === true ? '' : args.resources), source: 'local_registry' };
        return { ...setup.moduleSetupGuide(args.module || args.target || ''), source: 'local_registry' };
      }
      const params = new URLSearchParams();
      if (typeof args.route === 'string' && args.route) params.set('route', args.route);
      if (typeof args.campaignId === 'string' && args.campaignId) params.set('campaignId', args.campaignId);
      const qs = params.toString() ? '?' + params.toString() : '';
      const endpoint = { campaign_setup_audit: '/api/campaign-setup/audit', where_am_i: '/api/campaign-setup/where-am-i', token_vault_status: '/api/campaign-setup/tokens', accounts_inventory: '/api/campaign-setup/accounts' }[name];
      return apiCall(endpoint + qs, 'GET');
    }
    default:
      throw new Error(`Unknown CLI command: ${name}`);
  }
}


// ---------------------------------------------------------------------------
// Video engineering knowledge commands (deterministic, local, read-only).
// ---------------------------------------------------------------------------
function knowledgeCsvRows(file) {
  const fs = require('fs');
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  row.push(cell); rows.push(row);
  const clean = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (clean.length < 2) return [];
  const header = clean[0].map((h) => h.trim());
  return clean.slice(1, 501).map((r) => {
    const o = {};
    header.forEach((h, i) => { o[h] = (r[i] ?? '').trim(); });
    return o;
  });
}

function knowledgeNum(v) {
  if (v === undefined || v === null || v === '' || v === true) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function knowledgeBool(v) {
  return v === true || v === 'true' || v === '1';
}

function runKnowledgeCliCommand(name, args) {
  const k = require('../core/src/knowledge/videoEngineeringKnowledge');
  const pick = (...keys) => { for (const key of keys) if (args[key] !== undefined) return args[key]; return undefined; };
  const finish = (result) => {
    if (args.out && typeof args.out === 'string') {
      require('fs').writeFileSync(args.out, JSON.stringify(result, null, 2));
      return { ok: true, written: args.out, count: Array.isArray(result.results) ? result.results.length : undefined };
    }
    return result;
  };
  switch (name) {
    case 'video_pacing': {
      if (args.batch && typeof args.batch === 'string') {
        const rows = knowledgeCsvRows(args.batch);
        return finish({ ok: true, results: rows.map((r) => ({ title: r.title || r.project || null, ...k.planPacing({ genre: r.genre, durationSec: knowledgeNum(r.durationSec || r.duration), platform: r.platform }) })) });
      }
      return { ok: true, pacing: k.planPacing({ genre: args.genre, durationSec: knowledgeNum(pick('durationSec', 'duration')), platform: args.platform }) };
    }
    case 'video_genres':
      return { ok: true, genres: k.genrePack() };
    case 'video_platforms':
      return { ok: true, platforms: k.platformPack() };
    case 'video_components': {
      const pack = k.getPack('components');
      const layer = args.layer ? String(args.layer).toLowerCase() : null;
      const sixteen = layer ? pack.sixteen.filter((c) => String(c.layer).toLowerCase().startsWith(layer)) : pack.sixteen;
      const domainMap = { visual: 'Visual Footage', narrative: 'Structural Beats', audio: 'Psychoacoustic Audio' };
      let taxonomy = pack.taxonomy;
      if (layer === 'visual') taxonomy = taxonomy.filter((t) => t.domain === 'Visual Footage' || t.domain === 'Graphics & UI');
      else if (layer && domainMap[layer]) taxonomy = taxonomy.filter((t) => t.domain === domainMap[layer]);
      else if (layer) taxonomy = [];
      return { ok: true, layer, components: sixteen, techniques: taxonomy };
    }
    case 'video_shot_sheet':
      return { ok: true, shotSheet: k.buildShotSheet(pick('template', 'templateId') || 'affiliate-45', { topic: args.topic, durationSec: knowledgeNum(pick('durationSec', 'duration')) }) };
    case 'video_triage':
      return {
        ok: true,
        triage: k.triageRetention({
          hold3sPct: knowledgeNum(pick('hold3s', 'hold3sPct')),
          drop0to15sPct: knowledgeNum(pick('drop15', 'drop0to15sPct')),
          sawtoothMidRoll: knowledgeBool(pick('sawtooth', 'sawtoothMidRoll')),
          rewindSpikeSec: knowledgeNum(pick('rewind', 'rewindSpikeSec')),
          final10sDropPct: knowledgeNum(pick('finalDrop', 'final-drop', 'final10sDropPct')),
          isPaidAd: knowledgeBool(pick('paid', 'isPaidAd')),
          platform: args.platform,
          durationSec: knowledgeNum(pick('durationSec', 'duration')),
          completionPct: knowledgeNum(pick('completion', 'completionPct')),
        }),
      };
    case 'video_pass_everywhere': {
      if (args.batch && typeof args.batch === 'string') {
        const rows = knowledgeCsvRows(args.batch);
        return finish({ ok: true, results: rows.map((r) => {
          const input = { ...r };
          for (const key of Object.keys(input)) { const n = Number(input[key]); if (input[key] !== '' && Number.isFinite(n)) input[key] = n; else if (input[key] === 'true' || input[key] === 'false') input[key] = input[key] === 'true'; }
          return { title: r.title || r.project || null, ...k.passEverywhere(input) };
        }) });
      }
      if (args.project || args.projectId) {
        return { ok: true, note: 'Project lookup uses the stored compliance result; pass explicit metrics for an offline verdict.', projectId: args.project || args.projectId, result: k.passEverywhere(args) };
      }
      return { ok: true, result: k.passEverywhere(args) };
    }
    case 'knowledge': {
      const op = String(args.op || 'list').toLowerCase();
      if (op === 'list') return { ok: true, ...k.knowledgeSummary() };
      if (op === 'howto' || op === 'how-to' || op === 'playbook' || op === 'playbooks') {
        const pb = require('../core/src/knowledge/platformFeaturePlaybooks');
        const q = String(args.target || args.topic || args.q || '').trim();
        if (!q) {
          return {
            ok: true,
            version: pb.PLAYBOOK_VERSION,
            count: pb.PLATFORM_FEATURE_PLAYBOOKS.length,
            playbooks: pb.PLATFORM_FEATURE_PLAYBOOKS.map((p) => ({ id: p.id, title: p.title, category: p.category, route: p.route, badge: p.badge })),
          };
        }
        const byId = pb.getPlaybookById(q);
        const match = byId || pb.findBestPlaybook(q);
        if (!match) return { ok: true, matched: false, playbooks: pb.listPlaybooks({ q }) };
        return { ok: true, matched: true, ...pb.formatPlaybookAnswer(match) };
      }
      if (op === 'show') {
        const pack = k.getPack(args.target || args.pack);
        if (!pack) throw new Error('Unknown pack. Use one of: ' + k.listPacks().map((p) => p.name).join(', '));
        return { ok: true, pack };
      }
      if (op === 'diff' || op === 'import') {
        const file = args.target || args.file;
        if (!file) throw new Error('Provide a file: si knowledge ' + op + ' <file.xlsx|file.docx|file.csv> --dry-run');
        const importer = require('../core/src/knowledge/knowledgePackImporter');
        const fs = require('fs');
        const stat = fs.statSync(file);
        if (stat.size > importer.MAX_FILE_BYTES) throw new Error('Knowledge files are limited to 5 MB.');
        const parsed = importer.parseKnowledgeFile({ filename: file, buffer: fs.readFileSync(file) });
        const diff = importer.diffParsed(parsed);
        return { ok: true, dryRun: true, applied: false, requiresApproval: true, file: parsed.filename, sheets: parsed.sheets.map((s) => ({ name: s.name, rows: s.rows.length })), diff, message: 'Dry-run only. Applying knowledge changes requires organization admin approval in Sheet Automation.' };
      }
      throw new Error('Unknown knowledge op: ' + op);
    }
    case 'campaign_matrix':
      return { ok: true, matrix: k.campaignMatrix({ brief: args.brief, channels: args.channels, pillars: args.pillars }) };
    default:
      throw new Error('Unknown knowledge command: ' + name);
  }
}

module.exports = { CLI_COMMANDS, executeCliCommand };
