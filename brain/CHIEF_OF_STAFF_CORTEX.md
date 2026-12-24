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
