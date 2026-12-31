---
id: groupy-facebook-reddit-community-distributor
title: Groupy Facebook & Reddit Community Distributor
stage: execute
triggers: groupy, community distributor, group distribution
routes: /content-library, /scheduler
gates: scope-confirmed, approval-checked, outcome-reported
description: "Catalog and join keyword-matched Facebook Groups and subreddits, then share uniquely rewritten, rule-compliant Page posts."
---

# Groupy Facebook & Reddit Community Distributor

## Purpose
Catalog and join keyword-matched Facebook Groups and subreddits, then share uniquely rewritten, rule-compliant Page posts.

## Workflow
1. Pull joined Facebook Groups and subreddits and find keyword-matched ones.
2. Watch target Pages for new posts and rewrite each share for the community's rules.
3. Rate-limit sharing and stop on any block or warning.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
This playbook describes the workflow and hands off to the owning bot or product surface; registering it here does not mean every step is automated inside Social Imperialism.
