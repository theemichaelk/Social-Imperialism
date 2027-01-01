# Permanent Memory

## Project
- Social Imperialism desktop + web/SaaS app in progress.
- Stack: Electron, Node.js, HTML/JS/CSS, Next.js web, Prisma API.
- Local storage (`node-localstorage`) for desktop settings persistence.
- Agent brain docs: `brain/BRAIN.md`, `brain/FEATURES.md`, `brain/GROK.md`
- Mobile: `apps/mobile` Expo Command Center v2.2. Offline cache (`lib/cache.ts`, `invokeWithCache`), push (`lib/push.ts`, `/api/mobile/device-token`), deploy via `npm run deploy:mobile` → S3 `mobile/` + `static/mobile/` + `public/mobile`. URL: https://www.socialimperialism.com/mobile/

## Grok Engine (browser session — no API)
- Platform: **grok** · URL: https://grok.com/
- Credentials: stored in desktop `grokEngineSettings` (local storage) — never commit passwords to git
- Default browser: **Microsoft Edge**, dedicated profile `edge/grok`
- Profile path: `%APPDATA%\Social Imperialism\native-browser-profiles\edge\grok`
- Assets: `%APPDATA%\Social Imperialism\grok-assets\`
- Skill: `brain/skills/grok-imagine/SKILL.md`
- IPC: `grok-imagine`, `grok-ask-text`, `grok-generate-video`, `grok-generate-infographic`
- Script: `apps/desktop/scripts/run-grok-imagine-edge.js`

## SaaS admin (separate from Grok)
- Seed login: set `SEED_EMAIL` and `SEED_PASSWORD` in `apps/api/.env` (see `.env.example`)
- Admin GSC + GA4 traffic: `GET /api/admin/traffic` + Dashboard Analytics / Admin panels. Env: `GOOGLE_SERVICE_ACCOUNT_JSON`, `GSC_SITE_URL`, `GA4_PROPERTY_ID`. Docs: `docs/ADMIN_GSC_GA4.md`

## Local storage (Floci — free S3 emulator)
- **Zero-touch:** `npm run dev` or double-click `start-si.bat` (Docker + QP env + Floci + API + web)
- App only: `npm run dev:app`. Docs: `docs/FLOCI_LOCAL.md`
- Amplify = go-live only, not day-to-day dev.
- UI console optional: clone [floci-ui](https://github.com/floci-io/floci-ui) → `docker compose up`

## Social Imperialism Smart Memory (dedicated to Social Imperialism only)
- Integrated index: `social-imperialism` (`llama-text-embed-v2`, per-brand namespaces `brand_<projectId>`, `selfheal_<projectId>`)
- Blueprint Brain: `social-imperialism-brain` (all `.md` guides, specs, plans & `.agents/skills` synced locally)
- Strict data isolation: never touch external projects or external data indexes.

## Social Imperialism Command Engine
- Backend: `packages/core/src/superpowersEngine.js` (5 IPC handlers, registered in `handlerRegistry.js` + `apps/desktop/index.js`)
- UI: `SuperpowersCampaignPanel.tsx` (`/campaign-manager`), `VisualOptionPicker.tsx` (`/design-studio` & `/content-hub`), `FourPhaseDiagnosisPanel.tsx` (`/dashboard/issues`)
- Local playbooks & specs: `.agents/skills/social-imperialism-superpowers/`, `si-root-cause-debug/`, `si-campaign-superpowers/`, `docs/specs/`, `docs/plans/`
- Gemini models: `gemini-3-flash-preview` / `gemini-3.1-flash-lite-preview` (updated in `apps/desktop/saasAi.js` & `apps/desktop/index.js`)

## Social Imperialism Specialist Engine (100% Self-Contained)
- Backend: `packages/core/src/specialistAgentsEngine.js` (7 IPC handlers, registered in `handlerRegistry.js` + `apps/desktop/index.js`; total 444 handlers)
- UI: `HumanVoiceGuardPanel.tsx` (`/content-hub`, `/history`), `SeoWarRoomPanel.tsx` (`/seo-tools`), `SocialEvidencePanel.tsx` (`/browse-posts`, `/reddit-ai`, `/quora-traffic`), `WeeklyGrowthStoryPanel.tsx` (`/dashboard`), `AdminIncidentRunbookPanel.tsx` (`/dashboard/issues`)
- Curated playbooks synced to Blueprint Brain: `.agents/skills/si-human-voice-guard/`, `si-seo-war-room/`, `si-social-evidence-research/`, `si-growth-storytelling-sales/`, `si-admin-ops-governance/`