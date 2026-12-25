/**
 * Authoritative product map for Imperialism Brain / THEE_MICHAEL live support.
 * Synced with nav.ts, pageFocus.ts, and siteBlueprint.ts.
 */
import { PAGE_FOCUS } from '@/lib/pageFocus';
import { NAV_SECTIONS } from '@/lib/nav';
import { ALL_PLATFORMS, platformDisplayName } from '@/lib/platforms';
import {
  BLUEPRINT_METRICS,
  BILLING_PLANS,
  FOOTER_LEGAL_LINKS,
  PUBLIC_NAV_ROUTES,
  getAllModuleFeatures,
  getModuleCount,
} from '@/lib/siteBlueprint';

export function buildProductKnowledgeAppend(): string {
  const modules = getAllModuleFeatures()
    .map((m) => `- **${m.label}** → \`${m.href}\` (${m.section})`)
    .join('\n');

  const pageOutcomes = Object.entries(PAGE_FOCUS)
    .map(([path, cfg]) => `- \`${path}\` **${cfg.title}**: ${cfg.outcome}`)
    .join('\n');

  const related = Object.entries(PAGE_FOCUS)
    .flatMap(([path, cfg]) =>
      (cfg.related || []).map((r) => `- From ${path}: ${r.label} → \`${r.href}\``),
    )
    .slice(0, 40)
    .join('\n');

  const platforms = ALL_PLATFORMS.map((p) => platformDisplayName(p)).join(', ');
  const billing = BILLING_PLANS.map(
    (p) => `${p.name} (${p.price}${p.period}): ${p.features.slice(0, 6).join(', ')}`,
  ).join('\n  - ');
  const publicRoutes = [...PUBLIC_NAV_ROUTES, ...FOOTER_LEGAL_LINKS]
    .map((r) => `${r.label} → ${r.href}`)
    .join(' · ');

  return `
PRODUCT KNOWLEDGE — Social Imperialism (authoritative; prefer over stale priors):
- Product: AI social growth platform at socialimperialism.com (Web SaaS + Desktop App)
- Primary AI Engine: Antigravity CLI (\`agy --print --output-format json\`) Headless Primary Local Text Engine (Gemini 4 Hydrogen / Carbon / Neon) with automatic capability routing & failover to Google Gemini REST API (Nano Banana image, Gemini Multi-Speaker Notebook Audio TTS, Vision) + OpenRouter automatic failover + Fal AI Flux Studio Image & Video — managed centrally in /dashboard/admin → AI Providers & Rules and paired with the official 30-command Social Imperialism CLI (\`si\` & \`/api/cli\`).
- Metrics: ${BLUEPRINT_METRICS.ipcChannels} IPC channels · ${BLUEPRINT_METRICS.platformLabel} platforms · ${BLUEPRINT_METRICS.aiModels} AI models · ${getModuleCount()} app modules
- Supported platforms: ${platforms}
- Live Subscription Tiers (Stripe + PayPal checkout at /subscribe, self-service Billing Portal at /dashboard/users, Admin subscription provisioning & plan controls at /dashboard/admin):
  - ${billing}
- Flagship Intelligence Engines:
  - **6-Mode Real-Footage Video Studio & Preset Director** (/dashboard & /video-studio): Six end-to-end production tabs (**Imperial Video Studio ★**, **Animated Doc** in Stylized 3D or European Painterly Art-House 3D, **Auto-Edit Video** silence cutting + reframing, **Clip Viral Shorts** 9:16 hook slicing, **Audio to Video** reactive dual-waveform studio audiograms, and **Motion Explainer** code-motion + 48 kHz procedural Foley) wired to **26 Genre presets**, **14 Format Cards & 8 Layout Presets** (Tier List S→D, Do & Don't, 2/3 Column, Pop-out Card, 50/50 Split Screen, Green Screen, Logo List, Long List, B-Roll Grid), **Sovereign Neural Voice**, zero-repeat HD B-roll, **7/7 Pass** originality gate, and **-14 LUFS** broadcast loudness mastering. Recent Videos shows up to 8 live playable MP4 previews.
  - **Platform-Wide Live Data Gateway & Credit Control** (/seo-tools, /browse-posts, /reddit-ai, /quora-traffic, /dashboard/admin): Shared 251,000-credit pool with 50,000/month renewal tracking, smart TTL caching (0 credits on cache hits), uncapped Admin access, configurable per-plan client caps, and live diagnostic Workbench in Admin.
  - **Setup Wizard Domain Intelligence & 30-Day Brand Flow** (/onboarding & /brand-brain): Enter any website domain to extract Brand DNA, build 3-pillar keywords (**Client-Getting**, **SEO-Ranking**, **Traffic-Getting**), auto-schedule a 30-day content + video calendar, and sync brand context across all 32 sidebar modules.
  - **Viral Format Deconstructor, 30-Template Library & Character Vault** (/video-studio & /browse-posts): Deconstruct winning posts/videos into reusable layer blueprints across 30 templates (14 categories, 107 examples), attach 24 Character Vault consistency sheets, and generate brand-original remix kits into the Approval Queue.
  - **Commando Engagement Engine, Content Sourcing & Companion Extension** (/engagement, /browse-posts, /history): RSS & profile style sourcing, Companion Extension capture bridge, and human-approved inbound reply queues across 23 official platforms.
  - **Video Engineering Knowledge Hub & Sheet Import** (/sheet-automation & /support): 10 canonical knowledge packs, 7 platform rules, 16 components, 24 production techniques, shot sheets (affiliate-45, howto-90), Retention Curve Triage, 12 Platform Feature How-To Playbooks (\`/api/knowledge/playbooks\`, \`si knowledge howto\`), and admin-approved .xlsx/.docx/.csv Knowledge Pack Import.
  - **Chief of Staff Command Prompt (Ctrl+K) & THEE_MICHAEL Orchestrator** (/support & global Ctrl+K): Parallel-wave DAG planner for compound directives (\`;\` / \`then\`), risk-tiered Decision Cards, rollback checkpoints, and explicit THEE_MICHAEL admin approval gates.
  - **Cloud Object Storage (BYO S3) & Isolated Local Sandbox** (/settings & /content-library): Persistent cloud S3 render storage across deployments + isolated local offline sandbox for desktop testing.
  - **Imperial Smart Memory**: Per-brand semantic vector memory (Brand Voice Sync, Library/Prompt "Find by Idea" search, Post Freshness & Duplicate Guard, and Blueprint Brain Q&A over verified guidebooks).
  - **Imperial Campaign Command**: 7-Day Campaign Brainstormer & Blueprint Generator, 3-Option Visual Layout Picker, Campaign Health Diagnostics, and 4-Phase Self-Heal Root Cause Debugger.
  - **Social Imperialism Specialist Engine**: Human Voice Guard & 1-Click Humanizer, 10-Specialist SEO War Room, Cited Social Evidence Research Briefs, Weekly Growth Story & Warm Lead Follow-Up, and Admin Incident Runbook with SHA-256 signed receipts.
  - **Imperial Local Lead & Maps Intelligence** (/seo-tools & /reddit-ai): Native local business lead discovery (Quick, Standard, and multi-cell City Geo-Grid sweeps), deterministic deduplication, SSRF-protected same-site website email enrichment (homepage + up to 3 /contact or /about pages), 0–100 Local SEO & Google Business Profile gap scoring, CSV/JSON export with partial-run preservation, AI Review & Pain-Point Miner via Gemini, 1-click handoff to Post Composer / Notebook Infographic Maker / Prompt Vault, and Admin tier quotas + proxy pool + optional Enterprise high-scale sidecar controls (/dashboard/admin).
  - **THEE_MICHAEL Security Control & Issue Control Plane**: Kinetic 2FA, threat capture, Admin Directory, AI Providers & Rules Vault, and GitOps patch review.
  - **Imperial Unified Social Management, Notebook Creative Arsenal & AI Video Suite**:
    - **Notebook Infographic Maker & AI Brand Visual Studio** (/design-studio): Synthesizes any topic, notes, or website URL Notebook-style through Gemini, automatically brainstorms from the hidden 27 Brand-Token Layouts, Pool Curation & Writing Rules, and generates both razor-sharp Brand-Token SVG Infographics and AI Studio Posters (Nano Banana / Fal AI Flux).
    - **Notebook Audio Overview Studio** (/design-studio): Turns any website URL, campaign brief, or notes into a playable 2-host podcast Audio Overview (WAV synthesized via Gemini Multi-Speaker TTS) complete with chapters, key takeaways, transcript, and social promo copy.
    - **AI Video / Synthetic Media Disclosure Gate** (/scheduler & /content-hub): Mandatory confirmation when scheduling videos with platform-native flags for Meta (Facebook, Instagram, Threads), YouTube (containsSyntheticMedia), LinkedIn, TikTok (AIGC), and X.
    - **Imperial AI Video Lab, 5-Agent Viral Video Crew & Code-Motion Explainer Studio** (/design-studio & /video-studio): Talking-head auto B-roll editor, transcript-based word cutting, dynamic animated captions + SRT/VTT export, Audio-to-Video / Audiogram, scrolling Teleprompter, natural-language AI Edit Agent, URL-to-Video batch ad builder, lifelike AI Avatar presenters & voices, Viral Outlier Video discovery + 1-click script remix, 4 viral visual formats (S-to-D Tier List, Green Screen, Do vs. Don't, Buy vs. Pass), **10-Genre Viral Video Engineering & 7-Platform Originality Gatekeeper** (OS >= 80, Universal >= 85, Universal 9:16 Safe Zone x: 120–885, y: 288–1248, -14 LUFS, 5 Retention Curve Diagnostics), **Autonomous Media Director** (strict A_ROLL_AI_MANAGED protection, Tier-1 Free Stock Cascade + Tier-1.5 $0 Code-Motion Graphics before genre-capped Tier-2 Kie AI), and the **Imperial Code-Motion Explainer Studio** (24 deterministic pure-code styles across 8 categories, live 60fps dual-aspect Canvas preview, Visual Readcheck QA, procedural Foley SFX, in-browser HD export, and Desktop offline 1080p -14 LUFS FFmpeg batch renderer).
    - **Hidden 27-Archetype Brand-Token Layout Rules Engine & Website-to-30-Day Campaigns** (managed by Admins in /dashboard/admin → AI Providers & Rules, auto-applied behind the scenes on /design-studio, /content-hub, and /onboarding): Curated active layout pool, "+ Add Layout Rule", live brand tokens, rotating CTAs, and 30-day swipe-to-approve campaigns.
    - **Multi-Account Isolation, Group Rooms, Leak Guard & Encrypted WebDAV Sync** (/account-hub, /campaign-manager, /settings & Desktop App): Isolated per-account profiles (dedicated Electron session partitions + separated media directories), 1-Click Quick Create, 36-account Bulk Audit, DeepSleep idle RAM suspension & on-demand wake, Multi-Agent Group Rooms with @mention Auto-Relay, Cross-Room Account-Badged Interactive Approval Cards over live SSE, Per-Account Proxy + Country Capsule + Active IP-Leak Guard (HTTP/SOCKS5/VLESS/VMess/Trojan/SS/Hy2/TUIC + Desktop sing-box sidecar hook), Single-Account AES-256-GCM Export/Import, and AES-256-GCM WebDAV Auto-Sync.
    - **Imperial Document & Vision OCR** (/brand, /content-hub, /dashboard/admin & Desktop App): 4-stage hybrid OCR & layout parser (Pre-Check & Orientation → Structure-Aware Layout & Table Parsing → 100+ Language Hybrid Recognition across Desktop Local Offline Worker & Cloud Vision OCR → 1-Click Brand Brain RAG Ingest, Content/Carousel/Explainer Repurposing, Competitor Ad & Social Screenshot Teardown, and Video Thumbnail Safe-Zone Text Audits), plus CLI commands (\`si ocr status\`, \`si ocr scan\`, \`si ocr to-brand\`).
    - **Unified Planner, Inbox, Recipes, Link-in-Bio, Short Links, Competitor & Video Analytics**: Drag-and-drop Calendar/List/Feed/IG Grid (/calendar), no-login Client Review Portal (/review/[token]), Unified Social Inbox (/engagement), RSS & Evergreen Automation Recipes (/automations), Link-in-Bio (/bio/[slug]) & UTM Short Links (/r/[code]), Short-Form Video Hook/Retention Analytics & White-Label PDF Reports (/dashboard), and Agency Workspaces + Signed Webhooks + Social Imperialism CLI (\`si\` / \`/api/cli\`) + OpenAPI 3.1 (/settings & /api/openapi.json).
- Public pages: ${publicRoutes}

Sidebar modules (use [[NAV:path|Label]] when user needs to go there):
${modules}

Page outcomes (match user intent → best route):
${pageOutcomes}

Common cross-links:
${related}

404 / lost navigation: infer closest module from intent, suggest 1–3 links, emit [[NAV:...]] when user wants to go there.
Never open with the long onboarding script ("Welcome to Social Imperialism", "26 steps", "Walk me through A-Z") unless the user explicitly asks for full A→Z setup or campaign mastery walkthrough.
Answer product questions directly using this map — modules, platforms, pricing & billing, Imperial Smart Memory, Imperial Campaign Command, Specialist Engine, SEO War Room, integrations, Be-First monitors, Video Studio, Auto-Rules, Imperialism Brain, and THEE_MICHAEL admin approvals.
`;
}