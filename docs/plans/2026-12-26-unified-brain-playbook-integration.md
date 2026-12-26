# Unified Brain, Live Support & THEE_MICHAEL Playbook Integration Plan

**Date:** 2026-12-26  
**Target Repo:** `Social Imperialism` (`feat/byo-storage`)  
**Status:** Brainstorm & Architecture Plan (Ready for Phase 1 approval)  
**Security Rule:** Zero plaintext secrets, keys, tokens, or passwords. Only environment variable **names**, architecture, routing waterfalls, rules, and workflows.  
**White-Label Rule:** All user-facing UI, templates, synced docs, and Brain responses use native Social Imperialism terminology only (validated by `scripts/sync-knowledge-docs.js` banned-term scanner).

---

## 1. Executive Summary

Two complete Prompts 00–12 engineering playbooks (referred to internally as **Playbook A: Brand/Studio Automation** and **Playbook B: AI VideoOS Engine**) contain hard-won production laws, failover waterfalls, media-routing rules, FFmpeg fixes, specialty studio genres, and regression tests.

Instead of treating those playbooks as isolated feature specs, this plan weaves them directly into **Social Imperialism's living intelligence loop** so every layer shares one source of truth and makes every other layer smarter:

- **`brain/`** — Doctrine, rules, skills, and operating prompts
- **Imperialism Brain (`omni-brain-planner`)** — Strategic cross-module workflow planning & anti-repetition
- **Live Support (`live-support-growth`)** — Deterministic troubleshooting, FFmpeg/API diagnostics, and how-to answers
- **THEE_MICHAEL (`THEE_MICHAEL_OVERLORD.md`, `THEE_MICHAEL_SELF_HEAL.md`, `thee-michael-capabilities.json`)** — Predictive interventions, self-heal error journal, and synced capability manifest
- **Command Prompt / CLI (`Ctrl+K`, `packages/cli/`, `apps/api/src/routes/cli.js`)** — Fast structured command execution & diagnostics
- **Docs & MD (`docs/knowledge/`, `docs/skills/`, `docs/video-skills/`)** — Drift-checked canonical markdown generated from code
- **Semantic Memory (Pinecone / `sync-knowledge-docs.js`)** — Grounded RAG retrieval across modules

---

## 2. The Unified Intelligence Loop

```mermaid
flowchart LR
  P["Playbook Rules & Knowledge Packs"] --> B["brain/ Doctrine & Skills"]
  B --> S["scripts/sync-knowledge-docs.js & sync-thee-michael.js"]
  S --> M["THEE_MICHAEL Manifest + Docs + RAG"]
  M --> OB["Imperialism Brain (Planner)"]
  OB --> E["Media Router + AI Waterfall + FFmpeg Engine"]
  E --> QA["Pre-Render Linter + 7/7 Compliance + Retention Triage"]
  QA --> SH["THEE_MICHAEL Self-Heal Error Journal"]
  SH --> LS["Live Support Diagnostics & Interventions"]
  LS --> OB
```

**Why this makes every subsystem wiser:**
1. **Shared Failure Memory:** When an AI provider hits `429` or `401`, or FFmpeg rejects a filter graph, the renderer writes a structured entry to `selfHealErrorJournal`. Live Support immediately knows *why* a job slowed down and recommends the exact safe fix.
2. **Pre-Flight Prevention:** Imperialism Brain reads the **12 Strict Video Rules**, **FFmpeg Laws**, and **per-genre Paid AI Caps** *before* creating a blueprint — preventing doomed renders before credits or compute are spent.
3. **Zero Drift:** Every new rule, skill, endpoint, and CLI command is indexed by `sync-knowledge-docs.js --check` and `sync-thee-michael.js --check` so docs, UI, CLI, Live Support, and THEE_MICHAEL never contradict each other.
4. **Cross-Video Uniqueness:** A shared variation rolling-history ledger prevents repeated palettes, voices, transitions, formats, BGM, or media assets across consecutive renders and campaigns.

---

## 3. Capability Mapping Matrix (Playbooks 00–12 → Social Imperialism)

