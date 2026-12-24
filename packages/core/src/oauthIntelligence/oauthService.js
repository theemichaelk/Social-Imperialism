'use strict';

/**
 * OAuth Intelligence service facade used by REST routes, Chief of Staff IPC handlers,
 * the orchestrator, LIVE SUPPORT and the CLI.
 *
 * High-impact operations (write smoke tests, overwrite/delete campaign BYO keys) are
 * gated behind Chief of Staff Decision Cards:
 *  - first call creates a run that pauses AWAITING_APPROVAL and returns 409 + runId
 *  - caller approves via /api/chief-of-staff/command { mode: 'approve', confirmCritical }
 *  - retried call with approvalRunId consumes the approval exactly once.
 */
const { createHttpError, redactSecrets, isAutomationFrozen } = require('../chiefOfStaff/security');
const registry = require('./platformRegistry');
const redirectParity = require('./redirectParity');
const { classifyOAuthBlocker } = require('./blockerClassifier');
const vault = require('./campaignVault');
const discovery = require('./discoveryOrchestrator');
const smoke = require('./smokeTestRunner');
const diagnostics = require('./oauthSupportDiagnostics');
const refresh = require('./tokenRefreshWave');

const OAUTH_EVENTS = Object.freeze([
  'oauth.connected',
  'oauth.token_refreshed',
  'oauth.token_expiring',
  'oauth.scope_mismatch',
  'oauth.redirect_mismatch',
  'oauth.discovery_completed',
  'oauth.brand_group_matched',
  'oauth.smoke_test_passed',
  'oauth.smoke_test_failed',
  'oauth.blocker_detected',
]);

let cortexRef = null;
function getCortex() {
  if (!cortexRef) cortexRef = require('../chiefOfStaff').defaultCortex;
  return cortexRef;
}
function setCortex(c) { cortexRef = c; }

/**
 * Publish a tenant-scoped oauth.* event on the Quantum Bus. The envelope carries the
 * tenant both under scope and top-level (organizationId/projectId) so any SSE fan-out
 * can enforce tenant filtering; payloads are redacted by the bus.
 */
function emitOauthEvent(scope, type, payload = {}) {
  if (!OAUTH_EVENTS.includes(type)) throw createHttpError(400, 'UNKNOWN_OAUTH_EVENT', 'Unknown OAuth event ' + type);
  const env = getCortex().quantumBus.publish(scope, type, redactSecrets(payload || {}));
  env.organizationId = env.scope.organizationId;
  env.projectId = env.scope.projectId;
  env.campaignId = env.scope.campaignId;
  return env;
}

function safeEmit(scope, type, payload) {
  try { return emitOauthEvent(scope, type, payload); } catch (_) { return null; }
}

const APPROVAL_PURPOSES = Object.freeze({
  oauth_smoke_publish: 'oauth_smoke_publish',
  oauth_smoke_draft: 'oauth_smoke_draft',
  vault_overwrite: 'vault_overwrite',
});

/**
 * Resolve the canonical platform id named in an approval prompt/description. Registry ids,
 * display names and aliases (facebook/fb/instagram -> meta, x -> twitter, youtube -> google)
 * are matched on token boundaries, longest label first, so a stored alias canonicalizes to
 * the same id as the incoming platform.
 */
let approvalLabelIndex = null;
function platformFromApprovalText(text) {
  if (!approvalLabelIndex) {
    approvalLabelIndex = [];
    for (const p of registry.listPlatforms()) {
      const labels = new Set([p.id, p.name, ...(Array.isArray(p.aliases) ? p.aliases : [])]);
      for (const l of labels) {
        const lab = String(l || '').trim().toLowerCase();
        if (lab) approvalLabelIndex.push({ label: lab, id: p.id });
      }
    }
    approvalLabelIndex.sort((a, b) => b.label.length - a.label.length);
  }
  const hay = ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  for (const { label, id } of approvalLabelIndex) {
    const norm = label.replace(/[^a-z0-9]+/g, ' ').trim();
    if (norm && hay.includes(' ' + norm + ' ')) return id;
  }
  return null;
}

