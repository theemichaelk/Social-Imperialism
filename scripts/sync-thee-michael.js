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
 * work tree, sources are read from the index so untracked local files never leak
 * into the committed manifest. Pass --worktree to include allowlisted working-tree
 * files that are not yet committed.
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
  /^packages\/core\/src\/campaignSetup\//,
  /^apps\/api\/src\/routes\/campaignSetup\.js$/,
  /^docs\/FULL_PLATFORM_CAMPAIGN_SETUP_GUIDE\.md$/,
  /^packages\/core\/src\/commando\//,
  /^apps\/api\/src\/routes\/commando\.js$/,
  /^apps\/api\/src\/routes\/commandoExtensionCapture\.js$/,
  /^packages\/cli\/commandRegistry\.js$/,
  /^apps\/web\/src\/lib\/commandoModuleRegistry\.ts$/,
  /^apps\/web\/src\/lib\/theeMichael/,
  /^packages\/core\/src\/theeMichael/,
  /^brain\//,
  /^data\/viral-templates\/registry\.json$/,
  /^data\/viral-templates\/character-vault\.json$/,
  /^packages\/core\/src\/videoRuntimeWave2\.js$/,
  /^apps\/api\/src\/routes\/videoPipelineApi\.js$/,
  /^apps\/api\/src\/routes\/studioWave2Api\.js$/,
  /^apps\/desktop\/services\/studioFlowIpc\.js$/,
  /^packages\/core\/src\/knowledge\//,
  /^apps\/api\/src\/routes\/knowledgeApi\.js$/,
  /^scripts\/sync-knowledge-docs\.js$/,
  /^docs\/knowledge\//,
  /^packages\/core\/src\/videoOriginalityEngine\.js$/,
  /^packages\/core\/src\/videoComplianceEngine\.js$/,
  /^packages\/core\/src\/chiefOfStaff\/orchestrator\.js$/,
  /^packages\/cli\/bin\/si\.js$/,
  /^apps\/api\/src\/server\.js$/,
  /^apps\/web\/src\/components\/knowledge\//,
  /^apps\/web\/src\/components\/PageShell\.tsx$/,
  /^apps\/web\/src\/lib\/liveSupportAgent\.ts$/,
  /^apps\/web\/src\/lib\/omniBrainPlanner\.ts$/,
  /^apps\/web\/src\/components\/LiveSupportPanel\.tsx$/,
  /^apps\/web\/src\/components\/ImperialismBrainPromptBar\.tsx$/,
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
  // Default git mode reads tracked/staged files only, so a dirty local tree cannot
  // produce a manifest that CI (clean checkout) will reject. --worktree restores
  // the older allowlisted working-tree read for uncommitted capability adds.
  if (inGit && indexFiles.has(rel) && !(USE_DISK && allowedUntracked(rel))) {
    if (!dirtyVsIndex.has(rel)) {
      try { return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); } catch (_) {}
    }
    const v = readIndex(rel);
    if (v != null) return v.replace(/\r\n/g, '\n');
  }
  if (inGit && !(USE_DISK && allowedUntracked(rel))) return null;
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
      else if (pred(full) && (!inGit || indexFiles.has(full) || (USE_DISK && allowedUntracked(full)))) acc.add(full);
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

function prismaClientReady() {
  try {
    require.resolve('@prisma/client', { paths: [ROOT] });
    require(path.join(ROOT, 'node_modules/.prisma/client/default'));
    return true;
  } catch (_) {
    return false;
  }
}

function ensurePrismaClient() {
  if (prismaClientReady()) return;
  // npm ci --ignore-scripts (used in CI) skips Prisma's postinstall generate step.
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'db:generate'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });
  if (!prismaClientReady()) {
    throw new Error('Prisma client is missing. Run: npm run db:generate');
  }
}

/**
 * IPC / universal-invoke handlers: enumerate the live registry exactly like
 * apps/api/_audit-accuracy-check.js (registerAllHandlers) so the count matches the
 * audited handler total. A static ipcMain.handle scan is not equivalent and must
 * never be used as a silent fallback.
 */
function scanIpc() {
  ensurePrismaClient();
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
}

// Route modules that enforce their own auth (token or session) inside the router.
const SELF_AUTH_ROUTES = new Set(['rssVideo']);