| Capability from Playbooks | `brain/` & Skills | Imperialism Brain (Planner) | Live Support | THEE_MICHAEL & Self-Heal | CLI & API | Docs / MD |
|---|---|---|---|---|---|---|
| **Dual-Account AI Failover Waterfall** (`CLI stream-json` → Primary LLM → Secondary Direct LLM → Router → Image/Video/TTS chains) | New `brain/rules/AI_FAILOVER_WATERFALL.md` | Picks lowest-cost healthy tier for each job step | Explains `429`/`401` automatic failover without alarming users | Logs provider cooldowns & auto-switches in `selfHealErrorJournal` | `si ai status` / health payload shows active tier | `docs/knowledge/AI_ROUTING_WATERFALL.md` (env names only) |
| **12 Strict Video Engineering Rules + 25 Skill Rulebooks** | Merge into `brain/GROWTH_ENGINE.md` & `docs/skills/` | Enforces random non-repeating palette/voice/format, gender lock, `>=60s` arcs, `noFaceOverlay`, `noMusic` ASMR | Answers "why did my video pick X?" deterministically | Flags rule violations as `OverlordInterventionBanner` warnings | `si video lint` pre-render gate | Synced into `docs/knowledge/VIDEO_ENGINEERING_KNOWLEDGE.md` |
| **Hard-Won FFmpeg Laws** (no `-loop 1` into `zoompan`; `,format=yuv420p` before `hstack`/`vstack`; native `sine`+`anoisesrc` BGM, never `aevalsrc`) | New `brain/rules/FFMPEG_PRODUCTION_LAWS.md` | Selects safe filter presets before render dispatch | Deterministic match on FFmpeg crash signatures | Self-Heal auto-maps known FFmpeg errors to patch guidance | `POST /api/studio/video/lint-graph` | `docs/video-skills/FFMPEG_LAWS.md` |
| **Anti-Slideshow Mixed-Media 4-in-4 Diversity + 360+ VFX Templates** | Update `brain/features/DESIGN_STUDIO.md` | Plans mixed-media shot diversity across 4 beats | Guides users on fixing "looks like a slideshow" | Tracks template reuse in variation ledger | `si video components` / template search | Template catalog summary doc |
| **Autonomous Non-A-Roll Media Router & Paid AI Caps** (News/Vlog/How-To 0%, Review/Explainer 10%, Doc 15%, Cinema/Branded 20%, Affiliate 25%, Paid Social 30%) | Merge caps into `brain/OMNI_BRAIN_PLANNER.md` | Enforces budget cap & `>=3` live web images per video | Explains why a News video skipped paid AI clips | Audits `used_media_assets` dedupe collisions | `generate_media_routing_manifest` | `SOURCE_RECONCILIATION.md` |
| **Felt Tales 7-Gate Time-Lapse Build Engine** (24fps, 9:16, 30–48s, zero text/dialogue/subtitles, Shot 1 `inlineData` continuity lock, 4-layer procedural audio) | New skill `brain/skills/felt-tales-7-gate/SKILL.md` | Routes Felt Tales prompts through strict 7-gate checklist | Explains zero-text & Shot 1 continuity lock rules | Verifies 10-point Felt Tales QA checklist | `si video felt-tales` preset | `docs/skills/felt-tales/SKILL.md` |
| **Two-Way Cloud Storage Delete Sync** (`cloud_synced_files`, `sync_deletes = 1`) | Update `brain/OAUTH_INTELLIGENCE.md` | Checks storage provider quota & delete-sync policy before archival | Guides users on "I deleted a file in Drive/S3, why is it still here?" | Guardian watches orphaned cloud refs | `si storage sync --dry-run` | `docs/knowledge/CLOUD_STORAGE_SYNC.md` |
| **Live X API v2 OAuth Auto-Refresh & Chunked Upload** (`INIT → APPEND → FINALIZE`, 30s scheduler) | Reinforce Standing Rule 6 in `brain/BRAIN.md` | Auto-selects OAuth vs Browser Backup per channel | Reports exact delivery mode (`OAuth` vs `Browser Backup`) | Records token expiry predictions in Cognitive Trace | `oauth_refresh` / `oauth_test` | Existing OAuth guide update |
| **Automated 33-Test Regression Suite & White-Label Guard** | Update `brain/features/AUDIT_ACCURACY_RULE.md` | Blocks blueprint execution on unverified critical paths | Never outputs banned competitor names | Pre-commit / pre-push drift & white-label gate | `npm run audit:accuracy` + `tests/` | Existing `sync-knowledge-docs.js` `BANNED` regex |

---

## 4. Exact Env Variable Names Referenced (NO Values Stored)

Only **names** are documented in Brain/Docs so THEE_MICHAEL & Live Support can verify presence without ever exposing secrets:

