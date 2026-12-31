---
id: bot-skill-to-saas-auto-sync
title: Bot Skill to SaaS Auto-Sync
stage: execute
triggers: bot skill to saas, skill parity sync, saas auto-sync
routes: /dashboard
gates: scope-confirmed, approval-checked, outcome-reported
description: "Keep reusable bot skills in parity with this SaaS repo's skill registry, THEE_MICHAEL manifest and docs."
---

# Bot Skill to SaaS Auto-Sync

## Purpose
Keep reusable bot skills in parity with this SaaS repo's skill registry, THEE_MICHAEL manifest and docs.

## Workflow
1. Read existing docs, brain, blueprint and skills before adding anything.
2. Add only missing skills using the repo's own skill pattern, without credentials.
3. Run the THEE_MICHAEL sync and confirm the --check passes.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
Related implementation: `scripts/sync-thee-michael.js`.
