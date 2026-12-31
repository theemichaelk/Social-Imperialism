# RSS Video Draft Route (`/api/rss-video`)

Approval-gated video drafts for the RSS -> Jogg.ai pipeline. The pipeline renders a short video for a new brand article, uploads it here, and creates a **pending draft** in the brand campaign. Nothing is approved, scheduled live, or published by this route. A person approves drafts in Brand Brain > Bridge & Outbox, as with imported campaigns.

Code: `apps/api/src/routes/rssVideo.js`, `packages/core/src/commando/sourcing/rssVideoDrafts.js`. Tests: `tests/rss-video-draft-route.test.js`.

## Enable

| Setting | Meaning |
|---|---|
| `SI_RSS_VIDEO_ENABLED=1` | Turns the route on. Any other value (default) returns `404 rss_video_disabled`, so the route is hidden while off. |
| `SI_RSS_VIDEO_TOKEN` | Narrow automation token. Send as `X-SI-RSS-Video-Token: <token>` or `Authorization: Bearer <token>`. Compared in constant time. If unset, token auth is refused. |
| `SI_RSS_VIDEO_PROJECT_ID` | Project for token calls. Falls back to `SOCIAL_IMPERIALISM_BRIDGE_PROJECT_ID`, then to the single active project. `X-Project-Id` overrides. |

A normal signed-in user session (`Authorization: Bearer <JWT>`) also works.

## Endpoints

### `GET /api/rss-video/state` (read-only)
Returns registered QP feeds (`qpRssAutoPost_feeds`), live exclusions, the RSS posted ledger (`qpRssAutoPost_postedLedger`), the separate video ledger (`rssVideo_videoLedger`), and each campaign with its video eligibility and own accounts.

### `POST /api/rss-video/media`
Upload a video or cover. Multipart field `file`, or JSON `{ "filename": "clip.mp4", "dataUrl": "data:video/mp4;base64,...", "kind": "video" }`. `kind` is `video` or `cover`. Returns the stored `url`.

### `POST /api/rss-video/drafts`
Creates the pending draft for one brand + article + optional variant. Idempotent on `campaignId` + normalized article URL + `variant`, plus each target platform and account (same normalization as the RSS ledger: lowercase host, no `www.`, no fragment, no trailing slash).

```json
{
  "campaignId": "camp_1798246660356",
  "articleUrl": "https://arlingtontexaslocalguide.com/blog/example/",
  "rssGuid": "optional-guid",
  "title": "Example article",
  "scheduleTime": "2027-01-05T18:00:00.000Z",
  "videoUrl": "/api/studio-media/rssvid_example.mp4",
  "variant": "short-9x16",
  "coverUrl": "/api/studio-media/rssvid_example.jpg",
  "firstComment": "Full article: https://arlingtontexaslocalguide.com/blog/example/",
  "targets": [
    { "platform": "facebook", "accountId": "<exact account id>", "caption": "Facebook caption" },
    { "platform": "youtube", "accountId": "<exact account id>", "caption": "YouTube caption" }
  ]
}
```

### Variants

`variant` is optional. Omitting it (or sending `null` or `"default"`) keeps the original behavior and the original `rssvid_` ids, so existing drafts are still updated in place.

Send a different variant for each cut that goes to the same platform, for example `"short-9x16"` and `"long-16x9"`. Any variant is accepted if it is 1-32 characters of letters, digits and hyphens, starting with a letter or digit (it is lowercased); anything else returns `400 variant_invalid`.

- Dedupe key: `<campaignId>|<normalized article URL>` for the default variant, and `<campaignId>|<normalized article URL>|variant:<variant>` for a named variant. Responses return it as `dedupeKey`.
- Ids: default `rssvid_<hash>_<platform>_<account hash>`; named `rssvid_<hash>_<variant>_<platform>_<account hash>`.
- Ledger: default drafts stay in `rssVideo_videoLedger[campaignId].items[normalized article URL]`. Named variants are in `rssVideo_videoLedger[campaignId].variants[variant][normalized article URL]`. Each entry stores `variant` and `dedupeKey`.
- The response and each returned post include `variant`. Named variants are also stored on the `scheduled_posts` record and in the `ScheduledPost` metadata.
- Creating, updating or removing targets for one variant never changes another variant. An approved or published variant does not lock a different variant.
- A default draft and a named variant are separate. Switching an existing default draft to `short-9x16` creates a new draft and leaves the default one as it is.

Each draft post stores `campaignId`, `accountId`, `strictAccountMatch: true`, `scheduleTime`, the platform caption, `firstComment`, `coverUrl`, `aiLabel`, `facebookAiLabel`, `isAiGenerated`, `isAiVideo`, `aiDisclosureConfirmed`, `status: "draft"`, `approvalStatus: "pending"`.

Writes go through the running API's cached handler store (the same store invoke handlers use), so later handler saves keep the drafts:
- `scheduled_posts` (due-post scheduler skips `draft`)
- `brandBrainAutomation_si_outbox` (one approval row per campaign per Chicago day, `rss_video_<campaignId>_<yyyymmdd>`)
- `ScheduledPost` table (Posts Board, calendar planner, reports), with the logical campaign id in `metadata`
- `rssVideo_videoLedger` (video ledger). `qpRssAutoPost_postedLedger` is never written.

## Refusals

| Code | HTTP | When |
|---|---|---|
| `rss_video_disabled` | 404 | Flag off |
| `invalid_token` / Unauthorized | 401 | Bad token or no session |
| `variant_invalid` | 400 | `variant` is not a valid variant name |
| `pending_drafts_only` | 422 | Request asks for a status other than draft or approval other than pending |
| `brand_excluded` | 409 | Chrystal Beauty, Chrystal Beauty Lazer, Chrystal Learning Center, CellStop HEB, Travelers Blog Site, or any brand in live `qpRssAutoPost_exclusions` |
| `campaign_paused`, `campaign_pending_setup`, `campaign_blocked`, `campaign_opted_out` | 409 | Campaign not open |
| `target_account_rejected` | 422 | Target account id is missing, not one of the campaign's own accounts, or not connected |

If an existing video post for the article and the same variant is approved, scheduled, or published, the route changes nothing and returns `locked: true`.

## Notes
- Account ids: campaign `targets` often have no `accountId`. The route then uses the campaign's `linkedAccounts_<campaignId>` entry with the same platform and name. `GET /state` lists the usable account ids.
- The Dec 29 campaign snapshot marks every brand campaign Paused. Paused campaigns are rejected until unpaused in SI.

## Review fixes (Dec 30 2026)

- Disabled route returns 404 instead of 503.
- Before every read or write, the route flushes and re-reads `scheduled_posts`, `brandBrainAutomation_si_outbox`, `rssVideo_videoLedger` and `campaigns` from the database, so a stale handler-cache copy cannot overwrite newer rows (including the imported `camp_*` drafts).
- The outbox is no longer truncated to 2000 rows.
- `ScheduledPost` table updates and deletes only touch rows whose id starts with `rssvid_` and whose metadata source is `rss_video_draft` (or unset). The route never calls `persistScheduledPosts`.
- Uploads are capped at 80 MB (`SI_RSS_VIDEO_MAX_UPLOAD_MB`), and `targets` at 10 entries. Prod has about 913 MB RAM and org storage copies read the whole file into memory.
- The capability manifest marks `/api/rss-video` as authenticated, because the router checks the token or session itself.
