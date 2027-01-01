# Skill: Imperial Local Lead & Maps Intelligence

Canonical brain mirror of `.agents/skills/si-local-maps-intelligence/SKILL.md`.

## Purpose
Equip **Social Imperialism** end users, agencies, and Admins to discover local B2B business leads from Google Maps & local business directories, enrich public contact emails safely, score local SEO / Google Business Profile gaps, mine customer review pain points with Gemini, and turn local market intelligence into ready-to-publish social posts, Notebook Infographics, and cold outreach first lines.

## Where Users Access It
- **SEO Tools (`/seo-tools`)** — **Imperial Local Lead & Maps Intelligence** panel (search, geo-grid, SEO gap scoring, email enrichment, AI Review Pain-Point Miner, CSV/JSON export, 1-click send to Composer / Design Studio / Prompt Vault).
- **Growth Lab (`/reddit-ai`)** — quick-launch Local Maps Prospector handoff and lead integration.
- **Admin Governance (`/dashboard/admin`)** — tier quotas, proxy pool routing, concurrency limits, and optional Enterprise high-scale sidecar configuration.

## Core IPC Channels
- `get-local-maps-config` — active plan quota, monthly usage, proxy availability, and sidecar status.
- `start-local-maps-job` — launch a validated local discovery or geo-grid job with deduplication, optional safe email extraction, and optional review mining.
- `list-local-maps-jobs` — list recent workspace jobs with counts and statuses.
- `get-local-maps-job` — poll job status, progress, collected leads, and gap summaries.
- `cancel-local-maps-job` — cleanly cancel an in-flight job while preserving all collected rows.
- `export-local-maps-job` — generate clean CSV or JSON export for complete or partial runs.
- `analyze-local-maps-leads` — Gemini synthesis of customer review pain points, local SEO gaps, authority post hooks, infographic brief, and personalized cold outreach first lines.
- `save-local-maps-admin-settings` — Admin control over concurrency, default email timeout, proxy pool usage, and optional Enterprise high-scale sidecar endpoint.
