---
id: ga4-gsc-aeo-analytics-site-studio-setup
title: GA4 GSC AEO Analytics & Site Studio Setup
stage: execute
triggers: ga4 gsc aeo setup, site studio telemetry setup
routes: /brand-brain
gates: scope-confirmed, approval-checked, outcome-reported
description: "Audit, standardize and deploy GA4, Google Search Console and AEO/llms.txt telemetry, then onboard sites into Site Studio."
---

# GA4 GSC AEO Analytics & Site Studio Setup

## Purpose
Audit, standardize and deploy GA4, Google Search Console and AEO/llms.txt telemetry, then onboard sites into Site Studio.

## Workflow
1. Audit live sites and Search Console read-only.
2. Map canonical GA4 properties and deploy telemetry and AEO files.
3. Onboard sites into Site Studio and verify data arrives.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
This playbook describes the workflow and hands off to the owning bot or product surface; registering it here does not mean every step is automated inside Social Imperialism.
