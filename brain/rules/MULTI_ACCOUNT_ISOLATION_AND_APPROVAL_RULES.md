# Social Imperialism — Multi-Account Isolation, Leak Guard & Approval Rules

> Internal governance rules enforced by `multiAccountIsolationEngine.js`, `groupRoomOrchestrator.js`, `webdavEncryptedSync.js`, and `apps/desktop/services/desktopIsolationBridge.js`.

## 1. Zero Mixed-Session Invariant
- Never execute a task, publish action, or media save without binding an explicit `profileId`.
- All Desktop sessions must use `persist:si-profile-<profileId>` partitions; default Electron session storage must never hold multi-client social cookies.
- All Studio Batch & harvested assets save under isolated per-profile directories (`accounts/<profileId>/`).

## 2. Account-Badged Human-in-the-Loop Approval Boundary
- Sensitive actions require an interactive **Approval Card** carrying:
  - `profileId`, `handle`, `platform`, `proxyCountry`, `actionType`, `summary`, and originating `roomId`.
- Approval cards broadcast over `/api/events/stream` SSE so they remain visible across every Group Room and Dashboard tab where the profile is active until resolved (`approved` or `denied`).

## 3. Proxy Leak Guard & Multi-Protocol Node Rules
- Supported node schemes: `http://`, `https://`, `socks5://`, `vless://`, `vmess://`, `trojan://`, `ss://`, `hysteria2://`, `hy2://`, `tuic://`.
- When `leakGuardEnabled` is true, any profile whose live exit IP equals the host's direct IP or fails proxy connectivity is blocked (`status: 'leak_blocked'`) before execution.

## 4. Encryption at Rest & WebDAV Sync
- Portable profile exports and WebDAV backup payloads MUST be encrypted with `AES-256-GCM` using `PBKDF2-HMAC-SHA256` (100,000 iterations, random 16-byte salt, random 12-byte IV).
- Raw WebDAV passwords and passphrases are never echoed back by status APIs.
