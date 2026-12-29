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
