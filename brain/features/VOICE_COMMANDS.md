# Mobile Voice Commands

**Audit accuracy rule (mandatory):** comply with [AUDIT_ACCURACY_RULE.md](./AUDIT_ACCURACY_RULE.md).

Admins and clients can tap the floating Voice Command button in the Social Imperialism mobile app, speak or type a request, preview the interpreted plan, and create the matching workspace item through the live API.

## Surfaces

- Mobile UX: `apps/mobile/components/VoiceCommandHost.tsx`, `VoiceCommandSheet.tsx`
- API: `POST /api/mobile/voice/transcribe`, `POST /api/mobile/voice/command`, `GET /api/mobile/voice/suggestions`
- Permissions: `apps/mobile/app.json`, `apps/mobile-ios/Info.plist`, `apps/mobile-android/app/src/main/AndroidManifest.xml`

## Role gates

- Client + Admin: post drafts, campaigns, video ideas, scheduled posts, leads, brands, Content Hub generation, analytics summaries
- Admin only: workspace/user summary, system health / THEE_MICHAEL Security Control status, admin broadcasts
