---
id: drive-to-social-content-pipeline
title: Drive-to-Social Content Pipeline
stage: execute
triggers: drive-to-social content pipeline, drive-to-social-content-pipeline
gates: docs-first, draft-first, ai-label
description: "Create and review approval-gated Social Imperialism drafts with Drive-to-Social Content Pipeline."
---

# Drive-to-Social Content Pipeline

See [viral mechanics documentation](../../../docs/VIRAL_MECHANICS.md).

## Viral mechanics

- Create Drive-based drafts with `driveDraft`, or use `POST /api/suite/campaign-plans/:campaignId/content-review` with `operation: "drive-draft"`.
- At the morning approval gate, record explicit answers to the four questions with `reviewDriveDraft` or `operation: "drive-review"`. Passing the checklist does not itself approve or publish the draft.
- After publishing, record views, comments, shares and saves for each post with `POST /api/suite/campaign-plans/:campaignId/distribution-metrics`. Read medians from the same endpoint with GET.

## Shared editorial rules

- The first frame must say what happened or state the tension and be readable at phone size. Do not print template names on images.
- When a post has reference value, say specifically what to save it for, for example "Save this checklist for your next audit."
- Reject engagement bait, insults, broken or duplicated copy, and topics outside the account's lane.
- Personal brand covers tech, AI, platforms and security. TSBR Enterprises covers Texas B2B local SEO. Each other brand Page stays in its own niche.
- Use a layout no more than twice in any rolling seven posts on the same account.
- Before approval, ask: Is it clear in 2 seconds? Is it worth saving or quoting? Does it have zero cheap bait? Is it readable outside your bubble?

## Approval and footer rules

- New content remains a draft pending approval. Keep the existing morning approval step; scoring, linting and review do not approve, schedule or publish anything.
- Keep the personal-brand footer exactly as required: seven lines containing a single `.`, followed by `#fyp #reels #trendingpost #michaelk #tsbrenterprises`.
- Footer changes are allowed only as an A/B test that Michael has explicitly approved, with an experiment id. The control keeps the footer and the test variant omits it. Change only the footer, and compare medians across at least 10 posts per variant. Every variant remains a draft for approval.
- Keep the AI label enabled when uploading AI-made images to Facebook.
