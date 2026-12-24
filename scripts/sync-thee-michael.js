'use strict';
/**
 * THEE_MICHAEL auto-sync (Social Imperialism).
 *
 * Deterministically introspects the codebase and writes:
 *   - brain/thee-michael-capabilities.json           (capability manifest)
 *   - auto-managed marker blocks in THEE_MICHAEL brain docs
 *
 * Usage:
 *   node scripts/sync-thee-michael.js            write mode (regenerate outputs)
 *   node scripts/sync-thee-michael.js --check    verify outputs are in sync (exit 1 on drift)
 *   node scripts/sync-thee-michael.js --staged   write mode + stage changed outputs (pre-commit)
 *   node scripts/sync-thee-michael.js --worktree read sources from the working tree instead of the git index
 *
 * Determinism: every list is sorted, JSON keys are emitted in a fixed order, and no
 * timestamps, commit hashes or environment-specific values are written. In a git
 * work tree, tracked sources are read from the index so unrelated uncommitted edits
 * never leak into the manifest; untracked files are read from disk only when they
 * live under the Commando / THEE_MICHAEL allowlist below.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_REL = 'brain/thee-michael-capabilities.json';
const DOC_TARGETS = ['brain/THEE_MICHAEL_OVERLORD.md', 'brain/features/THEE_MICHAEL_OVERLORD.md'];
const START = '<!-- THEE_MICHAEL_CAPABILITIES:START (auto-managed by scripts/sync-thee-michael.js; do not edit) -->';
const END = '<!-- THEE_MICHAEL_CAPABILITIES:END -->';
const UNTRACKED_ALLOW = [
  /^packages\/core\/src\/commando\//,
  /^apps\/api\/src\/routes\/commando\.js$/,
  /^apps\/web\/src\/lib\/commandoModuleRegistry\.ts$/,
  /^apps\/web\/src\/lib\/theeMichael/,
  /^packages\/core\/src\/theeMichael/,
  /^brain\//,
];
const BT = String.fromCharCode(96);
const code = (s) => BT + s + BT;

const args = process.argv.slice(2);
const CHECK = args.includes('--check');
const STAGED = args.includes('--staged');
const USE_DISK = args.includes('--worktree') || process.env.THEE_MICHAEL_SYNC_SOURCE === 'worktree';

function git(argv) {
  return execFileSync('git', argv, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
}

let inGit = false;
let indexFiles = new Set();
if (!USE_DISK) {
  try {
    inGit = git(['rev-parse', '--is-inside-work-tree']).trim() === 'true';
    if (inGit) indexFiles = new Set(git(['ls-files', '-z']).split('\0').filter(Boolean).map((f) => f.replace(/\\/g, '/')));
  } catch (_) { inGit = false; }
}

const indexCache = new Map();
function readIndex(rel) {
  if (indexCache.has(rel)) return indexCache.get(rel);
  let out = null;
  try { out = git(['show', ':' + rel]); } catch (_) { out = null; }
  indexCache.set(rel, out);
  return out;
}

function allowedUntracked(rel) {
  return UNTRACKED_ALLOW.some((re) => re.test(rel));
}

// Index blob ids, so unchanged files can be read straight from disk (fast path).
const indexSha = new Map();
const dirtyVsIndex = new Set();
if (inGit) {
  try {
    for (const line of git(['ls-files', '-s']).split('\n')) {
      const m = /^\d+ ([0-9a-f]+) \d+\t(.+)$/.exec(line);
      if (m) indexSha.set(m[2].replace(/\\/g, '/'), m[1]);
    }
    for (const f of git(['diff', '--name-only', '-z']).split('\0')) if (f) dirtyVsIndex.add(f.replace(/\\/g, '/'));
  } catch (_) {}
}

function readSrc(rel) {
  if (inGit && indexFiles.has(rel)) {
    if (!dirtyVsIndex.has(rel)) {
      try { return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); } catch (_) {}
    }
    const v = readIndex(rel);
    if (v != null) return v.replace(/\r\n/g, '\n');
  }
  if (inGit && !allowedUntracked(rel)) return null;
  try { return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); } catch (_) { return null; }
}

function existsSrc(rel) {
  return readSrc(rel) != null;
}

function walkFiles(rel, pred) {
  const acc = new Set();
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      const full = dir + '/' + e.name;
      if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'dist') walk(full); }
      else if (pred(full) && (!inGit || indexFiles.has(full) || allowedUntracked(full))) acc.add(full);
    }
  };
  walk(rel);
  if (inGit) for (const f of indexFiles) if (f.startsWith(rel + '/') && pred(f)) acc.add(f);
  return [...acc].sort();
}

function listDir(rel, filter) {
  return walkFiles(rel, (f) => f.slice(rel.length + 1).indexOf('/') < 0 && filter(f.slice(rel.length + 1))).map((f) => f.slice(rel.length + 1));
}

const uniqSort = (arr) => [...new Set(arr)].sort();

function matchAll(src, re) {
  const out = [];
  if (!src) return out;
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  let m;
  while ((m = r.exec(src))) out.push(m);
  return out;
}

function scanPlatforms() {
  const src = readSrc('packages/core/src/commando/platformProfiles.js') || '';
  const block = src.split('const BY_ID')[0];
  return matchAll(block, /^\s*\{ id: '([a-z0-9_]+)', label: '([^']+)'/gm)
    .map((m) => ({ id: m[1], label: m[2] }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

function scanCli() {
  const src = readSrc('packages/cli/commandRegistry.js') || '';
  return uniqSort(matchAll(src, /^\s*name: '([a-z0-9_]+)',\s*$/gm).map((m) => m[1]));
}

/**
 * IPC / universal-invoke handlers: enumerate the live registry exactly like
 * apps/api/_audit-accuracy-check.js (registerAllHandlers) so the count matches the
 * audited 577. Falls back to a static scan if the registry cannot be loaded.
 */
