#!/usr/bin/env node
'use strict';

/**
 * Collapse duplicate linked social accounts within each campaign, using the same
 * logic as Account Hub "Remove duplicates". Dry-run by default.
 * Works on an exported store snapshot; never connects to production by itself.
 *
 *   node scripts/cleanup-duplicate-linked-accounts.js --store store.json --all
 *   node scripts/cleanup-duplicate-linked-accounts.js --store store.json --campaign camp_123 --apply --out store.cleaned.json
 *   node scripts/cleanup-duplicate-linked-accounts.js --store-dir <dir> --all [--apply]
 */

const fs = require('fs');
const path = require('path');
const identity = require('../apps/desktop/services/accountIdentity');

const USAGE = 'Usage: node scripts/cleanup-duplicate-linked-accounts.js (--store <store.json> | --store-dir <dir>) (--all | --campaign <id|name>) [--platform <platform>] [--apply] [--out <file>]';

function parseArgs(argv) {
  const out = { apply: false, all: false, campaigns: [], platforms: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v == null || v.startsWith('--')) throw new Error('Missing value for ' + a);
      return v;
    };
    if (a === '--apply') out.apply = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--all') out.all = true;
    else if (a === '--store' || a === '--input') out.input = value();
    else if (a === '--store-dir') out.storeDir = value();
    else if (a === '--out') out.out = value();
    else if (a === '--campaign') out.campaigns.push(value());
    else if (a === '--platform') out.platforms.push(identity.identityPlatform(value()));
    else if (a === '--help' || a === '-h') out.help = true;
    else throw new Error('Unknown argument: ' + a);
  }
  if (out.apply && out.dryRun) throw new Error('Use either --apply or --dry-run, not both.');
  return out;
}

function parse(raw, key, fallback) {
  if (raw == null || raw === '') return fallback;
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch (e) {
    throw new Error('Invalid JSON in ' + key + '; refusing to change this store.');
  }
}

function openStore(args) {
  if (args.input && args.storeDir) throw new Error('Use either --store or --store-dir.');
  if (args.storeDir) {
    const dir = path.resolve(args.storeDir);
    return {
      kind: 'dir',
      keys: () => fs.readdirSync(dir),
      get: (k) => (fs.existsSync(path.join(dir, k)) ? fs.readFileSync(path.join(dir, k), 'utf8') : null),
      write(changes) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        for (const [k, v] of changes) {
          const file = path.join(dir, k);
          if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak-' + stamp, fs.constants.COPYFILE_EXCL);
          const tmp = file + '.tmp-' + process.pid;
          fs.writeFileSync(tmp, JSON.stringify(v), { mode: 0o600 });
          fs.renameSync(tmp, file);
        }
      },
    };
  }
  if (!args.input) throw new Error(USAGE);
  const file = path.resolve(args.input);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Store must be a JSON object of store keys.');
  return {
    kind: 'file',
    keys: () => Object.keys(data),
    get: (k) => (data[k] == null ? null : data[k]),
    write(changes) {
      if (!args.out) throw new Error('--apply with --store requires --out');
      for (const [k, v] of changes) data[k] = typeof data[k] === 'string' ? JSON.stringify(v) : v;
      const out = path.resolve(args.out);
      if (out === file) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        fs.copyFileSync(file, file + '.bak-' + stamp, fs.constants.COPYFILE_EXCL);
      }
      const tmp = out + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, out);
    },
  };
}

function summary(a) {
  return {
    id: a.id,
    platform: a.platform,
    handle: a.handle || null,
    hasToken: identity.hasUserToken(a),
  };
}