async function requestApproval(scope, prompt, store, actor, purpose) {
  const cortex = getCortex();
  const run = await cortex.orchestrator.executeCommand(scope, { prompt, mode: 'execute', actor: actor || 'oauth-intelligence' }, { store, actor });
  // Tag the approval run with the exact operation it may authorize (campaign bound).
  try {
    const tgs = cortex.taskGraphStore;
    const stored = tgs.getRun(scope, run.runId);
    if (stored) {
      stored.oauthApprovalPurpose = purpose || null;
      stored.oauthApprovalCampaignId = scope.campaignId;
      if (purpose === APPROVAL_PURPOSES.vault_overwrite) {
        // Record the canonical platform this approval authorizes (prompt is written with the canonical id).
        stored.oauthApprovalPlatform = platformFromApprovalText(stored.prompt || run.prompt) || null;
      }
      tgs.saveRunAtomic(scope, stored);
    }
  } catch (_) { /* tagging failure falls back to action matching below */ }
  const err = createHttpError(409, 'APPROVAL_REQUIRED', 'This action requires Decision Card approval', { requiresApproval: true });
  err.runId = run.runId;
  err.runStatus = run.status;
  err.decisionCards = run.decisionCards || [];
  err.requiresExplicitConfirm = (run.decisionCards || []).some((c) => c.requiresExplicitConfirm);
  throw err;
}

/**
 * Consume an approved run exactly once. The run must belong to the same tenant/project/campaign
 * (task graph store is scope-keyed), be approved, and carry a node with the expected action.
 */
function consumeApproval(scope, approvalRunId, expectedActions, binding = {}) {
  const cortex = getCortex();
  const tgs = cortex.taskGraphStore;
  const run = tgs.getRun(scope, approvalRunId);
  if (!run) throw createHttpError(404, 'APPROVAL_NOT_FOUND', 'Approval run not found for this tenant/campaign');
  if (run.oauthApprovalConsumedAt) throw createHttpError(409, 'APPROVAL_ALREADY_USED', 'This approval was already used', { conflict: true });
  if (run.status !== 'completed') {
    throw createHttpError(409, 'APPROVAL_NOT_GRANTED', 'Approval run is ' + run.status, { conflict: true, runStatus: run.status });
  }
  const nodes = Array.isArray(run.nodes) ? run.nodes : [];
  // Only nodes whose Decision Card was explicitly approved count, and only the exact action.
  const cards = Array.isArray(run.decisionCards) ? run.decisionCards : [];
  const approvedNodes = nodes.filter((n) => n.approvedAt && cards.some((c) => c && c.nodeId === n.id && c.status === 'approved'));
  const match = approvedNodes.some((n) => expectedActions.includes(n.action));
  if (!match) throw createHttpError(409, 'APPROVAL_ACTION_MISMATCH', 'Approval run does not authorize this action', { conflict: true });
  if (binding.purpose && run.oauthApprovalPurpose && run.oauthApprovalPurpose !== binding.purpose) {
    throw createHttpError(409, 'APPROVAL_PURPOSE_MISMATCH', 'Approval run was issued for a different operation', { conflict: true });
  }
  if (run.oauthApprovalCampaignId && run.oauthApprovalCampaignId !== scope.campaignId) {
    throw createHttpError(404, 'APPROVAL_NOT_FOUND', 'Approval run not found for this tenant/campaign');
  }
  if (binding.platform && binding.requirePlatformInPrompt) {
    const text = (String(run.prompt || '') + ' ' + approvedNodes.map((n) => String(n.description || '')).join(' ')).toLowerCase();
    // Canonicalize BOTH sides: the incoming platform (callers may pass facebook/x/youtube) and the
    // platform the approval was issued for (stored tag, else the platform named in the prompt text,
    // which may be an alias on approvals created before canonical prompts).
    const wanted = registry.canonicalPlatformId(binding.platform)
      || String(binding.platform).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
    const storedPlatform = run.oauthApprovalPlatform ? (registry.canonicalPlatformId(run.oauthApprovalPlatform) || String(run.oauthApprovalPlatform).toLowerCase()) : null;
    let bound;
    if (storedPlatform) {
      bound = Boolean(wanted) && storedPlatform === wanted;
    } else {
      const named = platformFromApprovalText(text);
      if (named) {
        bound = Boolean(wanted) && named === wanted;
      } else {
        const plat = String(binding.platform).replace(/[^a-z0-9_-]/gi, '').toLowerCase();
        bound = Boolean(plat) && new RegExp('\\b' + plat + '\\b').test(text);
      }
    }
    if (!bound) {
      throw createHttpError(409, 'APPROVAL_PLATFORM_MISMATCH', 'Approval run was issued for a different platform', { conflict: true });
    }
  }
  // Re-check freeze right before consuming so a freeze raised after approval does not burn it.
  if (binding.store) {
    const freeze = isAutomationFrozen({ ...scope, store: binding.store });
    if (freeze.frozen) throw createHttpError(423, 'AUTOMATION_FROZEN', 'Automation is frozen: ' + (freeze.reason || 'Freeze active'), { frozen: true });
  }
  run.oauthApprovalConsumedAt = new Date().toISOString();
  tgs.saveRunAtomic(scope, run);
  return run;
}

