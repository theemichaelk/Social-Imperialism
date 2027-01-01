# Bring-Your-Own Storage — Design

**Date:** 2026-12-19 · **Status:** Approved approach; Google scope decided · **Owner:** Michael (platform admin)

## 1. Intent

Each client account (Organization) can connect the cloud storage it already uses — Google Drive, OneDrive, Dropbox, or any S3-compatible bucket — and that storage becomes the **primary home for all of that organization's media**: uploads, renders, AI-generated images and video. Clients own their files; the platform stops paying to store them. The platform admin connects his own Google Drive first, as the first live test.

Why: data ownership is a selling point for clients, and it removes storage cost and liability from Social Imperialism.

## 2. Goals, non-goals, anti-goals

**Goals**
- One storage connection per Organization, chosen by the org's admin, used by every Project (brand) in it.
- Inside the connected storage, the app writes under `Social Imperialism/<Project name>/<folder>/<file>`.
- Providers in v1: every provider storageHub already offers — **Google Drive**, **OneDrive**, **Dropbox**, **Amazon S3**, **S3-compatible** (Cloudflare R2, Wasabi, Backblaze B2, DigitalOcean Spaces, MinIO), **WebDAV** (Nextcloud/ownCloud) and **Box** — now able to actually store media, not just connect.
- Every existing upload path (web `POST /api/upload`, desktop `upload-to-s3` IPC) lands files in the org's storage once connected.
- Media stays usable everywhere it is today: previews in the app, and publishing to social platforms that fetch media by URL.
- Admin can see each org's storage status (connected / broken / none, provider, account, last successful write).

**Non-goals (v1)**
- Per-project (per-brand) storage overrides.
- Moving existing files into the newly connected storage (a "migrate my files" action is a later feature).
- Two-way sync (files a client drops into the folder by hand do not appear in the app automatically).
- Using client storage for platform-owned artifacts (desktop release installers, logs, backups stay on platform storage).

**Anti-goals (would make this a failure even if it "works")**
- **Silent fallback:** when a client's storage is connected but broken, files must not quietly go to platform storage. That breaks "the client owns their data."
- Client credentials or tokens stored in plain text, logged, or returned to the browser.
- Making client files public to the whole internet to satisfy a platform's URL fetch. Links must be short-lived.
- Breaking orgs that never connect storage — they keep today's behaviour exactly.

## 3. Current state (what exists)

**Existing storage connections feature (must be kept and extended — AGENTS.md forbids removing features):**
- `apps/api/src/storageHub.js` (~590 lines) manages *connections only* — it can connect and health-test storage but never reads or writes media. Providers: `google_drive`, `onedrive`, `dropbox` (OAuth with PKCE), `amazon_s3`, `s3_compatible`, `webdav`, `box` (pasted token).
- Connections are stored as JSON in `OrgSetting` key `storage_hub`, many per org, one marked **default**. Secrets are sealed with AES-256-GCM, key derived from `JWT_SECRET` (with a hard-coded dev fallback).
- Routes in `apps/api/src/routes/imperialSuite.js` (~L1783–1831): `/storage/connections` GET/POST, `/test`, `/disconnect`, `/default`, `/storage/oauth/start`. `GET /api/oauth/callback` (server.js ~L206) routes `stg…` states back to `/settings?storage=…`.
- UI: `apps/web/src/components/suite/GoogleDrivePanel.tsx` in `settings/page.tsx`.
- Older path: `OrgSetting` key `google_drive` + `/storage/drive/*` routes, including `/storage/drive/import` (lists and downloads arbitrary Drive files). storageHub mirrors Google connections into it.
- Google OAuth client lookup (`googleApp()`): `GOOGLE_CLIENT_ID`/`SECRET` → `YOUTUBE_CLIENT_ID`/`SECRET` → `GOOGLE_CLIENTS_BUNDLE`. **None of these are set in `apps/api/.env` today.** Current Google scope requested: full `https://www.googleapis.com/auth/drive` + `userinfo.email`.

**Where media actually lives today:**
- The content library is the `contentLibrary` key-value store record managed by `apps/desktop/services/contentLibraryIpc.js` (`get-content-library`, `save-content-asset`, `delete-content-asset`, imports). Assets carry a `url` that may be a data URL or an external link. The web reaches it through the shared `/api/invoke` channel.
- Video Studio renders are written to local disk `apps/api/tmp/studio-renders` and served from `/api/studio-media`.
- The Prisma `MediaAsset`/`MediaFolder` tables exist but **nothing writes to them**.
- `SocialAccount.encryptedTokens` is in fact plain `JSON.stringify` (`persistEntities.js` ~L71) — a separate security bug, out of scope here but noted.

