---
id: distribution-physics-agent
title: Distribution Physics Agent
stage: execute
triggers: distribution physics agent
routes: /campaign-manager, /scheduler
gates: docs-first, approval-checked, outcome-reported
description: "Use when reviewing a social post before approval or comparing a published post with its predicted performance, scoring ten distribution mechanics and suggesting a stronger hook, image and discussion."
---

# Distribution Physics Agent

Score a social post before it goes to approval, propose a stronger version, and compare the prediction with measured results after publishing.

## Run

`python -m execution.distribution_physics post.json`

The input is a JSON file, or `-` for stdin. The output is JSON. Exit code 0 means no hard failure, 1 means at least one hard failure, and 2 means invalid input.

## Input

Supply `images` (or `image`), `caption`, `platform`, `account`, `brand_lane`, `planned_time`, and optionally `metrics`.

- Each image may be a local path or an object with `path`, `headline`, `width`, `headline_font_px`, `contrast_ratio`, `layout` and a human `readable` assessment. Remote images are not downloaded. Look at the actual image when readability cannot be determined from metadata.
- Use `brand_lane` values `personal-brand`, `tsbr`, or one or two topics specific to the brand.
- Supply `layout` and `recent_posts` to check format repetition.
- For a post-mortem, add `metrics`. Optional `baseline` supplies historical measurements for a numeric comparison.

## Score

Give 0, 1 or 2 points to each of ten mechanics, for a total out of 20:

| Mechanic | What earns 2 points |
| --- | --- |
| First-hour gate | The news or tension is in the first line and first frame |
| Signal hierarchy | The post gives a reason to reply, quote or share |
| Negative signals | No bait, insults or broken copy |
| Cluster clarity | The topic fits the account's one or two lanes |
| Cross-cluster bridge | An outsider understands it immediately |
| Dwell | The post has details, data or steps worth stopping for |
| Save value | It contains a reference, checklist or receipt |
| Quote and debate | It takes a specific stance or asks a two-sided question |
| Dark social | Someone has a reason to send it privately |
| Format freshness | The layout or angle differs from recent posts |

Hard failures: engagement bait, a link-only caption with no value, an off-lane topic, and a first frame that is unreadable at phone size. Fix every hard failure before sending the draft to approval, regardless of the total.

## Output

Return the score card, the weakest mechanic, a rewritten first frame and hook, a reason to save or share, and a debate question. Treat rewrites as suggestions and verify them against the source.

For early comments, use `draft_author_reply` to prepare a respectful reply through the Debate Agent within the first hour after publishing. The reply is also a draft.

After publishing, use `post_mortem` to compare predicted and actual replies, reposts, quotes, bookmarks and impressions. Use `median_report` for grouped results.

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

## Repository status

Documented operator playbook synced on 2026-12-31. No public website page was added by this sync.
PARTIAL: the referenced Python command originates in Autonomous Ghost. Check `execution/distribution_physics.py` before running it; otherwise score the ten mechanics manually.
