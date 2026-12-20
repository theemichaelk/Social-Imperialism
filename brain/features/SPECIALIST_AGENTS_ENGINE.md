# Social Imperialism Specialist Engine — Feature Index

**Audit accuracy rule:** Every change must comply with [AUDIT_ACCURACY_RULE.md](./AUDIT_ACCURACY_RULE.md). Verify with `npm run audit:accuracy`, `npm run test:sovereign-scan`, and `npm run audit:desktop`.

## Overview

Proprietary, 100% self-contained specialist engines built inside Social Imperialism empowering **Admins (`THEE_MICHAEL`)**, **SaaS End Users**, and **Development/Operations workflows** — grounded in Gemini 3 AI and Imperial Smart Memory (`social-imperialism` & `social-imperialism-brain`). Zero external repo connections.

## Backend IPC Handlers (`packages/core/src/specialistAgentsEngine.js`)

Registered in both `packages/core/src/handlerRegistry.js` (Web/SaaS) and `apps/desktop/index.js` (Desktop), and whitelisted in `packages/core/src/sovereignThreatCapture.js`:

| IPC Channel | Audience | Purpose |
|-------------|----------|---------|
| `audit-human-voice` | End Users | Deterministic 112-word tiered AI-tell scanner + sentence-rhythm uniformity score (0–100). |
| `humanize-copy` | End Users | Removes robotic AI tells while keeping brand voice & facts intact, returning before → after voice score. |
| `list-seo-specialists` | End Users | Lists the 10 specialist SEO personas (Snippet Hunter, Cannibalization Detector, Content Refresher, E-E-A-T Authority Builder, etc.). |
| `run-seo-specialist` | End Users | Runs any of the 10 SEO specialists grounded in Imperial Smart Memory + Gemini 3 AI. |
| `build-social-evidence-report` | End Users | Builds cited, deduplicated Social Evidence Research Briefs from real Reddit, Quora, and Live Feed items with honest access gaps. |
| `generate-weekly-growth-story` | End Users & Admins | Turns live workspace KPIs into a plain-English Weekly Growth Story + 3 next moves + ready-to-send warm lead follow-up. |
| `run-admin-incident-runbook` | Admins (`THEE_MICHAEL`) | Generates containment, diagnostic, and rollback playbooks + seals a SHA-256 tamper-evident audit receipt into THEE_MICHAEL Self-Heal Memory. |

## Web UI Surfaces (`apps/web`)

| Component | Mounted On | Audience |
|-----------|------------|----------|
| `HumanVoiceGuardPanel.tsx` | `/content-hub` (Quick Post) & `/history` (AI Replies) | End Users |
| `SeoWarRoomPanel.tsx` | `/seo-tools` | End Users |
| `SocialEvidencePanel.tsx` | `/browse-posts`, `/reddit-ai`, `/quora-traffic` | End Users |
| `WeeklyGrowthStoryPanel.tsx` | `/dashboard` | End Users & Admins |
| `AdminIncidentRunbookPanel.tsx` | `/dashboard/issues` | Admins (`THEE_MICHAEL`) |

## Curated Dev/Ops Playbooks (Synced to `social-imperialism-brain`)

- `.agents/skills/si-human-voice-guard/SKILL.md`
- `.agents/skills/si-seo-war-room/SKILL.md`
- `.agents/skills/si-social-evidence-research/SKILL.md`
- `.agents/skills/si-growth-storytelling-sales/SKILL.md`
- `.agents/skills/si-admin-ops-governance/SKILL.md`
- `docs/specs/2026-12-imperial-specialist-agents.md`
