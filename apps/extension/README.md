# Social Imperialism Companion (Chrome / Edge, Manifest V3)

Capture the social profile you have open — its style and top viral posts — or clip a single viral post straight into the Viral Format Deconstructor and the Categorized Viral Template Library.

## 1. Generate an extension token
1. Open Social Imperialism and go to **Create**, **Engagement**, **Library** or **Scheduler**.
2. In **Auto-Source & Publish**, open **Companion Chrome Extension** and click **Generate token**.
3. Copy the token. It is shown only once; the server stores only a SHA-256 hash. Use **Revoke** to disable it.

## 2. Load unpacked
- **Chrome:** open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose this `apps/extension` folder.
- **Edge:** open `edge://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose this `apps/extension` folder.

## 3. Connect and capture
1. Click the extension icon.
2. Enter the API base URL (default `https://socialimperialism.com`) and paste the token, then **Save connection**.
3. Open a public or signed-in profile and click **Capture Profile & Top Viral Posts**.
4. Open or select a viral post, choose a category (or leave **Auto-detect**), and click **Capture This Viral Post**.

## Permissions
- `activeTab`: read the current tab only after you click the extension.
- `scripting`: inject the on-demand capture reader into that tab (required for `activeTab` capture in Manifest V3).
- `storage`: keep the API base URL and token on this device.

No broad host permissions are requested. The extension pages use a strict Content Security Policy (no inline scripts, no `eval`).

## Package
```
node scripts/package-extension.js
```
Writes `extension-packages/social-imperialism-companion-<version>.zip`.
