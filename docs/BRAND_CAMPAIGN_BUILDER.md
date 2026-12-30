# Brand Campaign Builder

Script: `scripts/import-posting-campaigns.js` · Skill: `brain/skills/si-brand-campaign-builder/SKILL.md` · Test: `tests/si-full-campaigns.test.js` · Data: `data/campaigns/si-full-campaigns.json`

## Where each part is stored

| Store | Content | UI |
|---|---|---|
| `campaigns` | brandName, domain, description, tone, audience, UTMs, primaryLink, guidelines | /campaign-manager, /brand |
| `brandGuidelines_<id>` | voice, do/don't, samples | /brand |
| `keywords` | per-campaign terms | /keywords |
| `brandBrainAutomation_brand_brains` | pillars, hashtags, CTAs, targets | /brand-brain |
| `campaignPlan_<id>` | full plan and two-week calendar | stored for tooling; no UI panel yet |
| `scheduled_posts`, `ScheduledPost`, outbox | rendered drafts only | /brand-brain Bridge & Outbox, /calendar |

## Commands

```bash
node scripts/import-posting-campaigns.js --file data/campaigns/si-full-campaigns.json --project <id> --dry-run
node scripts/import-posting-campaigns.js --file data/campaigns/si-full-campaigns.json --project <id>
node scripts/import-posting-campaigns.js --file <payload-with-media.json> --project <id> --include-posts
```

Flags: `--include-held`, `--include-posts`, `--allow-unrendered`, `--overwrite`, `--include-live-keywords`.

Keywords are only written to paused, draft or pending-setup campaigns by default, because keywords feed the live-feed and automation workers. Every plan keeps its keyword list in `campaignPlan_<id>`.

## Limits
- Studio analytics and goals are project-wide for `camp_*` campaigns.
- Brand Brain automation attaches its own drafts to the active campaign.
- Calendar and Posts Board load only the earliest 250 and 1,000 rows.
- The publisher falls back to the first account on a platform when an id is unknown, so posts without a resolved linked account are not queued.
- TSBR Network, TSB News and Michael's personal campaign copy only their planned accounts from the TSBR campaign.
