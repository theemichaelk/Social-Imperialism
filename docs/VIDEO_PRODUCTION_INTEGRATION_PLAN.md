# Video Production Integration Plan

## What `main` actually has

`main` does **not** contain a separate 6-tab Video page or a standalone Video Editor. The playbooks describe those screens for a different app. This repo’s native video surfaces are:

### Video Studio page (`/video-studio`) — 6 existing sections
1. **Runtime / setup** — OpenMontage status and Last Monkey King / compose actions
2. **Prerequisites** — setup notes
3. **Reference video** — “Start From A Video You Already Love”
4. **Backlot storyboard** — living production board
5. **Pipeline picker** — 12 pipelines
6. **Brief + production board** — brief, run, gates, compose

### Other existing video surfaces
- Web Content Hub → **Media & Visuals** (`/content-hub?tab=media`)
- Web Design Studio → **Captions** tab
- Desktop Content Hub → **media** tab
- Mobile **Video Studio** screen
- Public `/videos` showcase (playback only, not production)

There is no pre-existing multi-track video editor on `main`. Edit controls (silence trim, captions, camera motion, music, export) are added inside the existing Video Studio production board, not as a new top-level tab.

## Mapping

| Existing surface | Skills and engines wired in |
|---|---|
| Video Studio runtime / compose | Real FFmpeg MP4 render, auto-outro, `-14 LUFS`, FFmpeg safety laws, async job + poll |
| Video Studio reference + brief | Retention triage, 7-platform compliance, 25 skill rulebooks, gender lock, 12 filled formats, genre studios |
| Video Studio pipeline run | Skill text injected into each stage prompt; weak openers/closers stripped |
| Video Studio production board | Silence trim, caption style, camera motion, music, export |
| Content Hub Media | Caption triage, compliance, render video |
| Design Studio Captions | Tighten captions with retention + compliance |
| Desktop media tab | Platform check and render |
| Mobile Video Studio | Retention triage before quick pipeline |

## Rules kept
- No extra top-level Production / Creator / Editor / Studio tabs
- Existing Imperial Video Studio pipelines, tools, and 620 skills stay
- Keys only from environment or Settings
- Missing keys fall back to free public images or generated plates

## Verification
- `tsc --noEmit`, `npm run build`, `npm run test:video-production`, brand-leak and secret-leak scans
- Browser check of the restored Video Studio page, Content Hub Media, and Design Studio Captions
