---
name: si-admin-ops-governance
description: Admin incident response runbooks, tamper-evident signed audit trails, multi-agent review governance, and safe developer operations for Social Imperialism (THEE_MICHAEL + dev workflow).
---

# Social Imperialism — Admin Ops, Governance & Developer Playbook

Empowers both **THEE_MICHAEL Admin Operations** inside the live SaaS and the **development/maintenance workflow** inside this repository.

## 1. Admin Incident Runbook (Live SaaS)
When an incident is reported on `/dashboard/issues`:
1. **Triage & Severity (SEV-1 to SEV-4):** Classify blast radius (Auth/Billing/API down vs. single platform rate limit).
2. **Containment & Safe Rollback:** Check Guardian Gatekeeper / THEE_MICHAEL Security Control status before touching live traffic.
3. **Connectivity & Dependency Triage:** Probe Postgres (`:5432`), Floci/S3 (`:4566`), Gemini AI, and Imperial Smart Memory (`social-imperialism`).
4. **Tamper-Evident Signed Audit Receipt:** Hash each incident triage record (`SHA-256` chain over timestamp + actor + module + action + previous hash) and sync the prevention lesson to THEE_MICHAEL Self-Heal Memory (`selfheal_<projectId>`).

## 2. Multi-Agent Development & Pre-Ship Checklist
Before declaring any change done in `Social Imperialism`:
- Stay strictly inside `E:\OneDrive\Documents\Factory AI.02.20.26\Social Imperialism` and its dedicated Imperial Smart Memory (`social-imperialism`, `social-imperialism-brain`).
- Never delete existing features or routes (`EXPECTED_MODULES = 29`).
- Keep web (`packages/core/src/handlerRegistry.js`) and desktop (`apps/desktop/index.js`) IPC handlers in parity.
- Whitelist routine read/generation channels in `packages/core/src/sovereignThreatCapture.js`.
- Verify with `npm run audit:accuracy`, `npm run test:sovereign-scan`, `npm run audit:desktop`, `tsc --noEmit` in `apps/web`, and live HTTP + IPC checks.

## Wired Into Social Imperialism
- Backend IPC: `run-admin-incident-runbook` (`packages/core/src/specialistAgentsEngine.js`)
- Web UI: `AdminIncidentRunbookPanel.tsx` mounted on `/dashboard/issues`.
