#!/usr/bin/env node
'use strict';

/**
 * Remove Facebook Pages that a re-link imported into one campaign by mistake.
 *
 * Dry-run by default. Nothing is written unless --apply is passed.
 *
 * Usage:
 *   node scripts/cleanup-tsbr-facebook-relink-imports.js --input <store.json> --campaign <id|name> [--keep-id <id>] [--keep-handle <text>] [--since <iso>]
 *   node scripts/cleanup-tsbr-facebook-relink-imports.js --input <store.json> --campaign TSBR --keep-handle "TSBR" --apply --out <store.json>
 *
 * --input is a JSON object of store keys, e.g. { "campaigns": [...], "linkedAccounts_<id>": [...] }.
 * The script never connects to production by itself.
 */

const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const out = { apply: false, keepIds: [], keepHandles: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--apply') out.apply = true;
    else if (a === '--dry-run') out.apply = false;
    else if (a === '--input') out.input = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--campaign') out.campaign = argv[++i];
    else if (a === '--keep-id') out.keepIds.push(String(argv[++i]));
    else if (a === '--keep-handle') out.keepHandles.push(String(argv[++i]));
    else if (a === '--since') out.since = argv[++i];
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

function parseMaybeJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch (e) { return fallback; }
}

function isFacebookPage(acc) {
  if (!acc) return false;
  const platform = String(acc.platform || '').toLowerCase();
  const type = String(acc.type || '').toLowerCase();
  return platform.includes('facebook') && (type.includes('page') || platform.includes('page'));
}

function labelOf(acc) {
  return String(acc.displayName || acc.handle || acc.name || acc.id || '');
}

function matchesKeep(acc, keepIds, keepHandles) {
  const ids = [acc.id, acc.pageId, acc.linkedFacebookPageId].filter(Boolean).map(String);
  if (keepIds.some((id) => ids.includes(String(id)))) return true;
  const label = labelOf(acc).toLowerCase();
  return keepHandles.some((h) => h && label.includes(String(h).toLowerCase()));
}

function resolveCampaign(store, wanted) {
  const campaigns = parseMaybeJson(store.campaigns, []);
  const list = Array.isArray(campaigns) ? campaigns : [];
  const needle = String(wanted || '').trim().toLowerCase();
  if (!needle) return null;
  const byId = list.find((c) => c && String(c.id).toLowerCase() === needle);
  if (byId) return byId;
  const byName = list.filter((c) => {
    const name = String((c && (c.brandName || c.name)) || '').toLowerCase();
    return name.includes(needle);
  });
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) {
    const err = new Error('Campaign name matched more than one campaign: ' + byName.map((c) => c.id).join(', '));
    err.code = 'AMBIGUOUS';
    throw err;
  }
  if (store['linkedAccounts_' + wanted]) return { id: wanted, brandName: wanted };
  return null;
}

function planCleanup(store, options) {
  const campaign = resolveCampaign(store, options.campaign);
  if (!campaign) throw new Error('Campaign not found: ' + options.campaign);
  const key = 'linkedAccounts_' + campaign.id;
  const accounts = parseMaybeJson(store[key], []);
  if (!Array.isArray(accounts)) throw new Error('Linked accounts for campaign are not a list');

  const keepIds = options.keepIds || [];
  const keepHandles = options.keepHandles && options.keepHandles.length
    ? options.keepHandles
    : [campaign.brandName || campaign.name || options.campaign].filter(Boolean);

  const pages = accounts.filter(isFacebookPage);
  const keptPages = pages.filter((a) => matchesKeep(a, keepIds, keepHandles));
  if (!keptPages.length) {
    throw new Error('Refusing to clean up: no Facebook Page in this campaign matched the keep list. Pass --keep-id or --keep-handle for the campaign\'s own Page.');
  }

  const sinceMs = options.since ? Date.parse(options.since) : NaN;
  const remove = [];
  const kept = [];
  for (const acc of accounts) {
    if (!isFacebookPage(acc) || matchesKeep(acc, keepIds, keepHandles)) {
      kept.push(acc);
      continue;
    }
    if (!Number.isNaN(sinceMs)) {
      const linked = Date.parse(acc.linkedAt || acc.relinkedAt || '');
      if (Number.isNaN(linked) || linked < sinceMs) {
        kept.push(acc);
        continue;
      }
    }
    remove.push(acc);
  }
  return {
    campaignId: campaign.id,
    key,
    keptPages: keptPages.map((a) => ({ id: a.id, handle: labelOf(a) })),
    remove: remove.map((a) => ({ id: a.id, handle: labelOf(a), platform: a.platform, linkedAt: a.linkedAt || null })),
    nextAccounts: kept,
    before: accounts.length,
    after: kept.length,
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.input || !args.campaign) {
    console.log('Usage: node scripts/cleanup-tsbr-facebook-relink-imports.js --input <store.json> --campaign <id|name> [--keep-id <id>] [--keep-handle <text>] [--since <iso>] [--apply --out <file>]');
    process.exit(args.help ? 0 : 1);
  }
  const inputPath = path.resolve(args.input);
  const store = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const plan = planCleanup(store, args);
  const report = {
    dryRun: !args.apply,
    campaignId: plan.campaignId,
    before: plan.before,
    after: plan.after,
    keptPages: plan.keptPages,
    wouldRemove: plan.remove,
  };
  if (!args.apply) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (!args.out) {
    console.error('--apply requires --out so the input file is not overwritten accidentally');
    process.exit(1);
  }
  store[plan.key] = plan.nextAccounts;
  fs.writeFileSync(path.resolve(args.out), JSON.stringify(store, null, 2));
  console.log(JSON.stringify({ ...report, dryRun: false, wrote: path.resolve(args.out) }, null, 2));
}

if (require.main === module) {
  try { main(); } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

module.exports = { planCleanup, parseArgs, isFacebookPage };
