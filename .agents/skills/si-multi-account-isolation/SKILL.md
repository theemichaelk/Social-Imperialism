---
name: si-multi-account-isolation
description: Social Imperialism's multi-account isolation, 36-account bulk health audit, DeepSleep memory suspension, Multi-Agent Group Room with @mention auto-relay, cross-room account-badged approval cards, per-account proxy/IP-leak guard, and AES-256-GCM WebDAV encrypted sync skill.
---

# Imperial Multi-Account Isolation & Orchestration Skill

Eliminate **mixed sessions** (tasks running under the wrong profile or approvals stalling unseen in background tabs) across both the **Web SaaS** and **Windows Desktop App**.

## 1. Strict Per-Account Profile Isolation
- Every brand/social/agent profile operates inside its own isolated namespace:
  - **Desktop (Electron):** `session.fromPartition('persist:si-profile-' + profileId)` with dedicated cookies, cache, storage, and per-account `setProxy()` rules.
  - **Web & API:** Dedicated `isolatedProfiles` registry with per-account standing rules, proxy node binding, country capsule, and separated media directory (`accounts/<profileId>/`).
- **1-Click Quick Create:** Provision an isolated profile with standing rules and optional proxy region in one action.
- **Bulk Audit (Up to 36 Profiles):** Concurrent bounded audit checking session health, proxy exit reachability, leak-guard compliance, and standing rules.

## 2. DeepSleep Memory Management
- Profiles transition `active` → `idle` → `deep_sleep` when unused past the idle threshold, reclaiming Desktop & worker RAM.
- Any incoming scheduled task, `@mention` relay, or manual click wakes the sleeping profile on demand.

## 3. Group Room, `@mention` Auto-Relay & Account-Badged Approval Cards
- Multiple isolated profiles collaborate in shared **Group Rooms**.
- `@handle` mentions automatically wake and forward context to the target profile (capped at `maxRelayDepth: 4` to prevent loops).
- **Interactive Approval Cards (Cross-Room Visibility):** Every high-impact action (publish, inbox reply, bulk campaign, Tier-2 paid AI) emits an approval card explicitly badged with the **originating profile handle, platform, proxy country, and action preview** and broadcasts over SSE (`/api/events/stream`) so it surfaces in every open Group Room and Dashboard view.

## 4. Per-Account Proxy, Country Capsule, IP-Leak Guard & AES-256 WebDAV Sync
- Supports HTTP/HTTPS/SOCKS5 plus multi-protocol node URIs (`VLESS`, `VMess`, `Trojan`, `Shadowsocks`, `Hysteria2`, `TUIC`) with optional Desktop `sing-box` sidecar binding.
- **Active IP-Leak Guard** verifies proxy exit IP differs from host IP and matches the target region before executing browser/publishing tasks.
- **AES-256-GCM WebDAV Auto-Sync & Single-Account Encrypted Export/Import** protect portable profile configs with user-held passphrases (`PBKDF2-SHA256`).
