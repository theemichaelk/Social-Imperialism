---
id: high-engagement-facebook-puzzle-format
title: High-Engagement Facebook Puzzle Format
stage: execute
triggers: facebook puzzle format, high-engagement puzzle, puzzle post
routes: /content-library, /scheduler
gates: scope-confirmed, approval-checked, outcome-reported
description: "Produce attention-grabbing Facebook puzzle and riddle posts that invite genuine comments."
---

# High-Engagement Facebook Puzzle Format

## Purpose
Produce attention-grabbing Facebook puzzle and riddle posts that invite genuine comments.

## Workflow
1. Start from a proven puzzle layout with a clear challenge and answer key.
2. Vary words, background and character so each post is unique.
3. Write a curiosity-driven caption and keep the trap/answer notes in the manifest.

## Guardrails
- Keep secrets in the vault only; never write credentials into skills, docs or chat.
- Publishing, deploys and destructive actions stay approval-gated.

## Status
Related implementation: `data/viral-templates/registry.json`.

## Facebook AI label at upload

Use this when an image made or edited with AI is going to Facebook, on a personal profile or a Page.
1. After the final render, embed the IPTC XMP marker Iptc4xmpExt:DigitalSourceType = trainedAlgorithmicMedia. For a real photo that was edited or composited with AI, use compositeWithTrainedAlgorithmicMedia. Do not re-encode pixels. PNG, JPEG and WebP can carry the marker. If a local tagger is available, tag and then read the marker back. Tag only the final file, because re-rendering, re-saving, or some downloads can strip metadata. Verify again after a download.
2. Browser composer, for a personal profile or a Page posted through a signed-in browser: attach the tagged image, then turn on Add AI label before Post or Schedule. Record whether the control was turned on. If it is missing, note that and continue; the embedded marker still applies.
3. Graph API Page posts: upload the tagged bytes, then right after publishing set is_ai_generated=true on the Page post with Graph API v27.0. This is best-effort and must not fail or duplicate the publish.
4. When the publishing app already applies the label by default, leave it on. Turn it off for a post only when the image was not made or edited with AI.
5. Do not label images that were not made or edited with AI.

Apply this after rendering and QA, and again before the photo upload. Puzzle images that use AI-generated characters or backgrounds count as AI-made.
