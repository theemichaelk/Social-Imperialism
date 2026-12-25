# Chief of Staff Cortex — Canonical Architecture & Operating Manual

## Overview
The **Chief of Staff Cortex** (`packages/core/src/chiefOfStaff/`) unifies **Imperialism Brain**, **LIVE SUPPORT**, **THEE_MICHAEL**, the **Executive Command Prompt (`Cmd/Ctrl+K`)**, **Proactive Routines**, **32 Sidebar Module Adapters**, and **6 Cross-Feature Playbooks** behind one tenant- and campaign-isolated server-side orchestrator.

## Core Modules
- `security.js`: Strict `organizationId + projectId + campaignId` scope validation, path-traversal guards, global/tenant/containment automation freeze (`assertAutomationNotFrozen`), 16 KB / 4,000-char payload caps, and comprehensive secret redaction (preserving trailing non-secret query parameters).
- `contextGraph.js`: 4-Tier Campaign-Isolated Memory:
  1. **Working** (TTL 24h ephemeral run scratchpad)
  2. **Episodic** (200-entry rolling cap per scope)
  3. **Semantic** (Protected Brand Memory Rules & Brand DNA — exempt from cap eviction)
  4. **Sovereign Wisdom** (Indexed living `.md` knowledge with SHA-256 content hashes)
- `taskGraphStore.js`: Atomic per-wave DAG run & Decision Card store (Windows/OneDrive-safe), strict `404` on unknown/cross-tenant `runId`, `409 Conflict` on double-approval, explicit `cancelled` status on rejection, and automatic `skipped` propagation to downstream pending nodes.
- `wisdomCore.js`: Server-side `THEE_MICHAEL` Living Wisdom Core with action+module scoped risk classification and pre-response executive critique.
- `orchestrator.js`: Parallel-wave DAG planner & executor with single atomic save per wave.
- `liveSupportOperator.js`: Proactive read-only diagnostic probes across OAuth tokens, Verified Platform Nodes, ScheduledPost/Job queues, PlatformIssue ledgers, BYO-storage connectivity, and Credit Ledger balance.
- `quantumBus.js`, `moduleAdapters.js`, `workflowTriggers.js`: Tenant-isolated event bus, all 32 sidebar module adapters, and 6 automated playbooks with `inFlightTenantTriggers` + `_fromWorkflowTrigger` re-entrancy cycle guards.
- `routinesEngine.js`, `wisdomLoop.js`, `knowledgeIndex.js`: 5 built-in proactive routines (gated by freeze guard on both API and scheduler), closed-loop self-audit promotion to Tier-3 semantic rules, and zero-dependency BM25 local Markdown knowledge search.

## API & CLI Surfaces
- REST API: `/api/chief-of-staff/context`, `/api/chief-of-staff/command`, `/api/chief-of-staff/live-support/diagnose`, `/api/chief-of-staff/routines`, `/api/chief-of-staff/knowledge/search`
- Universal Invoke Channels: `cos-command`, `cos-approve`, `cos-reject`, `cos-rollback`, `cos-context-snapshot`, `cos-live-diagnose`, `cos-routines`
- Sovereign CLI: `cos_command`, `cos_morning_brief`, `cos_live_diagnose`, `cos_routines`

## OAuth Intelligence

The Chief of Staff Cortex registers the OAuth Intelligence adapter (alias oauth -> account-hub) and routes natural-language OAuth directives (audit, discover, setup guide, smoke test, refresh) to packages/core/src/oauthIntelligence/. Tenant-scoped oauth.* events travel on the Quantum Bus, oauth.connected triggers a post-connect Deep Discovery preview, and OAuth routine templates (daily token freshness sweep, weekly scope/smoke check) can be seeded per tenant. See brain/OAUTH_INTELLIGENCE.md.

## Engagement Commando routines and events

Routine templates total **10**: the 7 Chief of Staff templates plus 3 Commando templates (`commando_first_comment_radar` @every 30m, `commando_thread_followup` @every 2h, `commando_antispam_audit` 0 8 * * *). Scheduled Commando runs are always draft-first and honor the automation freeze (423). Commando publishes scoped, redacted QuantumBus events such as `commando.draft_queued`, `commando.idea_captured`, `commando.warm_lead_detected`, `commando.rate_limited` and `commando.onboarding_*`.

See [COMMANDO_ENGAGEMENT_ENGINE.md](./COMMANDO_ENGAGEMENT_ENGINE.md) and the audit accuracy rule [features/AUDIT_ACCURACY_RULE.md](./features/AUDIT_ACCURACY_RULE.md).

<!-- REDDIT_PERSONAL_BRAND_PIPELINE:COD93 -->
## Reddit-to-Personal-Brand Viral Post Pipeline

