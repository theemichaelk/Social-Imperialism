---
id: drive-to-social-content-pipeline
title: Drive-to-Social Content Pipeline
stage: execute
triggers: drive-to-social, drive to social pipeline
routes: /content-library, /scheduler
gates: scope-confirmed, approval-checked, outcome-reported
description: "Turn content stored in Google Drive folders into scheduled social posts using a manifest."
---

# Drive-to-Social Content Pipeline

## Purpose
Turn content stored in Google Drive folders into scheduled social posts using a manifest.

## Workflow
1. Read assets and the schedule manifest from the designated Drive folder.
2. Prepare platform-adapted captions and queue posts for approval.
3. Track delivered items in a dedup ledger.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
This playbook describes the workflow and hands off to the owning bot or product surface; registering it here does not mean every step is automated inside Social Imperialism.
