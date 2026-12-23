# Social Imperialism — iOS (SwiftUI)

Native iOS client for the Social Imperialism SaaS API.

## Requirements

- macOS with Xcode 15+
- iOS 17+ deployment target

## Open in Xcode

1. Open `apps/mobile-ios/SocialImperialism.xcodeproj`.
2. Select a development team for signing.
3. Confirm bundle identifier `com.socialimperialism.mobile`.
4. Build and run on simulator or device. iPad layouts use the same campaign-scoped screens.

## API

Production default: `https://api.socialimperialism.com`

Override for local dev:

```bash
SI_API_URL=http://localhost:4000
```

Set in Xcode scheme → Run → Arguments → Environment Variables.

Every authenticated request sends `Authorization: Bearer` and `x-project-id` for the active campaign (`si_project_id` / `siActiveCampaignId`). Logical `camp_` ids are ignored.

## Tabs

| Tab | What it does |
|-----|----------------|
| Home | Campaign switcher + `get-dashboard-stats` |
| Create | Linked accounts, `generate-ai`, `publish-post`, `schedule-post` |
| Calendar | `get-scheduled-posts`, publish now, delete |
| More | Account Hub, Library, Prompt Vault, Design/Video Studio, Brand Brain, Keywords, Engage, SEO, Analytics, Scheduler, Settings |

Open registration is disabled on the API. New users subscribe and set a password on the web, then sign in here.

## Billing

Premium features gate when `billing.status !== "active"`. Checkout opens in `SFSafariViewController`.

Deep link returns: `socialimperialism://billing/success`.

## Store submission (macOS)

1. Set the Apple team and distribution certificate in Xcode.
2. Archive a Release build.
3. Upload to App Store Connect and complete privacy nutrition labels using `PrivacyInfo.xcprivacy`.
4. Provide a 1024×1024 icon (already in the asset catalog) and screenshots for iPhone and iPad.
