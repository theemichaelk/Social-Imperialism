---
name: auditing-and-upgrading-work
description: >-
  Enforces a mandatory test, audit, error-fix, and second-order self-critique
  loop after every user command, prompt, or implementation task. Use after
  completing any code change, feature build, bug fix, configuration update, or
  workflow action before replying to the user.
---

# Post-Work Test, Audit & Self-Upgrade Loop

Run this four-phase verification and improvement loop after **every** user request or change before presenting final results.

## When to use this skill
- Immediately after finishing any implementation, fix, refactor, config update, or automation requested by the user.
- Whenever the user gives a new prompt or command that modifies files, settings, workflows, or app behavior.

## Mandatory Checklist

Copy and complete all four phases in order:

- [ ] **Phase 1 — Test & Verify Live**
- [ ] **Phase 2 — Audit & Fix All Errors**
- [ ] **Phase 3 — Second-Order Self-Audit (Smarter Plan & Missed Opportunities)**
- [ ] **Phase 4 — Execute Upgrades & Re-Verify**

## Phase 1: Test & Verify Live

Never claim success from reading code alone. Run real verification commands for everything touched:

- Run unit tests, integration tests, and typechecks for modified packages/apps.
- Run production builds when frontend, desktop bundles, or shared core packages changed.
- Run project-specific audits (e.g., `npm run audit:accuracy`, `npm run audit:desktop`, white-label checks).
- Verify actual runtime styling/layout (e.g., confirm CSS utility classes actually exist in the app's stylesheet rather than assuming a CSS framework is installed).
- For any video or visual generator output, run `ffprobe` (codec, audio stream, resolution, duration) AND extract actual PNG frames to inspect visually for text clipping, dropped special characters (`%`, apostrophes), overlap, or blank frames.

## Phase 2: Audit & Fix All Errors

Inspect every warning, failure, edge case, and broken flow:

- Fix root causes — never silence failures or skip broken tests.
- Verify existing features were preserved (never delete or override working functionality).
- Check empty states, offline/fallback behavior, error messages, and cross-surface parity (Web + Desktop + API).
- Re-run every failing test until exit code is `0`.

## Phase 3: Second-Order Self-Audit

Pause and critically review your own work with fresh eyes. Ask and answer these four questions honestly:

1. **Smarter Brainstorming:** *If I were starting this request over knowing everything I now know about the codebase, how would I have brainstormed and planned it smarter?*
2. **Hidden Gaps:** *What part of the user's real goal is still awkward, half-wired, manual, or missing?*
3. **End-to-End Flow:** *Does the feature genuinely flow from start to finish without dead ends, extra clicks, or disconnected panels?*
4. **Highest-Leverage Upgrade:** *What 1–3 concrete improvements can I make right now that will noticeably elevate quality, reliability, or user experience?*

## Phase 4: Execute Upgrades & Re-Verify

- Implement the concrete high-leverage improvements identified in Phase 3 (without introducing scope creep or breaking existing features).
- Re-run all tests, typechecks, builds, and project audits after those upgrades.
- Only report completion once every check passes cleanly after the final edit.

## Communication Standard
- Match the user's preferred communication style (plain English and zero jargon when working with non-technical partners).
- Summarize what was built, verified, and refined concisely.
