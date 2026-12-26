# Video Production Integration Plan

Social Imperialism already has a Video tab (`/video-studio`), Imperial Video Studio pipelines, and an FFmpeg composer. The two master playbooks describe a different app layout (standalone Express + Vite). This plan maps those playbooks onto the real Social Imperialism stack without replacing existing features.

## How the playbooks reconcile

| Playbook idea | Social Imperialism home |
|---|---|
| 25 production skill rulebooks | `docs/skills/*.md`, loaded at runtime by `packages/core/src/videoProduction/skillLoader.js` |
| Compliance, retention, uniqueness, gender lock | `packages/core/src/videoProduction/videoRules.js` |
| Non-A-roll media router + live image intelligence | `packages/core/src/videoProduction/mediaRouter.js` |
| 12 content-filled formats | `packages/core/src/videoProduction/formatContentEngine.js` |
| Anti-slideshow mixed media + 360 templates + 12 VFX | `mixedMediaComposer.js` + `templateStudio.js` |
| Genre studios + Felt Tales 7-gate engine | `genreStudios.js` + `feltTalesEngine.js` |
| FFmpeg renderer, audio mastering, auto-outro | `videoRenderer.js` + `audioSynth.js` + `ffmpegSafety.js` |
| Video tab / Creator / Editor UI | Tabs on existing `/video-studio` (keeps 29-module audit) |
| IPC | New handlers registered beside Imperial Video Studio |

Existing Imperial Video Studio (12 pipelines, 52 tools, 620 skills) stays. New production engines sit next to it and become the real render path for Creator and Editor.

## What was broken

- Compose for a normal brief wrote a placeholder JSON file instead of an MP4.
- Ken Burns passed `-loop 1` into `zoompan`.
- Renders were 16:9 only, often slideshow stills, with placeholder stock URLs.
- No Video Creator or multi-track Video Editor.
- No runtime skill loader, 7-platform compliance gate, retention triage, or uniqueness ledger.
- Optional API keys were treated as required for a finished video.

## Files to add or fix

### Skills
Create the 25 rulebooks in `docs/skills/` with Social Imperialism branding only.

### Backend (`packages/core`)
- `videoProduction/*` engines listed above
- Register IPC in `handlerRegistry.js`
- Fix `imperialVideoComposer.js` zoompan law and route general compose through the new renderer
- Stream finished MP4s from `GET /api/video-production/media/:jobId`

### UI (`apps/web`)
- `/video-studio` tabs: Production, Creator, Editor, Studio
- Creator: format, genre, template formula, skill-guided produce, real backend render
- Editor: V1–V4 / A1–A2 timeline, silence trim, captions, camera motion, BGM, compliance, export
- Production: 7-platform gauges, skill inspector, recent jobs

### Tests
- `apps/api/_test-video-production.js` covering skills, compliance, retention, 12 formats, 360 templates, FFmpeg filters, brand-leak, secret-leak
- Keep existing audit counts except IPC handler total, which rises with the new channels

## Edge cases and graceful degradation

- Missing Pexels/Pixabay/Unsplash/Flickr/paid AI keys: Wikimedia Commons + Openverse + procedural plates. Never crash.
- Missing FFmpeg: return a clear error; planning, compliance, and skill inspection still work.
- Clay sculpting: `noMusic: true`.
- Felt Tales: 9:16, 24fps, zero on-screen text, zero dialogue.
- Watermark flag fails the compliance gate.
- A-roll segments never receive stock media.
- Split-screen / PiP always use a distinct secondary asset.
- Consecutive videos do not reuse format, voice, BGM, templates, or media keys.

## Verification

- `npx tsc --noEmit` in `apps/web`
- `npm run build`
- `npm run audit:accuracy`
- `node apps/api/_test-video-production.js`
- Headless browser: Video tab desktop + mobile
- If FFmpeg is present: render a real 9:16 MP4 and inspect frames
