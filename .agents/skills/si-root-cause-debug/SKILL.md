---
name: si-root-cause-debug
description: Four-phase root-cause debugging for Social Imperialism — reproduce, trace root cause, verify fix with live proof, and record prevention rule in THEE_MICHAEL Self-Heal Memory.
---

# Social Imperialism 4-Phase Root-Cause Debugging

Use whenever encountering a bug, timeout, failed QA check, or degraded integration in Social Imperialism.

## The 4 Phases
1. **Phase 1 — Reproduce & Isolate:** Capture the exact error, status code, route/channel, and input. Check `GET /health` and server logs first.
2. **Phase 2 — Trace Root Cause:** Trace backward from symptom to origin. Query THEE_MICHAEL Self-Heal Memory (`findSimilarSelfHealFixes`) for matching prior fixes before guessing.
3. **Phase 3 — Surgical Fix & Live Proof:** Fix the underlying cause (never a blind retry bandage), reload the server, and verify the exact failing call now succeeds live.
4. **Phase 4 — Prevent Recurrence:** Add a regression check or startup guard (such as `ensure-workspaces.js` or `audit:accuracy`) and store the lesson in Self-Heal journal + Imperial Smart Memory.
