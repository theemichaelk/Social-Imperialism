---
id: full-platform-campaign-setup-audit
title: Full-Platform Campaign Setup & Audit
stage: plan
triggers: where am I at, what needs to be done, setup audit, readiness, campaign setup, set up my campaign, token status, missing tokens, accounts inventory, connected accounts, setup resources, module setup guide
routes: /dashboard, /onboarding, /content-hub, /browse-posts, /content-library, /design-studio, /video-studio, /brand, /calendar, /scheduler, /prompt-vault, /engagement, /history, /keywords, /seo-tools, /reddit-ai, /quora-traffic, /automations, /sheet-automation, /podcast-studio, /brand-brain, /rules, /account-hub, /account-creator, /dashboard/users, /dashboard/admin, /dashboard/issues, /campaign-manager, /support, /dns, /integrations, /settings
gates: registry-32-modules, read-only-audit, draft-first, tokens-by-name-only, secure-token-intake, oauth-first-browser-backup
description: "Use when asked where the user is at, what needs to be done, how to fully set up the platform or a campaign, which tokens or accounts are missing, or which official resources to use. Audits all 32 sidebar modules and returns readiness, per-module status and prioritized next actions without exposing secrets."
---

# Full-Platform Campaign Setup & Audit

## Purpose
Give the Brain, THEE_MICHAEL, Live Support (Imperialism Brain), the `si` CLI and Docs one source of truth for setting up, auditing and orchestrating campaigns across all 32 sidebar modules.

## Source of truth
- Registry: `packages/core/src/campaignSetup/moduleSetupRegistry.js` extends the canonical sidebar module bridge (`packages/core/src/commando/sidebarModuleBridge.js`). Each of the 32 modules has route, group, objective, setup steps, prerequisites, tokens (public names), required tokens, integrations, official resources, campaign wiring, audit checks and next-action rules.
- Auditor: `packages/core/src/campaignSetup/setupAuditor.js` builds a secret-free snapshot and evaluates every module.
- Secure intake: `packages/core/src/campaignSetup/tokenIntake.js`.
- Facade and intents: `packages/core/src/campaignSetup/index.js`.
- Guide: `docs/FULL_PLATFORM_CAMPAIGN_SETUP_GUIDE.md`.

## Workflow
1. **Locate.** Determine the current module from the route (`?route=` / `--route`).
2. **Audit.** Run `GET /api/campaign-setup/audit` or `si campaign_setup_audit`. Report readiness %, the summary (complete / partial / missing / blocked) and the active campaign.
3. **Answer "where am I at / what needs to be done".** Use `GET /api/campaign-setup/where-am-i`: current module, its status, and the top next actions (blocked, then missing, then partial).
4. **Plan setup.** Use `si module_setup_guide <module|route|label>` for steps, prerequisites, tokens by name, resources and campaign wiring.
5. **Accounts.** Use `si accounts_inventory`: created and connected accounts, OAuth vs Browser Backup.
6. **Tokens.** Use `si token_vault_status`: present and missing tokens by public name only.
7. **Resources.** Use `GET /api/campaign-setup/resources?q=<module>` or `si module_setup_guide --resources <query>`.

## Secure token rules
- Never ask a user to paste a token into chat, a CLI argument, a doc or a ticket.
- Direct token entry only to the secure input on Integrations (`/integrations`), the Account Hub vault (`/account-hub`) or Settings (`/settings`). `POST /api/campaign-setup/tokens` routes OAuth app credentials to the encrypted campaign vault and provider/connector keys to the existing Settings key storage.
- Overwriting a saved credential requires `approved: true` (otherwise `409`).
- Responses carry presence or a masked hint only. Never log or echo values.

## Standing Rule 6
OAuth-first on every channel. When OAuth is missing, expired, lacks consent or is pending app approval, fall back automatically to the signed-in Browser Backup. Flag only real sign-in or 2FA walls.

## Draft-first
Audits and plans are read-only. Any change (saving tokens, connecting accounts, scheduling) stays behind the existing approval gates.

## Verification
- `node --test tests/campaign-setup-audit.test.js`
- `node scripts/sync-thee-michael.js --check`
- `node apps/api/_audit-accuracy-check.js` (32/32)
