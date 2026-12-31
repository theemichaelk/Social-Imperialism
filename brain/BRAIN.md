# Social Imperialism — Agent Brain

This folder is the **internal intelligence layer** for Social Imperialism desktop and web/SaaS. AI agents, automations, and developers should read these files before implementing or extending features.

## Structure

| File / folder | Purpose |
|---------------|---------|
| [GROWTH_ENGINE.md](./GROWTH_ENGINE.md) | **Social Imperialism Social Growth Brain Engine** — decision core, brain-check, validation loop, UI pass-back |
| [OMNI_BRAIN_PLANNER.md](./OMNI_BRAIN_PLANNER.md) | **Imperialism Brain (Planner)** — cross-module blueprints, universal prompt bar |
| [LIVE_SUPPORT_AGENT.md](./LIVE_SUPPORT_AGENT.md) | **Imperialism Brain (Live Support)** — in-product support, troubleshooting, THEE_MICHAEL approvals |
| [GUARDIAN_GATEKEEPER.md](./GUARDIAN_GATEKEEPER.md) | **Guardian & Self-Healing Gatekeeper** — monitoring, sandbox tests, webhooks, admin gate |
| [SOVEREIGN_THREAT_CAPTURE.md](./SOVEREIGN_THREAT_CAPTURE.md) | **THEE_MICHAEL Security Control** — capture, Accept/Deny/Undo, encrypt, kinetic 2FA |
| [features/THEE_MICHAEL_SECURITY.md](./features/THEE_MICHAEL_SECURITY.md) | Feature index — THEE_MICHAEL Security Control |
| [features/AUDIT_ACCURACY_RULE.md](./features/AUDIT_ACCURACY_RULE.md) | **Audit Accuracy Rule** — mandatory verify-before-merge for all features |
| [features/SOVEREIGN_THREAT_CAPTURE.md](./features/SOVEREIGN_THREAT_CAPTURE.md) | Feature index — security requirement for all modules |
| [features/IMPERIALISM_BRAIN.md](./features/IMPERIALISM_BRAIN.md) | Feature index — planner + live support |
| [features/GUARDIAN_GATEKEEPER.md](./features/GUARDIAN_GATEKEEPER.md) | Feature index — ops health + approvals |
| [features/PAGE_FOCUS_UX.md](./features/PAGE_FOCUS_UX.md) | Feature index — focus rails + tab UX |
| [features/PROMPT_VAULT.md](./features/PROMPT_VAULT.md) | Feature index — prompt templates |
| [features/GROK_ENGINE.md](./features/GROK_ENGINE.md) | Feature index — Grok browser automation |
| [features/AETHELGARD_PROTOCOL.md](./features/AETHELGARD_PROTOCOL.md) | THEE_MICHAEL v3.0-Aethelgard — pipelines, R2, lead capture |
| [features/DESIGN_STUDIO.md](./features/DESIGN_STUDIO.md) | Design Studio — Imperialism Design Compositor |
| [features/PINECONE_SMART_MEMORY.md](./features/PINECONE_SMART_MEMORY.md) | **Imperial Smart Memory** — per-brand semantic memory, duplicate guard, Blueprint Brain Q&A |
| [features/SUPERPOWERS_ENGINE.md](./features/SUPERPOWERS_ENGINE.md) | **Imperial Campaign Command** — 7-day campaign brainstormer, 3-option visual picker, campaign health diagnostics, 4-phase self-heal |
| [features/SPECIALIST_AGENTS_ENGINE.md](./features/SPECIALIST_AGENTS_ENGINE.md) | **Imperial Specialist Engine** — Human Voice Guard, 10-Specialist SEO War Room, Cited Social Evidence, Weekly Growth Story, Admin Incident Runbook |
| [THEE_MICHAEL_SELF_HEAL.md](./THEE_MICHAEL_SELF_HEAL.md) | **Self-Heal** — error journal, daily audit, safe auto-fixes |
| [THEE_MICHAEL_SEO_INTELLIGENCE.md](./THEE_MICHAEL_SEO_INTELLIGENCE.md) | **SEO Intelligence** — AEO, GEO, local, national augmentation |
| [THEE_MICHAEL_OVERLORD.md](./THEE_MICHAEL_OVERLORD.md) | **Overlord Protocol** — predictive execution, live guide actions |
| [features/THEE_MICHAEL_SELF_HEAL.md](./features/THEE_MICHAEL_SELF_HEAL.md) | Feature index — self-heal |
| [features/THEE_MICHAEL_SEO_INTELLIGENCE.md](./features/THEE_MICHAEL_SEO_INTELLIGENCE.md) | Feature index — SEO intelligence |
| [features/THEE_MICHAEL_OVERLORD.md](./features/THEE_MICHAEL_OVERLORD.md) | Feature index — overlord protocol |
| [features/ISSUE_CONTROL_PLANE.md](./features/ISSUE_CONTROL_PLANE.md) | Feature index — Issue Control GitOps console |
| [features/CAMPAIGN_MASTERY.md](./features/CAMPAIGN_MASTERY.md) | Feature index — A→Z campaign mastery |
| [features/ONBOARDING_INTELLIGENCE.md](./features/ONBOARDING_INTELLIGENCE.md) | Feature index — onboarding intelligence |
| [features/VOICE_COMMANDS.md](./features/VOICE_COMMANDS.md) | Feature index — mobile Voice Commands for admins and clients |
| [rules/AI_FAILOVER_WATERFALL.md](./rules/AI_FAILOVER_WATERFALL.md) | **AI Failover Waterfall Doctrine** — multi-tier routing, env names only, Self-Heal logging |
| [rules/FFMPEG_PRODUCTION_LAWS.md](./rules/FFMPEG_PRODUCTION_LAWS.md) | **FFmpeg Production Laws** — `zoompan`, `yuv420p` stacks, native audio beds, strict animated A-roll rule, HUD hygiene |
| [skills/felt-tales-7-gate/SKILL.md](./skills/felt-tales-7-gate/SKILL.md) | **Felt Tales 7-Gate Engine** — 9:16, 24fps, zero-text, Shot 1 continuity lock |
| [AGENTS.md](./AGENTS.md) | Agent registry — IDs, surfaces, routing keywords |
| [PROMPT_VAULT.md](./PROMPT_VAULT.md) | Prompt Vault — create, search, load, export, delete templates per campaign |
| [FEATURES.md](./FEATURES.md) | Master feature catalog (desktop + web parity) |
| [GROK.md](./GROK.md) | Grok Engine session, credentials, Edge profile, IPC |
| [skills/grok-imagine/SKILL.md](./skills/grok-imagine/SKILL.md) | Skill: generate images via Grok Imagine in native Edge |
| [skills/full-platform-campaign-setup-audit/SKILL.md](./skills/full-platform-campaign-setup-audit/SKILL.md) | **Full-Platform Campaign Setup & Audit** — 32-module setup blueprints, live readiness audit, where-am-I, accounts inventory, token presence by name only, secure token entry. Guide: [../docs/FULL_PLATFORM_CAMPAIGN_SETUP_GUIDE.md](../docs/FULL_PLATFORM_CAMPAIGN_SETUP_GUIDE.md) |
| `../API_REFERENCE.md` | Platform API integrations |
| `../PRD.md` | Product blueprint — check before adding/removing features |
| `../MEMORY.md` | Persistent agent memory |
| [features/BRAND_CAMPAIGN_BUILDER.md](./features/BRAND_CAMPAIGN_BUILDER.md) | Feature index — Brand Campaign Builder |

