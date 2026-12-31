---
id: quantum-pages-template-site-builder-deploy
title: Quantum Pages Template Site Builder & Deploy
stage: execute
triggers: template site builder deploy, quantum pages template site
routes: /brand-brain
gates: scope-confirmed, approval-checked, outcome-reported
description: "Build multi-page niche sites from Quantum Pages AI Ready-to-Go templates, polish the export and deploy it live."
---

# Quantum Pages Template Site Builder & Deploy

## Purpose
Build multi-page niche sites from Quantum Pages AI Ready-to-Go templates, polish the export and deploy it live.

## Workflow
1. Select and apply a template and generate AI copy.
2. Export and verify a backup, then scrub leftover template copy and add SEO, GA4 and llms.txt.
3. Deploy to Cloudflare Pages or another static host and verify live.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
This playbook describes the workflow and hands off to the owning bot or product surface; registering it here does not mean every step is automated inside Social Imperialism.
