---
name: si-social-evidence-research
description: Turn discovered Reddit, Quora, LinkedIn, and X posts into cited, deduplicated Social Evidence Research Reports without hallucinating or double-counting reposts inside Social Imperialism.
---

# Social Imperialism — Social Evidence Research

Turn real discovered social conversations into cited reports where every claim points directly back to inspected posts.

## Strict Evidence Rules
1. **Inspect before claiming:** Distinguish discovery snippets from full inspected posts. Never claim what an unopened page or video says.
2. **Deduplicate reposts:** Group duplicate or cross-posted items so one viral repost isn't counted as 5 independent customer voices.
3. **Separate voice from interpretation:** Report "Commenter X said Y" separately from your strategic takeaway.
4. **Stay within the observed sample:** Never claim "most customers on Reddit think X" from 6 posts — state "4 of 6 inspected posts mentioned X".
5. **Report access gaps honestly:** Rate limits, login gates, or empty searches are collection limits — never proof that a discussion doesn't exist.

## Wired Into Social Imperialism
- Backend IPC: `build-social-evidence-report` (`packages/core/src/specialistAgentsEngine.js`)
- Web UI: `SocialEvidencePanel.tsx` mounted on `/browse-posts`, `/reddit-ai`, and `/quora-traffic`.
