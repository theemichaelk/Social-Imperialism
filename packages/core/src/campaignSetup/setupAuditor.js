'use strict';

/**
 * Live State Auditor — "where am I at / what needs to be done".
 *
 * Builds a secret-free snapshot of the workspace (campaigns, brand, accounts,
 * posts, keywords, keys presence, Commando module data) and evaluates every
 * module in the 32-module setup registry.
 *
 * Secret safety: only token PRESENCE and public names are reported. Values are
 * never read into the output.
 */

const registry = require('./moduleSetupRegistry');
const keysService = require('../../../../apps/desktop/services/keys');

const STATUSES = Object.freeze(['complete', 'partial', 'missing', 'blocked']);

function parseJson(raw, fallback) {
  if (raw && typeof raw === 'object') return raw;
  try { return raw ? JSON.parse(raw) : fallback; } catch (_) { return fallback; }
}

function safeGet(store, key) {
  try {
    const getter = store && typeof store.__rawGetItem === 'function' ? store.__rawGetItem : store && typeof store.getItem === 'function' ? store.getItem.bind(store) : null;
    return getter ? getter(key) : null;
  } catch (_) { return null; }
}

function arr(v) { return Array.isArray(v) ? v : []; }

function present(v) {
  try { return keysService.isRealSecretValue(v); } catch (_) { return typeof v === 'string' && v.trim().length > 0; }
}

function classifyAccount(a) {
  const meta = a && typeof a === 'object' ? a : {};
  const text = [meta.connectionMethod, meta.authMethod, meta.transport, meta.deliveryMode, meta.method, meta.mode, meta.type, meta.accountType]
    .map((x) => String(x || '').toLowerCase()).join(' ');
  const status = String(meta.status || '').toLowerCase();
  const hasOauthToken = Boolean(meta.encryptedTokens || meta.accessToken || meta.oauthConnected === true || meta.tokenPresent === true);
  let deliveryMode;
  if (/browser/.test(text) || meta.browserBackup === true || meta.browserSession === true) deliveryMode = 'Browser Backup';
  else if (hasOauthToken || /oauth|official|api/.test(text)) deliveryMode = 'OAuth';
  else if (status === 'connected' || status === 'ready' || status === 'active') deliveryMode = 'OAuth';
  else deliveryMode = 'Not connected';
  const connected = deliveryMode !== 'Not connected' && !['needs_auth', 'disconnected', 'revoked', 'error', 'expired'].includes(status);
  return {
    id: meta.id ? String(meta.id) : null,
    platform: String(meta.platform || 'other').toLowerCase(),
    handle: meta.handle ? String(meta.handle).slice(0, 80) : null,
    status: status || (connected ? 'connected' : 'created'),
    deliveryMode: connected ? deliveryMode : 'Not connected',
    connected,
    source: meta.__source || 'linked',
  };
}

/** Collect linked accounts from the project store without exposing token material. */
function collectStoreAccounts(store, campaigns, projectId) {
  const out = [];
  const seen = new Set();
  const keys = new Set();
  if (projectId) keys.add('linkedAccounts_' + projectId);
  for (const c of campaigns) if (c && c.id) keys.add('linkedAccounts_' + c.id);
  keys.add('linkedAccounts_default');
  for (const k of keys) {
    for (const a of arr(parseJson(safeGet(store, k), []))) {
      if (!a || typeof a !== 'object') continue;
      const key = String(a.id || (a.platform + ':' + a.handle));
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...a, __source: 'linked' });
    }
  }
  return out;
}