function scanApiRoutes() {
  const server = readSrc('apps/api/src/server.js') || '';
  const mounts = [];
  for (const m of matchAll(server, /app\.use\(\s*'(\/api[^']*)'\s*,([^\n]*)\)/g)) {
    const req = /require\('\.\/routes\/([A-Za-z0-9_\-]+)'\)/.exec(m[2]);
    mounts.push({ mount: m[1], file: req ? 'apps/api/src/routes/' + req[1] + '.js' : null, auth: /requireAuth/.test(m[2]) || SELF_AUTH_ROUTES.has(req ? req[1] : '') });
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

/** Categorized Viral Template Library: live template ids, categories and example counts from the registry. */
function scanViralTemplates() {
  const raw = readSrc('data/viral-templates/registry.json');
  if (!raw) return { present: false, registry: 'data/viral-templates/registry.json', templates: 0, categories: [], items: [], examples: 0 };
  let reg;
  try { reg = JSON.parse(raw); } catch (_) { return { present: false, registry: 'data/viral-templates/registry.json', templates: 0, categories: [], items: [], examples: 0, error: 'unreadable' }; }
  const items = (Array.isArray(reg.templates) ? reg.templates : []).map((t) => ({
    templateId: String(t.templateId || ''),
    formatName: neutralLabel(String(t.formatName || '')),
    categories: [...new Set((t.categories || []).map(String))].sort(),
    examples: Array.isArray(t.examples) ? t.examples.length : 0,
    goldExample: t.goldExample ? String(t.goldExample) : null,
    driveFolderId: t.drive && t.drive.folderId ? String(t.drive.folderId) : null,
  })).sort((a, b) => a.templateId.localeCompare(b.templateId));
  const categories = [...new Set([...(Array.isArray(reg.categories) ? reg.categories.map(String) : []), ...items.flatMap((t) => t.categories)])].sort();
  return {
    present: true,
    registry: 'data/viral-templates/registry.json',
    syncScript: 'scripts/sync-viral-templates.js',
    templates: items.length,
    examples: items.reduce((n, t) => n + t.examples, 0),
    categories,
    items,
    recommend: 'recommendTemplatesForTopic(topic, category, niche) ranks templates by category match, topic/niche keywords and gold-example coverage',
    surfaces: {
      rest: ['GET /api/commando/deconstruct/templates', 'POST /api/commando/deconstruct/templates', 'POST /api/commando/deconstruct/templates/:templateId/examples', 'PATCH /api/commando/deconstruct/templates/:templateId/categories'],
      cli: 'commando_templates',
    },
  };
}


/** Michael Personal Character Vault: approved likeness references + 30-format pose mapping. */
function scanCharacterVault() {
  const raw = readSrc('data/viral-templates/character-vault.json');
  if (!raw) return { present: false };
  let v;
  try { v = JSON.parse(raw); } catch (_) { return { present: false, error: 'unreadable' }; }
  const files = Array.isArray(v.files) ? v.files : [];
  const mappings = Array.isArray(v.poseToTemplateMapping) ? v.poseToTemplateMapping : [];
  return {
    present: true,
    data: 'data/viral-templates/character-vault.json',
    module: 'packages/core/src/commando/viralDeconstructor/characterVault.js',
    owner: v.owner || null,
    driveHubFolderId: v.drive && v.drive.hub ? v.drive.hub.folderId : null,
    files: files.length,
    originals: files.filter((x) => x && x.kind === 'original').length,
    autoStyled: files.filter((x) => x && x.kind === 'auto-styled').length,
    folders: v.folderCounts || {},
    mappedTemplates: mappings.map((m) => m.templateId).sort(),
    uniqueCharacterSceneRule: v.uniqueCharacterSceneRule ? neutralLabel(String(v.uniqueCharacterSceneRule.rule || '')) : null,
    whiteboardRule: v.whiteboardRule ? { templateId: v.whiteboardRule.templateId, ctaPlacement: v.whiteboardRule.ctaPlacement, nothingBelowBoard: v.whiteboardRule.nothingBelowBoard === true } : null,
    lookup: 'getCharacterForTemplate(templateId, { topic }) returns pose folder, styling mode, 2-3 likeness references and the unique-scene directive',
    rest: ['GET /api/commando/deconstruct/character-vault', 'GET /api/commando/deconstruct/character-vault/mappings', 'GET /api/commando/deconstruct/templates/:templateId/character'],
    consumers: ['THEE_MICHAEL', 'Imperialism Brain (Chief of Staff orchestrator)', 'Live Support', 'Categorized Viral Template Library'],
  };
}

/** Reddit-to-Personal-Brand Viral Post Pipeline: synced native skill + caption rules. */
function scanRedditPersonalBrandPipeline() {
  const skillDoc = 'brain/skills/reddit-to-personal-brand-viral-post-pipeline/SKILL.md';
  const moduleRel = 'packages/core/src/commando/viralDeconstructor/redditPersonalBrandPipeline.js';
  if (!existsSrc(skillDoc) || !existsSrc(moduleRel)) return { present: false };
  let mod = null;
  try { mod = require(path.join(ROOT, moduleRel)); } catch (_) { return { present: false, error: 'unloadable' }; }
  const doc = readSrc(skillDoc) || '';
  const rules = mod.STANDING_RULES;
  const docParity = doc.includes(rules.deepSourceStudy.rule) && doc.includes(rules.multiParagraphCaptions.rule) && doc.includes(mod.HASHTAG_FOOTER) && doc.includes(mod.SEVEN_DOT_SPACER);
  return {
    present: true,
    skillId: mod.SKILL_ID,
    skillDoc,
    module: moduleRel,
    standingRules: [
      rules.deepSourceStudy.name + ': ' + rules.deepSourceStudy.rule,
      rules.multiParagraphCaptions.name + ': ' + rules.multiParagraphCaptions.rule,
      rules.footer.name + ': ' + rules.footer.rule,
      ...(rules.oauthFirstBrowserBackup ? [rules.oauthFirstBrowserBackup.name + ': ' + rules.oauthFirstBrowserBackup.rule] : []),
    ],
    hashtagFooter: mod.HASHTAG_FOOTER,
    spacerLines: mod.SPACER_LINES,
    docParity,
    crossPostChannels: Array.isArray(mod.CROSS_POST_CHANNELS) ? mod.CROSS_POST_CHANNELS.map((c) => ({ platform: c.platform, account: c.account })) : [],
    platformCaptionAdaptation: {
      fullCaptionWithFooter: Array.isArray(mod.FULL_CAPTION_CHANNELS) ? mod.FULL_CAPTION_CHANNELS.slice() : [],
      x: 'long-form, tightened <= ' + mod.X_MAX_CHARS + ' characters, or thread (each post <= ' + mod.X_MAX_CHARS + ' characters)',
      pinterest: 'Pin Title <= ' + mod.PINTEREST_TITLE_MAX_CHARS + ' characters + description <= ' + mod.PINTEREST_DESCRIPTION_MAX_CHARS + ' characters',
    },
    dailySchedule: mod.DAILY_SCHEDULE ? { timezone: mod.DAILY_SCHEDULE.timezone, slots: mod.DAILY_SCHEDULE.slots.join(', ') } : null,
    deliveryModePolicy: mod.DELIVERY_MODE_POLICY ? {
      rule: mod.DELIVERY_MODE_POLICY.id,
      name: mod.DELIVERY_MODE_POLICY.name,
      browserBackupActivated: mod.DELIVERY_MODE_POLICY.browserBackupActivated === true,
      oauthFirst: mod.DELIVERY_MODE_POLICY.oauthFirst === true,
      fallbackTriggers: mod.DELIVERY_MODE_POLICY.fallbackTriggers.join('; '),
      deliveryModes: mod.DELIVERY_MODES ? [mod.DELIVERY_MODES.oauth, mod.DELIVERY_MODES.browserBackup].join(' vs. ') : null,
      zeroCrossChannelBlocking: mod.DELIVERY_MODE_POLICY.zeroCrossChannelBlocking === true,
      flagOnly: mod.DELIVERY_MODE_POLICY.flagOnly,
      helpers: 'resolveChannelDeliveryMode(channelState), planCrossChannelDelivery(channelStates) (planning only; drafts stay approval-gated)',
    } : null,
    standingRule6DocParity: !!(rules.oauthFirstBrowserBackup && doc.includes(rules.oauthFirstBrowserBackup.rule)),
    crossPostDocParity: ['Michael S Kaswatuka', '@Tsbrenterprises', '@Tsbrenterprise', 'https://www.linkedin.com/in/tsbrenterprises', 'https://www.pinterest.com/thestonebuilderejected/', '8:00 AM, 12:00 PM, 4:00 PM, 8:30 PM, 11:00 PM'].every((x) => doc.includes(x)),
    draftFirst: true,
    consumers: ['THEE_MICHAEL', 'Imperialism Brain (Chief of Staff orchestrator)', 'Live Support', 'Categorized Viral Template Library'],
  };
}

/** Video runtime gap-fill: runtime toolchain health, finished-file originality, outro, word timestamps, variation history, remix handoff. */
function scanVideoRuntime() {
  const present = existsSrc('packages/core/src/videoRuntimeWave2.js');
  const routes = readSrc('apps/api/src/routes/videoPipelineApi.js') || '';
  const endpoints = matchAll(routes, /router\.(get|post)\(\s*'(\/video\/(?:runtime\/health|projects\/:id\/(?:finished-originality|outro-plan|outro|word-timestamps|variation-check|remix-handoff)))'/g)
    .map((m) => m[1].toUpperCase() + ' /api/studio' + m[2]).sort();
  const health = readSrc('apps/api/src/routes/studioWave2Api.js') || '';
  return {
    present,
    module: 'packages/core/src/videoRuntimeWave2.js',
    endpoints,
    providerHealthIncludesRuntime: health.includes('getProviderAndRuntimeHealth'),
    providerHealth: 'GET /api/studio/providers/health',
    desktopIpc: 'siStudioFlow:providersHealthLocal',
    capabilities: ['CLI + video-engine runtime health (render encoder, media inspector, media downloader, Python/Node runtimes, frame render browser)', 'finished-file originality score from measured duration, streams, aspect and loudness', '3.2 s branded animated outro plan + apply', 'hosted word-level caption timestamps (honest provider_not_configured when unset)', 'zero-repetition variation history', 'Discover remix -> video project handoff'],
  };
}
/** Content Sourcing & Publishing: profile style analyzer, RSS/Atom pipeline, Auto-Source & Publish rules. */
function scanContentSourcing(commando) {
  const present = existsSrc('packages/core/src/commando/sourcing/index.js');
  const handlers = readSrc('packages/core/src/commando/sourcing/handlers.js') || '';
  const block = (handlers.split('SOURCING_CHANNELS = Object.freeze([')[1] || '').split(']')[0];
  const channels = uniqSort(matchAll(block, /'(commando-[a-z0-9\-]+)'/g).map((m) => m[1]));
  const extRoute = readSrc('apps/api/src/routes/commandoExtensionCapture.js') || '';
  const extEndpoints = matchAll(extRoute, /router\.(get|post|put|patch|delete)\(\s*'([^']*)'/g).map((r) => r[1].toUpperCase() + ' /api/commando/sourcing/extension' + r[2]).filter((e) => !e.endsWith('/research-capture'));
  const rest = [...commando.restEndpoints.filter((e) => e.includes('/sourcing')), ...extEndpoints];
  return {
    present,
    modules: commando.modules.filter((m) => m.startsWith('sourcing/')),
    restEndpoints: rest,
    ipcChannels: channels,
    cliCommands: commando.cliCommands.filter((n) => n === 'commando_sourcing'),
    sourceTypes: ['profile_url', 'rss_feed'],
    cadenceTypes: ['daily_count', 'weekdays', 'interval_hours', 'on_new_rss_item'],
    modes: { default: 'approval_queue', options: ['approval_queue', 'auto_schedule'] },
    surfaces: ['Create', 'Engagement', 'Library', 'Schedule'],
    events: ['commando.sourcing_profile_analyzed', 'commando.sourcing_winner_deconstructed', 'commando.sourcing_style_reproduced', 'commando.sourcing_rss_polled', 'commando.sourcing_rule_executed', 'commando.sourcing_items_queued', 'commando.sourcing_items_scheduled'],
    scheduler: 'Recurring RSS polling and due rules run inside the scheduled Commando monitor routines (commando.sweep / commando.followup)',
    companionExtension: {
      path: 'apps/extension',
      manifest: 'Manifest V3, permissions activeTab + storage + scripting (scripting is required for activeTab DOM capture)',
      packageScript: 'node scripts/package-extension.js',
      tokenAuth: 'Scoped extension tokens stored as SHA-256 hashes; raw token returned once on issue; revocable',
      captureEndpoints: extEndpoints,
    },
    security: 'SSRF-guarded fetch with per-redirect re-validation, XXE-safe bounded XML parsing, 403 tenant/project/campaign isolation, 423 automation freeze, redactCommando',
  };
}

function scanResearchLibrary(commando) {
  const handlers = readSrc('packages/core/src/commando/researchLibrary/handlers.js') || '';
  const block = (handlers.split('RESEARCH_CHANNELS = Object.freeze([')[1] || '').split(']')[0];
  const ipcChannels = uniqSort(matchAll(block, /'(commando-[a-z0-9\-]+)'/g).map((m) => m[1]));
  const restEndpoints = commando.restEndpoints.filter((e) => e.includes('/research'));
  const ext = readSrc('apps/api/src/routes/commandoExtensionCapture.js') || '';
  let prompts = 0;
  try { prompts = require(path.join(ROOT, 'packages/core/src/commando/researchLibrary/prompts')).RESEARCH_PROMPTS.length; } catch (_) { prompts = 0; }
  return {
    present: existsSrc('packages/core/src/commando/researchLibrary/library.js'),
    restEndpoints,
    ipcChannels,
    cliCommands: scanCli().filter((n) => n === 'commando_research'),
    prompts,
    formula: 'reactions + comments x3 + shares x5',
    outlierThreshold: '2.0x',
    extensionEndpoint: /research-capture/.test(ext) ? 'POST /api/commando/sourcing/extension/research-capture' : null,
    surfaces: ['Browse Posts', 'Library', 'Dashboard', 'Prompt Vault'],
    storage: 'tenant/project/campaign-scoped research-library document (tmp/commando or SI_COMMANDO_DATA_DIR)',
  };
}
/** Multi-Account Operations: safe brand-group orchestration, account matrix, campaigns, approval-gated staggered queues. */
function scanOperations(commando) {
  const handlers = readSrc('packages/core/src/commando/operations/handlers.js') || '';
  const routes = readSrc('packages/core/src/commando/operations/routes.js') || '';
  const ipcChannels = uniqSort(matchAll(routes, /channel: '(commando-ops-[a-z0-9\-]+)'/g).map((m) => m[1]));
  const restEndpoints = commando.restEndpoints.filter((e) => e.includes('/ops/') || e.endsWith('/ops'));
  let windows = 0; let schedulingTemplates = 0;
  try { const w = require(path.join(ROOT, 'packages/core/src/commando/operations/windows')); windows = w.activityCatalog().length; schedulingTemplates = w.SCHEDULING_TEMPLATES.length; } catch (_) {}
  return {
    present: existsSrc('packages/core/src/commando/operations/operations.js') && handlers.includes('OPS_CHANNELS'),
    restEndpoints,
    ipcChannels,
    cliCommands: scanCli().filter((n) => n === 'commando_ops'),
    platformWindows: windows,
    schedulingTemplates,
    accountStatuses: ['ready', 'needs_auth', 'paused'],
    recurrence: ['once', 'hourly', 'daily', 'weekly'],
    aiTeamRoles: ['researcher', 'planner', 'creator', 'operator', 'analyst'],
    officialConnectors: ['local', 'discord', 'telegram', 'mastodon', 'bluesky', 'wordpress', 'webhook'],
    approvalGates: 'Campaigns start pending_approval; runs only queue pending_approval items; items are released to the local outbox only after explicit approved: true. Nothing is published live by operations.',
    safety: 'Official connectors or local outbox only; no fingerprint spoofing, ban-evasion warm-up, account farming, unofficial engagement, or proxy rotation. 403 tenant isolation, 423 automation freeze and workspace emergency freeze, 428 approval/confirmation required.',
    unification: 'Campaign blueprints and staggered queues assign category-matched Categorized Viral Template Library templates and Character Vault unique-scene variations per account (whiteboard-only rule preserved).',
    surfaces: ['Campaign Manager', 'Scheduler', 'Account Hub', 'Dashboard', 'Create', 'Settings'],
    openapi: 'GET /api/commando/ops/openapi.json (OpenAPI 3.1)',
  };
}
/** Video engineering knowledge layer: packs, draft-first intents, workflows, CLI commands, endpoints, docs drift. */
function scanKnowledge() {
  const present = existsSrc('packages/core/src/knowledge/videoEngineeringKnowledge.js');
  if (!present) return { present: false };
  let summary = { version: null, packs: [], counts: {} };
  try { summary = require(path.join(ROOT, 'packages/core/src/knowledge/videoEngineeringKnowledge.js')).knowledgeSummary(); } catch (_) {}
  const routes = readSrc('apps/api/src/routes/knowledgeApi.js') || '';
  const endpoints = matchAll(routes, /router\.(get|post)\(\s*'([^']*)'/g).map((m) => m[1].toUpperCase() + ' /api/knowledge' + (m[2] === '/' ? '' : m[2])).sort();
  const orch = readSrc('packages/core/src/chiefOfStaff/orchestrator.js') || '';
  const intentBlock = (orch.split('const KNOWLEDGE_NODE_ACTIONS = new Set([')[1] || '').split(']')[0];
  const intents = matchAll(intentBlock, /'([a-z]+\.[a-z_]+)'/g).map((m) => m[1]);
  const cliNames = ['video_pacing', 'video_genres', 'video_platforms', 'video_components', 'video_shot_sheet', 'video_triage', 'video_pass_everywhere', 'knowledge', 'campaign_matrix'];
  const cli = scanCli().filter((n) => cliNames.includes(n));
  let docsDrift = [];
  try { docsDrift = require(path.join(ROOT, 'scripts/sync-knowledge-docs.js')).checkKnowledgeDocs(); } catch (err) { docsDrift = ['knowledge docs check failed: ' + (err && err.message)]; }
  return {
    present: true,
    version: summary.version,
    packs: (summary.packs || []).map((x) => x.name).sort(),
    counts: summary.counts || {},
    intents: intents.slice().sort(),
    intentMode: 'draft-first, approval-gated',
    workflows: [
      'Brief -> genre/format pick -> pacing plan -> blueprint -> originality/universal score -> revise loop -> cue sheet -> render -> compliance + readcheck -> approval -> schedule',
      'Published video -> retention analytics -> triage -> recut plan or rewind-spike short extraction -> approval',
      'Knowledge upload -> parse -> diff against current packs -> conflict report -> admin approval -> docs + THEE_MICHAEL manifest sync',
    ],
    cliCommands: cli,
    endpoints,
    consumers: ['Imperialism Brain planner', 'Live Support', 'THEE_MICHAEL', 'CLI', 'Docs sync', 'Module panels (32 modules via PageShell)'],
    docs: ['docs/knowledge/VIDEO_ENGINEERING_KNOWLEDGE.md', 'docs/knowledge/SOURCE_RECONCILIATION.md', 'docs/knowledge/PLATFORM_HOW_TO_PLAYBOOK.md', 'docs/knowledge/SOP_PLAN_PLATFORM_PASSING_VIDEO.md', 'docs/knowledge/SOP_TRIAGE_RETENTION_CURVE.md', 'docs/knowledge/SOP_IMPORT_KNOWLEDGE_SHEET.md'],
    docsInSync: docsDrift.length === 0,
    docsDrift,
    guardrails: 'Official connections and user-initiated capture only; no proxies, warm-up or account farming, bulk likes/follows/unsolicited messages, lead scraping, or unofficial phone/remote automation. Knowledge import accepts .xlsx/.docx/.csv only, rejects macros, and applies only after admin approval.',
  };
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
  const viralHandlers = readSrc('packages/core/src/commando/viralDeconstructor/handlers.js') || '';
  const viralBlock = (viralHandlers.split('VIRAL_DECONSTRUCTOR_CHANNELS = Object.freeze([')[1] || '').split(']')[0];
  const sourcingHandlers = readSrc('packages/core/src/commando/sourcing/handlers.js') || '';
  const sourcingBlock = (sourcingHandlers.split('SOURCING_CHANNELS = Object.freeze([')[1] || '').split(']')[0];
  const researchHandlers = readSrc('packages/core/src/commando/researchLibrary/handlers.js') || '';
  const researchBlock = (researchHandlers.split('RESEARCH_CHANNELS = Object.freeze([')[1] || '').split(']')[0];
  const opsRoutes = readSrc('packages/core/src/commando/operations/routes.js') || '';
  const channels = uniqSort([
    ...matchAll(channelsBlock, /'(commando-[a-z0-9\-]+)'/g).map((m) => m[1]),
    ...matchAll(viralBlock, /'(commando-[a-z0-9\-]+)'/g).map((m) => m[1]),
    ...matchAll(sourcingBlock, /'(commando-[a-z0-9\-]+)'/g).map((m) => m[1]),
    ...matchAll(researchBlock, /'(commando-[a-z0-9\-]+)'/g).map((m) => m[1]),
    ...matchAll(opsRoutes, /channel: '(commando-ops-[a-z0-9\-]+)'/g).map((m) => m[1]),
  ]);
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
    modules: walkFiles('packages/core/src/commando', (f) => f.endsWith('.js')).map((f) => f.slice('packages/core/src/commando/'.length)),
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
  // Snapshot console before scanIpc mutes it; restoring a snapshot taken afterwards
  // would leave console.log silenced and hide the successful --check summary.
  const origConsole = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  let ipc = scanIpc();
  if (ipc && typeof ipc.then === 'function') {
    console.log = console.warn = console.error = console.info = () => {};
    try {
      const r = await ipc;
      ipc = r && r.handlers ? uniqSort(Object.keys(r.handlers)) : null;
    } finally { Object.assign(console, origConsole); }
  } else if (ipc && ipc.handlers) {
    ipc = uniqSort(Object.keys(ipc.handlers));
    Object.assign(console, origConsole);
  } else {
    Object.assign(console, origConsole);
  }
  if (!ipc || !ipc.length) {
    throw new Error('Live IPC registry returned no handlers');
  }
  const sidebar = scanSidebarModules();
  const commando = scanCommando();
  const skills = scanSkills();
  const brainDocs = scanBrainDocs();
  const viralTemplates = scanViralTemplates();
  const characterVault = scanCharacterVault();
  const videoRuntime = scanVideoRuntime();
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
      viralTemplates: viralTemplates.templates,
      viralTemplateCategories: viralTemplates.categories.length,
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
    viralTemplateLibrary: viralTemplates,
    characterVault,
    videoRuntime,
    contentSourcing: scanContentSourcing(commando),
    researchLibrary: scanResearchLibrary(commando),
    multiAccountOperations: scanOperations(commando),
    videoEngineeringKnowledge: scanKnowledge(),
    platformFeaturePlaybooks: (() => {
      try {
        const pb = require(path.join(ROOT, 'packages/core/src/knowledge/platformFeaturePlaybooks.js'));
        return {
          present: true,
          version: pb.PLAYBOOK_VERSION,
          count: pb.PLATFORM_FEATURE_PLAYBOOKS.length,
          categories: uniqSort(pb.PLATFORM_FEATURE_PLAYBOOKS.map((p) => p.category)),
          playbooks: pb.PLATFORM_FEATURE_PLAYBOOKS.map((p) => ({ id: p.id, title: neutralLabel(p.title), category: p.category, route: p.route, badge: p.badge })).sort((a, b) => a.id.localeCompare(b.id)),
          doc: 'docs/knowledge/PLATFORM_HOW_TO_PLAYBOOK.md',
          apiEndpoints: ['GET /api/knowledge/playbooks', 'GET /api/knowledge/playbooks/:id', 'POST /api/knowledge/how-to'],
          cliCommand: 'si knowledge howto [topic]',
        };
      } catch (_) {
        return { present: false, count: 0, playbooks: [] };
      }
    })(),
    redditPersonalBrandPipeline: scanRedditPersonalBrandPipeline(),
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
  L.push('| Brain docs | ' + c.brainDocs + ' |');
  L.push('| Viral templates / categories | ' + (c.viralTemplates || 0) + ' / ' + (c.viralTemplateCategories || 0) + ' |', '');
  if (m.contentSourcing && m.contentSourcing.present) {
    const cs2 = m.contentSourcing;
    L.push('**Content Sourcing & Publishing (' + cs2.restEndpoints.length + ' REST endpoints, ' + cs2.ipcChannels.length + ' IPC channels):** Profile Link Style & Top-Viral Analyzer (SSRF-guarded, pasted-sample fallback, 1-click Deconstruct Winner into Viral Template, Reproduce in This Style), RSS/Atom -> Commando pipeline (XXE-safe bounded XML, include/exclude filters, URL+GUID dedup, Poll Now + recurring polling), and Auto-Source & Publish rules (templates or auto-match across categories, time slots + IANA timezone, cadence ' + cs2.cadenceTypes.join(', ') + ', default mode ' + cs2.modes.default + '). Companion Chrome/Edge extension (apps/extension) captures profiles and single viral posts through scoped hashed tokens. Embedded in ' + cs2.surfaces.join(', ') + '. CLI ' + code('commando_sourcing') + '. ' + cs2.scheduler + '.', '');
  }
  if (m.researchLibrary && m.researchLibrary.present) {
    const rl = m.researchLibrary;
    L.push('**Research Library & Outlier Scoring (' + rl.restEndpoints.length + ' REST endpoints, ' + rl.ipcChannels.length + ' IPC channels):** captured profiles, groups, posts, comments, folders, bookmarks, saved items and swipe decisions; weighted score ' + rl.formula + '; profile-median baseline and outlier ratio/multiplier >= ' + rl.outlierThreshold + ' plus z-score; top-1% Discovery; profile compare; cadence grid; ' + rl.prompts + ' research prompts; analyze, 3 hook rewrites, remix, remix-to-draft (Approval Queue) and remix-to-video handoffs; agency client assignment; benchmark snapshots; CSV/JSON/Markdown export; viral template + character setup recommendations. Companion extension one-click save: ' + code(rl.extensionEndpoint) + '. Surfaces: ' + rl.surfaces.join(', ') + '. CLI ' + code('commando_research') + '.', '');
  }
  if (m.multiAccountOperations && m.multiAccountOperations.present) {
    const mo = m.multiAccountOperations;
    L.push('**Multi-Account Operations (' + mo.restEndpoints.length + ' REST endpoints, ' + mo.ipcChannels.length + ' IPC channels):** account matrix (groups, markets, languages, timezones, status ' + mo.accountStatuses.join('/') + ', per-account daily/hourly caps bounded by platform caps) with CSV/JSON import/export; brand groups; nested Spintax with deterministic per-account variants; personas; AI Team projects (' + mo.aiTeamRoles.join(', ') + ') and skill playbooks; recurring campaigns (' + mo.recurrence.join('/') + ') with active hours, ' + mo.platformWindows + ' per-platform activity windows and staggered cross-account queues; dry-run preflight compliance validator; run log + retry; health/quota/error/audit ledger; reusable campaign blueprints; desk reader (SSRF-guarded); RSS/keyword monitors with saved reply drafts; worker registry; ' + mo.schedulingTemplates + ' scheduling templates as video brief presets; pause/resume and emergency freeze; ' + mo.openapi + '. ' + mo.approvalGates + ' ' + mo.safety + ' ' + mo.unification + ' Surfaces: ' + mo.surfaces.join(', ') + '. CLI ' + code('commando_ops') + '.', '');
  }
  L.push('**Platforms (' + c.platforms + '):** ' + m.platforms.map((p) => p.label).join(', '), '');
  L.push('**Social OAuth Intelligence:** ' + (m.oauthIntelligence.present ? m.oauthIntelligence.modules.length + ' modules' + (m.oauthIntelligence.mount ? ', mounted at ' + code(m.oauthIntelligence.mount) : '') : 'not present'), '');
  L.push('**Chief of Staff:** ' + (m.chiefOfStaff.present ? m.chiefOfStaff.modules.length + ' modules, ' + m.chiefOfStaff.endpoints.length + ' endpoints' : 'not present'), '');
  L.push('**Engagement Commando:** ' + (m.commando.present ? 'QuantumBus hooks: ' + m.commando.quantumBusHooks.join(', ') + '; onboarding pipeline: ' + m.commando.onboarding.endpoints.length + ' endpoints; platform ready only after verification: ' + m.commando.onboarding.readyRequiresVerification : 'not present'), '');
  L.push('**Commando REST endpoints:** ' + m.commando.restEndpoints.map(code).join(', '), '');
  L.push('**CLI commands (' + c.cliCommands + '):** ' + m.cliCommands.map(code).join(', '), '');
  L.push('**Sidebar modules:** ' + m.sidebar.modules.map((x) => x.label + ' (' + x.group + ')').join(', '), '');
  if (m.viralTemplateLibrary && m.viralTemplateLibrary.present) {
    const v = m.viralTemplateLibrary;
    L.push('**Categorized Viral Template Library (' + v.templates + ' templates, ' + v.examples + ' examples):** categories ' + v.categories.join(', ') + '. Templates: ' + v.items.map((t) => code(t.templateId) + ' [' + t.categories.join(', ') + ']').join('; ') + '. Registry: ' + code(v.registry) + '; sync: ' + code('node scripts/sync-viral-templates.js') + ' (then THEE_MICHAEL sync). Recommend with ' + code('recommendTemplatesForTopic(topic, category, niche)') + '; CLI ' + code('commando_templates') + '.', '');
  }
  if (m.characterVault && m.characterVault.present) {
    const cv = m.characterVault;
    L.push('**Michael Personal Character Vault (' + cv.files + ' approved files: ' + cv.originals + ' originals + ' + cv.autoStyled + ' auto-styled; ' + cv.mappedTemplates.length + ' format mappings):** Drive hub ' + code(cv.driveHubFolderId) + '. Data ' + code(cv.data) + '. Lookup ' + code(cv.lookup) + '. REST: ' + cv.rest.map(code).join(', ') + '. Unique scene rule: ' + (cv.uniqueCharacterSceneRule || 'n/a') + ' Whiteboard card rule: render only the framed whiteboard with marker tray; CTA in caption only. Consumers: ' + cv.consumers.join(', ') + '.', '');
  }
  if (m.videoRuntime && m.videoRuntime.present) {
    const vr = m.videoRuntime;
    L.push('**Video Runtime & Production Wiring (' + vr.endpoints.length + ' endpoints):** ' + vr.capabilities.join('; ') + '. Endpoints: ' + vr.endpoints.map(code).join(', ') + '. Provider health ' + code(vr.providerHealth) + ' includes runtime toolchain: ' + vr.providerHealthIncludesRuntime + '; desktop IPC ' + code(vr.desktopIpc) + '.', '');
  }
  if (m.videoEngineeringKnowledge && m.videoEngineeringKnowledge.present) {
    const vk = m.videoEngineeringKnowledge;
    L.push('**Video Engineering Knowledge (version ' + vk.version + ', ' + vk.packs.length + ' packs):** ' + vk.packs.map(code).join(', ') + '. ' + (vk.counts.genres || 0) + ' genres, ' + (vk.counts.platforms || 0) + ' platform rule sets, ' + (vk.counts.techniques || 0) + ' production techniques, ' + (vk.counts.shotSheets || 0) + ' shot sheets, wired into ' + (vk.counts.modules || 0) + ' modules. Draft-first intents: ' + vk.intents.map(code).join(', ') + '. Workflows: ' + vk.workflows.join(' | ') + '. CLI: ' + vk.cliCommands.map(code).join(', ') + '. Endpoints: ' + vk.endpoints.map(code).join(', ') + '. Docs in sync: ' + vk.docsInSync + '. Consumers: ' + vk.consumers.join(', ') + '. ' + vk.guardrails, '');
  }
  if (m.redditPersonalBrandPipeline && m.redditPersonalBrandPipeline.present) {
    const rp = m.redditPersonalBrandPipeline;
    L.push('**Reddit-to-Personal-Brand Viral Post Pipeline:** skill ' + code(rp.skillId) + ' (' + code(rp.skillDoc) + '), runtime ' + code(rp.module) + '. ' + rp.standingRules.join(' ') + ' Footer: ' + rp.spacerLines + ' single-dot spacer lines + ' + code(rp.hashtagFooter) + '. Skill doc parity: ' + rp.docParity + '. Cross-post channels: ' + (rp.crossPostChannels || []).map((c) => c.platform + ': ' + c.account).join('; ') + '. Platform caption adaptation: Facebook/Instagram/LinkedIn full multi-paragraph + 7-dot footer; X ' + ((rp.platformCaptionAdaptation && rp.platformCaptionAdaptation.x) || 'n/a') + '; Pinterest ' + ((rp.platformCaptionAdaptation && rp.platformCaptionAdaptation.pinterest) || 'n/a') + '. Staggered daily schedule: ' + (rp.dailySchedule ? rp.dailySchedule.slots + ' ' + rp.dailySchedule.timezone : 'n/a') + '. Cross-post doc parity: ' + rp.crossPostDocParity + '.' + (rp.deliveryModePolicy ? ' Delivery-mode policy (' + rp.deliveryModePolicy.rule + ', ' + rp.deliveryModePolicy.name + '): browser backup activated: ' + rp.deliveryModePolicy.browserBackupActivated + '; OAuth first: ' + rp.deliveryModePolicy.oauthFirst + '; fallback triggers: ' + rp.deliveryModePolicy.fallbackTriggers + '; delivery modes: ' + rp.deliveryModePolicy.deliveryModes + '; zero cross-channel blocking: ' + rp.deliveryModePolicy.zeroCrossChannelBlocking + '; flag only: ' + rp.deliveryModePolicy.flagOnly + '. Standing Rule 6 doc parity: ' + rp.standingRule6DocParity + '.' : '') + ' Draft/review first; nothing is posted without explicit approval. Consumers: ' + rp.consumers.join(', ') + '.', '');
  }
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
    const vk = manifest.videoEngineeringKnowledge;
    if (vk && vk.present && !vk.docsInSync) {
      console.error('Knowledge drift: ' + vk.docsDrift.join(', ') + ' (run: node scripts/sync-knowledge-docs.js, then node scripts/sync-thee-michael.js)');
      process.exit(1);
    }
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
