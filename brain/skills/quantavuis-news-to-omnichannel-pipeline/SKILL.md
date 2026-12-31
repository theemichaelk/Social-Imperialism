---
id: quantavuis-news-to-omnichannel-pipeline
title: Quantavuis News-to-Omnichannel Pipeline
stage: execute
triggers: quantavuis, news-to-omnichannel
routes: /content-library, /scheduler
gates: scope-confirmed, approval-checked, outcome-reported
description: "Turn daily trending news from social and web sources into reviewed content for omnichannel and podcast publishing."
---

# Quantavuis News-to-Omnichannel Pipeline

## Purpose
Turn daily trending news from social and web sources into reviewed content for omnichannel and podcast publishing.

## Workflow
1. Ingest daily trends and score cross-platform convergence.
2. Export to Excel or Google Sheets and generate content.
3. Pass review gates before omnichannel and podcast handoff.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
This playbook describes the workflow and hands off to the owning bot or product surface; registering it here does not mean every step is automated inside Social Imperialism.

## Facebook AI label at upload

Use this when an image made or edited with AI is going to Facebook, on a personal profile or a Page.
1. After the final render, embed the IPTC XMP marker Iptc4xmpExt:DigitalSourceType = trainedAlgorithmicMedia. For a real photo that was edited or composited with AI, use compositeWithTrainedAlgorithmicMedia. Do not re-encode pixels. PNG, JPEG and WebP can carry the marker. If a local tagger is available, tag and then read the marker back. Tag only the final file, because re-rendering, re-saving, or some downloads can strip metadata. Verify again after a download.
2. Browser composer, for a personal profile or a Page posted through a signed-in browser: attach the tagged image, then turn on Add AI label before Post or Schedule. Record whether the control was turned on. If it is missing, note that and continue; the embedded marker still applies.
3. Graph API Page posts: upload the tagged bytes, then right after publishing set is_ai_generated=true on the Page post with Graph API v27.0. This is best-effort and must not fail or duplicate the publish.
4. When the publishing app already applies the label by default, leave it on. Turn it off for a post only when the image was not made or edited with AI.
5. Do not label images that were not made or edited with AI.

Apply this when AI-made news key-art is posted to Facebook profiles or Pages.

<!-- BOT_SKILL_SYNC_2026_12_31 -->
Implementation note: this entry documents a workflow. Some referenced viral-mechanics code is on the `bots/chief-of-staff/viral-mechanics` branch of its originating SaaS and may not exist in this checkout. Check that the referenced files or routes exist before running them; otherwise apply the editorial steps manually and keep the result as a draft.

## Viral mechanics

- When a fresh topic is rising across multiple sources, create a live stance draft during the same run and hold it for approval. Review it within three hours.
- End generated articles with a checklist, table or steps and one debate question. Reuse that question in social posts.
- Lead social captions with the most surprising supported fact and put the link after the value.
- Turn guide articles into 5-7 portrait carousel pages when a saveable reference is useful.
- Record the distribution score beside SEO and readability grades.
- These capabilities are available through `lib/content-generator/viral-mechanics.ts` and the authenticated `POST /api/content-generator/distribution` route.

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

## Measurement

After an approved post is published, record impressions, replies, author replies, reposts, quotes, bookmarks or saves, shares, profile visits, follows, and negative feedback where available. Leave unavailable metrics as null rather than recording zero. Report medians per skill and per account. Scores are editorial heuristics, not forecasts of virality.
