#!/usr/bin/env node
'use strict';

/**
 * Remove Facebook Pages that re-links imported into campaigns by mistake, across one,
 * several, or all campaigns. Each campaign gets its own keep set:
 *   1. --mapping <csv>: rows of the account matrix CSV (name,handle,platform,group,...)
 *      whose platform is facebook and whose group resolves to the campaign.
 *   2. --keep-handle / --keep-id (apply to every selected campaign).
 *   3. Otherwise the campaign's own brand name.
 * A campaign whose keep set matches none of its Facebook Pages is refused (skipped and
 * reported), never cleaned blindly.
 *
 * Dry-run by default. Nothing is written unless --apply is passed.
 * Pages are only removed from the campaign being cleaned; the same Page in another
 * campaign is untouched.
 *
 * Usage:
 *   node scripts/cleanup-facebook-relink-imports.js --store-dir <dir> --all --mapping <csv>
 *   node scripts/cleanup-facebook-relink-imports.js --store <store.json> --campaign TSBR --campaign "Upper Room" --mapping <csv>
 *   node scripts/cleanup-facebook-relink-imports.js --store <store.json> --campaign TSBR --keep-handle "Stone Builders" --apply --out <store.json>
 */

const fs = require('fs');
const path = require('path');
const base = require('./cleanup-tsbr-facebook-relink-imports');
const svc = require('../apps/desktop/services/accountCampaignAssign');

