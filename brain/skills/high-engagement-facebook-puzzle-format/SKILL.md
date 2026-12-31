---
id: high-engagement-facebook-puzzle-format
title: High-Engagement Facebook Puzzle Format
stage: execute
triggers: high-engagement facebook puzzle format, high-engagement-facebook-puzzle-format
gates: docs-first, draft-first, ai-label
description: "Create and review approval-gated Social Imperialism drafts with High-Engagement Facebook Puzzle Format."
---

# High-Engagement Facebook Puzzle Format

See [viral mechanics documentation](../../../docs/VIRAL_MECHANICS.md).

## Viral mechanics

- Keep the puzzle as the reason to comment, and give one puzzle per day a specific reason to save it or send it to a friend.
- Rotate layouts across the account's posts.
- Retire challenge pills that were used recently; avoid judgments such as "Only sharp minds".
- Replace vague prompts such as "be honest" with a concrete situation and a specific question.
- Use `planPuzzleDay`, or `POST /api/suite/campaign-plans/:campaignId/content-review` with `operation: "puzzles"`.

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