- **Account 1 (Primary AI):** `GEMINI_API_KEY`, `AGY_CLI_PATH`
- **Account 2 (Dedicated B-Roll & Image):** `GEMINI_BROLL_API_KEY`, `GEMINI_BROLL_PROJECT`
- **Direct Secondary AI Backup:** `XAI_API_KEY`
- **Router & Media Fallbacks:** `OPENROUTER_API_KEY`, `FAL_API_KEY`, `KIE_API_KEY`, `KIE_BACKUP_API_KEY`
- **Tier-1 Zero-Cost Stock Media:** `PEXELS_API_KEY`, `PIXABAY_API_KEY`, `UNSPLASH_ACCESS_KEY`, `FLICKR_API_KEY`, `FLICKR_BACKUP_API_KEY`, `FLICKR_BACKUP_SECRET`
- **Live X Publisher:** `X_API_KEY`, `X_API_SECRET`, `X_CLIENT_ID`, `X_CLIENT_SECRET`, `X_ACCESS_TOKEN`, `X_REFRESH_TOKEN`

---

## 5. Phased Implementation Plan

### Phase 1 — Brain, Live Support, THEE_MICHAEL & Docs Unification (Low Risk, High Leverage)
1. Add concise, zero-secret canonical rulebooks:
   - `brain/rules/AI_FAILOVER_WATERFALL.md`
   - `brain/rules/FFMPEG_PRODUCTION_LAWS.md`
   - `brain/skills/felt-tales-7-gate/SKILL.md`
2. Extend `packages/core/src/knowledge/platformFeaturePlaybooks.js` with new deterministic how-to playbooks (AI Failover & Diagnostics, FFmpeg Safety & Render Recovery, Media Diversity & Paid AI Caps, Felt Tales 7-Gate Studio).
3. Wire FFmpeg crash signatures & `429`/`401` failover explanations into Live Support deterministic matching (`POST /api/knowledge/support-answer`) and `SELF_HEAL_EXPERT_APPEND`.
4. Update `brain/BRAIN.md`, `brain/OMNI_BRAIN_PLANNER.md`, and `brain/LIVE_SUPPORT_AGENT.md` with cross-references.
5. Run `node scripts/sync-knowledge-docs.js` and `node scripts/sync-thee-michael.js` to regenerate `docs/knowledge/*`, `brain/thee-michael-capabilities.json`, and `brain/THEE_MICHAEL_OVERLORD.md`.

### Phase 2 — Runtime Smarts, Pre-Render Linter & Regression Guards (Medium Effort)
1. Add a lightweight `packages/core/src/videoPreRenderLinter.js` checking:
   - No `-loop 1` paired with `zoompan`
   - `,format=yuv420p` present before `hstack`/`vstack`
   - No slow `aevalsrc` music filter graphs
   - Paid AI clip % `<=` genre cap
   - `clay_sculpting_asmr.noMusic === true`
   - `felt_tales` zero-text/dialogue/subtitle check
2. Add `stream-json` `status: "SUCCESS"` parser hardening and timeout guard for CLI AI worker calls.
3. Expand white-label banned-term regression test across `docs/knowledge/`, `brain/`, and UI-facing template metadata.
4. Connect render/provider failures directly into `selfHealErrorJournal` so Live Support and THEE_MICHAEL surface real root-cause recommendations.

### Phase 3 — Advanced Studio & Sync Capabilities (Higher Effort)
1. Implement **4-in-4 Mixed-Media Diversity** verification inside the video composer and hook into the variation rolling-history ledger.
2. Add `cloud_synced_files` + `sync_deletes = 1` two-way delete sync with `--dry-run` preview and approval gate.
3. Integrate **Retention Triage → Automatic Recut Draft** feedback loop into Imperialism Brain blueprints.
4. Extend `POST /api/knowledge/import` so future playbook `.md`/`.xlsx`/`.docx` uploads produce a dry-run diff + conflict report for THEE_MICHAEL approval.

---

## 6. Verification & Acceptance Criteria

- [ ] **Zero Secrets Audit:** Regex scan confirms no API keys, bearer tokens, passwords, or private credentials appear in any created/modified doc, Brain file, or git diff.
- [ ] **White-Label Audit:** `node scripts/sync-knowledge-docs.js --check` exits `0` with zero banned-term hits.
- [ ] **THEE_MICHAEL Sync:** `node scripts/sync-thee-michael.js --check` exits `0`.
- [ ] **Audit Accuracy:** `node apps/api/_audit-accuracy-check.js` exits `0` before merging any Phase 1–3 code changes.
- [ ] **Live Support Probe:** Queries for FFmpeg `zoompan`, `429` failover, Paid AI caps, and Felt Tales return deterministic, actionable, white-labeled answers.
