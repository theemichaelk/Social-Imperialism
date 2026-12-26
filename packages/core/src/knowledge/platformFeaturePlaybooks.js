'use strict';

/**
 * Social Imperialism — Unified Platform Feature & Intelligent How-To Playbooks
 *
 * Single source of truth consumed by:
 *   1. Live Support & Imperialism Brain (/api/knowledge/playbooks, /api/knowledge/how-to, /support)
 *   2. THEE_MICHAEL Capability Manifest & Brain Docs (scripts/sync-thee-michael.js)
 *   3. Chief of Staff Command Prompt (Ctrl+K) & CLI (`si knowledge howto [topic]`)
 *   4. Auto-generated documentation (`docs/knowledge/PLATFORM_HOW_TO_PLAYBOOK.md`)
 *
 * STRICT WHITE-LABEL POLICY: Zero third-party AI vendor or competitor brand names.
 */

const PLAYBOOK_VERSION = '2026.12.25';

const PLATFORM_FEATURE_PLAYBOOKS = Object.freeze([
  {
    id: 'six-mode-video-studio',
    title: '6-Mode Real-Footage Video Studio & Preset Director',
    category: 'Video & Creative',
    badge: 'NEW',
    route: '/dashboard',
    secondaryRoute: '/video-studio',
    summary: 'Produce broadcast-ready MP4 videos across all 6 Edit Your Video tabs, 26 Genre presets, and 14 viral Format cards with Sovereign Neural Voice, zero-repeat HD B-roll, format HUD overlays, and -14 LUFS loudness mastering.',
    whenToUse: 'Use whenever you want to turn a topic, script, audio file, or long-form video into platform-passing short-form or widescreen videos ready for YouTube, TikTok, Reels, LinkedIn, and X.',
    stepByStepHowTo: [
      'Open Dashboard (/dashboard) and locate the Edit Your Video studio hero, or open the full timeline editor at Video Studio (/video-studio).',
      'Pick one of the 6 specialized tabs based on your input: (1) Imperial Video Studio ★ for scripted 7/7 Pass videos, (2) Animated Doc for Stylized 3D or European Painterly Art-House 3D stories, (3) Auto-Edit Video to cut dead-air silence and reframe uploads, (4) Clip Viral Shorts to slice long videos into 9:16 shorts with hook banners, (5) Audio to Video to turn MP3/WAV recordings into reactive waveform videos, or (6) Motion Explainer for $0 code-motion cards + 48 kHz procedural Foley.',
      'Configure your preset settings before clicking Generate: select Duration (30s, 1 min, 75–85s 7/7 ★, 2 min, or up to 180s for Animated Doc), Genre (Auto-Detect AI Smart or any of the 26 specialized genres), and Format Layout (Auto-Detect, Tier List, Do & Don\'t, 2 Column, 3 Column, Pop-out Card, Split Screen, Green Screen, Logo List, Long List, or B-Roll Grid).',
      'Enter a concrete, specific topic (or upload your MP4/MP3/WAV) and click Generate. The Preset Video Director automatically writes a duration-scaled script with Brand DNA, synthesizes Sovereign Neural Voice, resolves zero-repeat HD B-roll per scene, applies your genre color grade and format HUD overlays, and masters audio to -14 LUFS.',
      'Preview the finished MP4 directly inline or inside Recent Videos (displays up to 8 ready renders) and Content Library (/content-library), then click Open Studio to use the Synced Studio Video Monitor (bidirectional playhead sync, Space to play/pause, Left/Right 1s nudge, live captions, cut ranges), Export MP4/SRT, Post Now, Schedule, or expand the compact Lab Tools bar.',
    ],
    proTips: [
      'Use 75–85s (7/7 ★) on Imperial Video Studio when cross-posting to TikTok Creator Rewards, YouTube Shorts, Reels, and Spotlight simultaneously — it clears TikTok\'s >=60s floor while staying under short-form caps.',
      'Special genre presets enforce built-in production rules automatically: Breaking News enforces 0% AI visual fabrication, and Clay Sculpting ASMR automatically disables background music.',
      'Start from any of the 14 "Start from a format" cards below the 6 tabs to render a format-specific video (such as Tier List S→D badges or true 50/50 Split Screen) directly from keywords or a URL.',
    ],
    presetSettings: [
      '6 Tabs: Imperial Video Studio ★, Animated Doc, Auto-Edit Video, Clip Viral Shorts, Audio to Video, Motion Explainer',
      '26 Genre Presets with custom color LUTs, ASL cut pacing, and audio rules',
      '14 Format Cards + 8 Layout Dropdowns with safe-zone-compliant HUD overlays',
      'Audio Standard: 80 Hz HPF + -14 LUFS / -1 dBTP broadcast loudness master',
    ],
    quickPrompts: [
      'How do I use all 6 tabs in Edit Your Video?',
      'Which video format and duration passes all 7 platforms?',
      'Plan a 75s Tier List video in Video Studio',
    ],
    cliCommands: [
      'si video genres',
      'si video pacing --genre educational_explainer --duration 75',
      'si video pass-everywhere --duration 75',
    ],
    keywords: ['video studio', '6 tabs', 'edit your video', 'animated doc', 'motion explainer', 'auto-edit', 'clip viral shorts', 'audio to video', 'tier list', 'split screen', 'sovereign voice', '14 lufs', '26 genres', 'formats', 'b-roll'],
  },
  {
    id: 'setup-wizard-brand-flow',
    title: 'Setup Wizard Domain Intelligence & 30-Day Brand Flow',
    category: 'Onboarding & Strategy',
    badge: 'CORE',
    route: '/onboarding',
    secondaryRoute: '/brand-brain',
    summary: 'Enter your website domain once to automatically extract Brand DNA, generate a 3-pillar keyword plan (Client-Getting, SEO-Ranking, Traffic-Getting), build a 30-day content and video schedule, and propagate brand context across all 32 sidebar modules.',
    whenToUse: 'Use first whenever launching a new brand, client workspace, or campaign so every module shares the exact same voice, colors, audience, offers, and keyword pillars.',
    stepByStepHowTo: [
      'Open Setup Wizard (/onboarding) and enter your brand domain (for example, yourbrand.com) then click Research Brand.',
      'Review the extracted Brand DNA: brand name, logo, 3-color palette, target audience, core products/services, voice tone, and rotating CTAs. Adjust any detail if needed.',
      'Review the 3-Pillar Keyword Strategy automatically generated from your domain: Client-Getting (high-intent buyer queries), SEO-Ranking (authority how-to & comparison terms), and Traffic-Getting (viral hooks & short-form video angles).',
      'Generate your 30-Day Brand Campaign to populate ready-to-approve posts, carousels, and video briefs directly into Calendar (/calendar) and Content Library (/content-library).',
      'Verify brand sync in Brand Brain (/brand-brain) — every module (Create, Video Studio, Design Studio, SEO Tools, Keywords, AI Replies, Growth Lab, Quora Ops) now inherits this live brand context automatically.',
    ],
    proTips: [
      'Re-run domain extraction after launching a new product page so rotating CTAs and keyword pillars update across all 32 tools automatically.',
      'Pair Setup Wizard with Imperial Smart Memory in Brand Brain so the duplicate guard prevents repeating the same hook across a 30-day calendar.',
      'Every auto-generated post and video draft lands in the Approval Queue first — review and approve in bulk or day-by-day before publishing.',
    ],
    presetSettings: [
      '3 Keyword Pillars: Client-Getting, SEO-Ranking, Traffic-Getting',
      '30-Day Auto-Calendar with mixed text, carousel, infographic, and video drafts',
      'Live Brand DNA propagation across all 32 workspace modules',
    ],
    quickPrompts: [
      'Walk me through Setup Wizard from my website domain to a 30-day calendar',
      'How do the 3 keyword pillars work across all tools?',
      'Research my brand in Setup Wizard',
    ],
    cliCommands: [
      'si brand extract https://yourdomain.com',
      'si campaign generate --days 30',
      'si brand layouts',
    ],
    keywords: ['setup wizard', 'onboarding', 'domain', 'brand dna', '30 day', '30-day', '3 pillar', 'client getting', 'seo ranking', 'traffic getting', 'brand flow', 'brand brain'],
  },
  {
    id: 'live-data-gateway',
    title: 'Platform-Wide Live Data Gateway & Credit Pool Governance',
    category: 'Intelligence & SEO',
    badge: 'NEW',
    route: '/dashboard/admin',
    secondaryRoute: '/seo-tools',
    summary: 'Real-time SERP, social trend, Reddit, Quora, and Local Maps intelligence powered by a unified Live Data Gateway with smart caching, 251,000-credit pool protection, 50k monthly renewal tracking, unlimited admin access, and automatic client tier caps.',
    whenToUse: 'Use across Setup Wizard, SEO Tools, Browse Posts, Keywords, Growth Lab, Quora Ops, and Admin Credit Control whenever you need fresh live market data without burning unnecessary credits.',
    stepByStepHowTo: [
      'Open any research module — SEO Tools (/seo-tools), Browse Posts (/browse-posts), Growth Lab (/reddit-ai), Quora Ops (/quora-traffic), or Setup Wizard (/onboarding) — and run a live query.',
      'The Live Data Gateway checks its smart cache first: repeat lookups inside the cache window return instantly at 0 credits.',
      'For platform administrators, open Admin (/dashboard/admin) → Live Data Gateway & Credit Control to view remaining pool balance, monthly 50k renewal pacing, cache hit savings, and per-module usage.',
      'Adjust per-plan client credit caps (Starter, Growth, Agency) directly in the Admin Credit Control panel while keeping Admin accounts uncapped for testing and agency operations.',
      'Use the Live Data Workbench inside Admin to run live diagnostic lookups, verify cache hit vs. miss telemetry, and inspect endpoint health.',
    ],
    proTips: [
      'Run broad niche research once per campaign week so every downstream module (Keywords, Content Hub, Video Studio) reuses cached SERP & trend records at 0 additional credit cost.',
      'Own-key-first routing lets organizations bring their own search/data credentials at $0 platform credit usage when desired.',
      'Monitor cache hit ratio in Admin — healthy workspaces typically achieve 60%+ credit savings through automatic TTL caching.',
    ],
    presetSettings: [
      'Shared Pool: 251,000 credits with 50,000/month renewal tracking',
      'Smart Caching: 0-credit cache hits for repeated SERP, social, and Maps lookups',
      'Role Governance: Uncapped for Admin; strict configurable monthly caps per client plan',
    ],
    quickPrompts: [
      'How do I check Live Data credits and cache savings?',
      'How do client credit caps work vs admin access?',
      'Open Admin Credit Control panel',
    ],
    cliCommands: [
      'si seo run --specialist seo-snippet-hunter --input "your topic"',
      'si leads sweep --query "dentist" --location "Dallas, TX" --coverage quick',
    ],
    keywords: ['live data', 'gateway', 'credits', 'credit pool', '251000', '251,000', 'cache', 'caps', 'admin credit', 'workbench', 'serp', 'scrapier'],
  },
  {
    id: 'viral-format-deconstructor',
    title: 'Viral Format Deconstructor, 30-Template Library & Character Vault',
    category: 'Video & Creative',
    badge: 'NEW',
    route: '/video-studio',
    secondaryRoute: '/browse-posts',
    summary: 'Break down any high-performing social post or video into structured visual layers, hook formulas, caption blueprints, reusable character consistency vaults, and multi-platform remix kits.',
    whenToUse: 'Use when you spot a viral post or video format in your niche and want to ethically reverse-engineer its pacing, visual hierarchy, and hook mechanics for your own brand.',
    stepByStepHowTo: [
      'Open Video Studio (/video-studio) or Browse Posts (/browse-posts) and open the Viral Format Deconstructor panel.',
      'Paste a winning post/video reference or choose from the built-in 30-Template Viral Library (14 categories, 107 proven examples).',
      'Run Deconstruct to inspect the layer-by-layer breakdown: opening 0–3s hook, visual interrupt cadence, caption rhythm, color contrast, and CTA architecture.',
      'Attach a Character Vault profile (consistent look, voice, and visual cues across episodes) if producing a recurring series.',
      'Generate original brand-adapted variations and export the Viral Kit directly into Create (/content-hub) or Video Studio (/video-studio) as drafts in your Approval Queue.',
    ],
    proTips: [
      'Never copy a competitor verbatim — use the Deconstructor to extract structure and pacing, then inject your Brand DNA and original thesis to clear the >=80 Originality Score.',
      'Reuse a Character Vault profile across 10+ episodes so viewers recognize your series within the first 0.5 seconds on mute.',
    ],
    presetSettings: [
      '30 curated viral templates across 14 categories and 107 examples',
      '24 Character Vault consistency sheets mapped to 30 templates',
      'Draft-first Approval Queue output with Originality Score validation',
    ],
    quickPrompts: [
      'How do I deconstruct a viral video format for my brand?',
      'How do I use the Character Vault for consistent video episodes?',
      'Open Viral Format Deconstructor in Video Studio',
    ],
    cliCommands: [
      'si video outliers "your niche" --min-views 50000',
      'si video blueprint --topic "your topic" --aspect 9:16',
    ],
    keywords: ['viral deconstructor', 'deconstructor', 'viral template', 'character vault', 'viral kit', 'remix', 'variations', '30 templates'],
  },
  {
    id: 'commando-engagement-engine',
    title: 'Commando Engagement Engine, Content Sourcing & Companion Extension',
    category: 'Engagement & Growth',
    badge: 'NEW',
    route: '/engagement',
    secondaryRoute: '/history',
    summary: 'Monitor high-intent conversations, curate RSS and profile sources, capture winning references with the Companion Extension, and draft on-brand inbound replies across 23 supported platforms — all human-approved before posting.',
    whenToUse: 'Use daily to turn inbound comments, niche discussions, and trending threads into authority replies and warm client conversations without breaking platform rules.',
    stepByStepHowTo: [
      'Configure your target keywords in Keywords (/keywords) and add trusted RSS/profile feeds in Content Sourcing (/browse-posts).',
      'Install or pair the Companion Extension (from Integrations / Settings) to capture high-performing public references straight into your Research Library.',
      'Open Engagement (/engagement) and AI Replies (/history) to review incoming threads ranked by intent and relevance.',
      'Click Draft AI Reply to generate a brand-voiced, value-first response grounded in your Brand DNA and Smart Memory.',
      'Review, edit, and explicitly approve replies before publishing through your official connected platform accounts.',
    ],
    proTips: [
      'Combine Reddit Growth Lab (/reddit-ai) and Quora Ops (/quora-traffic) with AI Replies to answer buyer questions using outcome-first structure.',
      'All replies stay in draft/approval status by default — official connections only, with zero unauthorized bulk spamming or auto-DMing.',
    ],
    presetSettings: [
      '23 supported social platforms with official OAuth connections',
      'Human-approved inbound reply queue & Approval Cards',
      'RSS, Profile Analyzer, and Companion Extension capture bridge',
    ],
    quickPrompts: [
      'How do I use the Commando Engagement Engine safely?',
      'How do I connect Content Sourcing feeds to AI Replies?',
      'Open Engagement Queue',
    ],
    cliCommands: [
      'si inbox list --status open',
      'si approvals list --status pending',
    ],
    keywords: ['commando', 'engagement', 'ai replies', 'content sourcing', 'companion extension', 'extension', 'rss', 'inbound replies', '23 platforms'],
  },
  {
    id: 'video-engineering-knowledge-hub',
    title: 'Video Engineering Knowledge Hub, Pacing, Retention Triage & Sheet Import',
    category: 'Knowledge & QA',
    badge: 'NEW',
    route: '/sheet-automation',
    secondaryRoute: '/support',
    summary: 'Deterministic 7-platform video engineering rules (10 canonical genres, 7 platforms, 16 components, 24 techniques, 2 shot sheets) plus Retention Curve Triage and admin-approved Excel/Word/CSV Knowledge Pack Imports.',
    whenToUse: 'Use before rendering to guarantee 7/7 platform compliance (Originality >=80, Universal >=85), after publishing to diagnose retention drop-offs, or to import custom SOP sheets.',
    stepByStepHowTo: [
      'Before rendering a major video, check your genre\'s ASL pacing, A/B-roll split, and hook window using Video Studio Director (/video-studio?tab=director) or CLI (`si video pacing`).',
      'Run Pass-Everywhere verification (`si video pass-everywhere`) to apply the strictest overlapping rule across YouTube Shorts, TikTok, Instagram Reels, Facebook Reels, X, and Snapchat Spotlight.',
      'After publishing, paste your retention metrics (for example: "3s hold 58%, dropped 35% by 15s, final 25%") into Live Support (/support) or Video Studio Retention Triage to identify exact anomalies (Cliff Drop, Context Slump, Sawtooth Bleed, Valley Dip + Spike, Terminal Plunge) and get an actionable recut plan.',
      'To import custom knowledge spreadsheets or SOPs, open Sheet Automation (/sheet-automation) → Knowledge Pack Import, upload a clean .xlsx, .docx, or .csv file (max 5 MB, no macros), inspect the dry-run diff, and have an organization admin approve it.',
    ],
    proTips: [
      'A paid Meta creative with under 15% 3-second hook rate should be replaced with 3 fresh thumbstop hooks rather than recut.',
      'Every time video length doubles, expected completion naturally drops ~4.7 percentage points — cut filler ruthlessly to protect completion rate.',
    ],
    presetSettings: [
      '10 Knowledge Packs · 7 Platform Thresholds · 16 Components · 24 Production Techniques',
      'Shot Sheets: affiliate-45 (6 beats) & howto-90 (5 beats)',
      'Universal 9:16 Safe Zone: x 120–885, y 288–1248',
    ],
    quickPrompts: [
      'My 3s hold is 55% and dropped 32% by 15s — what should I fix?',
      'Show me the affiliate-45 shot sheet',
      'How do I import a knowledge spreadsheet in Sheet Automation?',
    ],
    cliCommands: [
      'si knowledge list',
      'si video triage --hold3s 55 --drop15 32 --final-drop 24',
      'si video shot-sheet --template affiliate-45',
      'si knowledge import ./playbook.xlsx --dry-run',
    ],
    keywords: ['knowledge', 'knowledge pack', 'sheet automation', 'retention', 'triage', 'shot sheet', 'originality score', 'pass everywhere', 'safe zone', 'pacing', 'xlsx', 'docx'],
  },
  {
    id: 'multi-account-operations',
    title: 'Multi-Account Operations, OAuth Intelligence & Calendar Scheduling',
    category: 'Accounts & Publishing',
    badge: 'CORE',
    route: '/account-hub',
    secondaryRoute: '/calendar',
    summary: 'Connect and manage official accounts across 23 platforms with Brand Group separation, 6-point OAuth preflight diagnostics, drag-and-drop Calendar/Grid scheduling, AI video disclosure gates, and client review portals.',
    whenToUse: 'Use when onboarding social channels, organizing multi-brand or agency workspaces, troubleshooting OAuth tokens, or scheduling a 30-day multi-network publishing cadence.',
    stepByStepHowTo: [
      'Open Accounts (/account-hub) and connect your official channels (Facebook Pages, Instagram, YouTube, LinkedIn, X, TikTok, Pinterest, Reddit, Discord, Tumblr, etc.) using OAuth.',
      'Run OAuth Preflight Diagnostics to verify redirect URIs, scopes, token expiry, and sub-account discovery, then assign each channel to its Brand Group.',
      'Open Calendar (/calendar) or Scheduler (/scheduler) to schedule approved posts and videos across your connected channels with timezone-aware slots.',
      'When scheduling AI-assisted or synthetic videos, confirm the built-in AI Video Disclosure toggle so platform-native flags (Meta, YouTube, TikTok, LinkedIn, X) are attached cleanly.',
      'Share a no-login Client Review Portal link (/review/[token]) whenever clients or teammates need to approve upcoming posts.',
    ],
    proTips: [
      'Keep each client or brand inside its own workspace/Brand Group so Brand DNA, assets, and scheduled posts never cross-contaminate.',
      'Use Chief of Staff (`Ctrl+K`) with "Audit OAuth health for this campaign" to spot expiring tokens before a scheduled post fails.',
    ],
    presetSettings: [
      '23 official platform integrations + Brand Group isolation',
      '6-point OAuth Preflight & token refresh diagnostics',
      'Mandatory AI Disclosure Gate for synthetic video publishing',
    ],
    quickPrompts: [
      'Audit OAuth health for this campaign',
      'How do I connect my social accounts and group them by brand?',
      'Posts not scheduling — how do I troubleshoot?',
    ],
    cliCommands: [
      'si planner list --status all',
      'si schedule --platforms instagram,youtube,linkedin --text "Caption" --ai-video',
      'si profiles audit --max 36',
    ],
    keywords: ['account hub', 'oauth', 'connect platform', 'brand groups', 'calendar', 'scheduler', 'multi account', 'multi-account', 'ai disclosure', 'client review'],
  },
  {
    id: 'storage-s3-sandbox',
    title: 'Cloud Object Storage (BYO S3) & Isolated Local Sandbox',
    category: 'Infrastructure & Storage',
    badge: 'CORE',
    route: '/settings',
    secondaryRoute: '/content-library',
    summary: 'Store rendered videos, infographics, and media assets in your own AWS S3 / compatible cloud bucket with persistent production storage, while keeping offline local sandbox storage cleanly isolated for desktop testing.',
    whenToUse: 'Use when configuring your organization\'s media storage destination, checking S3 upload health, or testing offline on desktop without touching production buckets.',
    stepByStepHowTo: [
      'Open Settings (/settings) → Storage to inspect your active storage provider (Platform S3 or Bring-Your-Own Cloud Storage).',
      'Verify health status and test a media upload; all studio video renders, audiograms, and infographics automatically sync to persistent storage and appear in Library (/content-library).',
      'For developers or local desktop testing, local sandbox storage stays isolated to local dev environments and never overwrites live cloud credentials.',
    ],
    proTips: [
      'If a BYO storage connection becomes temporarily unavailable, Live Support automatically surfaces a Decision Card to reconnect or switch fallback safely without losing your renders.',
    ],
    presetSettings: [
      'Persistent production render directory + Cloud S3 media syncing',
      'Signed media URL refresh on project reload',
      'Isolated offline local sandbox mode for development',
    ],
    quickPrompts: [
      'How do I check my S3 storage connection?',
      'Where are my rendered videos saved?',
      'Open Storage settings',
    ],
    cliCommands: [
      'si webdav sync --action status',
    ],
    keywords: ['storage', 's3', 'byo storage', 'floci', 'bucket', 'uploads', 'media library', 'where are videos saved'],
  },
  {
    id: 'design-studio-notebook',
    title: 'Design Studio, 27 Brand-Token Layouts & Notebook Audio/Infographics',
    category: 'Video & Creative',
    badge: 'CORE',
    route: '/design-studio',
    secondaryRoute: '/podcast-studio',
    summary: 'Turn any topic, notes, or website URL into razor-sharp Brand-Token SVG Infographics, AI Studio Posters, 27 Brand-Token social layouts, and 2-host Notebook Audio Overviews.',
    whenToUse: 'Use when you need carousel graphics, data infographics, visual quotes, or a 2-host podcast audio briefing aligned to your brand palette and tone.',
    stepByStepHowTo: [
      'Open Design Studio (/design-studio) and choose Brand Visual Studio, Notebook Infographic Maker, or Notebook Audio Overview.',
      'Paste a topic, campaign notes, or a webpage URL. The creative engine automatically selects from your active Brand-Token Layout pool and applies your brand colors and rotating CTAs.',
      'Generate your SVG Infographic + Studio Poster, or synthesize a playable 2-host Notebook Audio Overview (WAV) with chapters, key takeaways, and a promo caption.',
      'Save directly to Content Library (/content-library) or send the generated audio straight into Dashboard → Audio to Video to turn it into a vertical waveform video.',
    ],
    proTips: [
      'Chain Notebook Audio Overview → Audio to Video to go from a blog URL to a 2-host vertical video clip in under 2 minutes.',
      'Curate which of the 27 Brand-Token Layouts stay active in your brand pool so every auto-generated campaign matches your visual identity.',
    ],
    presetSettings: [
      '27 Brand-Token Layout archetypes (Graphic, Carousel, 9:16 Video)',
      'Notebook Infographic SVG + Studio Poster dual output',
      '2-Host Notebook Audio Overview WAV with chapters & promo copy',
    ],
    quickPrompts: [
      'How do I turn a blog URL into an infographic or 2-host audio overview?',
      'Open Design Studio',
    ],
    cliCommands: [
      'si notebook infographic --topic "Your topic"',
      'si notebook audio --title "Weekly Briefing" --url https://yourdomain.com',
    ],
    keywords: ['design studio', 'infographic', 'notebook audio', 'podcast', 'brand layouts', '27 layouts', 'poster', 'carousel'],
  },
  {
    id: 'seo-war-room-local-maps',
    title: '10-Specialist SEO War Room, AEO/GEO & Local Maps Lead Engine',
    category: 'Intelligence & SEO',
    badge: 'CORE',
    route: '/seo-tools',
    secondaryRoute: '/keywords',
    summary: 'Run 10 specialized SEO/AEO/GEO audits, Keyword Golden Ratio research, and City Geo-Grid Local Maps business discovery with 0–100 gap scoring and 1-click handoff to content creation.',
    whenToUse: 'Use to win Featured Snippets (AEO), AI Overview citations (GEO), local map pack rankings, or find local B2B prospects with measurable SEO gaps.',
    stepByStepHowTo: [
      'Open SEO Tools (/seo-tools) to run any of the 10 SEO War Room specialists (Snippet Hunter, GEO Citation Architect, Local SEO Auditor, Competitor Gap Analyst, Content Brief Builder, etc.) grounded in your Brand Memory.',
      'Use Keywords (/keywords) to cluster Client-Getting, SEO-Ranking, and Traffic-Getting terms with difficulty and intent labels.',
      'Open Local Maps Lead Intelligence (/seo-tools or /reddit-ai), enter a niche + city, choose Quick, Standard, or City Geo-Grid coverage, and run a sweep to score 0–100 Local SEO gaps.',
      'Click 1-Click Handoff on any insight or lead report to generate an authority social post, infographic brief, or video script.',
    ],
    proTips: [
      'Target AEO (Answer Engine Optimization) by answering the core buyer question in the first 40 words of your post or first 3 seconds of your video.',
      'Use the Live Data Gateway smart cache so multi-specialist audits reuse fresh SERP data without double-counting credits.',
    ],
    presetSettings: [
      '10 SEO War Room specialists (AEO, GEO, Local, National, Technical)',
      'Local Maps sweeps: Quick, Standard, and Multi-Cell Geo-Grid + 0–100 gap score',
      '1-Click handoff to Create, Design Studio, Video Studio, and Prompt Vault',
    ],
    quickPrompts: [
      'How do I optimize for AEO and GEO in SEO Tools?',
      'How do I run a Local Maps lead sweep and turn it into content?',
      'Open SEO Tools',
    ],
    cliCommands: [
      'si seo run --specialist seo-snippet-hunter --input "your topic"',
      'si leads sweep --query "roofing" --location "Arlington, TX" --coverage quick',
      'si leads analyze --job <jobId>',
    ],
    keywords: ['seo tools', 'seo war room', 'aeo', 'geo', 'local maps', 'lead sweep', 'kgr', 'keywords', 'local seo', 'featured snippet'],
  },
  {
    id: 'chief-of-staff-command-prompt',
    title: 'Chief of Staff Command Prompt (Ctrl+K) & THEE_MICHAEL Orchestrator',
    category: 'Orchestration & CLI',
    badge: 'NEW',
    route: '/support',
    secondaryRoute: '/dashboard/admin',
    summary: 'Press Ctrl+K (or Cmd+K) anywhere in the app to issue single or multi-step compound directives using parallel-wave DAG planning, risk-tiered Decision Cards, admin approval gates, and rollback checkpoints.',
    whenToUse: 'Use whenever you want to orchestrate multi-step workflows across modules in one command (for example: "Audit OAuth health then draft 3 posts and check 7/7 video compliance") or inspect CLI automation commands.',
    stepByStepHowTo: [
      'Press Ctrl+K (Windows) or Cmd+K (Mac) from any page — or open Imperialism Brain (/support) and scroll to Chief of Staff Mission Control.',
      'Type a plain-English directive. Use ";" or "then" to chain multiple steps across modules (for example: "Check OAuth health; audit retention curve; open Video Studio").',
      'Choose "Plan Only" to preview the DAG execution waves without changing anything, or "Execute Waves" to run low-risk read/draft steps immediately.',
      'Review any medium/high-risk Decision Cards (publishing, token changes, billing, global auto-rules): approve, reject, or roll back with one click. Global or destructive changes require THEE_MICHAEL admin approval.',
      'For terminal or script automation, run any of the synced CLI commands with `si <command>` (view all commands via `si help` or `si knowledge howto`).',
    ],
    proTips: [
      'Start complex multi-module jobs in "Plan Only" mode first to verify every step and risk tier before clicking Execute.',
      'Use `si knowledge howto <topic>` from the terminal CLI to print any thorough feature playbook directly in your shell.',
    ],
    presetSettings: [
      'Global shortcut: Ctrl+K / Cmd+K anywhere in the web app',
      'Compound DAG routing via ";" or "then" connectors',
      '4-tier Risk Gate + Decision Cards + Rollback Checkpoints + THEE_MICHAEL Admin Approval',
    ],
    quickPrompts: [
      'Audit OAuth health for this campaign',
      'Check video originality rules then open Video Studio',
      'How do I use the Ctrl+K Command Prompt and CLI?',
    ],
    cliCommands: [
      'si brain ask "How do I produce a 7/7 passing video?"',
      'si knowledge list',
      'si knowledge howto video',
    ],
    keywords: ['command prompt', 'ctrl+k', 'cmd+k', 'chief of staff', 'thee_michael', 'thee michael', 'cortex', 'decision card', 'cli', 'terminal', 'dag', 'orchestrator'],
  },
  {
    id: 'imperialism-brain-live-support',
    title: 'Imperialism Brain & Live Support Copilot',
    category: 'Orchestration & CLI',
    badge: 'CORE',
    route: '/support',
    secondaryRoute: '/dashboard',
    summary: 'Your always-on intelligent copilot across the top Brain bar and Live Support workspace — handles instant live navigation, proactive health diagnostics (OAuth, queues, storage, credits), retention triage, and thorough step-by-step How-To playbooks.',
    whenToUse: 'Use anytime you want instant guidance on any of the 32 modules, want to jump directly to a hidden setting ("Take me to ..."), or need live troubleshooting.',
    stepByStepHowTo: [
      'Use the Imperialism Brain prompt bar at the top of any page for fast navigation ("Take me to Video Studio"), quick blueprints ("Plan a 30-day campaign for my domain"), or compound Chief of Staff directives.',
      'Open Imperialism Brain / Live Support (/support) for deep troubleshooting, the interactive Feature How-To Playbook Hub, live health diagnostics, and Onboarding Pipeline checklists.',
      'Ask specific questions like "How do I use Animated Doc?", "My 3s hold is 50%, what do I fix?", or "How do client credit caps work?" to get grounded, step-by-step answers with 1-click "Open Tool" links.',
      'For sensitive workspace-wide changes (billing, global rules, deleting core data), Live Support automatically creates a tracked approval ticket routed to THEE_MICHAEL.',
    ],
    proTips: [
      'Ask "Walk me through A→Z setup" anytime to resume your exact Campaign Mastery checkpoint without starting over.',
      'Paste real numbers from your video analytics graph directly into Live Support to trigger automatic Retention Curve Triage.',
    ],
    presetSettings: [
      'Live navigation directives across all 32 sidebar modules',
      '6-probe proactive Live Support diagnostics (OAuth, Nodes, Queue, Issues, Storage, Credits)',
      'Grounded in unified Video Engineering Knowledge + Platform Feature Playbooks + Live Capability Manifest',
    ],
    quickPrompts: [
      'What are all the newest features and how do I use them?',
      'Take me to Video Studio',
      'Diagnose my campaign health right now',
    ],
    cliCommands: [
      'si brain ask "Walk me through the 6-mode Video Studio"',
      'si knowledge howto',
    ],
    keywords: ['live support', 'imperialism brain', 'brain', 'support', 'help', 'how to', 'howto', 'guide', 'docs', 'documentation', 'tutorial', 'playbook', 'new features'],
  },
  {
    id: 'ai-failover-waterfall-diagnostics',
    title: 'Multi-Tier AI Failover Waterfall & Self-Heal Diagnostics',
    category: 'System & Reliability',
    badge: 'NEW',
    route: '/dashboard/admin',
    secondaryRoute: '/support',
    summary: 'Health-aware multi-tier routing automatically fails over across Primary, Secondary Direct, Dedicated B-Roll, and Router tiers whenever an upstream hits 429 quota exhaustion, 401 auth expiry, or timeout — logging every switch into THEE_MICHAEL Self-Heal.',
    whenToUse: 'Use when diagnosing slow video jobs, 429 rate-limit messages, expired credentials, or structured JSON script errors without losing work.',
    stepByStepHowTo: [
      'Open Admin (/dashboard/admin) or Live Support (/support) when a generation job pauses or falls back.',
      'Send the error message to POST /api/knowledge/diagnose-error (or paste it in Live Support) to get a deterministic root-cause diagnosis and safe remediation action.',
      'For 429 quota errors, confirm the Secondary Direct Tier and Dedicated B-Roll Tier keys are healthy in environment settings; Social Imperialism automatically switches tiers on retry.',
      'For 401 expired token errors, refresh OAuth in Integrations (/integrations); multi-channel publishing keeps running via Standing Rule 6 Signed-In Browser Backup.',
      'Review recurring switches in the Self-Heal Error Journal so THEE_MICHAEL can surface proactive recommendations before future batches.',
    ],
    proTips: [
      'Always keep strict JSON mode enabled for scripted generation so structured output parsing never drops back to sample text.',
      'Tier-1 zero-cost stock media runs before paid AI video/image tiers to protect quota and keep production costs predictable.',
      'Live Support never reveals raw API keys or upstream stack traces — only safe tier status and next-click fixes.',
    ],
    presetSettings: [
      'Ordered text, visual, and motion failover tiers with bounded timeouts',
      'Deterministic 429, 401, and JSON-parse diagnostics wired to Self-Heal',
      'Zero hardcoded sample leakage on script generation failures',
    ],
    quickPrompts: [
      'Why did my job hit a 429 quota error?',
      'How does multi-tier AI failover work?',
      'Diagnose a JSON parse failure during video script generation',
    ],
    cliCommands: [
      'si knowledge howto "ai failover"',
      'si oauth refresh',
    ],
    keywords: ['ai failover', 'failover', 'waterfall', '429', 'quota', 'rate limit', '401', 'json parse', 'self heal', 'diagnose', 'provider health'],
  },
  {
    id: 'ffmpeg-production-laws-recovery',
    title: 'FFmpeg Production Laws & Pre-Render Video Linter',
    category: 'Video & Creative',
    badge: 'NEW',
    route: '/video-studio',
    secondaryRoute: '/support',
    summary: 'Deterministic pre-render filter linter blocks known crash and hang patterns before compute is spent: no -loop 1 into zoompan, mandatory format=yuv420p before hstack/vstack, native procedural audio instead of slow aevalsrc, and clean chapter headline sanitization.',
    whenToUse: 'Use before launching complex split-screen, Ken Burns, or multi-scene renders, or whenever troubleshooting a stalled video job.',
    stepByStepHowTo: [
      'Run the video spec or filter graph through POST /api/knowledge/lint-video before dispatching a heavy render.',
      'Fix every error reported: remove -loop 1 before zoompan (set frame count inside zoompan=d=<frames>), append ,setsar=1,format=yuv420p before hstack/vstack, and replace aevalsrc beds with native sine + anoisesrc + amix + loudnorm.',
      'Confirm chapter headlines are sanitized (no internal scene/shot prefixes or debug labels) and overlays honor skipOverlay on kinetic/split-screen beats.',
      'Check broadcast audio normalization (-14 LUFS / -1 dBTP) and ensure Clay Sculpting ASMR keeps noMusic enabled.',
      'If a live render fails, paste the FFmpeg message into Live Support for instant root-cause diagnosis and safe retry steps.',
    ],
    proTips: [
      'Running the pre-render linter catches 100% of pixel-format mismatch and zoompan memory stalls in milliseconds.',
      'Documentary portrait beats keep noFaceOverlay enabled so HUD text never covers the subject upper third.',
    ],
    presetSettings: [
      'Law 1: No -loop 1 with zoompan',
      'Law 2: Mandatory ,format=yuv420p before hstack/vstack',
      'Law 3: Native sine + anoisesrc + amix instead of aevalsrc',
      'Audio Standard: 80 Hz HPF + -14 LUFS / -1 dBTP',
    ],
    quickPrompts: [
      'Why did zoompan stall or run out of memory?',
      'How do I fix a split-screen hstack mismatch?',
      'Explain the FFmpeg production laws',
    ],
    cliCommands: [
      'si knowledge howto "ffmpeg laws"',
    ],
    keywords: ['ffmpeg', 'zoompan', 'hstack', 'vstack', 'yuv420p', 'aevalsrc', 'lint', 'pre-render', 'render crash', 'stalled render', 'headline'],
  },
  {
    id: 'media-diversity-paid-ai-caps',
    title: 'Non-A-Roll Media Router, Paid AI Caps & Diversity Rules',
    category: 'Video & Creative',
    badge: 'NEW',
    route: '/video-studio',
    secondaryRoute: '/dashboard',
    summary: 'Balances cost, authenticity, and visual freshness with per-genre Paid AI caps (0% for News/Vlog/How-To up to 30% for Paid Social), global deduplication, and at least 3 distinct live stock/web images per non-A-roll video.',
    whenToUse: 'Use whenever planning B-roll ratios across genres or checking why a video routed beats to stock imagery instead of generated clips.',
    stepByStepHowTo: [
      'Select your target genre inside Video Studio (/video-studio) or Imperialism Brain.',
      'Review the genre Paid AI cap enforced automatically by the pre-render linter: News/Vlog/How-To 0%, Review/Explainer 10%, Documentary 15%, Cinema/Branded 20%, Affiliate 25%, Paid Social 30%.',
      'Source Tier-1 zero-cost stock and live web imagery first until at least 3 distinct visuals are assigned per non-A-roll video.',
      'Keep global asset deduplication enabled so consecutive videos never recycle the same B-roll shot, palette, voice, or transition.',
      'Run the linter check (POST /api/knowledge/lint-video) with paidAiPct and webImageCount before rendering to confirm compliance.',
    ],
    proTips: [
      'Mixing stock photography, motion typography, animated overlays, and short B-roll cuts inside every 4-beat window keeps videos feeling crafted rather than like a slideshow.',
      'If a News video rejects paid AI footage, that is intentional — factual genres enforce 0% fabrication automatically.',
    ],
    presetSettings: [
      'Paid AI Caps: News/Vlog/How-To 0% · Review/Explainer 10% · Doc 15% · Cinema/Branded 20% · Affiliate 25% · Paid Social 30%',
      'Diversity Floor: >= 3 distinct web/stock visuals per non-A-roll video',
      'Rolling-history anti-repetition across palettes, voices, and transitions',
    ],
    quickPrompts: [
      'What is the paid AI cap for each video genre?',
      'How do I stop my video from looking like a slideshow?',
    ],
    cliCommands: [
      'si knowledge howto "paid ai cap"',
      'si video genres',
    ],
    keywords: ['paid ai cap', 'paid ai', 'media router', 'b-roll diversity', 'slideshow', 'non-a-roll', 'stock media', 'dedupe', 'anti-repetition'],
  },
  {
    id: 'felt-tales-7-gate-studio',
    title: 'Felt Tales 7-Gate Time-Lapse Engine',
    category: 'Video & Creative',
    badge: 'NEW',
    route: '/video-studio',
    secondaryRoute: '/content-library',
    summary: 'Dedicated needle-felted miniature diorama time-lapse pipeline enforcing 9:16 vertical, 24 fps, 30–48s pacing, zero text/dialogue/subtitles, Shot 1 visual continuity lock, and 4-layer procedural tactile audio.',
    whenToUse: 'Use when producing silent, ASMR-friendly craft time-lapse shorts that rely on pure visual storytelling and tactile sound design.',
    stepByStepHowTo: [
      'Select the Felt Tales Needle-Felted Plush Shorts genre in Video Studio (/video-studio) and set 9:16 vertical, 24 fps, and 30–48 seconds.',
      'Confirm zero text overlays, zero subtitles, and zero spoken dialogue are enabled — the pre-render linter blocks accidental captions automatically.',
      'Generate Shot 1 as the master workbench reference frame (Gate 2) and keep visual continuity lock enabled for Shots 2–7 so lighting, hands, and wool texture match perfectly.',
      'Build through all 7 gates: concept arc, master lock, material prep, core felting progression, detail assembly, hero reveal, and 4-layer procedural audio mastering.',
      'Run POST /api/knowledge/lint-video and review the finished MP4 in the Approval Queue before publishing.',
    ],
    proTips: [
      'Layer room tone, needle-poke foley, surface rustle, and subtle tactile accents cleanly for high completion rates on silent-scroll feeds.',
      'Never add title cards or watermarks over the diorama — the hero reveal itself is the hook.',
    ],
    presetSettings: [
      'Spec: 9:16 vertical · 24 fps · 30–48s',
      'Audio: 4-layer procedural foley only (zero speech/music clash)',
      'Continuity: Shot 1 reference lock enabled across all build shots',
      'Text Policy: Zero captions, subtitles, or title cards',
    ],
    quickPrompts: [
      'What are the Felt Tales 7-Gate rules?',
      'Lint my Felt Tales video spec before rendering',
    ],
    cliCommands: [
      'si knowledge howto "felt tales"',
    ],
    keywords: ['felt tales', 'needle felted', '7-gate', '7 gate', 'time-lapse', 'diorama', 'continuity lock', 'zero text', '24 fps'],
  },
]);