function run(args) {
  const { dedupeLinkedAccounts } = require('../apps/desktop/services/accountAutomation');
  const store = openStore(args);
  if (!args.all && (!args.campaigns || !args.campaigns.length)) throw new Error(USAGE);
  if (args.apply && store.kind === 'file' && !args.out) throw new Error('--apply with --store requires --out');

  const campaignsRaw = parse(store.get('campaigns'), 'campaigns', []);
  const campaigns = Array.isArray(campaignsRaw) ? campaignsRaw.filter(Boolean) : [];
  const allIds = new Set(store.keys().filter((k) => k.startsWith('linkedAccounts_')).map((k) => k.slice('linkedAccounts_'.length)));
  let selected;
  if (args.all) {
    selected = [...allIds];
  } else {
    selected = [];
    for (const ref of args.campaigns) {
      let ids = allIds.has(String(ref)) ? [String(ref)] : [];
      if (!ids.length) {
        const wanted = String(ref).trim().toLowerCase();
        ids = campaigns
          .filter((c) => [c.brandName, c.name, c.title].some((n) => n && String(n).trim().toLowerCase() === wanted))
          .map((c) => String(c.id));
      }
      if (ids.length !== 1) throw new Error('Campaign not found or ambiguous: ' + ref);
      if (!selected.includes(ids[0])) selected.push(ids[0]);
    }
  }

  const scheduledRaw = parse(store.get('scheduled_posts'), 'scheduled_posts', []);
  let scheduled = Array.isArray(scheduledRaw) ? scheduledRaw : [];
  let scheduledChanged = false;
  const changes = new Map();
  const results = [];

  for (const campaignId of selected) {
    const key = 'linkedAccounts_' + campaignId;
    const raw = parse(store.get(key), key, []);
    if (!Array.isArray(raw)) throw new Error(key + ' is not an array; refusing to change this store.');

    let next;
    if (args.platforms && args.platforms.length) {
      const selectedRows = raw.filter((a) => a && args.platforms.includes(identity.identityPlatform(a.platform)));
      const filtered = new Set(selectedRows);
      const d = dedupeLinkedAccounts(selectedRows);
      // Preserve the positions of accounts on platforms that were not selected.
      next = [];
      let inserted = false;
      for (const a of raw) {
        if (filtered.has(a)) {
          if (!inserted) { next.push(...d.accounts); inserted = true; }
        } else next.push(a);
      }
    } else {
      next = dedupeLinkedAccounts(raw).accounts;
    }

    const keptIds = new Set(next.filter(Boolean).map((a) => String(a.id)));
    const removed = raw.filter((a) => a && !keptIds.has(String(a.id)));
    const mapping = new Map();
    const removedReport = removed.map((a) => {
      const p = identity.identityPlatform(a.platform);
      const h = identity.normalizeHandle(a.handle, p);
      let kept = next.find((k) => k && identity.identityPlatform(k.platform) === p && h && identity.normalizeHandle(k.handle, p) === h);
      if (!kept && a.loginEmail) {
        kept = next.find((k) => k && identity.identityPlatform(k.platform) === p && !k.parentAccountId
          && identity.normalizeLogin(k.loginEmail, p) === identity.normalizeLogin(a.loginEmail, p));
      }
      if (kept) mapping.set(String(a.id), kept.id);
      return { ...summary(a), replacedBy: kept ? kept.id : null };
    });

    const affectedPosts = [];
    scheduled = scheduled.map((post) => {
      if (!post || post.accountId == null || !mapping.has(String(post.accountId))) return post;
      if (post.campaignId == null || String(post.campaignId) !== String(campaignId)) return post;
      const replacement = mapping.get(String(post.accountId));
      affectedPosts.push({ postId: post.id, from: post.accountId, to: replacement });
      scheduledChanged = true;
      return { ...post, accountId: replacement };
    });

    const count = raw.length - next.length;
    if (count > 0) changes.set(key, next);
    const campaign = campaigns.find((c) => String(c.id) === String(campaignId));
    results.push({
      campaignId,
      campaign: campaign ? (campaign.brandName || campaign.name || campaignId) : campaignId,
      before: raw.length,
      after: next.length,
      removed: count,
      wouldRemove: removedReport,
      affectedScheduledPosts: affectedPosts,
    });
  }

  if (scheduledChanged) changes.set('scheduled_posts', scheduled);
  if (args.apply && changes.size) store.write(changes);
  const total = results.reduce((n, r) => n + r.removed, 0);
  return {
    dryRun: !args.apply,
    applied: !!(args.apply && changes.size),
    campaigns: results.length,
    duplicates: total,
    results,
  };
}

if (require.main === module) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) console.log(USAGE);
    else console.log(JSON.stringify(run(args), null, 2));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

module.exports = { run, parseArgs };
