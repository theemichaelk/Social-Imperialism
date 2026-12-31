---
id: deep-account-discovery-brand-group-matching
title: Deep Account Discovery & Brand Group Matching
stage: execute
triggers: deep account discovery, brand group matching
routes: /dashboard
gates: scope-confirmed, approval-checked, outcome-reported
description: "On social account connect, discover all accessible sub-accounts, match brands across platforms and organize them into Brand Groups."
---

# Deep Account Discovery & Brand Group Matching

## Purpose
On social account connect, discover all accessible sub-accounts, match brands across platforms and organize them into Brand Groups.

## Workflow
1. Discover every accessible sub-account when an account connects.
2. Cross-match accounts of the same brand across platforms.
3. Save matches into selectable Brand Groups for scheduling and posting.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
This playbook describes the workflow and hands off to the owning bot or product surface; registering it here does not mean every step is automated inside Social Imperialism.