function tokenPresence(store, campaignId) {
  let stored = {};
  try { stored = keysService.readStoredApiKeys(store, campaignId) || {}; } catch (_) { stored = {}; }
  let resolved = stored;
  try { resolved = keysService.resolveKeys(stored) || stored; } catch (_) { resolved = stored; }
  const vaultPlatforms = new Set();
  try {
    const vault = require('../oauthIntelligence/campaignVault');
    const scope = vault.bindOauthScope(store, { campaignId });
    for (const e of vault.listVaultMetadata(store, scope)) if (e && e.configured) vaultPlatforms.add(e.platform);
  } catch (_) { /* vault unavailable -> settings presence only */ }
  const result = {};
  for (const [name, t] of Object.entries(registry.TOKEN_CATALOG)) {
    const presentFields = t.fields.filter((f) => present(stored[f]) || present(resolved[f]));
    const vaultHit = t.platform ? vaultPlatforms.has(t.platform) : false;
    const isPresent = t.kind === 'oauth_app' ? (presentFields.length >= Math.min(2, t.fields.length) || vaultHit) : presentFields.length > 0;
    result[name] = { name, label: t.label, kind: t.kind, present: isPresent, source: vaultHit ? 'campaign_vault' : presentFields.length ? 'settings' : 'none' };
  }
  return result;
}

function commandoSignals(scope) {
  const out = {};
  if (!scope) return out;
  let bridge;
  try { bridge = require('../commando/sidebarModuleBridge'); } catch (_) { return out; }
  for (const id of registry.MODULE_SETUP_REGISTRY.map((m) => m.id)) {
    try { out[id] = bridge.getModuleContext(id, scope).data || {}; } catch (_) { out[id] = {}; }
  }
  return out;
}

function countOf(v) {
  if (!v || typeof v !== 'object') return 0;
  for (const k of ['count', 'total', 'pending', 'seeded']) if (Number.isFinite(Number(v[k]))) return Number(v[k]);
  if (Array.isArray(v)) return v.length;
  if (Array.isArray(v.items)) return v.items.length;
  return 0;
}

/**
 * Build a secret-free snapshot.
 * input: { store, scope:{organizationId,projectId,campaignId}, db:{accounts,campaigns,brandDna,counts}, route, user }
 */