function getRegistry() {
  return {
    ok: true,
    platforms: registry.listPlatforms(),
    platformIds: registry.listPlatformIds(),
    productionRedirectUris: [...registry.PRODUCTION_REDIRECT_URIS],
    desktopRedirectUri: registry.DESKTOP_REDIRECT_URI,
    webPlatformSetup: registry.toWebPlatformSetup(),
  };
}

function getConsoleBlueprint(platform) {
  const bp = registry.getConsoleBlueprint(platform);
  if (!bp) throw createHttpError(404, 'UNKNOWN_PLATFORM', 'Unknown platform');
  return { ok: true, blueprint: bp };
}

function preflight(store, scope, body = {}) {
  const report = diagnostics.runOauthPreflight({
    store,
    scope,
    redirectUri: body.redirectUri,
    registeredRedirectUris: body.registeredRedirectUris,
    fallbackKeyPresence: body.fallbackKeyPresence,
    reviewGates: body.reviewGates,
    envWebUrl: process.env.WEB_URL,
  });
  try {
    const { MEMORY_TIERS } = require('../chiefOfStaff/types');
    getCortex().contextGraph.remember(scope, MEMORY_TIERS.WORKING, {
      category: 'oauth_preflight',
      title: 'OAuth preflight ' + report.overallStatus + ' (' + report.score + '/100)',
      content: { preflightId: report.preflightId, overallStatus: report.overallStatus, score: report.score },
      source: 'oauth_intelligence',
    });
  } catch (_) { /* non-blocking */ }
  const redirectPoint = report.points.find((p) => p.id === 'redirect_uri_parity');
  if (redirectPoint && redirectPoint.status !== 'healthy') safeEmit(scope, 'oauth.redirect_mismatch', { preflightId: report.preflightId, issues: redirectPoint.issues.length });
  const scopePoint = report.points.find((p) => p.id === 'scope_audit');
  if (scopePoint && scopePoint.status !== 'healthy') safeEmit(scope, 'oauth.scope_mismatch', { preflightId: report.preflightId, issues: scopePoint.issues.length });
  const tokenPoint = report.points.find((p) => p.id === 'token_freshness');
  if (tokenPoint && tokenPoint.status !== 'healthy') safeEmit(scope, 'oauth.token_expiring', { preflightId: report.preflightId, issues: tokenPoint.issues.length });
  return { ok: true, report, vault: vault.listVaultMetadata(store, scope) };
}

async function discover(store, scope, body = {}, runtime = {}) {
  const apply = body.apply === true;
  if (apply) {
    const freeze = isAutomationFrozen({ ...scope, store });
    if (freeze.frozen) throw createHttpError(423, 'AUTOMATION_FROZEN', 'Automation is frozen', { frozen: true });
  }
  const result = await discovery.runDiscoveryOrchestration({
    store,
    scope,
    discoveredAccounts: Array.isArray(body.discoveredAccounts) ? body.discoveredAccounts : [],
    liveDiscover: runtime.liveDiscover,
    apply,
  });
  safeEmit(scope, 'oauth.discovery_completed', { campaignId: scope.campaignId, mode: result.mode, discoveredCount: result.discoveredCount, accountsAdded: result.accountsAdded });
  if (result.brandGroups && result.brandGroups.length) {
    safeEmit(scope, 'oauth.brand_group_matched', { campaignId: scope.campaignId, groups: result.brandGroups.length, preservedManual: result.brandGroupDiff.preservedManual.length });
  }
  return result;
}

