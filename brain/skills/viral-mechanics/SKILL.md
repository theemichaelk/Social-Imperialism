---
id: viral-mechanics
title: Social Imperialism Viral Mechanics
stage: execute
triggers: viral mechanics, distribution mechanics, content lint, brand lanes
routes: /campaign-manager, /brand-brain
gates: docs-first, draft-first, ai-label
description: "Plan on-lane brand campaigns, lint and review social drafts, rotate formats, and record distribution metrics."
---

# Social Imperialism Viral Mechanics

- [Brand Campaign Builder](../si-brand-campaign-builder/SKILL.md)
- [Posting Campaign Import](../si-posting-campaign-import/SKILL.md)
- [Viral Format Deconstructor & Replicator](../viral-format-deconstructor-replicator/SKILL.md)
- [Drive-to-Social Content Pipeline](../drive-to-social-content-pipeline/SKILL.md)
- [High-Engagement Facebook Puzzle Format](../high-engagement-facebook-puzzle-format/SKILL.md)
- [Reddit-to-Personal-Brand Viral Post Pipeline](../reddit-to-personal-brand-viral-post-pipeline/SKILL.md)

## RSS posts

RSS drafts lead with the most surprising supported fact from the article. Put the link after the useful information. Rendered images show the brand but never the internal template name. The existing approval queue remains the default; this change does not enable automatic posting.

## Social Imperialism API

All routes below are authenticated and scoped to the active project.

| Route | Purpose |
| --- | --- |
| `POST /api/suite/campaign-plans/:campaignId/viral-plan` | Build and save a weekly draft plan; `dryRun: true` previews it |
| `POST /api/suite/campaign-plans/:campaignId/content-review` | Run `lint`, `drive-draft`, `drive-review`, `puzzles`, `reddit`, `layout-template` or `footer-experiment` |
| `POST /api/suite/campaign-plans/:campaignId/distribution-metrics` | Record metrics for a published post |
| `GET /api/suite/campaign-plans/:campaignId/distribution-metrics` | Read metrics and medians per skill and account |

## Shared editorial rules

- The first frame must say what happened or state the tension and be readable at phone size. Do not print template names on images.
- When a post has reference value, say specifically what to save it for, for example "Save this checklist for your next audit."
- Reject engagement bait, insults, broken or duplicated copy, and topics outside the account's lane.
- Personal brand covers tech, AI, platforms and security. TSBR Enterprises covers Texas B2B local SEO. Each other brand Page stays in its own niche.
- Use a layout no more than twice in any rolling seven posts on the same account.
- Before approval, ask: Is it clear in 2 seconds? Is it worth saving or quoting? Does it have zero cheap bait? Is it readable outside your bubble?

## Measurement

After an approved post is published, record impressions, replies, author replies, reposts, quotes, bookmarks or saves, shares, profile visits, follows, and negative feedback where available. Leave unavailable metrics as null rather than recording zero. Report medians per skill and per account. Scores are editorial heuristics, not forecasts of virality.

## Approval and footer rules

- New content remains a draft pending approval. Keep the existing morning approval step; scoring, linting and review do not approve, schedule or publish anything.
- Keep the personal-brand footer exactly as required: seven lines containing a single `.`, followed by `#fyp #reels #trendingpost #michaelk #tsbrenterprises`.
- Footer changes are allowed only as an A/B test that Michael has explicitly approved, with an experiment id. The control keeps the footer and the test variant omits it. Change only the footer, and compare medians across at least 10 posts per variant. Every variant remains a draft for approval.
- Keep the AI label enabled when uploading AI-made images to Facebook.