function listPlaybooks({ q = '', category = '' } = {}) {
  const query = String(q || '').trim().toLowerCase();
  const cat = String(category || '').trim().toLowerCase();
  return PLATFORM_FEATURE_PLAYBOOKS.filter((p) => {
    if (cat && p.category.toLowerCase() !== cat) return false;
    if (!query) return true;
    const hay = [
      p.id,
      p.title,
      p.category,
      p.summary,
      p.whenToUse,
      ...p.keywords,
      ...p.stepByStepHowTo,
    ].join(' ').toLowerCase();
    return query.split(/\s+/).filter(Boolean).every((tok) => hay.includes(tok));
  }).map((p) => ({ ...p }));
}

function getPlaybookById(id) {
  const key = String(id || '').trim().toLowerCase();
  const hit = PLATFORM_FEATURE_PLAYBOOKS.find((p) => p.id === key);
  return hit ? { ...hit } : null;
}

function findBestPlaybook(query = '') {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  let best = null;
  let bestScore = 0;
  for (const p of PLATFORM_FEATURE_PLAYBOOKS) {
    let score = 0;
    for (const kw of p.keywords) {
      if (q.includes(kw)) score += kw.includes(' ') ? 14 : 7;
    }
    if (q.includes(p.id.replace(/-/g, ' '))) score += 18;
    const titleWords = p.title.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);
    for (const w of titleWords) {
      if (q.includes(w)) score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return bestScore >= 7 ? { ...best, matchScore: bestScore } : null;
}

function formatPlaybookAnswer(playbook) {
  if (!playbook) return null;
  const lines = [
    `**${playbook.title}** (${playbook.route})`,
    playbook.summary,
    '',
    'Step-by-step how to use it intelligently:',
    ...playbook.stepByStepHowTo.map((s, i) => `${i + 1}. ${s}`),
  ];
  if (playbook.proTips?.length) {
    lines.push('', 'Pro tips:', ...playbook.proTips.map((t) => `- ${t}`));
  }
  if (playbook.cliCommands?.length) {
    lines.push('', 'CLI commands: ' + playbook.cliCommands.map((c) => '`' + c + '`').join(' · '));
  }
  return {
    grounded: true,
    topic: 'feature_howto',
    playbookId: playbook.id,
    title: playbook.title,
    answer: lines.join('\n'),
    playbook,
    openIn: { label: playbook.title.split('&')[0].trim(), href: playbook.route },
  };
}

/**
 * Answer explicit "how to use / guide / explain / walk me through" feature questions.
 * Returns null for non-how-to prompts so existing support handlers keep priority.
 */
function answerFeatureHowTo(question = '') {
  const q = String(question || '').trim();
  if (!q) return null;
  const lower = q.toLowerCase();
  const isHowToIntent = /\b(how\s+(?:do\s+i|to)\s+use|how\s+does\b|walk\s+me\s+through|step[- ]by[- ]step|guide\s+(?:for|to)|playbook|explain\s+(?:the\s+)?|tutorial|new\s+features?|6[- ]mode|six[- ]mode|animated\s+doc|motion\s+explainer|auto[- ]edit\s+video|clip\s+viral\s+shorts|audio\s+to\s+video|live\s+data\s+gateway|credit\s+pool|viral\s+(?:format\s+)?deconstructor|character\s+vault|commando\s+engagement|command\s+prompt|ctrl\+k|ffmpeg|zoompan|hstack|vstack|yuv420p|aevalsrc|felt\s+tales|paid\s+ai\s+cap|ai\s+failover|429\s+quota|slideshow)\b/i.test(lower);
  if (!isHowToIntent) return null;

  if (/\b(all|list|what\s+are)\b.*\b(new\s+features?|playbooks?|how[- ]to\s+guides?)\b/i.test(lower)) {
    const lines = [
      `**Social Imperialism Feature Playbooks (${PLATFORM_FEATURE_PLAYBOOKS.length} guides):**`,
      ...PLATFORM_FEATURE_PLAYBOOKS.map((p, i) => `${i + 1}. **${p.title}** (${p.route}) — ${p.summary}`),
      '',
      'Ask "How do I use <feature name>?" for the full step-by-step walkthrough and pro tips.',
    ];
    return {
      grounded: true,
      topic: 'feature_howto_index',
      answer: lines.join('\n'),
      playbooks: PLATFORM_FEATURE_PLAYBOOKS.map((p) => ({ id: p.id, title: p.title, route: p.route, category: p.category, badge: p.badge })),
      openIn: { label: 'Feature Playbooks & Live Support', href: '/support' },
    };
  }

  const best = findBestPlaybook(lower);
  return best ? formatPlaybookAnswer(best) : null;
}

function summarizePlaybooksForPrompt() {
  return [
    `PLATFORM FEATURE PLAYBOOKS & HOW-TO GUIDES (${PLATFORM_FEATURE_PLAYBOOKS.length} playbooks, v${PLAYBOOK_VERSION}):`,
    ...PLATFORM_FEATURE_PLAYBOOKS.map((p) => `- ${p.title} (${p.route}): ${p.summary}`),
  ].join('\n');
}

function renderPlaybooksMarkdown() {
  const L = [
    '# Social Imperialism — Platform Feature Docs & Intelligent How-To Playbook',
    '',
    'Generated by `node scripts/sync-knowledge-docs.js` from the unified playbook registry (`packages/core/src/knowledge/platformFeaturePlaybooks.js`). Version ' + PLAYBOOK_VERSION + '.',
    '',
    'Synced automatically across **Live Support**, **Imperialism Brain**, **THEE_MICHAEL**, **Chief of Staff Command Prompt (Ctrl+K)**, and the **Social Imperialism CLI (`si knowledge howto`)**.',
    '',
    '## Quick Index (' + PLATFORM_FEATURE_PLAYBOOKS.length + ' Playbooks)',
    '',
    '| # | Feature | Category | Route | Status |',
    '| --- | --- | --- | --- | --- |',
    ...PLATFORM_FEATURE_PLAYBOOKS.map((p, i) => `| ${i + 1} | ${p.title} | ${p.category} | \`${p.route}\` | ${p.badge} |`),
    '',
  ];

  for (const p of PLATFORM_FEATURE_PLAYBOOKS) {
    L.push(`## ${p.title}`, '');
    L.push(`- **Category:** ${p.category} · **Primary Route:** \`${p.route}\`${p.secondaryRoute ? ` · **Related:** \`${p.secondaryRoute}\`` : ''}`);
    L.push(`- **Summary:** ${p.summary}`);
    L.push(`- **When to use:** ${p.whenToUse}`, '');
    L.push('### Step-by-Step How To Use It Thoroughly', '');
    p.stepByStepHowTo.forEach((step, idx) => L.push(`${idx + 1}. ${step}`));
    L.push('');
    if (p.proTips?.length) {
      L.push('### Intelligent Usage & Pro Tips', '');
      p.proTips.forEach((tip) => L.push(`- ${tip}`));
      L.push('');
    }
    if (p.presetSettings?.length) {
      L.push('### Built-In Presets & Rules', '');
      p.presetSettings.forEach((rule) => L.push(`- ${rule}`));
      L.push('');
    }
    if (p.cliCommands?.length) {
      L.push('### CLI & Command Prompt Shortcuts', '');
      p.cliCommands.forEach((cmd) => L.push('- `' + cmd + '`'));
      L.push('');
    }
  }
  return L.join('\n');
}

module.exports = {
  PLAYBOOK_VERSION,
  PLATFORM_FEATURE_PLAYBOOKS,
  listPlaybooks,
  getPlaybookById,
  findBestPlaybook,
  formatPlaybookAnswer,
  answerFeatureHowTo,
  summarizePlaybooksForPrompt,
  renderPlaybooksMarkdown,
};