async function smokeTest(store, scope, body = {}, runtime = {}) {
  // Validate the smoke-test mode before any approval/freeze work so invalid modes fail fast with 400.
  // Requires a string (rejects ['read']), trims whitespace (' read' -> 'read').
  const mode = smoke.normalizeSmokeMode(body.mode);
  let approved = false;
  if (mode === 'draft' || mode === 'publish') {
    const freeze = isAutomationFrozen({ ...scope, store });
    if (freeze.frozen) throw createHttpError(423, 'AUTOMATION_FROZEN', 'Automation is frozen: ' + (freeze.reason || 'Freeze active'), { frozen: true });
    const purpose = mode === 'publish' ? APPROVAL_PURPOSES.oauth_smoke_publish : APPROVAL_PURPOSES.oauth_smoke_draft;
    if (!body.approvalRunId) {
      await requestApproval(scope, mode === 'publish' ? 'publish oauth smoke test post' : 'draft oauth smoke test post', store, runtime.actor, purpose);
    }
    consumeApproval(scope, String(body.approvalRunId), [purpose], { purpose, store });
    approved = true;
  }
  const result = await smoke.runSmokeTests({
    store,
    scope,
    mode,
    platforms: body.platforms,
    accountIds: body.accountIds,
    approved,
    probe: runtime.probe,
    publisher: runtime.publisher,
    cleanup: runtime.cleanup,
  });
  safeEmit(scope, result.ok ? 'oauth.smoke_test_passed' : 'oauth.smoke_test_failed', { campaignId: scope.campaignId, mode, score: result.score, total: result.total });
  return result;
}

async function refreshTokens(store, scope, body = {}, runtime = {}) {
  const result = await refresh.runRefreshWave({
    store,
    scope,
    keys: runtime.keys || {},
    accountIds: body.accountIds,
    refresher: runtime.refresher,
  });
  if (result.refreshed > 0) safeEmit(scope, 'oauth.token_refreshed', { campaignId: scope.campaignId, refreshed: result.refreshed });
  return result;
}

async function saveVault(store, scope, body = {}, runtime = {}) {
  const platform = body.platform;
  const existing = vault.getVaultMetadata(store, scope, platform);
  let approved = false;
  if (existing.configured) {
    const freeze = isAutomationFrozen({ ...scope, store });
    if (freeze.frozen) throw createHttpError(423, 'AUTOMATION_FROZEN', 'Automation is frozen', { frozen: true });
    // Bind approvals on the canonical platform id so aliases (facebook -> meta, x -> twitter,
    // youtube -> google) match regardless of which form the caller used to request/consume.
    const pid = registry.canonicalPlatformId(platform)
      || String(platform || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
    if (!body.approvalRunId) await requestApproval(scope, 'overwrite campaign oauth keys for ' + pid, store, runtime.actor, APPROVAL_PURPOSES.vault_overwrite);
    consumeApproval(scope, String(body.approvalRunId), ['mutate_oauth'], {
      purpose: APPROVAL_PURPOSES.vault_overwrite,
      platform: pid,
      requirePlatformInPrompt: true,
      store,
    });
    approved = true;
  }
  const saved = await vault.saveVaultCredentials(store, scope, platform, body.credentials || {}, { approved });
  return { ok: true, vault: saved };
}

function setupGuide(platforms) {
  const ids = Array.isArray(platforms) && platforms.length ? platforms : registry.listPlatformIds();
  const guides = [];
  for (const p of ids) {
    const bp = registry.getConsoleBlueprint(p);
    if (bp) guides.push(bp);
  }
  return { ok: true, guides };
}

module.exports = {
  OAUTH_EVENTS,
  setCortex,
  emitOauthEvent,
  getRegistry,
  getConsoleBlueprint,
  preflight,
  discover,
  smokeTest,
  refreshTokens,
  saveVault,
  setupGuide,
  consumeApproval,
  classifyOAuthBlocker,
  redirectParity,
  vault,
};