function buildSnapshot(input = {}) {
  const store = input.store || null;
  const db = input.db || {};
  const campaigns = arr(parseJson(safeGet(store, 'campaigns'), [])).filter((c) => c && c.id);
  for (const c of arr(db.campaigns)) {
    if (c && c.id && !campaigns.some((x) => String(x.id) === String(c.id))) campaigns.push({ id: c.id, brandName: c.name || c.brandName, status: c.status });
  }
  const projectId = (input.scope && input.scope.projectId) || (store && store.projectId) || null;
  const requested = input.campaignId ? String(input.campaignId) : null;
  const activeCampaignId = requested || safeGet(store, 'activeCampaignId') || (input.scope && input.scope.campaignId) || projectId || (campaigns[0] && campaigns[0].id) || null;
  const activeCampaign = campaigns.find((c) => String(c.id) === String(activeCampaignId)) || null;

  const rawAccounts = collectStoreAccounts(store, campaigns, projectId);
  for (const a of arr(db.accounts)) {
    const key = String(a.id || '');
    if (!rawAccounts.some((x) => String(x.id || '') === key)) rawAccounts.push({ ...a, __source: 'database' });
  }
  // Multi-account operations matrix (created accounts).
  let opsAccounts = [];
  try {
    const opsStore = require('../commando/operations/opsStore');
    if (input.scope) opsAccounts = arr(opsStore.load(input.scope).accounts).map((a) => ({ ...a, __source: 'account_matrix' }));
  } catch (_) { opsAccounts = []; }
  const accounts = rawAccounts.map(classifyAccount);
  const createdAccounts = opsAccounts.map((a) => ({ ...classifyAccount(a), source: 'account_matrix' }));

  const brandDna = db.brandDna || parseJson(safeGet(store, 'brandDna'), null) || null;
  const brandFromCampaign = activeCampaign && (activeCampaign.brandName || activeCampaign.domain);
  const keywordsStore = arr(parseJson(safeGet(store, 'keywords'), []));
  const library = ['contentLibrary', 'library', 'contentAssets', 'mediaAssets'].reduce((n, k) => n + arr(parseJson(safeGet(store, k), [])).length, 0);
  const prompts = ['promptVault', 'promptTemplates', 'promptRecipes'].reduce((n, k) => n + arr(parseJson(safeGet(store, k), [])).length, 0);
  const rules = ['autoRules', 'rules', 'automationRecipes'].reduce((n, k) => n + arr(parseJson(safeGet(store, k), [])).length, 0);
  const automations = ['automations', 'routines'].reduce((n, k) => n + arr(parseJson(safeGet(store, k), [])).length, 0);
  const videos = ['videoProjects', 'videoStudioProjects'].reduce((n, k) => n + arr(parseJson(safeGet(store, k), [])).length, 0);
  const rss = ['rssFeeds', 'podcastFeeds'].reduce((n, k) => n + arr(parseJson(safeGet(store, k), [])).length, 0);
  const counts = db.counts || {};

  const scope = input.scope || null;
  const commando = commandoSignals(scope);
  let frozen = String(process.env.SI_AUTOMATION_FREEZE || '') === '1';
  try {
    const opsStore = require('../commando/operations/opsStore');
    if (scope && opsStore.load(scope).emergencyFreeze.active) frozen = true;
  } catch (_) { /* ignore */ }

  const tokens = tokenPresence(store, activeCampaignId);
  const domain = (activeCampaign && activeCampaign.domain) || db.projectDomain || (brandDna && brandDna.websiteUrl) || '';

  return {
    route: input.route ? String(input.route) : null,
    campaigns: campaigns.map((c) => ({ id: String(c.id), name: c.brandName || c.name || null, domain: c.domain || null, status: c.status || null })),
    activeCampaignId: activeCampaignId ? String(activeCampaignId) : null,
    activeCampaignName: activeCampaign ? (activeCampaign.brandName || activeCampaign.name || null) : null,
    accounts,
    createdAccounts,
    brand: {
      present: Boolean(brandDna && (brandDna.brandName || brandDna.websiteUrl)) || Boolean(brandFromCampaign),
      voiceAndAudience: Boolean(brandDna && (brandDna.voiceTone || brandDna.audience)) || Boolean(activeCampaign && activeCampaign.tone),
      memory: Boolean(brandDna && (brandDna.memoryJson || brandDna.captionPrompt)) || Number(counts.brandDocuments || 0) + Number(counts.brandMemoryRules || 0) > 0,
    },
    counts: {
      keywords: Math.max(keywordsStore.length, Number(counts.keywords || 0)),
      posts: Number(counts.posts || 0),
      scheduledPosts: Number(counts.scheduledPosts || 0),
      library: library + Number(counts.mediaAssets || 0),
      prompts: prompts + Number(counts.promptRecipes || 0),
      rules: rules + Number(counts.automationRecipes || 0),
      automations: automations + Number(counts.automations || 0),
      videos: videos + Number(counts.videoProjects || 0),
      rss: rss + Number(counts.rssFeeds || 0),
      aiReplies: Number(counts.aiReplies || 0),
      designs: Number(counts.mediaAssets || 0),
    },
    domain: domain ? String(domain) : '',
    hasUser: input.hasUser !== false,
    frozen,
    tokens,
    commando,
  };
}

function watchlists(s) { const c = s.commando || {}; return countOf(c.engagement && c.engagement.watchlists) || countOf(c.onboarding && c.onboarding.watchlists); }
function blockers(s) { const c = s.commando || {}; return countOf(c['dashboard-issues'] && c['dashboard-issues'].blockers); }

