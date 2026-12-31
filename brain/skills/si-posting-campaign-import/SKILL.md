# Skill: Posting Campaign Import into Social Imperialism

**Skill id:** `si-posting-campaign-import`
**Script:** `scripts/import-posting-campaigns.js`
**Test:** `node --test tests/import-posting-campaigns.test.js`
**Doc:** [docs/POSTING_CAMPAIGN_IMPORT.md](../../../docs/POSTING_CAMPAIGN_IMPORT.md)

## When to use

Use this when posts that are produced outside Social Imperialism (the daily Facebook puzzle series, the daily r/technology personal-brand posts, or another external pipeline) must live inside Social Imperialism as a campaign, wait for approval there, publish from there, and show up in its stats.

## What it does

Loads a JSON payload of campaigns and posts into one SI project and writes every store the SI UI reads:

| Store | UI surface |
|-------|------------|
| ProjectSetting `campaigns` | Campaign switcher, Campaign Manager (`/campaign-manager`) |
| ProjectSetting `scheduled_posts` | Campaign Manager scheduled posts, Brand Brain outbox approval, due-post scheduler |
| ProjectSetting `linkedAccounts_<campaignId>` | Campaign targets (copied from a source campaign; tokens never leave the DB) |
| ProjectSetting `brandBrainAutomation_si_outbox` | Brand Brain > Bridge & Outbox (`/brand-brain`) Approve / Approve & Publish / Reject |
| `ScheduledPost` table | Calendar planner (`/calendar`), Content Hub > Posts Board (`/content-hub?tab=posts`), reports (`/api/suite/reports/summary`) |

## Rules

1. Every imported post must be `status: "draft"` and `approvalStatus: "pending"`. The script refuses anything else. The due-post scheduler skips drafts, so nothing publishes until a person approves it.
2. Idempotent. A post matches by `id`, or by the natural key `campaignId | platform | scheduleTime | mediaUrl` (title if there is no media). Re-running updates the same posts and never duplicates them. Existing duplicates in the imported campaigns are collapsed, and an approved or published copy is kept.
3. Never downgrade a post that is approved, scheduled or published.
4. Approval: **Approve** in the Brand Brain outbox marks the row's `post_ids` as `approved`; the due-post scheduler then publishes each one at its scheduled time. **Approve & Publish** publishes right away. Publishing through `publish-post` records the post in `postHistory`, which feeds the dashboard stats.
5. Back up the `campaigns`, `scheduled_posts` and `brandBrainAutomation_si_outbox` settings and the `ScheduledPost` table before writing to production.
6. The running API caches ProjectSetting values in memory (`packages/core/src/prismaStore.js`). A direct database write to `scheduled_posts` can be overwritten by the next in-process save of that key. Check again a few minutes after an import.
7. Never print tokens or secrets. Do not deploy or push as part of an import.

## Command

```bash
node scripts/import-posting-campaigns.js --file <payload.json> --project <projectId> --dry-run
node scripts/import-posting-campaigns.js --file <payload.json> --project <projectId>
```

<!-- BOT_SKILL_SYNC_2026_12_31 -->
A later full-campaign reimport can overwrite a stored campaign plan that was edited in the app. Back up edited plans first.

Implementation note: this entry documents a workflow. Some referenced viral-mechanics code is on the `bots/chief-of-staff/viral-mechanics` branch of its originating SaaS and may not exist in this checkout. Check that the referenced files or routes exist before running them; otherwise apply the editorial steps manually and keep the result as a draft.

## Viral mechanics

- Run pre-import lint before writing any posts. Flag duplicated words, empty titles, link-only captions, a source brand that differs from the campaign brand, off-lane topics, engagement bait, unreadable first frames and overused layouts.
- `scripts/import-posting-campaigns.js` holds back flagged posts and lists them under `postsRejectedByLint`. Fix those posts and import them again. Use `--strict-lint` to abort the whole import if any post is flagged.
- Use `POST /api/suite/campaign-plans/:campaignId/content-review` with `operation: "lint"` to check posts through the API.
- Reimporting a campaign plan saves the previous plan under `campaignPlanBackup_<id>`. Existing approval checks and the requirement to stop the API before a direct import still apply.
- Accepted posts remain drafts pending approval.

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