function parseArgs(argv) {
  const out = { apply: false, campaigns: [], keepIds: [], keepHandles: [], all: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--apply') out.apply = true;
    else if (a === '--dry-run') out.apply = false;
    else if (a === '--input' || a === '--store') out.input = argv[++i];
    else if (a === '--store-dir') out.storeDir = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--campaign') String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean).forEach((c) => out.campaigns.push(c));
    else if (a === '--all') out.all = true;
    else if (a === '--mapping') out.mapping = argv[++i];
    else if (a === '--keep-id') out.keepIds.push(String(argv[++i]));
    else if (a === '--keep-handle') out.keepHandles.push(String(argv[++i]));
    else if (a === '--since') out.since = argv[++i];
    else if (a === '--allow-last-copy-removal') out.allowLastCopyRemoval = true;
    else if (a === '--keep-campaign-handle') {
      const v = String(argv[++i] || '');
      const at = v.indexOf('=');
      if (at < 1 || !v.slice(at + 1).trim()) throw new Error('--keep-campaign-handle needs <campaign>=<handle>');
      out.perCampaign = out.perCampaign || [];
      out.perCampaign.push({ campaign: v.slice(0, at).trim(), handle: v.slice(at + 1).trim() });
    }
    else if (a === '--org') out.organizationId = argv[++i];
    else if (a === '--project') out.projectId = argv[++i];
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

function openStore(args) {
  if (args.storeDir) {
    const dir = path.resolve(args.storeDir);
    const store = {
      kind: 'dir',
      getItem(k) { const p = path.join(dir, k); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; },
      setItem(k, v) { fs.writeFileSync(path.join(dir, k), String(v)); },
      _keys() { return fs.readdirSync(dir); },
    };
    return store;
  }
  const file = path.resolve(args.input);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  return {
    kind: 'file',
    data,
    getItem(k) { const v = data[k]; if (v == null) return null; return typeof v === 'string' ? v : JSON.stringify(v); },
    setItem(k, v) { data[k] = typeof v === 'string' ? JSON.parse(v) : v; },
    _keys() { return Object.keys(data); },
    save(out) { fs.writeFileSync(path.resolve(out), JSON.stringify(data, null, 2)); },
  };
}



function samePage(a, b) {
  if (!a || !b) return false;
  if (a.id != null && b.id != null && String(a.id) === String(b.id)) return true;
  const fb = require('../apps/desktop/services/facebookRelinkScope');
  return base.isFacebookPage(a) && base.isFacebookPage(b) && fb.sameMetaAccount(a, b);
}

function readJson(store, key, fallback) {
  try { const raw = store.getItem(key); if (raw == null) return fallback; return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return fallback; }
}

function snapshot(store) {
  const obj = {};
  for (const k of store._keys()) {
    if (k === 'campaigns' || k.startsWith('linkedAccounts_')) obj[k] = readJson(store, k, null);
  }
  return obj;
}

function mappingRows(mappingPath) {
  if (!mappingPath) return [];
  const parsed = svc.parseMappingCsv(fs.readFileSync(path.resolve(mappingPath), 'utf8'));
  if (parsed.error) throw new Error('Mapping CSV: ' + parsed.error);
  return parsed.rows.filter((r) => svc.platformKey(r.platform) === 'facebook');
}

function planCampaign(storeObj, store, campaign, args, rows) {
  const keepHandles = [...args.keepHandles];
  const keepIds = [...args.keepIds];
  let source = keepHandles.length || keepIds.length ? 'flags' : 'campaign_name';
  const own = (args.campaignKeeps || []).filter((r) => r.campaignId === String(campaign.id));
  if (own.length) {
    source = 'campaign_flags';
    for (const r of own) keepHandles.push(r.handle);
  }
  if (rows.length) {
    const matched = rows.filter((r) => {
      const ref = svc.resolveCampaignRef(store, r.campaignId || r.group);
      return ref.campaign && String(ref.campaign.id) === String(campaign.id);
    });
    if (matched.length) {
      source = 'mapping';
      for (const r of matched) {
        for (const v of [r.name, r.handle]) if (v && !/handle not listed/i.test(v)) keepHandles.push(v.replace(/\s*\((page|profile)\)\s*$/i, ''));
        if (r.accountId) keepIds.push(r.accountId);
      }
    }
  }
  if (args.mapping && !keepHandles.length && !keepIds.length) {
    return { campaignId: campaign.id, campaign: campaign.brandName || campaign.name || campaign.id, status: 'refused', keepSource: 'none', keepHandles, reason: 'Refusing to clean up: the mapping file has no Facebook keep rule for this campaign. Add one to the CSV or pass --keep-campaign-handle.' };
  }
  if (!keepHandles.length && !keepIds.length) {
    const n = campaign.brandName || campaign.name;
    if (n) keepHandles.push(String(n).replace(/\s*\((brand group|pending setup|platform)\)\s*/ig, ' ').trim());
  }
  try {
    const current = Array.isArray(storeObj['linkedAccounts_' + campaign.id]) ? storeObj['linkedAccounts_' + campaign.id] : [];
    const pages = current.filter(base.isFacebookPage);
    if (!pages.length) {
      return { campaignId: campaign.id, campaign: campaign.brandName || campaign.name || campaign.id, status: 'nothing_to_remove', keepSource: source, keepHandles, before: current.length, after: current.length, keptPages: [], wouldRemove: [] };
    }
    // Mapping rows may match a Page by display name, handle, or normalized identity.
    const expandedIds = [...keepIds];
    if (source === 'mapping') {
      for (const p of pages) {
        const ids = new Set([p.displayName, p.handle, p.name, p.username].flatMap((v) => svc.identityVariants(v)));
        if (keepHandles.some((h) => svc.identityVariants(h).some((v) => ids.has(v)))) expandedIds.push(String(p.id));
      }
    }
    const plan = base.planCleanup(storeObj, { campaign: campaign.id, keepIds: expandedIds, keepHandles, since: args.since });
    return {
      campaignId: campaign.id,
      campaign: campaign.brandName || campaign.name || campaign.id,
      status: plan.remove.length ? 'planned' : 'nothing_to_remove',
      keepSource: source,
      keepHandles,
      before: plan.before,
      after: plan.after,
      keptPages: plan.keptPages,
      wouldRemove: plan.remove,
      _plan: plan,
    };
  } catch (e) {
    return { campaignId: campaign.id, campaign: campaign.brandName || campaign.name || campaign.id, status: 'refused', keepSource: source, keepHandles, reason: e.message };
  }
}

function run(args) {
  const store = openStore(args);
  if (args.organizationId) store.organizationId = args.organizationId;
  if (args.projectId) store.projectId = args.projectId;
  const campaigns = readJson(store, 'campaigns', []);
  const list = Array.isArray(campaigns) ? campaigns.filter((c) => c && c.id) : [];
  let selected = [];
  if (args.all) {
    selected = list.filter((c) => Array.isArray(readJson(store, 'linkedAccounts_' + c.id, [])));
  } else {
    for (const ref of args.campaigns) {
      const r = svc.resolveCampaignRef(store, ref);
      if (!r.campaign) throw new Error('Campaign not found or ambiguous: ' + ref + (r.matches ? ' (' + r.matches.join(', ') + ')' : ''));
      if (!selected.some((c) => c.id === r.campaign.id)) selected.push(r.campaign);
    }
  }
  if (!selected.length) throw new Error('No campaigns selected. Pass --campaign <id|name> (repeatable) or --all.');
  const rows = mappingRows(args.mapping);
  const campaignKeeps = (args.perCampaign || []).map((rule) => {
    const r = svc.resolveCampaignRef(store, rule.campaign);
    if (!r.campaign) throw new Error('Campaign not found or ambiguous: ' + rule.campaign);
    return { campaignId: String(r.campaign.id), handle: rule.handle };
  });
  const storeObj = snapshot(store);
  const reports = selected.map((c) => planCampaign(storeObj, store, c, { ...args, campaignKeeps }, rows));
  // Preserve the only remaining copy of a Page (and its token). Run the mapping import first
  // so that Page reaches its own campaign, or explicitly allow losing the last copy.
  for (const r of reports) {
    if (!r._plan) continue;
    const removed = r._plan.remove || [];
    const current = storeObj[r._plan.key] || [];
    for (const item of removed) {
      const original = current.find((a) => a && String(a.id) === String(item.id));
      r._lastCopies = r._lastCopies || [];
      let elsewhere = false;
      for (const [k, list] of Object.entries(storeObj)) {
        if (!k.startsWith('linkedAccounts_') || k === r._plan.key || !Array.isArray(list)) continue;
        const other = reports.find((o) => o._plan && o._plan.key === k);
        const remaining = other ? other._plan.nextAccounts : list;
        if (remaining.some((a) => samePage(a, original))) { elsewhere = true; break; }
      }
      if (!elsewhere) r._lastCopies.push(item);
    }
  }
  const lost = reports.reduce((n, r) => n + ((r._lastCopies || []).length), 0);
  if (args.apply && lost && !args.allowLastCopyRemoval) {
    throw new Error('Refusing to apply: ' + lost + ' Page(s) would lose their last remaining copy and token. Apply the mapping import first, or pass --allow-last-copy-removal after reviewing the dry-run.');
  }
  if (args.apply) {
    for (const r of reports) {
      if (r._plan && r._plan.remove.length) {
        store.setItem(r._plan.key, JSON.stringify(r._plan.nextAccounts));
        r.status = 'removed';
        try { svc.syncLinkedAccountsToMatrix(store, { apply: true, campaignIds: [String(r.campaignId)] }); } catch (e) { r.matrixSyncError = e.message; }
      }
    }
    if (store.kind === 'file') {
      if (!args.out) throw new Error('--apply with --store requires --out');
      store.save(args.out);
    }
  }
  const clean = reports.map(({ _plan, _lastCopies, ...r }) => ({ ...r, lastCopyRemovals: _lastCopies || [] }));
  return {
    dryRun: !args.apply,
    campaigns: clean.length,
    planned: clean.filter((r) => r.status === 'planned' || r.status === 'removed').length,
    refused: clean.filter((r) => r.status === 'refused').length,
    wouldRemove: clean.reduce((n, r) => n + ((r.wouldRemove && r.wouldRemove.length) || 0), 0),
    results: clean,
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.input && !args.storeDir) || (!args.all && !args.campaigns.length)) {
    console.log('Usage: node scripts/cleanup-facebook-relink-imports.js (--store-dir <dir> | --store <store.json>) (--all | --campaign <id|name> [--campaign ...]) [--mapping <csv>] [--keep-handle <text>] [--keep-id <id>] [--since <iso>] [--keep-campaign-handle <campaign>=<handle>] [--allow-last-copy-removal] [--org <organizationId>] [--project <projectId>] [--apply [--out <store.json>]]');
    process.exit(args.help ? 0 : 1);
  }
  console.log(JSON.stringify(run(args), null, 2));
}

if (require.main === module) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}

module.exports = { run, parseArgs };