const CHECKS = {
  has_campaign: (s) => s.campaigns.length > 0,
  has_active_campaign: (s) => Boolean(s.activeCampaignId),
  has_connected_account: (s) => s.accounts.some((a) => a.connected) || s.createdAccounts.some((a) => a.connected),
  has_oauth_account: (s) => s.accounts.concat(s.createdAccounts).some((a) => a.connected && a.deliveryMode === 'OAuth'),
  has_created_or_connected_account: (s) => s.accounts.length > 0 || s.createdAccounts.length > 0,
  has_scheduled_or_published_post: (s) => s.counts.scheduledPosts > 0 || s.counts.posts > 0,
  has_posts_or_drafts: (s) => s.counts.posts > 0 || s.counts.scheduledPosts > 0,
  has_brand_profile: (s) => s.brand.present,
  brand_voice_and_audience: (s) => s.brand.voiceAndAudience,
  onboarding_complete_or_watchlist: (s) => watchlists(s) > 0 || (s.brand.present && s.accounts.length > 0),
  has_library_assets: (s) => s.counts.library > 0,
  has_design_or_media_assets: (s) => s.counts.designs > 0 || s.counts.library > 0,
  has_video_project: (s) => s.counts.videos > 0,
  has_prompt_templates: (s) => s.counts.prompts > 0,
  has_watchlist: (s) => watchlists(s) > 0,
  has_ai_replies_or_watchlist: (s) => s.counts.aiReplies > 0 || watchlists(s) > 0,
  has_keywords: (s) => s.counts.keywords > 0,
  search_data_available: (s) => Boolean(s.tokens.SEARCH_DATA_KEY && s.tokens.SEARCH_DATA_KEY.present),
  reddit_account_connected: (s) => s.accounts.concat(s.createdAccounts).some((a) => a.platform.includes('reddit')),
  automation_not_frozen: (s) => !s.frozen,
  has_routines_or_automations: (s) => s.counts.automations > 0 || countOf(s.commando && s.commando.automations && s.commando.automations.routines) > 0,
  has_podcast_or_rss: (s) => s.counts.rss > 0,
  has_brand_brain_memory: (s) => s.brand.memory,
  has_rules_or_recipes: (s) => s.counts.rules > 0,
  has_workspace_user: (s) => s.hasUser,
  no_open_blockers: (s) => blockers(s) === 0,
  has_domain: (s) => Boolean(s.domain),
  has_any_provider_key: (s) => Object.values(s.tokens).some((t) => t.kind !== 'oauth_app' && t.present) || Object.values(s.tokens).some((t) => t.kind === 'oauth_app' && t.present),
};

const CHECK_LABELS = {
  has_campaign: 'At least one campaign exists',
  has_active_campaign: 'An active campaign is selected',
  has_connected_account: 'At least one social account is connected',
  has_oauth_account: 'At least one account is connected via OAuth',
  has_created_or_connected_account: 'At least one account is created or connected',
  has_scheduled_or_published_post: 'At least one post is scheduled or published',
  has_posts_or_drafts: 'At least one post or draft exists',
  has_brand_profile: 'Brand profile is configured',
  brand_voice_and_audience: 'Brand voice and audience are set',
  onboarding_complete_or_watchlist: 'Setup Wizard progress: brand + account, or a watchlist',
  has_library_assets: 'Library has assets',
  has_design_or_media_assets: 'Design or media assets exist',
  has_video_project: 'At least one video project exists',
  has_prompt_templates: 'Prompt templates exist',
  has_watchlist: 'At least one Engagement watchlist exists',
  has_ai_replies_or_watchlist: 'AI replies or a watchlist exist',
  has_keywords: 'Keywords are tracked',
  search_data_available: 'Search & live SEO data key is present',
  reddit_account_connected: 'A Reddit account is registered or connected',
  automation_not_frozen: 'Automation is not frozen',
  has_routines_or_automations: 'Automation routines exist',
  has_podcast_or_rss: 'A podcast or RSS feed exists',
  has_brand_brain_memory: 'Brand Brain has documents or memory rules',
  has_rules_or_recipes: 'Auto-Rules or recipes exist',
  has_workspace_user: 'Workspace user is signed in',
  no_open_blockers: 'No open blockers',
  has_domain: 'A branded domain is set',
  has_any_provider_key: 'At least one integration key is saved',
};

