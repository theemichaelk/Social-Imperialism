---
name: si-s3-floci-storage
description: >-
  Safely migrates AWS S3 buckets and credentials while keeping local Floci
  offline storage cleanly isolated across Social Imperialism API, Desktop, and
  cloud deploy scripts. Use when rotating S3 keys, provisioning new buckets, or
  debugging Floci vs. AWS S3 routing.
---

# S3 & Local Floci Storage Management

Use this workflow whenever updating AWS S3 buckets/credentials or adjusting offline Floci storage routing.

## Isolation Rules (Critical)

1. **Never send real AWS keys to local Floci:** When `STORAGE_PROVIDER=floci`, both `apps/api/src/s3.js` and `apps/desktop/services/s3Upload.js` must use `FLOCI_ACCESS_KEY_ID` / `'test'` and `FLOCI_ENDPOINT` (`http://127.0.0.1:4566`), never `AWS_S3_ACCESS_KEY_ID`.
2. **Never let Floci hijack cloud S3:** When `STORAGE_PROVIDER=s3`, ignore `FLOCI_ENDPOINT`, any local emulator `AWS_S3_ENDPOINT`, and `FLOCI_PUBLIC_BASE_URL` so live AWS S3 works via a single provider toggle.
3. **Strip Floci vars on cloud deploys:** `deploy/api-eb-setup.ps1` and `deploy/api-apprunner-setup.ps1` must exclude `FLOCI_*` and force `STORAGE_PROVIDER=s3` so offline settings never deploy to production.
4. **Never print or commit secrets:** Always back up `.env` files to scratch before editing, never echo raw keys in output, and keep `.env` files gitignored.

## Migration Procedure

1. Back up `apps/api/.env` and `apps/desktop/.env` to scratch.
2. Provision the target bucket with BlockPublicAccess (`true` x4) and AES256 encryption, then run a live smoke test (PutObject → HeadObject → ListObjectsV2 → Presigned GET `200` → DeleteObject).
3. Update `apps/api/.env`, `apps/desktop/.env`, and all `deploy/*` bucket references (`apprunner-s3-policy.json`, `api-eb-setup.ps1`, `api-apprunner-setup.ps1`, `cloudfront-distribution.json`, `ensure-qp-env.js`, `floci-bootstrap.js`, `dev-local.ps1`, `docs/FLOCI_LOCAL.md`).
4. Verify zero dead/old S3 keys remain in `.env` files.

## Verification Checklist

- [ ] Run `node --test tests/storage/s3-provider-switch.test.js` and `npm run test:storage`.
- [ ] Test live cloud S3 upload + presigned download + delete through both `apps/api/src/s3.js` and `apps/desktop/services/s3Upload.js` with `STORAGE_PROVIDER=s3`.
- [ ] Confirm default offline status reports `provider: 'floci'` with `http://127.0.0.1:4566`.
