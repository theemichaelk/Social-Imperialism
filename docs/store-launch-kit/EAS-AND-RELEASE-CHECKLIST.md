# Social Imperialism: EAS & Release Readiness Audit

Audited Dec 23, 2026 (CT) against \`theemichaelk/Social-Imperialism\` @ \`main\` (\`759c239\`). The Windows check on \`TheeMichaelLiquidCooling\` was read-only.

## 1. Current status

| Check | Status | Detail |
|---|---|---|
| \`apps/mobile/app.json\` | Present | Expo SDK 52 (\`expo ~52.0.46\`, RN 0.76.9), version 2.3.0, dark UI, scheme \`socialimperialism\` |
| iOS config (Expo) | OK | \`bundleIdentifier com.socialimperialism.mobile\`, \`buildNumber "23"\`, \`supportsTablet true\`, \`ITSAppUsesNonExemptEncryption false\`, background mode \`remote-notification\` |
| Android config (Expo) | OK | \`package com.socialimperialism.mobile\`, \`versionCode 23\`, adaptive icon background \`#020408\`, permissions RECEIVE_BOOT_COMPLETED, VIBRATE, POST_NOTIFICATIONS |
| EAS \`projectId\` | **Missing** | \`extra.eas.projectId\` is \`""\`. Push token registration calls \`getExpoPushTokenAsync({ projectId })\` when set. |
| \`apps/mobile/eas.json\` | Present | Profiles: development, preview (APK), production (\`autoIncrement\`). Env: API \`https://api.socialimperialism.com\`, web \`https://www.socialimperialism.com\`. \`appVersionSource: local\`. |
| EAS submit iOS | **Incomplete** | \`ascAppId: ""\`, \`appleTeamId: ""\` |
| EAS submit Android | Partial | \`track: "internal"\`. No \`serviceAccountKeyPath\`, so submission needs interactive login or a Play service-account JSON. |
| \`eas\` CLI on TheeMichaelLiquidCooling | Installed, **not logged in** | \`eas-cli/21.0.0\` at \`C:\Users\PC54\AppData\Roaming\npm\eas.ps1\` (21.0.1 available). \`eas whoami\` returned **"Not logged in"**. Node v26.14.0, npm 11.21.3. |
| Native iOS signing | **Missing team** | \`project.pbxproj\` uses Automatic signing with no \`DEVELOPMENT_TEAM\`. Version 2.3.0 (23), iOS 17.0, iPhone + iPad. |
| Native iOS icon | Replace | \`AppIcon.appiconset/icon-1024.png\` exists (single 1024 universal). Swap in \`app-store/icon-1024.png\`. |
| Native iOS privacy manifest | Partial | Declares Email Address and UserDefaults (CA92.1) only. See the privacy matrix in the listing doc. |
| Native Android release | Ready to sign | compileSdk/targetSdk 35, R8 on, signing from \`SI_ANDROID_KEYSTORE*\` env vars. Signed AAB already built and jarsigner-verified on the PC. |
| Native Android icons | Replace | Repo has legacy mipmaps only, with **no \`mipmap-anydpi-v26\` adaptive XML**. This kit adds adaptive XML and the \`#020408\` background color. |
| Account deletion URL | **Missing** | /account-deletion and /delete-account return 404 |
| Privacy / Terms / Contact | Live | /privacy, /terms, /contact, /support all return HTTP 200 |

## 2. Gaps to close before store submission

1. **Choose the shipping client per platform.** Expo \`apps/mobile\`, SwiftUI \`apps/mobile-ios\` and Compose \`apps/mobile-android\` all use \`com.socialimperialism.mobile\`.
2. **Expo/EAS projectId.** Log in to Expo, then run \`eas init\` to link or create the project. This fills \`extra.eas.projectId\`.
3. **Apple Developer Team ID** (10 characters) and **App Store Connect app ID** (\`ascAppId\`) for \`eas.json > submit.production.ios\`, plus a team for the native Xcode project.
4. **Payments policy on iOS.** The in-app Stripe web checkout / upgrade buttons risk rejection under Guideline 3.1.1. Decide whether to hide them on iOS or add IAP.
5. **Account deletion.** Publish a public deletion page and add an in-app entry point (Apple 5.1.1(v) and the Play Data safety deletion requirement).
6. **App Review demo account** credentials.
7. **Branded icons.** Wire this kit's icons into the repo, then rebuild the Android AAB and the iOS archive.
8. **Play service account** for non-interactive \`eas submit\` (only needed for the Expo route).

## 3. Ready-to-run commands

### Wire the new icons (after Michael approves a PR)
\`\`\`powershell
$Kit = "<path to social-imperialism-store-launch-kit on the PC>"
$Repo = "E:\OneDrive\Documents\Factory AI.02.20.26\Social Imperialism"
# Expo
Copy-Item "$Kit\expo-assets\icon.png","$Kit\expo-assets\splash-icon.png","$Kit\expo-assets\favicon.png" "$Repo\apps\mobile\assets\images\" -Force
Copy-Item "$Kit\expo-assets\adaptive-icon.png" "$Repo\apps\mobile\assets\images\android-icon-foreground.png" -Force
# Native iOS
Copy-Item "$Kit\app-store\icon-1024.png" "$Repo\apps\mobile-ios\SocialImperialism\Assets.xcassets\AppIcon.appiconset\icon-1024.png" -Force
# Native Android (legacy + adaptive foreground per density)
foreach ($d in 'mdpi','hdpi','xhdpi','xxhdpi','xxxhdpi') {
  Copy-Item "$Kit\android-res\mipmap-$d\*" "$Repo\apps\mobile-android\app\src\main\res\mipmap-$d\" -Force
}
New-Item -ItemType Directory -Force "$Repo\apps\mobile-android\app\src\main\res\mipmap-anydpi-v26" | Out-Null
Copy-Item "$Kit\android-res\mipmap-anydpi-v26\*" "$Repo\apps\mobile-android\app\src\main\res\mipmap-anydpi-v26\" -Force
# Merge ic_launcher_background into values (don't overwrite colors.xml)
Copy-Item "$Kit\android-res\values\ic_launcher_background.xml" "$Repo\apps\mobile-android\app\src\main\res\values\" -Force
\`\`\`
If you use the Expo route, also set \`"monochromeImage"\` only if a monochrome asset is kept. The existing \`android-icon-monochrome.png\` is the old design.

### Rebuild the signed Android AAB (native) on the PC
\`\`\`powershell
cd "E:\OneDrive\Documents\Factory AI.02.20.26\Social Imperialism\apps\mobile-android"
$env:JAVA_HOME = "C:\Users\PC54\jdks\jdk-17.0.21.1+2"
.\gradlew.bat clean :app:bundleRelease
& "$env:JAVA_HOME\bin\jarsigner.exe" -verify -certs app\build\outputs\bundle\release\app-release.aab
\`\`\`
The \`SI_ANDROID_KEYSTORE*\` user environment variables are already set on the PC.

### Expo / EAS route
\`\`\`powershell
cd "E:\OneDrive\Documents\Factory AI.02.20.26\Social Imperialism\apps\mobile"
eas login                 # Michael signs in to his Expo account (currently "Not logged in")
eas init                  # creates/links the project and writes extra.eas.projectId
eas whoami
npx expo config --type public
eas build --platform android --profile production
eas build --platform ios --profile production      # needs Apple Developer credentials
eas submit --platform android --profile production # internal track
eas submit --platform ios --profile production     # after filling ascAppId + appleTeamId
\`\`\`

### Native iOS archive (Mac with Xcode 15+)
\`\`\`bash
cd apps/mobile-ios
xcodebuild -project SocialImperialism.xcodeproj -scheme SocialImperialism \
  -configuration Release -destination 'generic/platform=iOS' \
  -archivePath build/SocialImperialism.xcarchive archive DEVELOPMENT_TEAM=<APPLE_TEAM_ID>
xcodebuild -exportArchive -archivePath build/SocialImperialism.xcarchive \
  -exportOptionsPlist ExportOptions.plist -exportPath build/export
\`\`\`

## 4. Pre-submission checklist

- [ ] Shipping client chosen for iOS and for Android
- [ ] New branded icons wired in and builds regenerated
- [ ] EAS login + projectId (Expo route only)
- [ ] Apple Team ID, ASC app record, ascAppId
- [ ] iOS payment-flow decision (hide web checkout vs IAP)
- [ ] Public account-deletion URL published and linked in-app
- [ ] Privacy manifest updated (native iOS) and App Privacy / Data safety forms filled from the listing doc
- [ ] Review demo account created
- [ ] Screenshots checked against real device captures
- [ ] Privacy policy URL, support URL and marketing URL entered in both consoles