function evaluateModule(m, s) {
  const checks = m.auditChecks.map((id) => {
    const fn = CHECKS[id];
    let passed = false;
    try { passed = fn ? Boolean(fn(s)) : false; } catch (_) { passed = false; }
    return { id, label: CHECK_LABELS[id] || id, passed };
  });
  const passed = checks.filter((c) => c.passed).length;
  const missingRequired = m.requiredTokens.filter((t) => !(s.tokens[t] && s.tokens[t].present));
  const reasons = [];
  let status;
  if (missingRequired.length) {
    status = 'blocked';
    reasons.push('Missing required token(s): ' + missingRequired.join(', '));
  } else if (m.id === 'automations' && s.frozen) {
    status = 'blocked';
    reasons.push('Automation freeze is active');
  } else if (m.id === 'dashboard-issues' && blockers(s) > 0) {
    status = 'blocked';
    reasons.push(blockers(s) + ' open blocker(s)');
  } else if (checks.length && passed === checks.length) status = 'complete';
  else if (passed > 0) status = 'partial';
  else if (m.informationalWhenEmpty) status = 'partial';
  else status = 'missing';
  for (const c of checks) if (!c.passed) reasons.push('Not yet: ' + c.label);
  const rule = m.nextActionRules.find((r) => r.when === status) || m.nextActionRules[0];
  const missingOptional = m.tokens.filter((t) => !(s.tokens[t] && s.tokens[t].present));
  return {
    moduleId: m.id,
    label: m.label,
    group: m.group,
    route: m.route,
    status,
    checks,
    passedChecks: passed,
    totalChecks: checks.length,
    reasons: status === 'complete' ? [] : reasons,
    missingTokens: missingOptional,
    nextAction: rule ? rule.action : null,
    nextStep: status === 'complete' ? null : (m.setupSteps[Math.min(passed, Math.max(0, m.setupSteps.length - 1))] || null),
  };
}

function accountsInventory(s) {
  const all = s.accounts.concat(s.createdAccounts);
  const byPlatform = {};
  for (const a of all) {
    byPlatform[a.platform] = byPlatform[a.platform] || { platform: a.platform, total: 0, oauth: 0, browserBackup: 0, notConnected: 0 };
    byPlatform[a.platform].total += 1;
    if (!a.connected) byPlatform[a.platform].notConnected += 1;
    else if (a.deliveryMode === 'Browser Backup') byPlatform[a.platform].browserBackup += 1;
    else byPlatform[a.platform].oauth += 1;
  }
  return {
    total: all.length,
    connected: all.filter((a) => a.connected).length,
    created: s.createdAccounts.length,
    oauth: all.filter((a) => a.connected && a.deliveryMode === 'OAuth').length,
    browserBackup: all.filter((a) => a.connected && a.deliveryMode === 'Browser Backup').length,
    notConnected: all.filter((a) => !a.connected).length,
    byPlatform: Object.values(byPlatform).sort((a, b) => a.platform.localeCompare(b.platform)),
    accounts: all.map((a) => ({ platform: a.platform, handle: a.handle, status: a.status, deliveryMode: a.deliveryMode, connected: a.connected, source: a.source })),
    standingRule: registry.STANDING_RULE_6,
  };
}

function tokenVaultStatus(s) {
  const tokens = Object.values(s.tokens).map((t) => ({ name: t.name, label: t.label, kind: t.kind, present: t.present, status: t.present ? 'present' : 'missing', source: t.source }));
  return {
    tokens,
    present: tokens.filter((t) => t.present).map((t) => t.name),
    missing: tokens.filter((t) => !t.present).map((t) => t.name),
    note: 'Presence only. Token values are never returned, logged or echoed. Enter tokens only through the secure Integrations / Vault / Settings input.',
    secureEntry: { integrations: '/integrations', accountHubVault: '/account-hub', settings: '/settings', api: 'POST /api/campaign-setup/tokens' },
  };
}

