---
id: hermes-computer-operator
title: Hermes Computer Operator
stage: execute
triggers: hermes computer operator, computer operator
routes: /dashboard
gates: scope-confirmed, approval-checked, outcome-reported
description: "Operate registered user computers and desktops end-to-end with verified, risk-tiered actions."
---

# Hermes Computer Operator

## Purpose
Operate registered user computers and desktops end-to-end with verified, risk-tiered actions.

## Workflow
1. Pick the cleanest surface: connector or API first, then CLI, then GUI.
2. Apply a 3-tier risk model and require approval for destructive or sensitive actions.
3. Run the desktop, file, browser or recording playbook and verify the result.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
This playbook describes the workflow and hands off to the owning bot or product surface; registering it here does not mean every step is automated inside Social Imperialism.
