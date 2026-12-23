# Social Imperialism — Android (Jetpack Compose)

Native Android client for the Social Imperialism SaaS API.

## Requirements

- Android Studio Ladybug or newer
- JDK 17
- Android SDK 35

## Build & run

```bash
cd apps/mobile-android
./gradlew :app:assembleDebug
./gradlew :app:testDebugUnitTest
./gradlew :app:installDebug
```

## API

Production: `BuildConfig.API_BASE` = `https://api.socialimperialism.com`

Authenticated calls send `Authorization: Bearer` and `x-project-id` for the active campaign. Logical `camp_` ids are ignored.

## Tabs

| Tab | What it does |
|-----|----------------|
| Home | Campaign switcher + dashboard stats |
| Create | Linked accounts, AI generate, publish, schedule |
| Calendar | Scheduled posts for the active campaign |
| More | Account Hub, Library, Vault, Brand, Keywords, Engage, Design, Video, SEO, Analytics, Scheduler, Settings |

Open registration is disabled. Subscribe and set a password on the web, then sign in.

## Release signing

Release minify/R8 is enabled. Provide a keystore through environment variables before a Play upload:

```bash
export SI_ANDROID_KEYSTORE=/secure/si-release.jks
export SI_ANDROID_KEYSTORE_PASSWORD=...
export SI_ANDROID_KEY_ALIAS=socialimperialism
export SI_ANDROID_KEY_PASSWORD=...
./gradlew :app:bundleRelease
```

Without those variables, release builds stay unsigned so local CI can still compile.