Native skill `reddit-to-personal-brand-viral-post-pipeline` (`brain/skills/reddit-to-personal-brand-viral-post-pipeline/SKILL.md`), runtime `packages/core/src/commando/viralDeconstructor/redditPersonalBrandPipeline.js`. Curates top-engaged Reddit posts into personal-brand images plus captions, saved for review; nothing is posted or scheduled without explicit approval.

- **Standing Rule 1 — Mandatory Deep Source Study:** Before designing the visual or writing any caption, fetch and study each selected Reddit post's full body, linked external article/URL, and top comments so every caption is grounded in verified facts, numbers, context, and takeaways — never a headline alone. `checkSourceStudy(study)` blocks caption writing until the study is complete.
- **Standing Rule 5 — Informative Multi-Paragraph Captions:** Replace short 2–3 line captions with a substantive, engaging, informative multi-paragraph structure: scroll-stopping opening hook → 2–3 informative body paragraphs unpacking real facts/context from the studied link/article → sharp personal-brand takeaway & debate-worthy closing question.
- **Mandatory 7-Dot Spacer + Hashtag Footer:** End every caption with the exact 7-dot vertical spacer and `#fyp #reels #trendingpost #michaelk #tsbrenterprises`.
- **Multi-platform cross-posting (5 personal-brand channels):** Facebook `Michael S Kaswatuka`, Instagram `@Tsbrenterprises`, X `@Tsbrenterprise`, LinkedIn `https://www.linkedin.com/in/tsbrenterprises`, Pinterest `https://www.pinterest.com/thestonebuilderejected/`.
- **Platform-specific caption adaptation:** Facebook / Instagram / LinkedIn use the full multi-paragraph caption + exact 7-dot vertical spacer + `#fyp #reels #trendingpost #michaelk #tsbrenterprises` footer; X uses a long-form post or a tightened `<=280`-character version or a thread option; Pinterest uses a `<=100`-character Pin Title + a description within Pinterest's limit.
- **Staggered daily schedule:** 8:00 AM, 12:00 PM, 4:00 PM, 8:30 PM, 11:00 PM America/Chicago (draft/review-first).
- **Standing Rule 6 — OAuth-First with Automatic Signed-In Browser Backup Fallback:** Always attempt official OAuth / connector posting first on every channel (X uses the connected X OAuth connector). Whenever a channel's OAuth token is missing, expired (401 EXPIRED_ACCESS_TOKEN), lacks a user/Page consent token, or is pending platform app approval (e.g., Facebook personal profile, Instagram @Tsbrenterprises, LinkedIn linkedin.com/in/tsbrenterprises, Pinterest pinterest.com/thestonebuilderejected), automatically activate and fall back to the signed-in browser backup method so publishing/scheduling never stalls. Zero cross-channel blocking: complete every ready channel, report exact per-channel delivery mode (OAuth vs. Browser Backup), and flag only channels that hit a real sign-in/2FA wall.
- **Unique-scene rule:** a different outfit, location and background 100% relevant to the topic each time, using approved Character Vault photos only as likeness references.
- Consumers: Imperialism Brain (Chief of Staff orchestrator), Live Support, THEE_MICHAEL, Categorized Viral Template Library.

## Universal Standing Rule — OAuth-First with Automatic Signed-In Browser Backup

Standalone skill: `oauth-first-browser-backup-posting` ("OAuth-First with Automatic Signed-In Browser Backup").

This is a universal standing rule for every multi-platform social posting and scheduling workflow, including `reddit-to-personal-brand-viral-post-pipeline` Standing Rule 6.

1. **OAuth / Official Connector First**: On every target social platform, always check and use the official OAuth access token or connected platform plugin first. X uses the connected X OAuth plugin.
2. **Automatic Signed-In Browser Backup Fallback**: Whenever a platform's OAuth token is missing, expired (e.g., `401 EXPIRED_ACCESS_TOKEN`), lacks a saved user/Page consent token, or is pending platform app review/approval, automatically fall back to the signed-in browser backup method without waiting or aborting the batch.
3. **Zero Cross-Channel Blocking**: Never let one platform's OAuth expiry, rate limit, or browser sign-in/2FA wall block any other platform. Complete every ready platform, then report the exact per-channel delivery mode (`OAuth` vs. `Browser Backup`) and flag only a channel that hit a real sign-in, 2FA, or draft-confirmation wall.
4. **Security Hygiene**: Never print raw OAuth tokens, client secrets, API keys, or passwords. Browser backup uses the owner's own signed-in browser session. Delivery stays approval-gated: nothing is published or scheduled without explicit approval.
