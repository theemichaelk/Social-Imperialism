# Bring-Your-Own Storage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make each organization's default storage connection (from the existing storageHub) the real home of its media — uploads, content library, renders — with no silent fallback, short-lived signed links for previews and publishing, and Google Drive narrowed to `drive.file` + Google Picker.

**Architecture:** storageHub keeps owning connections (OrgSetting `storage_hub`). A new `apps/api/src/storage/` package adds one adapter per provider behind a common interface, a resolver that picks the org's default connection, a media-ref format, and HMAC-signed media links. Every write path asks the resolver; every read/publish path turns refs into fresh signed URLs.

**Tech Stack:** Node.js (CommonJS), Express, Prisma (`@si/db`), `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (already deps), global `fetch`, `node:test`, Next.js/React (web).

**Spec:** `docs/superpowers/specs/2026-12-19-byo-storage-design.md`

## Global Constraints

- AGENTS.md: do not delete or override existing features. storageHub's seven providers (`google_drive`, `onedrive`, `dropbox`, `amazon_s3`, `s3_compatible`, `webdav`, `box`), multi-connection model, `defaultId`, paste-a-token option and `/storage/drive/*` routes all stay.
- No silent fallback: an org whose default connection is unhealthy gets `StorageUnavailableError` (HTTP 409), never platform storage.
- Orgs with no connection keep today's behaviour exactly (`apps/api/src/s3.js` platform provider).
- Folder layout inside client storage: `Social Imperialism/<Project name>/<folder>/<file>`.
- Google scopes: `https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email`.
- Secrets never returned by APIs, never logged, never in error messages.
- New env vars: `STORAGE_ENCRYPTION_KEY` (32+ chars), `MEDIA_LINK_SECRET` (optional; defaults to `STORAGE_ENCRYPTION_KEY`), `GOOGLE_PICKER_API_KEY`, `GOOGLE_PICKER_APP_ID` (Cloud project number). Document all four in `apps/api/.env.example`.
- Signed media links live 24 hours (`86400` s) and are minted at read/publish time.
- Only org members with role `owner` or `admin`, or platform admins (`isPlatformAdminEmail`), may connect, disconnect, retest or change the default.
- Tests: `node:test` files under `tests/storage/`; add `"test:storage": "node --test tests/storage/"` to root `package.json` and append `&& npm run test:storage` to `"test"`.
- Commits: conventional (`feat(storage): …`), stage only the files of the task (the working tree has ~300 unrelated uncommitted changes — never `git add -A`).

## Review Focus

1. **Large video uploads (hundreds of MB):** must not time out or buffer twice — S3 uses `@aws-sdk/lib-storage` `Upload` above 8 MB; Drive uses resumable upload above 5 MB. Tests in Tasks 2 and 3 pin the threshold switch.
2. **Project names with `/`, `\`, emoji, or 200+ chars:** folder segment is sanitized (`sanitizeSegment`) — test in Task 5.
3. **Refresh token revoked mid-use:** adapter throws `StorageAuthError`; resolver marks the connection `error` and the request returns 409 with "reconnect storage" — test in Task 5.
4. **Asset whose connection was disconnected:** `get-content-library` still returns the list; that asset gets `url: ''` and `storageMissing: true` instead of throwing — test in Task 7.
5. **Two concurrent uploads creating the same Drive folder:** Drive allows duplicate names; folder lookup-before-create plus an in-process per-path promise cache prevents duplicates — test in Task 3.

---

### Task 1: Dedicated storage encryption key

**Files:**
- Create: `apps/api/src/storage/crypto.js`
- Modify: `apps/api/src/storageHub.js:24-41` (`driveSecret`, `seal`, `open`), `:75-79` (`sealString`), `withSaved` (`:351-368`)
- Modify: `apps/api/src/routes/imperialSuite.js` (`sealToken`/`openToken` near `/storage/drive` routes) to use the same module
- Modify: `apps/api/.env.example`
- Test: `tests/storage/crypto.test.js`

**Interfaces:**
- Produces: `seal(value: any): string`, `open(payload: string): { value: any, needsRewrap: boolean }`, `sealString(text: string): string`, `openString(payload: string): { value: string, needsRewrap: boolean }`, `assertKeyConfigured(env = process.env): void` (throws in `NODE_ENV=production` when neither `STORAGE_ENCRYPTION_KEY` nor `JWT_SECRET` is set).

- [ ] **Step 1: Write failing tests** — `seal`→`open` round-trips with `STORAGE_ENCRYPTION_KEY` set (`needsRewrap === false`); a payload sealed with the legacy key (`sha256(JWT_SECRET)`) opens with `needsRewrap === true`; tampered payload throws; `assertKeyConfigured({ NODE_ENV: 'production' })` throws; with `STORAGE_ENCRYPTION_KEY` set it does not.
- [ ] **Step 2: Run** `node --test tests/storage/crypto.test.js` — expect FAIL (module missing).
- [ ] **Step 3: Implement** AES-256-GCM with key `sha256(STORAGE_ENCRYPTION_KEY)`; same byte layout as today (`iv(12) | tag(16) | ciphertext`, base64). `open` tries the new key, then the legacy `sha256(JWT_SECRET || 'si-dev-secret-change-in-production')` key. storageHub `withSaved` re-seals and `writeHub`s when `needsRewrap`. Call `assertKeyConfigured()` at the top of `apps/api/src/server.js`.
- [ ] **Step 4: Run** the test — PASS; run `npm test` — PASS.
- [ ] **Step 5: Commit** `feat(storage): dedicated storage encryption key with legacy rewrap`.

### Task 2: Adapter contract and S3 adapters

**Files:**
- Create: `apps/api/src/storage/errors.js`, `apps/api/src/storage/adapters/s3.js`, `apps/api/src/storage/adapters/index.js`
- Modify: `apps/api/package.json` (add `@aws-sdk/lib-storage` matching the existing `@aws-sdk/client-s3` major)
- Test: `tests/storage/adapter-s3.test.js`

**Interfaces:**
- Produces (`errors.js`): `class StorageAuthError extends Error` (credentials rejected/revoked), `class StorageUnavailableError extends Error` (`status = 409`, `code = 'STORAGE_UNAVAILABLE'`), `class StorageNotFoundError extends Error`.
- Produces (every adapter): `createAdapter(creds, deps = {}) -> { put({ buffer, contentType, path }) -> Promise<{ key: string, sizeBytes: number }>, get(key) -> Promise<{ stream: Readable, contentType: string }>, remove(key) -> Promise<void>, list(prefix, { limit = 100, cursor } = {}) -> Promise<{ items: { key, name, sizeBytes }[], cursor: string|null }>, link(key, { expiresInSeconds }) -> Promise<string|null>, test() -> Promise<{ ok: boolean, accountLabel: string|null, error: string|null }> }`. `path` is an array of segments (`['Social Imperialism', 'Brand', 'media', 'file.png']`).
- Produces (`adapters/index.js`): `getAdapter(providerId: string, creds, deps?)` mapping `amazon_s3` and `s3_compatible` → `s3.js` (other providers added in Tasks 3–4).
- `deps.client` lets tests inject a fake S3 client.

- [ ] **Step 1: Write failing tests** with a fake client recording commands: `put` sends `PutObjectCommand` with `Key === 'Social Imperialism/Brand/media/a.png'` under `creds.prefix` when set; a 9 MB buffer goes through `deps.Upload` (multipart) not `PutObjectCommand`; `link` returns a presigned URL string containing the key; `test()` performs a put + delete of `Social Imperialism/.si-healthcheck` and returns `ok: true`; a fake 403 maps to `StorageAuthError`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** using the same client options storageHub uses today (`region`, `endpoint`, `forcePathStyle: !!endpoint`). Multipart threshold: `8 * 1024 * 1024`.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(storage): adapter contract and S3 adapters`.

### Task 3: Google Drive adapter (`drive.file`)

**Files:**
- Create: `apps/api/src/storage/adapters/googleDrive.js`
- Modify: `apps/api/src/storage/adapters/index.js`
- Test: `tests/storage/adapter-gdrive.test.js`

**Interfaces:**
- Consumes: Task 2 contract and errors.
- Produces: `createAdapter(creds, { fetch, onTokenRefreshed } = {})` — `creds` is storageHub's sealed shape `{ accessToken, refreshToken, clientId, clientSecret }`. `onTokenRefreshed(newAccessToken)` lets the resolver re-seal. `key` = Drive file id. `link()` returns `null` (served via signed route).

- [ ] **Step 1: Write failing tests** with a fake `fetch`: `put` looks up then creates each missing folder (`mimeType = application/vnd.google-apps.folder`, `q` contains `'<parent>' in parents and name = '<seg>' and trashed = false`), then uploads with `uploadType=multipart`; a 6 MB buffer uses `uploadType=resumable`; two concurrent `put`s into the same new folder create it exactly once; a 401 triggers one refresh via `https://oauth2.googleapis.com/token` and a retry, calling `onTokenRefreshed`; a refresh returning `invalid_grant` throws `StorageAuthError`; `test()` creates and deletes a tiny file and returns `accountLabel` from `/drive/v3/about?fields=user`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Resumable threshold `5 * 1024 * 1024`. Folder-id cache: `Map` keyed by joined path, storing the in-flight promise.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(storage): Google Drive adapter`.

### Task 4: OneDrive, Dropbox, Box and WebDAV adapters

**Files:**
- Create: `apps/api/src/storage/adapters/onedrive.js`, `dropbox.js`, `box.js`, `webdav.js`
- Modify: `apps/api/src/storage/adapters/index.js`
- Test: `tests/storage/adapter-rest.test.js`

**Interfaces:**
- Consumes: Task 2 contract; same `{ fetch, onTokenRefreshed }` deps as Task 3.
- Produces: four `createAdapter` implementations. Keys: OneDrive item id; Dropbox path (`/Social Imperialism/...`); Box file id; WebDAV relative path. `link()`: Dropbox `files/get_temporary_link` (4 h), others `null`.

- [ ] **Step 1: Write failing tests** (one `describe` per provider, fake `fetch`): OneDrive `put` uses `PUT /me/drive/root:/<path>:/content` for ≤4 MB and an upload session above; Dropbox `put` posts `/2/files/upload` with `Dropbox-API-Arg` `{"path":"/Social Imperialism/Brand/media/a.png","mode":"add","autorename":true}`; Box creates folders via `/2.0/folders` and uploads to `upload.box.com/api/2.0/files/content`; WebDAV issues `MKCOL` for each missing segment then `PUT`; each maps 401 (after refresh where a refresh token exists) to `StorageAuthError`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** OneDrive/Dropbox refresh with the stored `clientId/clientSecret/refreshToken` against the token endpoints storageHub already uses. Box and WebDAV have no refresh (pasted token / basic auth).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(storage): OneDrive, Dropbox, Box and WebDAV adapters`.

### Task 5: Resolver, media refs and connection status

**Files:**
- Create: `apps/api/src/storage/index.js`, `apps/api/src/storage/refs.js`
- Modify: `apps/api/src/storageHub.js` (export `readHub`, `writeHub`, `withSaved`; add status fields in `rememberConnection`/`retest`; `publicConnection` adds `status`, `lastOkAt`, `lastError`, `usedForMedia`)
- Test: `tests/storage/resolver.test.js`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces (`refs.js`): `makeRef(connectionId: string, key: string): string` → `"sto:<connectionId>:<base64url(key)>"`; `parseRef(ref): { connectionId, key } | null`; `isRef(value): boolean`; `sanitizeSegment(name: string): string` (strip `/ \ : * ? " < > |` and control chars, collapse spaces, trim dots, max 120 chars, fallback `"Untitled"`).
- Produces (`index.js`): `pickMediaConnection(hub) -> { kind: 'connection', row } | { kind: 'platform' } | { kind: 'unavailable', row }` (pure); `async resolveStorageForOrg(orgId) -> { kind: 'connection', row, adapter } | { kind: 'platform' }` — throws `StorageUnavailableError` for `unavailable`; `async storeMedia({ orgId, projectName, folder = 'media', filename, buffer, contentType }) -> { ref: string|null, url: string|null, sizeBytes }` (connection → `ref`; platform → existing `s3.uploadBuffer` → `url`); `async openMedia(orgId, ref) -> { stream, contentType }`; `async markConnection(orgId, connectionId, { ok: boolean, error?: string })` sets `status` (`connected`/`error`), `lastOkAt`, `lastError` (message only, no secrets) and `healthy`.

- [ ] **Step 1: Write failing tests** for the pure parts: `pickMediaConnection({ defaultId: null, connections: [] }).kind === 'platform'`; default healthy → `connection`; default with `healthy: false` → `unavailable` (never `platform`); `makeRef`/`parseRef` round-trip a Drive id and an S3 key with slashes; `sanitizeSegment('A/B\\C 🚀  ')` → `'A B C 🚀'`; 300-char name → 120 chars. With injected hub/adapter fakes: an adapter throwing `StorageAuthError` makes `storeMedia` call `markConnection(..., { ok: false })` and rethrow `StorageUnavailableError`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** `index.js` takes an optional `deps` object (`readHub`, `writeHub`, `withSaved`, `getAdapter`, `platformUpload`) defaulting to the real modules so tests can inject. On successful `put`, call `markConnection(..., { ok: true })` at most once a minute per connection.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(storage): org storage resolver, media refs and status`.

### Task 6: Signed media links and serving route

**Files:**
- Create: `apps/api/src/storage/links.js`, `apps/api/src/routes/media.js`
- Modify: `apps/api/src/server.js` (mount `app.use('/api/media', require('./routes/media'))` **before** auth-only routers; the route itself does its own checks)
- Test: `tests/storage/links.test.js`

**Interfaces:**
- Consumes: Task 5 `openMedia`, `parseRef`.
- Produces: `mintMediaUrl({ orgId, ref, ttlSeconds = 86400, now = Date.now() }) -> string` → `${API_PUBLIC_URL}/api/media/public?t=<token>`; `verifyMediaToken(token, { now, ignoreExpiry = false }) -> { orgId, ref } | null`; `refreshMediaUrl(url: string) -> string` (if the URL is one of ours, re-mint from its payload even if expired; otherwise return unchanged); `isMediaUrl(url): boolean`. Token = base64url(JSON `{o, r, e}`) + `.` + base64url(HMAC-SHA256). Secret: `MEDIA_LINK_SECRET || STORAGE_ENCRYPTION_KEY`. Base URL: `API_PUBLIC_URL || WEB_URL`.
- Route: `GET /api/media/public?t=` — no login; 403 on bad signature, 410 on expired, 409 when storage unavailable, else streams with `Content-Type` and `Cache-Control: private, max-age=3600`.

- [ ] **Step 1: Write failing tests:** minted token verifies to the same `{ orgId, ref }`; after `ttl + 1` s `verifyMediaToken` returns `null` but `{ ignoreExpiry: true }` returns the payload; flipped signature byte → `null`; `refreshMediaUrl` of an expired minted URL returns a different URL that verifies; `refreshMediaUrl('https://cdn.example.com/x.png')` is unchanged.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** with `crypto.timingSafeEqual` for the signature check.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(storage): signed media links and public media route`.

### Task 7: Route uploads and the content library through org storage

**Files:**
- Modify: `apps/api/src/server.js:~390` (`POST /api/upload`)
- Modify: `packages/core/src/coreHandlers.js:73-77` (`upload-to-s3`)
- Modify: `apps/desktop/services/contentLibraryIpc.js` (`save-content-asset`, `get-content-library`, import handlers that produce data URLs)
- Modify: `apps/desktop/services/infographicGenerator.js:~311` and other writers into `apps/api/tmp/studio-renders` (copy finished output via `storeMedia`)
- Test: `tests/storage/write-paths.test.js`

**Interfaces:**
- Consumes: Task 5 `storeMedia`, `isRef`; Task 6 `mintMediaUrl`.
- Org context: in invoke handlers use `store._invokeContext?.orgId` (set by `packages/core/src/index.js:271-275`); project name from the active project. No `orgId` (pure desktop) → current behaviour unchanged.
- Asset shape: content-library assets gain optional `storage: { ref: string, provider: string }`; `url` keeps external links or platform URLs.

- [ ] **Step 1: Write failing tests** (fake store with `_invokeContext: { orgId: 'org1' }`, injected `storeMedia` fake): `save-content-asset` with `url: 'data:image/png;base64,…'` saves `storage.ref` and an empty `url` (no data URL persisted); `get-content-library` returns that asset with `url` starting `…/api/media/public?t=`; an asset whose ref's connection is gone returns `url: ''`, `storageMissing: true` and the list still loads; with `_invokeContext: null` the data URL is stored as today; `upload-to-s3` with org context returns `{ ref, url }` from `storeMedia`; `StorageUnavailableError` propagates as a 409 from `POST /api/upload`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Keep existing handler signatures and return shapes; only add fields. `POST /api/upload` maps `StorageUnavailableError` to `res.status(409).json({ error: 'Storage disconnected — reconnect it in Settings → Storage.', code: 'STORAGE_UNAVAILABLE' })`.
- [ ] **Step 4: Run** the test and `npm test` — PASS.
- [ ] **Step 5: Commit** `feat(storage): route uploads, library and renders to org storage`.

### Task 8: Fresh links at publish time

**Files:**
- Modify: `apps/desktop/services/calendarIpc.js:45` (`executePublishPost`)
- Test: `tests/storage/publish.test.js`

**Interfaces:**
- Consumes: Task 6 `refreshMediaUrl`, `mintMediaUrl`; Task 5 `isRef`.

- [ ] **Step 1: Write failing tests:** `executePublishPost({ mediaUrl: <expired minted URL> })` passes a freshly minted, valid URL to the platform publisher (inject the publisher); `mediaUrl` that is a raw `sto:` ref is minted; an external URL passes through unchanged.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** — one normalisation call at the top of `executePublishPost`, applied to `mediaUrl` and every entry of `mediaUrls` if present.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(storage): mint fresh media links at publish time`.

### Task 9: Google `drive.file` scope and Google Picker import

**Files:**
- Modify: `apps/api/src/storageHub.js:439` (scope), `rememberConnection` (store `scope` on the row)
- Modify: `apps/api/src/routes/imperialSuite.js` `/storage/drive/import` (require `fileId`; drop the "first file in Drive" listing) and add `GET /storage/drive/picker-config`
- Modify: `apps/web/src/components/suite/GoogleDrivePanel.tsx` (Picker button)
- Test: `tests/storage/gdrive-scope.test.js`

**Interfaces:**
- Produces: `GET /api/suite/storage/drive/picker-config` → `{ apiKey, appId, accessToken }` for the org's default healthy Google connection (403 otherwise). Connections without `scope` containing `drive.file` are returned by `listForOrg` with `needsReconnect: true`.

- [ ] **Step 1: Write failing tests:** `startOAuth` URL `scope` param equals `https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email`; a stored row without `scope` lists `needsReconnect: true`; `/storage/drive/import` without `fileId` returns 400.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Web: load `https://apis.google.com/js/api.js`, build a `google.picker.PickerBuilder` with `setOAuthToken`, `setDeveloperKey`, `setAppId`; on pick, POST `{ fileId }` to `/storage/drive/import`. Picker access grants `drive.file` access to the picked file.
- [ ] **Step 4: Run** — PASS; `npx tsc --noEmit -p apps/web/tsconfig.json` — no errors.
- [ ] **Step 5: Commit** `feat(storage): narrow Google scope to drive.file with Picker import`.

### Task 10: Signed-in desktop uploads go through the API

**Files:**
- Modify: `packages/core/src/coreHandlers.js` (`upload-to-s3`, desktop branch)
- Modify: the main-process session source behind the IPC call at `apps/desktop/js/auth-session.js:134` (expose `getSaasSession(): { token, apiBase } | null` to main)
- Test: `tests/storage/desktop-upload.test.js`

**Interfaces:**
- Consumes: `POST /api/upload` from Task 7.

- [ ] **Step 1: Write failing tests** (inject `getSaasSession` and `fetch`): with a session, `upload-to-s3` POSTs to `${apiBase}/api/upload` with `Authorization: Bearer <token>` and never calls local `s3Upload.uploadDataUrl`; a 409 response rejects with the API's message (no local fallback); without a session it calls local `s3Upload.uploadDataUrl` as today.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(storage): route signed-in desktop uploads through the API`.

### Task 11: Storage panel status, role gate and admin overview

**Files:**
- Modify: `apps/api/src/routes/imperialSuite.js:1783-1840` (storage routes: role gate)
- Create: `apps/api/src/storage/access.js`
- Modify: `apps/api/src/routes/admin.js` (add `GET /storage-status`)
- Modify: `apps/web/src/components/suite/GoogleDrivePanel.tsx`
- Test: `tests/storage/access.test.js`

**Interfaces:**
- Produces: `canManageStorage({ role, email }): boolean` (true for `owner`, `admin`, or `isPlatformAdminEmail(email)`); `requireStorageManager` Express middleware looking up `OrganizationMember` for `req.user.userId` + org → 403 `{ error: 'Only workspace owners and admins can change storage.' }`.
- Produces: `GET /api/admin/storage-status` (platform admin only) → `[{ orgId, orgName, provider, accountLabel, status, lastOkAt, lastError }]` (no secrets).
- UI: each connection shows status, "Used for media" on the default, last successful write; a red banner when the default is `error` ("Storage disconnected — reconnect to keep uploading"); `needsReconnect` badge; the sign-in email hint defaults to the signed-in user's email (the hard-coded `ADMIN_EMAILS` list is shown only to platform admins).

- [ ] **Step 1: Write failing tests:** `canManageStorage({ role: 'member', email: 'x@y.z' }) === false`; `owner` and `admin` → true; `theesaintmichael@gmail.com` with role `member` → true.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement**; apply `requireStorageManager` to POST storage routes only (GET stays open to members so they can see status).
- [ ] **Step 4: Run** — PASS; web type check — no errors.
- [ ] **Step 5: Commit** `feat(storage): storage status UI, role gate and admin overview`.

### Task 12: First live test — admin Google Drive

Manual, with the owner. No code unless a defect is found (then fix with a failing test first).

- [ ] **Step 1: Owner creates Google Cloud credentials** (owner signs in himself): OAuth client type *Web application*; redirect URIs `http://localhost:3000/oauth/callback` and `https://www.socialimperialism.com/oauth/callback`; enable Google Drive API and Google Picker API; create an API key restricted to Picker API and the two origins; note the project number. Put `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_PICKER_API_KEY`, `GOOGLE_PICKER_APP_ID`, `STORAGE_ENCRYPTION_KEY` (≥32 random chars) in `apps/api/.env`.
- [ ] **Step 2:** `npm run dev`, sign in as the admin, Settings → Storage → Google Drive → sign in with `theesaintmichael@gmail.com`. Expected: connection listed as healthy, default, "Used for media".
- [ ] **Step 3:** Upload an image and a short video in the content library. Expected: both under `My Drive/Social Imperialism/<Project>/media/`; previews load; copying the preview URL into a private browser window loads the file.
- [ ] **Step 4:** Revoke the app at myaccount.google.com/permissions, upload again. Expected: 409 + red reconnect banner; nothing new in platform storage (`npm run floci:*` bucket listing unchanged).
- [ ] **Step 5:** Reconnect; record results in `docs/superpowers/specs/2026-12-19-byo-storage-design.md` §7.