## Operating rules

0. **Brain-check first** — read [GROWTH_ENGINE.md](./GROWTH_ENGINE.md) before any content, reply, publish, scan, or automation action.
0a. **Audit accuracy** — every update must pass [features/AUDIT_ACCURACY_RULE.md](./features/AUDIT_ACCURACY_RULE.md); run `node apps/api/_audit-accuracy-check.js` and production QA before merge.
0b. **THEE_MICHAEL Security Control** — all modules must comply with [SOVEREIGN_THREAT_CAPTURE.md](./SOVEREIGN_THREAT_CAPTURE.md); threats pending until THEE_MICHAEL Accept/Deny; run `npm run audit:accuracy` before claiming done.
1. **Never delete existing features** when adding new ones — check PRD first.
2. **Desktop is source of truth** for Grok browser automation (native Edge/Chrome/Firefox).
3. **Web/SaaS** invokes the same IPC channels via the desktop bridge or API worker.
4. **Credentials** live in local storage (`grokEngineSettings`, `nativeBrowserSettings`) — not in git.

## Quick links

- Grok login: https://grok.com/
- Edge profile: `%APPDATA%\Social Imperialism\native-browser-profiles\edge\grok`
- Generated assets: `%APPDATA%\Social Imperialism\grok-assets\`
- Desktop script: `apps/desktop/scripts/run-grok-imagine-edge.js`

## Universal Standing Rule — OAuth-First with Automatic Signed-In Browser Backup

Standalone skill: `oauth-first-browser-backup-posting` ("OAuth-First with Automatic Signed-In Browser Backup").

This is a universal standing rule for every multi-platform social posting and scheduling workflow, including `reddit-to-personal-brand-viral-post-pipeline` Standing Rule 6.

1. **OAuth / Official Connector First**: On every target social platform, always check and use the official OAuth access token or connected platform plugin first. X uses the connected X OAuth plugin.
2. **Automatic Signed-In Browser Backup Fallback**: Whenever a platform's OAuth token is missing, expired (e.g., `401 EXPIRED_ACCESS_TOKEN`), lacks a saved user/Page consent token, or is pending platform app review/approval, automatically fall back to the signed-in browser backup method without waiting or aborting the batch.
3. **Zero Cross-Channel Blocking**: Never let one platform's OAuth expiry, rate limit, or browser sign-in/2FA wall block any other platform. Complete every ready platform, then report the exact per-channel delivery mode (`OAuth` vs. `Browser Backup`) and flag only a channel that hit a real sign-in, 2FA, or draft-confirmation wall.
4. **Security Hygiene**: Never print raw OAuth tokens, client secrets, API keys, or passwords. Browser backup uses the owner's own signed-in browser session. Delivery stays approval-gated: nothing is published or scheduled without explicit approval.

| [skills/si-posting-campaign-import/SKILL.md](./skills/si-posting-campaign-import/SKILL.md) | **Posting Campaign Import**: external posting campaigns (Facebook Puzzles, r/technology Personal Brand Daily) loaded into SI as approval-gated drafts via scripts/import-posting-campaigns.js. Doc: [../docs/POSTING_CAMPAIGN_IMPORT.md](../docs/POSTING_CAMPAIGN_IMPORT.md) |

<!-- BOT_SKILL_PARITY_2026_12_29 -->
## Bot Skill Parity

Reusable bot skills are registered under `brain/skills/` and mapped in `docs/BOT_SKILL_PARITY.md`. Includes `facebook-page-group-growth-engine` (AI label at upload, Reach Guard) and `qp-to-si-rss-auto-posting`.

<!-- BOT_SKILL_SYNC_2026_12_31 -->
## Bot skill playbooks synced 2026-12-31

These are documented operator playbooks. New content remains a draft pending approval. This documentation update adds no public page and changes no website counts.

- [`jogg-article-to-video`](skills/jogg-article-to-video/SKILL.md) — Added playbook. Use when turning a blog or RSS article into Jogg.ai videos (9:16 short + 16:9 long) with a custom avatar/voice, chosen template, relevant images, and music, before drafting them for scheduling.
- [`distribution-physics-agent`](skills/distribution-physics-agent/SKILL.md) — Added playbook. Use when reviewing a social post before approval or comparing a published post with its predicted performance, scoring ten distribution mechanics and suggesting a stronger hook, image and discussion.
- [`brand-campaign-builder`](skills/si-brand-campaign-builder/SKILL.md) — Updated playbook. Use when one or more brands need a complete campaign plan, including research, goals, a two-week calendar, viral-mechanics checks, and import as paused campaigns with approval-gated drafts.
- [`posting-campaign-import`](skills/si-posting-campaign-import/SKILL.md) — Updated playbook. Use when posts produced outside the campaign app must be imported as a campaign, remain drafts pending approval, pass viral-mechanics linting, publish from the app, and show in its stats.
- [`quantavuis-news-to-omnichannel-pipeline`](skills/quantavuis-news-to-omnichannel-pipeline/SKILL.md) — Updated playbook. Use when architecting or running the automated daily social-media trending news (Quora, X, Reddit, Facebook, Instagram, LinkedIn, YouTube, TikTok, Threads, Pinterest, Hacker News, Substack, Bluesky, Google Trends, and more) to Excel/Google Sheets to Quantum Pages AI to Social Imperialism omnichannel & podcast pipeline.
- [`viral-format-deconstructor-replicator`](features/VIRAL_FORMAT_DECONSTRUCTOR.md) — Updated playbook. Use when the user uploads a viral image or shares a viral post URL and wants it studied, broken into words/backgrounds/characters, caption-analyzed, saved as a Google Drive kit in the same format as the puzzle folder, and replicated as unique viral posts for social media.
