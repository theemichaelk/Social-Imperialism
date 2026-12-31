---
id: viral-format-deconstructor-replicator
title: Viral Format Deconstructor & Replicator
stage: execute
triggers: viral format deconstructor & replicator, viral-format-deconstructor-replicator
gates: docs-first, draft-first, ai-label
description: "Create and review approval-gated Social Imperialism drafts with Viral Format Deconstructor & Replicator."
---

# Viral Format Deconstructor & Replicator

See [viral mechanics documentation](../../../docs/VIRAL_MECHANICS.md).

## Viral mechanics

- Record which mechanic the source format wins on, such as save, debate or receipt, in the kit and template library.
- Keep the structure and change the surface: use an original headline, visuals and wording rather than copying another creator's post.
- Variations rotate across layouts. Prefer a layout this account has not used in the last week, and never use one layout more than twice in a rolling seven posts per account.
- Log template reuse in the template library and retire repeated hooks. Add a specific save or share reason.
- Implementation: `packages/core/src/commando/viralDeconstructor/` (`kitBuilder.js`, `pipeline.js`, `templateLibrary.js`, `variationGenerator.js`).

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
