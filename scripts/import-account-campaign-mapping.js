#!/usr/bin/env node
'use strict';

/**
 * Bulk account -> campaign mapping import.
 *
 * Accepts the account matrix CSV format: name,handle,platform,group,market,language,dailyCap
 * (group = target campaign / brand), or account,campaign columns.
 *
 * Dry-run by default. Nothing is written unless --apply is passed.
 * Additive and idempotent: accounts are attached to campaigns; nothing is removed or re-authenticated.
 *
 * Usage:
 *   node scripts/import-account-campaign-mapping.js --input <mapping.csv> --store-dir <local storage dir> [--dry-run]
 *   node scripts/import-account-campaign-mapping.js --input <mapping.csv> --store <store.json> [--apply --out <store.json>]
 *
 * The script only reads local files. It never connects to production.
 */
const fs = require('fs');
const path = require('path');
const svc = require('../apps/desktop/services/accountCampaignAssign');

function fileStore(opts) {
  const fs = require('fs');
  const path = require('path');
  if (opts.storeDir) {
    const dir = path.resolve(opts.storeDir);
    return {
      kind: 'dir', dir,
      getItem(k) { const p = path.join(dir, k); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; },
      setItem(k, v) { fs.writeFileSync(path.join(dir, k), String(v)); },
      _keys() { return fs.readdirSync(dir); },
    };
  }
  const file = path.resolve(opts.input);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  return {
    kind: 'file', file, data,
    getItem(k) { const v = data[k]; if (v == null) return null; return typeof v === 'string' ? v : JSON.stringify(v); },
    setItem(k, v) { data[k] = typeof v === 'string' ? JSON.parse(v) : v; },
    _keys() { return Object.keys(data); },
    save(out) { fs.writeFileSync(path.resolve(out), JSON.stringify(data, null, 2)); },
  };
}

function parseArgs(argv) {
  const out = { apply: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--apply') out.apply = true;
    else if (a === '--dry-run') out.apply = false;
    else if (a === '--input') out.input_csv = argv[++i];
    else if (a === '--store') out.input = argv[++i];
    else if (a === '--store-dir') out.storeDir = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--json') out.json = true;
    else if (a === '--org') out.organizationId = argv[++i];
    else if (a === '--project') out.projectId = argv[++i];
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.input_csv || (!args.input && !args.storeDir)) {
    console.log('Usage: node scripts/import-account-campaign-mapping.js --input <mapping.csv> (--store-dir <dir> | --store <store.json>) [--dry-run | --apply [--out <store.json>]]');
    process.exit(args.help ? 0 : 1);
  }
  if (args.apply && args.input && !args.out) {
    console.error('--apply with --store requires --out so the input file is not overwritten accidentally');
    process.exit(1);
  }
  const csv = fs.readFileSync(path.resolve(args.input_csv), 'utf8');
  const store = fileStore(args);
  if (args.organizationId) store.organizationId = args.organizationId;
  if (args.projectId) store.projectId = args.projectId;
  const res = svc.importAccountCampaignMapping(store, csv, { apply: args.apply });
  if (!res.success) { console.error(res.error); process.exit(1); }
  if (args.apply && store.kind === 'file') store.save(args.out);
  const summary = {
    dryRun: res.dryRun,
    rows: res.rows,
    [res.dryRun ? 'wouldAssign' : 'assigned']: res.toAssign,
    alreadyAssigned: res.alreadyAssigned,
    unknownAccounts: res.unknownAccounts.length,
    unknownCampaigns: res.unknownCampaigns.length,
    ambiguous: res.ambiguous.length,
  };
  console.log(JSON.stringify(args.json ? { ...summary, unknownAccountRows: res.unknownAccounts, unknownCampaignRows: res.unknownCampaigns, results: res.results } : summary, null, 2));
}

if (require.main === module) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}
module.exports = { parseArgs, fileStore };