**Platform storage:**
- `apps/api/src/s3.js` resolves **one platform-wide** provider from env (`floci` | `s3` | `r2` | `none`) and exposes `uploadBuffer`, `uploadDataUrl`, `listUploads`, `getPresignedDownloadUrl`. `r2.js` handles Cloudflare R2.
- Upload entry points: `POST /api/upload` in `apps/api/src/server.js` (~line 390, `requireAuth`, `req.user.orgId` available) and the desktop IPC `upload-to-s3` in `packages/core/src/coreHandlers.js` (~line 73), which uses the desktop's own `services/s3Upload` with local credentials.
- DB (`packages/db/prisma/schema.prisma`): `Organization` → `Project` → `MediaFolder`/`MediaAsset`. `MediaAsset.url` is a plain text URL. `OrgSetting` is a key/value table per org. `SocialAccount.encryptedTokens` shows the existing pattern for encrypted credentials (written in `packages/core/src/persistEntities.js`).
- OAuth plumbing: `GET /api/oauth/callback` in `server.js` redirects to the web `/oauth/callback` page; `apps/api/src/oauth-console-setup.json` documents per-platform OAuth apps and env keys. **No Google OAuth client is configured yet** (`GOOGLE_CLIENT_ID` absent).
- Web has `/settings` and `/integrations` pages; `S3StatusPanel.tsx` shows the platform storage provider.

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | **In-house adapter layer, built on the existing storageHub**: storageHub keeps owning connections; we add read/write adapters per provider and route media writes to the org's default connection | Most code to write; no vendor fees; client files never pass through a third party; keeps the existing feature | **Chosen** |
| B | Paid unified file-storage API (one API for many providers) | Fastest to add providers; monthly cost; every client file transits the vendor; vendor lock-in | Rejected — conflicts with "client owns their data" |
| C | rclone sidecar | 70+ providers; its OAuth model is single-user/CLI, awkward for multi-tenant web sign-in | Rejected |

## 5. Design

### 5.1 Data model (extend storageHub, no new table)

*My call:* keep storageHub's `storage_hub` OrgSetting record as the source of truth and keep its multi-connection model. **The org's default connection is its media home** — that satisfies "one storage per client account" without removing the ability to hold several connections. Each connection record gains:
- `status` (`connected` | `error` | `revoked`), `lastError`, `lastOkAt`, `accountLabel` (some already exist — reuse)
- `rootRef` (provider id of the `Social Imperialism` root folder, or bucket prefix), plus a cache of per-project folder ids

Media references: content-library assets (and any other stored media) gain `storage: { connectionId, provider, key }` alongside `url`. Assets without `storage` are legacy/platform-stored and keep working. The unused Prisma `MediaAsset` table is not required for v1.

**Encryption (my call):** add a dedicated `STORAGE_ENCRYPTION_KEY` env var for sealing. On read, try it first, then fall back to the current `JWT_SECRET`-derived key and re-seal with the new key, so existing connections keep working and rotating `JWT_SECRET` no longer destroys stored credentials. Refuse to start in production if neither key is set (no hard-coded fallback).

### 5.2 Adapter interface

Adapters for **all seven storageHub providers** (Google Drive, OneDrive, Dropbox, Amazon S3, S3-compatible, WebDAV, Box), in `apps/api/src/storage/` (shared with desktop through `@si/core` if the builder prefers), each implementing:

```
put({ buffer, contentType, path }) -> { storageKey, sizeBytes }
get(storageKey) -> readable stream + contentType
remove(storageKey)
list(pathPrefix, { limit, cursor })
link(storageKey, { expiresInSeconds }) -> short-lived URL
test() -> { ok, accountLabel, error }
```

Folder creation for `Social Imperialism/<Project>/<folder>` happens inside `put` (create on first use, cache ids).

### 5.3 Routing

`resolveStorageForOrg(orgId)`:
1. Org has a default connection with status `connected` → that adapter.
2. Default connection exists but is `error`/`revoked` → **throw** a typed `StorageUnavailableError` (HTTP 409, "reconnect storage"). No fallback.
3. No connection → today's platform provider from `s3.js` (unchanged behaviour).

**Write paths to route through it (v1 scope, my call):**
- `POST /api/upload`.
- `save-content-asset` and the library import handlers: when an asset arrives as a data URL or a downloadable file, store the bytes in the org's storage and save the `storage` reference instead of embedding the data URL. External links stay links.
- Video Studio renders: after a render finishes in `tmp/studio-renders`, copy it to the org's storage and record the reference; the local file becomes a temporary cache.
- AI image/video outputs are covered wherever they are saved through the paths above; any AI output saved elsewhere is listed by the builder and routed the same way.

**Desktop (my call):** the shared `upload-to-s3` handler checks whether the caller has a SaaS org context — on the server's `/api/invoke` path that is the authenticated request's `orgId`; in the desktop app it is the signed-in SaaS session in the desktop store (`js/auth-session.js`). With an org context it uses `resolveStorageForOrg`; without one (local-only desktop use) it keeps today's local-credential behaviour. A signed-in session never silently uses local or platform credentials.

### 5.4 Serving files

