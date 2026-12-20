# Social Imperialism — Specialist Agents Engine Spec

**Date:** 2026-12-09  
**Scope:** Strictly self-contained inside `Social Imperialism` (`social-imperialism` dedicated memory index + `social-imperialism-brain` Blueprint Brain). Zero external repository connections.

## Goal
Empower all three audiences inside Social Imperialism with 100% locally owned specialist engines:
1. **Admins (`THEE_MICHAEL`):** Incident Runbook + SHA-256 signed tamper-evident audit receipts on `/dashboard/issues`.
2. **SaaS End Users:**
   - Human Voice Guard (112-word tiered AI-tell scanner + rhythm variance + 1-click Humanize rewrite) on `/content-hub` and `/history`.
   - 10-Specialist SEO War Room on `/seo-tools`.
   - Cited Social Evidence Research Briefs on `/browse-posts`, `/reddit-ai`, and `/quora-traffic`.
   - Weekly Executive Growth Story & Sales Follow-Up on `/dashboard`.
3. **Development & Operations Workflow:** 5 curated `.agents/skills/si-*` playbooks synced to `social-imperialism-brain`.

## Constraints
- Preserve all 29 module routes (`EXPECTED_MODULES = 29`) and all existing features (`PRD.md` rule).
- Preserve Prompt Vault's 44-item seed contract (`test:prompt-vault-seed`).
- Register all 7 new IPC channels in both `packages/core/src/handlerRegistry.js` and `apps/desktop/index.js`, whitelist in `sovereignThreatCapture.js`, and verify exact count (`444`) in `apps/api/_audit-accuracy-check.js`.
