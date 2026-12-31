---
id: facebook-page-group-growth-engine
title: Facebook Page Group Growth Engine
stage: execute
triggers: facebook page group growth, facebook growth engine, reach guard
routes: /content-library, /scheduler
gates: scope-confirmed, approval-checked, outcome-reported
description: "Grow Facebook Pages through relevant groups and peer Pages with paced joins, topic-matched sharing, genuine engagement and health safeguards."
---

# Facebook Page Group Growth Engine

## Purpose
Grow Facebook Pages through relevant groups and peer Pages with paced joins, topic-matched sharing, genuine engagement and health safeguards.

## Workflow
1. Warm and join relevant groups slowly, acting only as the intended Page.
2. Share new videos to 7-9 topic-matched groups and reply to real comments.
3. AI-image content must carry Facebook's AI label at upload.
4. Reach Guard handles "isn't being recommended" notices: pause affected activity, review the notice and alert the owner.
5. Stop all activity on warnings, blocks or checkpoints; score groups and report each pass.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
Related implementation: `.agents/skills/si-facebook-page-group-growth-engine/SKILL.md`.