- Previews: when the library or any list is read, each stored asset's `url` is filled with a freshly minted signed link (below). *Plan-time change:* the web app authenticates with a Bearer token, which `<img>`/`<video>` tags cannot send, so an auth-only preview route would not load; signed 24-hour links keep the UI unchanged.
- New route `GET /api/media/public?token=…` accepts a **signed, expiring token** (HMAC with a server secret, encodes org + connection + key) without login, for social platforms that must fetch media by URL. *My call:* the token is minted **at publish time** (not at schedule time) and lives **24 hours**, which covers platforms that fetch and process video asynchronously (Instagram, TikTok). Publishing code that currently passes `mediaUrl` swaps a `storage` reference for a freshly minted public URL just before calling the platform.
- S3-compatible connections may return a native presigned URL from `link()` instead of streaming.

### 5.5 Connecting (UX)

- The existing Settings storage panel (`GoogleDrivePanel.tsx`) is extended rather than replaced; it gains status, last successful write, "used for media" on the default connection, and the reconnect banner. Only members with role `owner` or `admin` may connect, disconnect or change the default (*my call*; signup assigns `owner` today). Platform-admin cross-org view is gated by the existing `isPlatformAdminEmail` check.
- Flow: pick a provider → connect → test (a real write + delete of a small file) → shows account label, status, last successful write, Disconnect.
- OAuth providers keep storageHub's existing `stg…` state + PKCE flow through `/api/oauth/callback`. Scopes: **Google `drive.file` + `userinfo.email`, with Google Picker for import (§9)**; OneDrive keeps `Files.ReadWrite` + `offline_access`; Dropbox access type is whatever the registered Dropbox app is set to (app folder recommended).
- S3-compatible / Amazon S3 / WebDAV / Box: storageHub's existing forms; "Test" now does a real write + delete. A form for endpoint, region, bucket, access key, secret, optional prefix; "Test" writes and deletes a small object before saving.
- Token refresh happens automatically; a refresh failure sets `status=error` and shows a banner to org admins ("Storage disconnected — reconnect to keep uploading").
- Platform admin view lists every org's storage status.

### 5.6 Security

- Credentials are encrypted at rest and never returned by any API; the UI only ever sees `provider`, `accountLabel`, `status`.
- No tokens or secrets in logs or error messages.
- Every media route checks that the asset's org matches the caller's org.
- Public links are short-lived signed tokens, never permanent public sharing on the client's drive.

## 6. Constraints

- Node/Express API (`apps/api`), Prisma DB (`packages/db`), Next.js web (`apps/web`), Electron desktop (`apps/desktop`) — build inside these; no new runtime services.
- Project rule (AGENTS.md): do not delete or override existing features; check the PRD before changing a feature. Platform storage (Floci/S3/R2) must keep working for orgs without a connection and for platform artifacts.
- Each OAuth provider needs a developer app registered by the platform owner (Google Cloud console, Microsoft Entra, Dropbox App Console) with redirect `https://www.socialimperialism.com/oauth/callback` (plus a localhost redirect for dev). The owner must sign in to those consoles himself.
- Google: `drive.file` is a non-sensitive scope and avoids Google's restricted-scope review. The full `drive` scope (requested today) is restricted: public use needs Google's app verification plus an annual third-party security assessment; until then the OAuth app is limited to 100 test users.

## 7. First live test (part of done)

1. Platform owner creates the Google OAuth web client in Google Cloud console (none is configured today — no `GOOGLE_*`, `YOUTUBE_*` or `GOOGLE_CLIENTS_BUNDLE` in `apps/api/.env`) and puts `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in `apps/api/.env`, with redirect `http://localhost:3000/oauth/callback` for dev and the production URL.
2. As admin (`theesaintmichael@gmail.com` / `michaelk@tsbrenterprises.com` org), connect Google Drive in Settings → Storage.
3. Upload an image and a short video from the web app → both appear in `My Drive/Social Imperialism/<Project>/…`, preview in the app, and a public link fetches them anonymously until it expires.
4. Revoke the app in Google account settings → next upload shows the reconnect banner and nothing goes to platform storage.

## 8. Left to the builder

- Exact module layout, and whether adapters live in `apps/api` or `packages/core`.
- Which SDKs to use per provider (official SDKs or raw REST).
- Encryption helper reuse vs. extraction, as long as it matches the existing `encryptedTokens` mechanism.
- Caching of folder ids, chunked/resumable uploads for large video, retry policy.
- UI styling, following existing Settings/Integrations patterns.
- Test strategy (adapter contract tests with fakes; one real Drive test behind an env flag).

## 9. Decided by owner (2026-12-19)

**Google Drive access level: narrow `drive.file` + Google Picker.** The app can only see files it created or files the user picks in Google's own file picker. No Google security review. The existing `/storage/drive/import` switches to the Google Picker (needs a Google API key / app id for the Picker alongside the OAuth client). Existing Google connections are asked to reconnect once.

Rejected: keeping full `drive` (would need Google verification and a yearly paid security assessment beyond 100 users).