function scanIpc() {
  try {
    const { registerAllHandlers } = require(path.join(ROOT, 'packages/core/src/handlerRegistry'));
    const store = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    const orig = { log: console.log, warn: console.warn, info: console.info };
    console.log = console.warn = console.info = () => {};
    let result;
    try { result = registerAllHandlers(store); } finally { Object.assign(console, orig); }
    if (result && typeof result.then === 'function') {
      console.log = console.warn = console.info = () => {};
      return result.finally(() => Object.assign(console, orig));
    }
    return result;
  } catch (_) { return null; }
}

function scanIpcStatic() {
  const files = uniqSort([
    ...walkFiles('packages/core/src', (f) => f.endsWith('.js')),
    ...walkFiles('apps/desktop', (f) => f.endsWith('.js')),
  ]);
  const names = [];
  for (const f of files) {
    const src = readSrc(f);
    if (!src) continue;
    names.push(...matchAll(src, /ipcMain\.handle\(\s*'([a-zA-Z0-9:_\-]+)'/g).map((m) => m[1]));
  }
  return uniqSort(names);
}

function scanApiRoutes() {
  const server = readSrc('apps/api/src/server.js') || '';
  const mounts = [];
  for (const m of matchAll(server, /app\.use\(\s*'(\/api[^']*)'\s*,([^\n]*)\)/g)) {
    const req = /require\('\.\/routes\/([A-Za-z0-9_\-]+)'\)/.exec(m[2]);
    mounts.push({ mount: m[1], file: req ? 'apps/api/src/routes/' + req[1] + '.js' : null, auth: /requireAuth/.test(m[2]) });
  }
  const out = [];
  for (const mt of mounts) {
    const src = mt.file ? readSrc(mt.file) || '' : '';
    const routes = matchAll(src, /router\.(get|post|put|patch|delete)\(\s*'([^']*)'/g)
      .map((r) => r[1].toUpperCase() + ' ' + (mt.mount + (r[2] === '/' ? '' : r[2])).replace(/\/$/, ''));
    out.push({ mount: mt.mount, auth: mt.auth, endpoints: uniqSort(routes) });
  }
  // A mount can appear once; merge duplicates deterministically.
  const merged = new Map();
  for (const m of out) {
    if (!merged.has(m.mount)) merged.set(m.mount, m);
    else merged.get(m.mount).endpoints = uniqSort([...merged.get(m.mount).endpoints, ...m.endpoints]);
  }
  return [...merged.values()].sort((a, b) => a.mount.localeCompare(b.mount));
}

function scanSidebarModules() {
  const src = readSrc('apps/web/src/lib/commandoModuleRegistry.ts') || '';
  const mods = matchAll(src, /\{ id: '([^']+)', group: '([^']+)', label: '([^']+)'/g)
    .map((m) => ({ id: m[1], group: m[2], label: m[3] }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const audit = readSrc('apps/api/_audit-accuracy-check.js') || '';
  const expected = /const EXPECTED_MODULES = (\d+);/.exec(audit);
  return { expectedModules: expected ? Number(expected[1]) : null, modules: mods };
}

function scanSkills() {
  const out = [];
  for (const base of ['brain/skills', '.agents/skills']) {
    for (const f of walkFiles(base, (p) => /\/(SKILL|INDEX)\.md$/.test(p))) out.push(f.split('/').slice(0, 3).join('/'));
  }
  return uniqSort(out).map(neutralLabel);
}

const VENDOR_WORDS = [[/(?<![a-z])grok/gi, 'sovereign'], [/\bfal\b/gi, 'media'], [/gemini/gi, 'neural'], [/veo/gi, 'video'], [/antigravity/gi, 'studio'], [/mymarky|marky|jupitrr|animistry|openrouter|kie\.ai|kieai/gi, 'partner']];
function neutralLabel(s) {
  let out = String(s);
  for (const [re, rep] of VENDOR_WORDS) out = out.replace(re, rep);
  return out;
}

function scanBrainDocs() {
  return walkFiles('brain', (p) => p.endsWith('.md'));
}

function scanCommando() {
  const route = readSrc('apps/api/src/routes/commando.js') || '';
  const endpoints = matchAll(route, /router\.(get|post|put|patch|delete)\(\s*'([^']*)'/g)
    .map((r) => r[1].toUpperCase() + ' /api/commando' + (r[2] === '/' ? '' : r[2]));
  const handlers = readSrc('packages/core/src/commando/handlers.js') || '';
  const channelsBlock = (handlers.split('COMMANDO_CHANNELS = Object.freeze([')[1] || '').split(']')[0];
  const channels = uniqSort(matchAll(channelsBlock, /'(commando-[a-z0-9\-]+)'/g).map((m) => m[1]));
  const bridge = readSrc('packages/core/src/commando/crossSidebarBridge.js') || '';
  const hooks = [];
  if (/publishWatch|Publish-to-Watch|post\.published/i.test(bridge)) hooks.push('publish_to_watch');
  if (/rateBudget|rate.?budget/i.test(bridge)) hooks.push('shared_rate_limit_budget');
  if (/warm_lead|warmLead|ideas/i.test(bridge)) hooks.push('ideas_and_warm_leads');
  const analyticsSrc = readSrc('packages/core/src/commando/commandoAnalytics.js') || '';
  if (/attribution|analytics/i.test(bridge + analyticsSrc) && existsSrc('packages/core/src/commando/commandoAnalytics.js')) hooks.push('analytics_attribution');
  const provisioner = readSrc('packages/core/src/commando/onboardingProvisioner.js') || '';
  return {
    present: Boolean(route),
    modules: listDir('packages/core/src/commando', (f) => f.endsWith('.js')),
    restEndpoints: uniqSort(endpoints),
    ipcChannels: channels,
    cliCommands: scanCli().filter((n) => n.startsWith('commando_')),
    quantumBusHooks: uniqSort(hooks),
    eventBusBridge: /eventBus/.test(bridge),
    onboarding: {
      intake: existsSrc('packages/core/src/commando/onboardingIntake.js'),
      provisioner: Boolean(provisioner),
      launcher: existsSrc('packages/core/src/commando/blueprintLauncher.js'),
      endpoints: uniqSort(endpoints.filter((e) => e.includes('/onboarding'))),
      humanCheckpoints: ['2fa', 'billing', 'captcha', 'email_otp', 'login', 'oauth_consent', 'otp', 'passkey', 'sms_otp', 'tos'],
      vault: 'AES-256-GCM campaign vault (packages/core/src/oauthIntelligence/campaignVault.js)',
      readyRequiresVerification: /v\.ok === true/.test(provisioner),
    },
  };
}

function scanOauth() {
  const files = listDir('packages/core/src/oauthIntelligence', (f) => f.endsWith('.js'));
  const api = scanApiRoutes().find((m) => /oauth/.test(m.mount));
  return { present: files.length > 0, modules: files, mount: api ? api.mount : null, endpoints: api ? api.endpoints : [] };
}

function scanChiefOfStaff() {
  const files = listDir('packages/core/src/chiefOfStaff', (f) => f.endsWith('.js'));
  const api = scanApiRoutes().find((m) => m.mount === '/api/chief-of-staff');
  return { present: files.length > 0, modules: files, endpoints: api ? api.endpoints : [] };
}

async function buildManifest() {
  const platforms = scanPlatforms();
  const cli = scanCli();
  const api = scanApiRoutes();
  let ipc = scanIpc();
  if (ipc && typeof ipc.then === 'function') {
    const orig = { log: console.log, warn: console.warn, error: console.error, info: console.info };
    console.log = console.warn = console.error = console.info = () => {};
    try { const r = await ipc; ipc = r && r.handlers ? uniqSort(Object.keys(r.handlers)) : null; } catch (_) { ipc = null; } finally { Object.assign(console, orig); }
  }
  if (!ipc) ipc = scanIpcStatic();
  const sidebar = scanSidebarModules();
  const commando = scanCommando();
  const skills = scanSkills();
  const brainDocs = scanBrainDocs();
  return {
    schema: 'thee-michael-capabilities/v1',
    generator: 'scripts/sync-thee-michael.js',
    product: 'Social Imperialism',
    counts: {
      platforms: platforms.length,
      cliCommands: cli.length,
      ipcHandlers: ipc.length,
      apiMounts: api.length,
      apiEndpoints: api.reduce((n, m) => n + m.endpoints.length, 0),
      commandoRestEndpoints: commando.restEndpoints.length,
      commandoIpcChannels: commando.ipcChannels.length,
      commandoCliCommands: commando.cliCommands.length,
      sidebarModules: sidebar.modules.filter((x) => x.id !== 'campaign-switcher').length,
      sidebarCommandoEntries: sidebar.modules.length,
      expectedSidebarModules: sidebar.expectedModules,
      skills: skills.length,
      brainDocs: brainDocs.length,
    },
    platforms,
    cliCommands: cli,
    ipcHandlers: ipc,
    api,
    sidebar,
    commando,
    oauthIntelligence: scanOauth(),
    chiefOfStaff: scanChiefOfStaff(),
    skills,
    brainDocs,
    orchestration: {
      confirmationGates: 'Critical actions require confirmCritical === true (428 otherwise)',
      automationFreeze: 'SI_AUTOMATION_FREEZE=1 returns 423 AUTOMATION_FROZEN on Commando mutations',
      tenantIsolation: 'organizationId is bound from the authenticated session; mismatches return 403',
      secrets: 'Secrets are entered only through secure input and stored AES-256-GCM; responses are redacted',
    },
  };
}

/** White-label: neutralize vendor names anywhere in generated outputs (counts are unaffected). */
function neutralizeDeep(value) {
  if (typeof value === 'string') return neutralLabel(value);
  if (Array.isArray(value)) { const arr = value.map(neutralizeDeep); return arr.every((x) => typeof x === 'string') ? arr.sort() : arr; }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = neutralizeDeep(v);
    return out;
  }
  return value;
}

function stableJson(obj) {
  return JSON.stringify(obj, null, 2) + '\n';
}

function renderDocBlock(m) {
  const c = m.counts;
  const L = [];
  L.push(START, '');
  L.push('## Live capability manifest (auto-synced)', '');
  L.push('Generated by ' + code('node scripts/sync-thee-michael.js') + '. Machine-readable source: ' + code(MANIFEST_REL) + '. Refreshed automatically by ' + code('.githooks/pre-commit') + ' and verified by ' + code('.githooks/pre-push') + ' and CI.', '');
  L.push('| Capability | Count |', '|------------|-------|');
  L.push('| Social platforms | ' + c.platforms + ' |');
  L.push('| CLI commands | ' + c.cliCommands + ' |');
  L.push('| IPC / universal-invoke handlers | ' + c.ipcHandlers + ' |');
  L.push('| API mounts / endpoints | ' + c.apiMounts + ' / ' + c.apiEndpoints + ' |');
  L.push('| Commando REST endpoints | ' + c.commandoRestEndpoints + ' |');
  L.push('| Commando IPC channels / CLI commands | ' + c.commandoIpcChannels + ' / ' + c.commandoCliCommands + ' |');
  L.push('| Sidebar modules (EXPECTED_MODULES) | ' + c.sidebarModules + ' (' + c.expectedSidebarModules + ') + campaign switcher |');
  L.push('| Skills | ' + c.skills + ' |');
  L.push('| Brain docs | ' + c.brainDocs + ' |', '');
  L.push('**Platforms (' + c.platforms + '):** ' + m.platforms.map((p) => p.label).join(', '), '');
  L.push('**Social OAuth Intelligence:** ' + (m.oauthIntelligence.present ? m.oauthIntelligence.modules.length + ' modules' + (m.oauthIntelligence.mount ? ', mounted at ' + code(m.oauthIntelligence.mount) : '') : 'not present'), '');
  L.push('**Chief of Staff:** ' + (m.chiefOfStaff.present ? m.chiefOfStaff.modules.length + ' modules, ' + m.chiefOfStaff.endpoints.length + ' endpoints' : 'not present'), '');
  L.push('**Engagement Commando:** ' + (m.commando.present ? 'QuantumBus hooks: ' + m.commando.quantumBusHooks.join(', ') + '; onboarding pipeline: ' + m.commando.onboarding.endpoints.length + ' endpoints; platform ready only after verification: ' + m.commando.onboarding.readyRequiresVerification : 'not present'), '');
  L.push('**Commando REST endpoints:** ' + m.commando.restEndpoints.map(code).join(', '), '');
  L.push('**CLI commands (' + c.cliCommands + '):** ' + m.cliCommands.map(code).join(', '), '');
  L.push('**Sidebar modules:** ' + m.sidebar.modules.map((x) => x.label + ' (' + x.group + ')').join(', '), '');
  L.push('**Guardrails:** ' + Object.values(m.orchestration).join('. ') + '.', '');
  L.push(END);
  return L.join('\n');
}

function applyBlock(doc, block) {
  const s = doc.indexOf(START);
  const e = doc.indexOf(END);
  if (s >= 0 && e > s) return doc.slice(0, s) + block + doc.slice(e + END.length);
  const sep = doc.endsWith('\n') ? '\n' : '\n\n';
  return doc + sep + block + '\n';
}

function currentDoc(rel) {
  try { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); } catch (_) { return null; }
}

async function plan() {
  const manifest = neutralizeDeep(await buildManifest());
  const outputs = [{ rel: MANIFEST_REL, next: stableJson(manifest), crlf: false }];
  const block = renderDocBlock(manifest);
  for (const rel of DOC_TARGETS) {
    const cur = currentDoc(rel);
    if (cur == null) continue;
    outputs.push({ rel, next: applyBlock(cur.replace(/\r\n/g, '\n'), block), crlf: cur.includes('\r\n') });
  }
  return { manifest, outputs };
}

async function main() {
  const { manifest, outputs } = await plan();
  const drift = [];
  for (const o of outputs) {
    const cur = currentDoc(o.rel);
    const curNorm = cur == null ? null : cur.replace(/\r\n/g, '\n');
    if (curNorm !== o.next) drift.push(o.rel);
    if (!CHECK && curNorm !== o.next) {
      fs.mkdirSync(path.dirname(path.join(ROOT, o.rel)), { recursive: true });
      fs.writeFileSync(path.join(ROOT, o.rel), o.crlf ? o.next.replace(/\n/g, '\r\n') : o.next);
    }
  }
  const c = manifest.counts;
  const summary = 'platforms=' + c.platforms + ' cli=' + c.cliCommands + ' ipc=' + c.ipcHandlers + ' api=' + c.apiMounts + '/' + c.apiEndpoints + ' commandoRest=' + c.commandoRestEndpoints + ' commandoIpc=' + c.commandoIpcChannels + ' sidebar=' + c.sidebarModules + '/' + c.expectedSidebarModules + ' skills=' + c.skills;
  if (CHECK) {
    if (drift.length) {
      console.error('THEE_MICHAEL sync drift: ' + drift.join(', ') + ' (run: node scripts/sync-thee-michael.js)');
      process.exit(1);
    }
    console.log('THEE_MICHAEL sync check OK (' + summary + ', source=' + (inGit ? 'index' : 'worktree') + ')');
    return;
  }
  console.log('THEE_MICHAEL sync wrote ' + (drift.length ? drift.join(', ') : 'nothing (already in sync)') + ' (' + summary + ')');
  if (STAGED && drift.length) {
    try { git(['add', '--'].concat(drift)); console.log('THEE_MICHAEL sync staged: ' + drift.join(', ')); } catch (_) {}
  }
}

if (require.main === module) main().catch((err) => { console.error('THEE_MICHAEL sync failed: ' + (err && err.message)); process.exit(1); });

module.exports = { buildManifest, renderDocBlock, applyBlock, stableJson, MANIFEST_REL, DOC_TARGETS, START, END };
