# Feature: Imperialism Brain

**Domain:** socialimperialism.com  
**Status:** Live (June 2026)  
**User-facing name:** Imperialism Brain  
**Brain:** [../OMNI_BRAIN_PLANNER.md](../OMNI_BRAIN_PLANNER.md) · [../LIVE_SUPPORT_AGENT.md](../LIVE_SUPPORT_AGENT.md)

## Components

| Surface | Path | User label |
|---------|------|------------|
| Universal prompt bar | `apps/web/src/components/ImperialismBrainPromptBar.tsx` | Imperialism Brain |
| Live Support panel | `apps/web/src/components/LiveSupportPanel.tsx` | Imperialism Brain (eyebrow) |
| Support page | `/support` | Imperialism Brain |
| Sidebar | `nav.ts` → `/support` | Imperialism Brain |
| Planner lib (internal) | `apps/web/src/lib/omniBrainPlanner.ts` | — |
| Support lib | `apps/web/src/lib/liveSupportAgent.ts` | — |
| Live navigation | `apps/web/src/lib/liveSupportActions.ts` | Auto-redirect from any console |
| Navigator host | `apps/web/src/components/BrainNavigatorHost.tsx` | Toast + sidebar highlight |
| Overlord protocol | `apps/web/src/lib/theeMichaelOverlord.ts` | THEE_MICHAEL predictive execution |
| Overlord host | `apps/web/src/components/OverlordProtocolHost.tsx` | Interventions + UI mutation |
| Brain doc | `brain/THEE_MICHAEL_OVERLORD.md` | Canonical overlord spec |

## Internal agent ids (stable, not user-facing)

- `omni-brain-planner` — workflow blueprints
- `live-support-growth` — in-product support
- `thee-michael-overlord` — predictive execution + guide actions
- `thee-michael-self-heal` — daily improvements + error journal
- `thee-michael-seo-intel` — AEO/GEO/local/national briefs
- `onboarding-intelligence` — setup wizard expert
- `campaign-mastery` — A→Z campaign guide
- `imperial-video-studio` — 12 agentic video pipelines (see [IMPERIAL_VIDEO_STUDIO.md](./IMPERIAL_VIDEO_STUDIO.md))

## AI & Knowledge Connections (Live)

- **Primary AI Model:** Google Gemini (`gemini-3-flash-preview` → `gemini-3.1-flash-lite-preview` → `gemini-flash-latest`) via `apps/desktop/saasAi.js` (`generate-ai`), with automatic fallback if unavailable.
- **Blueprint Brain Grounding:** Both `ImperialismBrainPromptBar.tsx` and `LiveSupportPanel.tsx` query verified `.md` blueprints (`ask-pinecone-brain`) AND per-brand semantic memory (`search-pinecone-memory`) in parallel with strict client timeouts (never hangs on "Thinking…" or "Planning…").
- **Instant Live Navigation:** Explicit navigation commands (e.g., `"Take me to Integrations"`) execute immediately via `BrainNavigatorHost.tsx` (`router.push` + safe location fallback), while product/strategy questions route through Gemini + Blueprint Brain.

## SERP research (complement)

Live Support SEO routing and planner workflows may call IPC `serp-search`. Provider: **Social Imperialism SERP** (preferred) or SerpAPI — [SOCIAL_IMPERIALISM_SERP.md](./SOCIAL_IMPERIALISM_SERP.md). Brain name stays **Imperialism Brain**; SERP engine is infrastructure, not a separate user-facing agent.

## Prompt Vault seeds

- `pv_seed_omni_brain` (`feature: omni-brain`)
- `pv_seed_live_support` (`feature: support`)

## Audit accuracy rule (mandatory)

Before any past/current/future update, comply with [AUDIT_ACCURACY_RULE.md](./AUDIT_ACCURACY_RULE.md): verify claims against code, run `node apps/api/_audit-accuracy-check.js`, run production QA, update Brain docs if counts change.

## Engagement Commando orchestration

Imperialism Brain decomposes natural-language engagement directives into Commando watchlist planning, routine scheduling, sweeps and diagnostics through `classifyCommandoIntent` and `COMMANDO_NODE_ACTIONS`, including cross-module directives routed through `sidebarModuleBridge.js`. It also orchestrates onboarding ("set up my business") into the secure onboarding pipeline. Commando nodes are read-only or draft-first plans and never post autonomously.

See [COMMANDO_ENGAGEMENT_ENGINE.md](./COMMANDO_ENGAGEMENT_ENGINE.md) and [AUDIT_ACCURACY_RULE.md](./AUDIT_ACCURACY_RULE.md).
