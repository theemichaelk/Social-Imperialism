---
id: qp-to-si-rss-auto-posting
title: QP-to-SI RSS Auto-Posting
stage: execute
triggers: qp-to-si, qp to si rss, rss auto-posting, rss autopost
routes: /content-library, /scheduler
gates: scope-confirmed, approval-checked, outcome-reported
description: "Send Quantum Pages AI per-site feeds of articles, e-commerce products and service pages into brand-matched Social Imperialism campaigns."
---

# QP-to-SI RSS Auto-Posting

## Purpose
Send Quantum Pages AI per-site feeds of articles, e-commerce products and service pages into brand-matched Social Imperialism campaigns.

## Workflow
1. Quantum Pages AI publishes per-site RSS, Atom and JSON feeds for articles, e-commerce products and service pages.
2. Social Imperialism matches each feed to a brand campaign and honors the exclusion list.
3. New campaigns default to the approval queue.
4. Backlog is released a few items per day within each brand's daily cap, deduplicated by GUID and URL.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
Related implementation: `packages/core/src/commando/sourcing/qpRssAutoPost.js`.
