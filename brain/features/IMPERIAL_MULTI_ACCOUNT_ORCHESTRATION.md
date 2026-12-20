# Feature Blueprint: Imperial Multi-Account Isolation, Group Rooms & Encrypted Sync

Built natively across both **Social Imperialism Web SaaS** and **Windows Desktop (`v1.2.29`)**:

- **Account Hub (`/account-hub`):** Isolated Multi-Account Console with 1-Click Quick Create, 36-Account **Audit All**, **DeepSleep** RAM suspension/wake controls, Per-Account Proxy + Country Indicator Capsule + Active IP-Leak Guard (`HTTP/SOCKS5/VLESS/VMess/Trojan/SS/Hy2/TUIC`), isolated media folder mapping (`accounts/<id>/`), and Single-Account `AES-256-GCM` Export/Import.
- **Campaign Manager (`/campaign-manager`) & Live Cross-Room SSE:** Multi-Account **Group Room** with `@mention` Auto-Relay (auto-wakes DeepSleep profiles) and **Account-Badged Interactive Approval Cards** pushed instantaneously across rooms via `/api/events/stream`.
- **Settings (`/settings`):** **Encrypted WebDAV Auto-Sync (`AES-256-GCM`)** to any user-controlled WebDAV server (Nextcloud, ownCloud, Synology, Hetzner).
- **Windows Desktop (`v1.2.29`):** Native Electron `persist:si-profile-*` session partitions, real per-session `setProxy()` + optional local `sing-box` sidecar runner, and idle session DeepSleep cache unloading.
