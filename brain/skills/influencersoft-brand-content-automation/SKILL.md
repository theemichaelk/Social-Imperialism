---
id: influencersoft-brand-content-automation
title: InfluencerSoft & Brand Content Automation
stage: execute
triggers: influencersoft, influencersoft automation
routes: /brand-brain
gates: scope-confirmed, approval-checked, outcome-reported
description: "Automate InfluencerSoft, profile websites into Brand Brains, listen for new site content and repurpose it into social drafts."
---

# InfluencerSoft & Brand Content Automation

## Purpose
Automate InfluencerSoft, profile websites into Brand Brains, listen for new site content and repurpose it into social drafts.

## Workflow
1. Connect via the owner's InfluencerSoft API and webhooks.
2. Build a per-site Brand Brain and listen for newly published content.
3. Repurpose content into multi-platform social drafts.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
This playbook describes the workflow and hands off to the owning bot or product surface; registering it here does not mean every step is automated inside Social Imperialism.
