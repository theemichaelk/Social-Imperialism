# Social Imperialism Command Engine — Feature Index

**Audit accuracy rule:** Every change must comply with [AUDIT_ACCURACY_RULE.md](./AUDIT_ACCURACY_RULE.md). Verify with `npm run audit:accuracy` and `npm run test:sovereign-scan`.

## Overview

The **Social Imperialism Command Engine** brings structured brainstorming, bite-sized 7-day execution plans, side-by-side visual direction picking, one-click campaign diagnostics, and 4-phase root-cause self-heal diagnosis directly into Social Imperialism (grounded in Imperial Smart Memory and Gemini 3 AI).

## Backend IPC Handlers (`packages/core/src/superpowersEngine.js`)

Registered in both `packages/core/src/handlerRegistry.js` (Web/SaaS API) and `apps/desktop/index.js` (Electron desktop), and whitelisted in `packages/core/src/sovereignThreatCapture.js`:

| IPC Channel | Purpose |
|-------------|---------|
| `run-superpowers-campaign-brainstorm` | Guided 3-question campaign brainstormer + AI/Smart-Memory-grounded 7-day Campaign Blueprint, saved per brand and synced to `brand_<projectId>` in Imperial Smart Memory. |
| `get-superpowers-campaign-blueprint` | Loads the active brand's saved Campaign Blueprint. |
| `generate-visual-layout-options` | Generates 3 distinct side-by-side visual directions (Executive Data Authority, Bold Kinetic Hook, Clean Editorial Story) with headlines, subheadlines, CTAs, and ready-to-post captions. |
| `diagnose-campaign-health` | Audits 7+ live campaign dimensions (brand setup, keywords, connected accounts, calendar runway, automation worker, AI reply queue, Imperial Smart Memory, blueprint/vault & self-heal errors) into a 0–100 score, stumbles, and top 3 next moves. |
| `run-four-phase-diagnosis` | Runs 4-phase root-cause diagnosis (1. Reproduce & Isolate, 2. Root-Cause Trace with THEE_MICHAEL Self-Heal recall, 3. Verified Fix Plan, 4. Prevention Rule saved to journal + `selfheal_<projectId>`). |

## Web UI Surfaces (`apps/web`)

| Component | Mounted On | Capability |
|-----------|------------|------------|
| `SuperpowersCampaignPanel.tsx` | `/campaign-manager` (`Campaigns` & `Superpowers Plan & Health` tab) | Guided 3-question brainstormer, 7-day interactive checklist, and one-click "Diagnose My Campaign" health audit. |
| `VisualOptionPicker.tsx` | `/design-studio` & `/content-hub` (Quick Post) | Side-by-side 3-card live visual direction preview with click-to-select winner and one-click load into Design Studio or Quick Post editor. |
| `FourPhaseDiagnosisPanel.tsx` | `/dashboard/issues` | Admin 4-phase root-cause trace runner backed by THEE_MICHAEL Self-Heal Memory. |

## Project-Local Playbooks & Specs

- `.agents/skills/social-imperialism-superpowers/SKILL.md`
- `.agents/skills/si-root-cause-debug/SKILL.md`
- `.agents/skills/si-campaign-superpowers/SKILL.md`
- `docs/specs/README.md` & `docs/specs/2026-12-imperial-command-memory.md`
- `docs/plans/README.md`

All playbooks, specs, plans, and brain docs sync automatically to the dedicated `social-imperialism-brain` Blueprint Brain.
