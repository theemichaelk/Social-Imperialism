---
name: si-human-voice-guard
description: Audit and rewrite social posts, replies, Q&A answers, and emails so they sound authentically human rather than machine-generated inside Social Imperialism.
---

# Social Imperialism — Human Voice Guard

Make every post, reply, and email sound like a real founder or marketer wrote it — without sanding off the brand's actual voice or inventing fake facts.

## Context Profiles
- `linkedin` — clear, direct, professional, zero buzzword soup
- `casual` — conversational, short sentences, natural Reddit/X rhythm
- `blog` — full-strength anti-AI audit across vocabulary and structure
- `email` — crisp, personal, respectful of the reader's time
- `quora` — direct answer in the first sentence, proof-backed, helpful first

## Severity Tiers
1. **Tier 1A (AI Frequency Markers — always replace):** `delve`, `landscape`, `tapestry`, `realm`, `paradigm`, `embark`, `beacon`, `testament to`, `robust`, `comprehensive`, `cutting-edge`, `leverage`, `pivotal`, `underscores`, `meticulous`, `seamless`, `game-changer`, `watershed moment`, `nestled`, `vibrant`, `thriving`, `showcasing`, `deep dive`, `unpack`, `bustling`, `intricate`, `ever-evolving`, `enduring`, `daunting`, `holistic`, `actionable`, `impactful`, `learnings`, `thought leadership`, `best practices`, `at its core`, `synergy`, `interplay`, `symphony`, `embrace`.
2. **Tier 1B (Clarity Edits — simplify without accusing):** `utilize` → `use`, `in order to` → `to`, `due to the fact that` → `because`, `serves as` → `is`, `commence` → `start`, `ascertain` → `find out`, `endeavor` → `effort/try`.
3. **Rhythm Check (Highest Weight):** Uniform sentence lengths (low variance) and repetitive paragraph cadences reveal machine output even after word swaps. Mix short punchy sentences with medium explanatory ones naturally.

## Hard Rules for Rewriting
- Never add fake first-person (`I`) if the original didn't have it.
- Never add manufactured drama (`In a world where`, `now more than ever`) or performed candor (`Let's be honest`, `Real talk`, `Here's the thing`).
- Never invent numbers, customer names, or dates that weren't in the draft or brand memory.
- Always run a second-pass audit after rewriting to confirm the Human Voice Score improved.

## Wired Into Social Imperialism
- Backend IPC: `audit-human-voice`, `humanize-copy` (`packages/core/src/specialistAgentsEngine.js`)
- Web UI: `HumanVoiceGuardPanel.tsx` mounted on `/content-hub` (Quick Post) and `/history` (AI Replies).
