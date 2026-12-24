# Social Imperialism: Store Listing & Compliance Kit (v2.3.0)

Prepared Dec 23, 2026 (CT) from \`theemichaelk/Social-Imperialism\` @ \`main\` (\`759c239\`), plus live checks of www.socialimperialism.com.
Every URL below was either found in the repo or checked live. Items marked **NEEDS ACTION** still have to be published or decided before submission.

---

## 0. Verified brand, URLs & platform facts

| Item | Value | Source |
|---|---|---|
| Product name | Social Imperialism | app.json, Info.plist, strings.xml |
| Tagline on official logo | "The Social Domination AI Automation Tool" | \`apps/web/public/logo.png\` (live at https://www.socialimperialism.com/logo.png) |
| Web meta description | "Discover, engage, publish, and automate across 14+ platforms from one mission control dashboard." | \`apps/web/src/app/layout.tsx\` |
| Background | \`#020408\` | theme.ts, Theme.kt, Theme.swift, colors.xml, web globals.css, splash |
| Accent cyan | \`#00d4ff\` | same |
| Accent purple | \`#b44aff\` | same |
| Mint accent | \`#00ffc8\` / success \`#00ff9d\` | globals.css / themes |
| Text / muted | \`#eef6ff\` / \`#7b94b8\` | themes |
| Logo emblem | Gold imperial crown with cyan circuit brain, cyan and gold laurel wreath, on deep navy | official web logo |
| Brand fonts | Orbitron (display), Exo 2 (body), JetBrains Mono | globals.css |
| Marketing site | https://www.socialimperialism.com | \`deploy/apex-dns-state.json\`, eas.json \`EXPO_PUBLIC_WEB_URL\` |
| API | https://api.socialimperialism.com | eas.json, build.gradle.kts |
| Mobile web app | https://www.socialimperialism.com/mobile/ | \`apps/mobile/scripts/deploy-mobile.ps1\` |
| Privacy policy | https://www.socialimperialism.com/privacy (HTTP 200) | \`apps/web/src/app/privacy/page.tsx\` |
| Terms | https://www.socialimperialism.com/terms (HTTP 200) | \`apps/web/src/app/terms/page.tsx\` |
| Support (in-app "Imperialism Brain", aimed at subscribers) | https://www.socialimperialism.com/support (HTTP 200) | \`apps/web/src/app/support/page.tsx\` |
| Contact (public, "Email Support") | https://www.socialimperialism.com/contact (HTTP 200) | \`apps/web/src/app/contact/page.tsx\` |
| Support email | theesaintmichael@gmail.com | \`apps/web/src/lib/founder.ts\` |
| Account deletion page | **None.** /account-deletion and /delete-account both return HTTP 404. The privacy policy says deletion requests go to the contact email. | live check + \`legalPages.ts\` |
| Bundle / package | \`com.socialimperialism.mobile\` on all three clients | app.json, pbxproj, build.gradle.kts |
| Version | 2.3.0 (iOS build 23, Android versionCode 23) | app.json, Info.plist, build.gradle.kts |
| Deep link scheme | \`socialimperialism://\` (billing return \`socialimperialism://billing/success\`) | Info.plist, AndroidManifest |

**Three mobile clients share the bundle ID.** \`apps/mobile\` is Expo/React Native, \`apps/mobile-ios\` is native SwiftUI, and \`apps/mobile-android\` is native Jetpack Compose. Only one binary per platform can be published under \`com.socialimperialism.mobile\`, so Michael has to pick which client goes to each store. The listing copy below is written to fit all three. The screenshots are styled after the Expo "Command Center" UI, whose tabs are Home, Browse, Content, Studio and More. The native apps use Home, Create, Calendar and More.

---

## 1. Apple App Store Connect

### Metadata

| Field | Value | Limit |
|---|---|---|
| App Name | Social Imperialism | 30 |
| Subtitle | AI Social Media Command | 30 |
| Primary Category | Business | |
| Secondary Category | Productivity | |
| Copyright | 2026 The Stone Builders Rejected LLC | |
| Support URL | https://www.socialimperialism.com/contact | |
| Marketing URL | https://www.socialimperialism.com | |
| Privacy Policy URL | https://www.socialimperialism.com/privacy | |

**Promotional Text** (max 170):
<!--PROMO-->
Run every brand from one dark-mode command center: AI drafts, multi-platform publishing, a content calendar, Brand Brain, Prompt Vault, SEO and analytics, on the go.
<!--/PROMO-->

**Keywords** (max 100, comma-separated, no spaces):
<!--KEYWORDS-->
social media,scheduler,AI writer,content calendar,multi-brand,agency,SEO,automation,planner,posts
<!--/KEYWORDS-->

**Description** (max 4000):
<!--DESC_APPLE-->
Social Imperialism is the mobile command center for AI-powered social media. Manage every brand campaign, draft posts with AI, publish or schedule across your linked accounts, and keep an eye on your content pipeline from iPhone or iPad.

MULTI-BRAND COMMAND CENTER
• Switch between brand campaigns, each with its own accounts, keywords, schedules and analytics
• See campaign pulse at a glance: scheduled posts, keywords, AI drafts and linked accounts
• Read the Imperial Brief and jump straight to what needs attention

AI POST COMPOSER & SCHEDULER
• Generate on-brand drafts from a short topic or brief
• Pick the linked accounts to post to
• Publish now or schedule for later
• Review AI reply drafts and publish the ones you approve

CONTENT CALENDAR & PUBLISHING QUEUE
• See upcoming scheduled posts for the active campaign
• Publish a scheduled post now, or remove it
• Check background scheduler status

BRAND BRAIN, PROMPT VAULT & CONTENT LIBRARY
• Keep each brand's voice, tone, audience, disallowed topics and sample messages
• Search, copy and reuse saved prompts from the Prompt Vault
• Store and reuse campaign assets in the Content Library

DISCOVERY, SEO & GROWTH
• Browse live social posts and scout conversations
• Manage campaign discovery keywords
• Run SEO tools for campaign search intelligence
• Track campaign analytics and leads
• Work the engagement queue

CREATIVE STUDIOS
• Design Studio templates and campaign renders
• Video Studio campaign video pipelines

BUILT FOR OPERATORS
• Dark-first interface designed for focus
• Secure on-device session storage
• Optional mission alerts for new AI drafts and campaign activity

ACCOUNT REQUIRED
Social Imperialism is a subscription service. Create your account and subscribe at https://www.socialimperialism.com, then sign in with the same email and password. Open registration is not available inside the app.

Support: https://www.socialimperialism.com/contact
Privacy: https://www.socialimperialism.com/privacy
Terms: https://www.socialimperialism.com/terms
<!--/DESC_APPLE-->

**What's New (v2.3.0):**
<!--WHATSNEW_APPLE-->
Social Imperialism 2.3.0 brings the mobile Command Center to iPhone and iPad.
• Multi-brand campaign switcher with campaign pulse on Home
• AI post composer with publish-now and scheduling for linked accounts
• Content calendar with publish-now and remove actions
• Brand Brain, Prompt Vault and Content Library
• Keywords, SEO tools, analytics and leads, engagement queue, Design Studio and Video Studio
• Optional push alerts for new AI drafts and campaign activity
• Polish and reliability improvements across sign-in, offline cache and billing status
<!--/WHATSNEW_APPLE-->

### App Privacy ("Nutrition Label") matrix, based on the code

Code reviewed: \`apps/mobile/package.json\` (no analytics, ads, crash or tracking SDKs), \`lib/push.ts\`, \`apps/api/src/routes/mobile.js\`, \`PrivacyInfo.xcprivacy\`, native AuthStore (Keychain / EncryptedSharedPreferences).

| Apple data type | Collected? | Linked to user? | Tracking? | Purpose | Evidence |
|---|---|---|---|---|---|
| Contact Info › Email Address | Yes | Yes | No | App Functionality | Login email (\`/api/auth/login\`); billing email sent to \`create-subscription-checkout\` |
| Contact Info › Name | Optional / Yes if stored | Yes | No | App Functionality | \`/api/auth/me\` can return \`user.name\` |
| Identifiers › User ID | Yes | Yes | No | App Functionality | Session token, user/org/campaign ids sent as Bearer + \`x-project-id\` |
| Identifiers › Device ID | Yes (Expo client only) | Yes | No | App Functionality | Expo push token + platform saved per org via \`POST /api/mobile/device-token\`. Native SwiftUI/Compose clients have no push code. |
| User Content › Other User Content | Yes | Yes | No | App Functionality | Posts, drafts, AI replies, prompts, library assets, brand guidelines, keywords |
| User Content › Customer Support | Only if user emails support | Yes | No | App Functionality | Contact email |
| Purchases › Purchase History | Yes (subscription status) | Yes | No | App Functionality | \`get-billing-plan\` shows plan and status; payment itself happens on the web checkout (Stripe) |
| Usage Data, Diagnostics, Location, Contacts, Browsing, Search History, Financial Info | No | n/a | No | n/a | No SDK or code collects these in the mobile clients |
| Tracking (ATT) | No | n/a | No | n/a | \`NSPrivacyTracking = false\` |

**Privacy manifest gap:** \`apps/mobile-ios/SocialImperialism/PrivacyInfo.xcprivacy\` declares only Email Address. Before submitting the native iOS app, add User ID and Other User Content (and Name, if stored) so the manifest matches the table above. Also confirm the manifest is part of the app target in the Xcode project. The Expo app's manifests come from its Expo modules.

### Age Rating questionnaire (suggested answers)
- Parental controls / age assurance: None
- Unrestricted web access: **Yes**. The apps open web pages in the browser or an in-app browser: billing checkout, web settings, integrations and support. The Browse feed also shows third-party social posts.
- User-generated content: **Yes**. Users create posts and replies, and the app shows public social posts from third-party platforms.
- Messaging and chat: No
- Advertising: No
- Social media / social feed features: Yes, if the new questionnaire asks about this. The app aggregates public posts and engagement.
- Mature themes, violence, sexual content, gambling, contests, horror, drugs, profanity: None in the app itself. Third-party feed content is covered by the UGC answer.
- Expected result: 13+ or higher, depending on Apple's current UGC rules. Check the calculated rating before you submit. If you want a lower rating, consider moderation notes for the Browse feed.

### App Review Notes (paste into "Notes")
<!--REVIEW_NOTES-->
Social Imperialism is a companion app for existing subscribers of the Social Imperialism web service (https://www.socialimperialism.com).

Demo account (required, since login is mandatory):
Email: [REVIEW DEMO EMAIL]
Password: [REVIEW DEMO PASSWORD]

Notes:
- Open registration is disabled in the app. Accounts are created on the website.
- The app manages the user's own social media campaigns: AI drafting, publishing/scheduling to accounts the user linked, calendar, brand guidelines, prompts, keywords, SEO tools and analytics.
- Push notifications are optional and can be turned off in More > Notifications (Expo client).
- Account deletion: users can request deletion by email at theesaintmichael@gmail.com, as described at https://www.socialimperialism.com/privacy. [Update this line if a dedicated deletion page or in-app option is added.]
- Contact: theesaintmichael@gmail.com
<!--/REVIEW_NOTES-->

### Apple compliance risks to resolve first
1. **Payments (Guideline 3.1.1 / 3.1.3).** All three clients open a web checkout created by \`create-subscription-checkout\`, which goes through Stripe on the API. iOS uses SFSafariViewController, and the Android paywall lists "Starter $49/mo" and "Growth $149/mo". An app that unlocks paid features through an external purchase flow, or links to one, is commonly rejected unless it qualifies for an exception, such as the multiplatform-service rule 3.1.3(b), where the app only lets users sign in to access content bought elsewhere and offers no purchase flow inside the app. **Decision needed:** remove or hide the in-app upgrade/checkout buttons on iOS and present the app as sign-in only, or add StoreKit in-app purchase.
2. **Account deletion (Guideline 5.1.1(v)).** Apps that support account creation must let users start account deletion in the app. The privacy policy currently routes deletion through email. Add an in-app "Delete account" entry, or at minimum a link in Settings to a deletion page.
3. **Demo credentials** for App Review.

---

## 2. Google Play Console

### Metadata

| Field | Value | Limit |
|---|---|---|
| App name | Social Imperialism | 30 |
| Category | Business (alternative: Productivity) | |
| Tags (choose up to 5) | Social networking tools, Business, Productivity, Marketing, Scheduling | |
| Contact email | theesaintmichael@gmail.com | |
| Website | https://www.socialimperialism.com | |
| Privacy Policy | https://www.socialimperialism.com/privacy | |

**Short description** (max 80):
<!--SHORT-->
AI social media command center: draft, schedule, and manage every brand.
<!--/SHORT-->

**Full description** (max 4000):
<!--DESC_PLAY-->
Social Imperialism is the mobile command center for AI-powered social media. Manage every brand campaign, draft posts with AI, publish or schedule across your linked accounts, and keep an eye on your content pipeline from your Android phone or tablet.

MULTI-BRAND COMMAND CENTER
• Switch between brand campaigns, each with its own accounts, keywords, schedules and analytics
• See campaign pulse at a glance: scheduled posts, keywords, AI drafts and linked accounts
• Read the Imperial Brief and jump straight to what needs attention

AI POST COMPOSER & SCHEDULER
• Generate on-brand drafts from a short topic or brief
• Pick the linked accounts to post to
• Publish now or schedule for later
• Review AI reply drafts and publish the ones you approve

CONTENT CALENDAR & PUBLISHING QUEUE
• See upcoming scheduled posts for the active campaign
• Publish a scheduled post now, or remove it
• Check background scheduler status

BRAND BRAIN, PROMPT VAULT & CONTENT LIBRARY
• Keep each brand's voice, tone, audience, disallowed topics and sample messages
• Search, copy and reuse saved prompts from the Prompt Vault
• Store and reuse campaign assets in the Content Library

DISCOVERY, SEO & GROWTH
• Browse live social posts and scout conversations
• Manage campaign discovery keywords
• Run SEO tools for campaign search intelligence
• Track campaign analytics and leads
• Work the engagement queue

CREATIVE STUDIOS
• Design Studio templates and campaign renders
• Video Studio campaign video pipelines

BUILT FOR OPERATORS
• Dark-first interface designed for focus
• Encrypted on-device session storage
• Optional mission alerts for new AI drafts and campaign activity

ACCOUNT REQUIRED
Social Imperialism is a subscription service. Create your account and subscribe at https://www.socialimperialism.com, then sign in with the same email and password. Open registration is not available inside the app.

Support: https://www.socialimperialism.com/contact
Privacy: https://www.socialimperialism.com/privacy
Terms: https://www.socialimperialism.com/terms
<!--/DESC_PLAY-->

**Release notes (v2.3.0, versionCode 23)** (max 500):
<!--RELNOTES_PLAY-->
Social Imperialism 2.3.0 brings the mobile Command Center to Android.
• Multi-brand campaign switcher and campaign pulse on Home
• AI post composer with publish-now and scheduling
• Content calendar with publish-now and remove
• Brand Brain, Prompt Vault, Content Library, Keywords, SEO tools, Analytics & Leads
• Design Studio and Video Studio
• Reliability and sign-in improvements
<!--/RELNOTES_PLAY-->

### Data safety form, based on the code

| Question | Answer | Notes |
|---|---|---|
| Does the app collect or share user data? | Yes, collects | |
| Encrypted in transit? | Yes | HTTPS only; \`usesCleartextTraffic="false"\` |
| Can users request deletion? | Yes, by email today | **NEEDS ACTION:** Play requires a web link where users can request account deletion. None exists yet (see below). |
| Personal info › Email address | Collected, not shared, required, App functionality + Account management | Login and billing email |
| Personal info › Name | Collected if provided, not shared, optional | user profile name |
| Personal info › User IDs | Collected, not shared, required | Account/org/campaign ids |
| Device or other IDs | Collected (Expo client), not shared | Expo push token registered per org |
| Messages / Other user-generated content | Collected, not shared | Posts, replies, prompts, brand guidelines |
| Photos and videos | Only if users save media assets in the Content Library. No device media permission is requested. | Android manifest declares only INTERNET and ACCESS_NETWORK_STATE |
| App activity / Analytics | Not collected by the mobile clients | No analytics SDK |
| Financial info | Not collected by the app | Payment happens on web checkout (Stripe/PayPal) |
| Data shared with third parties | No, from the mobile app's perspective. Content the user publishes is sent to the social platforms they linked, at their request. | Declare "shared" only if Play's definition applies to publishing on the user's behalf. Usually user-initiated transfers are exempt. |
| Ads | No | |

### Content rating (IARC) suggested answers
- Category: Utility, Productivity, Communication or Other
- Violence, sexuality, controlled substances, gambling: No
- User-generated content / users can interact or share content: **Yes**. Users publish posts and replies to social platforms.
- Shares user location: No
- Digital purchases: Yes, subscriptions exist, but they are bought on the web
- Unrestricted internet access: Yes, the app opens web links

### Account deletion URL check: **NEEDS ACTION**
- https://www.socialimperialism.com/account-deletion returns **404**
- https://www.socialimperialism.com/delete-account returns **404**
- The privacy policy says: "account deletion requests can be sent to our contact email."
- Play requires apps that allow account creation to provide (a) an in-app path to delete the account and (b) a web URL where users can request deletion. Suggested fix: publish \`/account-deletion\`, explaining the steps (email theesaintmichael@gmail.com from the account email, or use an in-app Settings option), what data is deleted, and how long it takes. Then add a "Delete account" link in the mobile Settings screens, which currently only offer billing, web settings and sign out.

### Other Play items
- Target SDK 35, min SDK 26 (native Android). The signed AAB already built on the PC: \`apps\mobile-android\app\build\outputs\bundle\release\app-release.aab\`.
- The current launcher icons in the repo are the older placeholders. Swap in \`android-res/\` from this kit and rebuild the AAB.
- Play App Signing: the upload key is \`C:\Users\PC54\keystores\social-imperialism-upload.jks\`.

---

## 3. Asset index (this kit)

| Asset | Path | Spec |
|---|---|---|
| Master icon | \`source/master-icon-1024.png\` | 1024×1024 RGB |
| App Store icon | \`app-store/icon-1024.png\` | 1024×1024 RGB, no alpha |
| Play icon | \`play-store/icon-512.png\` | 512×512 |
| Play feature graphic | \`play-store/feature-graphic-1024x500.png\` | 1024×500 RGB |
| Android launcher set | \`android-res/mipmap-*/\` + \`mipmap-anydpi-v26/\` + \`values/ic_launcher_background.xml\` | mdpi through xxxhdpi, plus adaptive foreground and #020408 background |
| Expo assets | \`expo-assets/\` | icon, adaptive-icon, splash-icon (1024), favicon (48) |
| iPhone 6.7" / Play phone screenshots | \`screenshots/iphone-6.7/01..05-*.png\` | 1290×2796 RGB |
| iPad Pro 13" screenshots | \`screenshots/ipad-13/01-*.png, 03-*.png\` | 2048×2732 RGB |

The screenshots are **designed promotional mockups** built from the app's real screen names, labels and features. The numbers and post text inside them are sample data. Before submitting, compare them with real device captures. Apple and Google both expect screenshots to reflect the actual app.
