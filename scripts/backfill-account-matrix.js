#!/usr/bin/env node
'use strict';

/**
 * One-time backfill: feed linked accounts from Account Hub into the Multi-Account
 * Operations Account Matrix so Brand Groups can pick members.
 * Idempotent. Dry-run by default; pass --apply to write.
 *
 * Usage:
 *   node scripts/backfill-account-matrix.js --store-dir <local storage dir> [--campaign <id>] [--apply]
 *   node scripts/backfill-account-matrix.js --store <store.json> [--apply --out <store.json>]
 *
 * Matrix rows are written under SI_COMMANDO_DATA_DIR (default <repo>/tmp/commando).
 * Point SI_COMMANDO_DATA_DIR at a local copy when testing. Never run against production.
 */
const fs = require('fs');
const path = require('path');
const svc = require('../apps/desktop/services/accountCampaignAssign');

function parseArgs(argv) {
  const out = { apply: false, campaigns: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--apply') out.apply = true;
    else if (a === '--dry-run') out.apply = false;
    else if (a === '--input' || a === '--store') out.input = argv[++i];
    else if (a === '--store-dir') out.storeDir = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--campaign') out.campaigns.push(String(argv[++i]));
    else if (a === '--org') out.organizationId = argv[++i];
    else if (a === '--project') out.projectId = argv[++i];
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

function openStore(args) {
  if (args.storeDir) {
    const dir = path.resolve(args.storeDir);
    return {
      kind: 'dir',
      getItem(k) { const p = path.join(dir, k); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; },
      setItem(k, v) { fs.writeFileSync(path.join(dir, k), String(v)); },
      _keys() { return fs.readdirSync(dir); },
    };
  }
  const data = JSON.parse(fs.readFileSync(path.resolve(args.input), 'utf8'));
  return {
    kind: 'file', data,
    getItem(k) { const v = data[k]; if (v == null) return null; return typeof v === 'string' ? v : JSON.stringify(v); },
    setItem(k, v) { data[k] = typeof v === 'string' ? JSON.parse(v) : v; },
    _keys() { return Object.keys(data); },
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.input && !args.storeDir)) {
    console.log('Usage: node scripts/backfill-account-matrix.js (--store-dir <dir> | --store <store.json>) [--campaign <id>] [--org <organizationId>] [--project <projectId>] [--dry-run | --apply]');
    process.exit(args.help ? 0 : 1);
  }
  const store = openStore(args);
  if (args.organizationId) store.organizationId = args.organizationId;
  if (args.projectId) store.projectId = args.projectId;
  const report = svc.syncLinkedAccountsToMatrix(store, { apply: args.apply, campaignIds: args.campaigns });
  console.log(JSON.stringify(report, null, 2));
}

if (require.main === module) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}
module.exports = { parseArgs };
