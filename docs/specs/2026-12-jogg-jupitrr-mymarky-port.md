# Port the useful studio work from Jogg, jupitrr, and MyMarky

**Status:** Spec only. Nothing in this file is built yet.
**Date:** 2026-12-17
**Live app:** `E:\OneDrive\Documents\Factory AI.02.20.26\Social Imperialism`
**Evidence folders (read only, do not edit):**

- `Reverse Engineer Anything - REA\Jogg AI`
- `Reverse Engineer Anything - REA\jupitrr`
- `Reverse Engineer Anything - REA\MyMarky`

## Goal

A person using Social Imperialism can finish a real video or a real post from the ideas in those three folders, one finished feature at a time. Each feature has to work on the website and in the desktop app. Existing Social Imperialism screens stay in place.

## What this audit actually checked

This is a source audit. Pages, route handlers, database tables, and the live render function were read. The three apps were not started, and their buttons were not clicked. A route that exists in source can still fail at runtime.

The clone write-ups were not treated as proof. `MyMarky\PLAN.md` says the rebuild is complete. `Jogg AI\docs\COMPARISON_AUDIT.md` says gaps were already fixed. `jupitrr\README.md` lists a full studio. Those files describe the clones. They do not describe the live Social Imperialism app.

## What Social Imperialism already has

Do not build a second copy of these.

| Already in the live app | Where |
|---|---|
| Video Studio with five tabs: director, code-motion explainer, video lab, analytics, 12 pipelines | `apps/web/src/app/video-studio/page.tsx` |
| Talking-head project, transcript word cut, B-roll notes, AI edit text, captions, URL-to-ad scripts, outlier remix, audiogram tab | `ImperialVideoLabPanel.tsx` and `apps/api/src/routes/imperialStudioApi.js` |
| Two-host audio podcast from notes or a URL | Design Studio creative arsenal |
| Design layouts, brand kit, content hub, scheduler, comments, library, Prompt Vault, Pinecone memory | Existing module routes |
| Accounts, network connections, billing, Antigravity CLI, MCP | Existing settings and integrations |

## The hole under the current Video Lab

`packages/core/src/imperialVideoLabEngine.js` function `renderStudioMp4` builds an MP4 from a solid color and a 440 Hz sine tone. Length is clamped between 3 and 15 seconds. The lab route calls it with `durationSec: 5`. The screen talks about talking-head edits, avatars, and URL ads. The file you download is a title card.

That is the first thing to fix. Later features hang on a renderer that uses the project the person actually edited.

## What is real in the three folders

### Jogg AI — product video studio

Sixteen screens: home, URL to video, explainer, talking photo, avatars, voices, editor, all tools, projects, batch mode, templates, products, media, brand kit, CLI, settings.

The editor rail has ten panels: Script, Avatar, Layout, Text, Elements, Motion, Media, Subtitles, Music, Brand Kit.

The render route `POST /render/video` in `server/routes/studio.js` builds speech, can call lip-sync when a key works, composites scenes, mixes music, and can append an end card. Separate routes render a two-host podcast MP4 and a narrated slide deck.

Honest limits found in source:

- `POST /voices/clone` saves the uploaded sample and stores the fixed voice id `af_heart`. It does not train a new voice.
- Product avatar and text-to-avatar ask an image model for a portrait. The product avatar route takes a product name and a style sentence. It does not place an uploaded product photo into a person's hands.

### jupitrr — talking-head editor

Eight areas, switched inside one app shell: Home, Videos, Editor, Calendar, Discover, Analytics, CLI, Settings.

Home starts five jobs: Veo-style studio, auto-edit an upload, clip a long video into shorts, audio to video, and a motion explainer. A format card can start from keywords, a URL, or an upload. Silence removal has four paces: Off, Natural, Tight, Extreme.

The editor rail has ten tools: AI Edit, 2026 Rules, Formats, Subtitles, B-rolls, Text, Sound, Transitions, Emojis, Brand.

Server jobs that are wired to handlers include project create and patch, transcribe, assistant command, auto-direct, render, async render with a progress stream, audio-to-video, clip-shorts, caption translation, platform caption rewrite, brand asset upload, script calendar, viral discover, stock search, compliance check, readcheck, and Hyperframes export.

### MyMarky — posts, design, and a second video bench

Twelve screens: login, public share page, home, posts, AI wizard, video studio, quick prompt, inbox, insights, library, chat, settings, plus an organization page.

Video tools in `server/src/routes/video-tools.ts` and `auto-edit.ts` detect silences, find retakes, remove retakes, cut a subject out, detect cuts, preview motion blocks, lint a timeline, search images, and make GIFs.

The rest is a social workspace: composer, layout canvas, library (media, layouts, topics, audio, notes), chat that can save a draft, insights, reviews, share links, recipes, cloud storage including Google Drive, and a weekly queue. Social Imperialism already covers most of that workspace on other pages. Only the missing actions move over.

## What we will not copy

- A second login, organization shell, API-key page, MCP endpoint, or billing page.
- The MyMarky "connect a social" form. Social Imperialism already connects networks on Integrations.
- Clone databases, uploaded media, and any stored tokens in those folders.
- A voice-clone button that only pretends. A saved voice sample can be kept and labeled as a sample.
- A lip-sync button that claims the mouth moved when the provider key is missing. The export then says "still image plus voice."
- Unofficial engagement automation. These folders are studios and post desks.

## Success looks like

A person can open Video Studio, edit a project that already exists, and download an MP4 that contains that edit. After that, each new control in the plan does one job, on the website and on the desktop app, and the previous controls still work.
