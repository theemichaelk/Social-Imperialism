#!/usr/bin/env node
/**
 * Sync .env + console OAuth accounts into the dedicated
 * "OAuth Console Accounts — Test Campaign".
 *
 * Usage:
 *   node apps/desktop/scripts/sync-oauth-campaign.js [--store <dir>] [--dry-run] [--activate] [--no-console-brands]
 *
 * Default store: the running desktop app's local store (%APPDATA%/desktop/storage),
 * falling back to %APPDATA%/Social Imperialism/storage.
 * Prints only campaign/account names and credential STATUS — never secret values.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { LocalStorage } = require('node-localstorage');
const sync = require('../../../packages/core/src/oauthCampaignSync');

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}
const has = (name) => process.argv.includes(name);

const repoRoot = path.join(__dirname, '..', '..', '..');
const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const candidates = [path.join(appData, 'desktop', 'storage'), path.join(appData, 'Social Imperialism', 'storage')];
const storeDir = arg('--store') || candidates.find((d) => fs.existsSync(path.join(d, 'campaigns'))) || candidates[0];

if (!fs.existsSync(storeDir)) {
  console.error('Store directory not found:', storeDir);
  process.exit(1);
}

const dryRun = has('--dry-run');
let backupDir = null;
if (!dryRun) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  backupDir = path.join(path.dirname(storeDir), 'storage-backup-oauth-campaign-' + stamp);
  fs.mkdirSync(backupDir, { recursive: true });
  for (const f of fs.readdirSync(storeDir)) {
    const src = path.join(storeDir, f);
    if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(backupDir, f));
  }
}

const store = new LocalStorage(storeDir);
const before = {
  campaigns: JSON.parse(store.getItem('campaigns') || '[]').map((c) => ({ id: c.id, brandName: c.brandName })),
  activeCampaignId: store.getItem('activeCampaignId') || null,
};

const result = sync.syncOauthAccountsCampaign(store, {
  envFiles: sync.defaultEnvFiles(repoRoot),
  activate: has('--activate'),
  dryRun,
  includeConsoleBrands: !has('--no-console-brands'),
});

const after = JSON.parse(store.getItem('campaigns') || '[]').map((c) => ({ id: c.id, brandName: c.brandName }));
console.log(JSON.stringify({
  storeDir,
  backupDir,
  dryRun,
  campaignsBefore: before.campaigns,
  campaignsAfter: after,
  activeCampaignBefore: before.activeCampaignId,
  result,
}, null, 2));