function resolveCurrentModule(route) {
  if (!route) return null;
  const m = registry.findModuleSetupBlueprint(route);
  return m ? { moduleId: m.id, label: m.label, route: m.route, group: m.group } : null;
}

function auditSnapshot(s, opts = {}) {
  const modules = registry.MODULE_SETUP_REGISTRY.map((m) => evaluateModule(m, s));
  const weight = { complete: 1, partial: 0.5, missing: 0, blocked: 0 };
  const readinessPct = modules.length ? Math.round((modules.reduce((n, m) => n + weight[m.status], 0) / modules.length) * 100) : 0;
  const summary = { complete: 0, partial: 0, missing: 0, blocked: 0 };
  for (const m of modules) summary[m.status] += 1;
  const order = registry.MODULE_SETUP_REGISTRY.map((m) => m.id);
  const nextActions = modules
    .filter((m) => m.status !== 'complete')
    .sort((a, b) => registry.STATUS_PRIORITY[a.status] - registry.STATUS_PRIORITY[b.status] || order.indexOf(a.moduleId) - order.indexOf(b.moduleId))
    .slice(0, opts.limit || 10)
    .map((m, i) => ({ priority: i + 1, moduleId: m.moduleId, label: m.label, route: m.route, status: m.status, action: m.nextAction, step: m.nextStep, reasons: m.reasons.slice(0, 3) }));
  const current = resolveCurrentModule(opts.route || s.route);
  const currentAudit = current ? modules.find((m) => m.moduleId === current.moduleId) : null;
  return {
    ok: true,
    registryVersion: registry.REGISTRY_VERSION,
    moduleCount: modules.length,
    readinessPct,
    summary,
    campaign: { activeCampaignId: s.activeCampaignId, activeCampaignName: s.activeCampaignName, total: s.campaigns.length, campaigns: s.campaigns },
    currentPosition: current ? { ...current, status: currentAudit ? currentAudit.status : null, nextAction: currentAudit ? currentAudit.nextAction : null } : { moduleId: null, note: 'No current route supplied; pass ?route=/path to locate the current module.' },
    modules,
    nextActions,
    accounts: accountsInventory(s),
    tokens: tokenVaultStatus(s),
    resources: registry.resourceDirectory(),
    automationFrozen: s.frozen,
    draftFirst: true,
    generatedAt: new Date().toISOString(),
  };
}

function moduleSetupGuide(query) {
  if (!query) {
    return { ok: true, count: registry.MODULE_SETUP_REGISTRY.length, modules: registry.listModuleSetupBlueprints().map((m) => ({ id: m.id, label: m.label, group: m.group, route: m.route, objective: m.objective })) };
  }
  const m = registry.findModuleSetupBlueprint(query);
  if (!m) return { ok: false, matched: false, error: 'Unknown module: ' + String(query).slice(0, 80), modules: registry.listModuleSetupBlueprints().map((x) => ({ id: x.id, route: x.route, label: x.label })) };
  return { ok: true, matched: true, module: { ...m, tokenDetails: m.tokens.map(registry.tokenDescriptor) } };
}

function resourceLookup(query) {
  const dir = registry.resourceDirectory();
  const q = String(query || '').trim().toLowerCase();
  if (!q) return { ok: true, count: dir.length, resources: dir };
  const hits = dir.filter((r) => r.label.toLowerCase().includes(q) || r.url.toLowerCase().includes(q) || r.modules.some((m) => m.includes(q)));
  const mod = registry.findModuleSetupBlueprint(q);
  if (mod) for (const r of mod.resources) if (!hits.some((h) => h.url === r.url)) hits.push({ ...r, modules: [mod.id] });
  return { ok: true, query: q, count: hits.length, resources: hits };
}

module.exports = {
  STATUSES,
  CHECKS,
  buildSnapshot,
  auditSnapshot,
  evaluateModule,
  accountsInventory,
  tokenVaultStatus,
  moduleSetupGuide,
  resourceLookup,
  classifyAccount,
};
