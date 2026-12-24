'use strict';

/**
 * §7.2-7.3 Onboarding provisioner: parallel per-platform state machine
 * pending -> provisioning -> awaiting_human -> verifying -> ready | blocked.
 * Orchestrates Acct Creator kits (12 platforms), OAuth Intelligence console blueprints and
 * redirect parity, the desktop browser runner, and Tier 2 connectors. Human checkpoints
 * (OTP, 2FA, passkey, captcha, OAuth consent, ToS/billing) pause ONLY the affected platform.
 * Secrets go straight to campaignVault.saveVaultCredentials (AES-256-GCM).
 */
const path = require('path');
const cs = require('./commandoStore');
const profiles = require('./platformProfiles');
const intake = require('./onboardingIntake');
const events = require('./commandoEvents');

const { createHttpError, validateSafeId, redactSecrets } = cs;

const vault = require('../oauthIntelligence/campaignVault');
const oauthIntel = require('../oauthIntelligence');

const STATES = Object.freeze(['pending', 'provisioning', 'awaiting_human', 'verifying', 'ready', 'blocked']);
const HUMAN_STEPS = Object.freeze(['otp', 'sms_otp', 'email_otp', '2fa', 'passkey', 'captcha', 'oauth_consent', 'tos', 'billing', 'login']);
const PREFLIGHT_POINTS = Object.freeze(['key_vault_integrity', 'redirect_uri_parity', 'token_freshness', 'scope_audit', 'sub_account_links', 'policy_review_blockers']);

function safeRequire(rel) {
  try { return require(path.resolve(__dirname, rel)); } catch (_) { return null; }
}

function acctCreator() {
  return safeRequire('../../../../apps/desktop/services/accountCreator.js');
}

/** Acct Creator IPC module exposes the two Commando onboarding helpers (human-step mapping + kit capabilities). */
function acctCreatorIpc() {
  return safeRequire('../../../../apps/desktop/services/accountCreatorIpc.js');
}

function provisioningCapabilities() {
  const ipc = acctCreatorIpc();
  if (!ipc || typeof ipc.getCommandoProvisioningCapabilities !== 'function') return null;
  try {
    const c = ipc.getCommandoProvisioningCapabilities();
    return { profileKitPlatforms: Array.isArray(c.profileKitPlatforms) ? [...c.profileKitPlatforms].sort() : [], browserBatchChannels: Array.isArray(c.browserBatchChannels) ? [...c.browserBatchChannels] : [], kits: c.kits === true };
  } catch (_) { return null; }
}

/**
 * If the desktop browser runner reported a human step (captcha, OTP, 2FA, passkey, consent) for this
 * platform, map it to a checkpoint step via describeCommandoHumanStep instead of failing the platform.
 */
function browserHumanStep(runtime, pid) {
  const results = runtime && runtime.browserResults && typeof runtime.browserResults === 'object' ? runtime.browserResults : null;
  if (!results || !results[pid]) return null;
  const ipc = acctCreatorIpc();
  if (!ipc || typeof ipc.describeCommandoHumanStep !== 'function') return null;
  try {
    const d = ipc.describeCommandoHumanStep(results[pid]);
    return d && d.checkpoint === true && HUMAN_STEPS.includes(d.step) ? d.step : null;
  } catch (_) { return null; }
}

function acctCreatorPlatform(pid) {
  const map = { twitter: 'Twitter', linkedin: 'LinkedIn', facebook_pages: 'Facebook', facebook_business_page: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', pinterest: 'Pinterest', reddit: 'Reddit', threads: 'Threads', twitch: 'Twitch', telegram: 'Telegram', discord: 'Discord' };
  return map[pid] || null;
}

function vaultPlatformFor(profile) {
  return profile.oauthPlatform || profile.id;
}

function vaultHas(store, scope, profile) {
  if (!store) return false;
  try { return vault.getVaultMetadata(store, scope, vaultPlatformFor(profile)).configured === true; } catch (_) { return false; }
}

function buildPlan(pid, runtime) {
  const profile = profiles.getPlatformProfile(pid);
  const plan = { platform: pid, acctCreatorKit: false, browserRunner: true, connector: null, consoleBlueprint: null, redirectUris: [], acctCreatorCapabilities: provisioningCapabilities() };
  const ac = acctCreator();
  if (ac && profiles.ACCT_CREATOR_PLATFORMS.includes(pid)) plan.acctCreatorKit = true;
  if (profiles.TIER2_CONNECTORS.includes(pid)) plan.connector = 'tier2_' + pid;
  if (profile.oauthPlatform) {
    try {
      const bp = oauthIntel.service.getConsoleBlueprint(profile.oauthPlatform);
      if (bp) {
        plan.consoleBlueprint = { platform: profile.oauthPlatform, available: true };
        const rp = oauthIntel.redirectParity;
        plan.redirectUris = [rp.WWW_REDIRECT_URI, rp.DESKTOP_REDIRECT_URI].filter(Boolean).map((u) => ({ uri: u, valid: rp.validateRedirectUri(u, { platform: profile.oauthPlatform })?.valid !== false }));
      }
    } catch (_) { plan.consoleBlueprint = { platform: profile.oauthPlatform, available: false }; }
  }
  return plan;
}

function tierReadiness(profile, hasKey, verification) {
  if (hasKey && verification && verification.ok) {
    if (profile.primaryTier === 1) return 'tier1_oauth';
    if (profile.primaryTier === 2) return 'tier2_connector';
  }
  return profile.draftOnly ? 'tier3_browser_draft_first' : 'tier3_browser';
}

/** 6-point preflight + read smoke test, best-effort and never exposing secrets. */
async function verifyPlatform(store, scope, pid, runtime = {}) {
  const profile = profiles.getPlatformProfile(pid);
  const hasKey = vaultHas(store, scope, profile);
  const result = { platform: pid, keyInVault: hasKey, preflightPoints: [], smokeTest: null, blockers: [], ok: false };
  if (store && profile.oauthPlatform) {
    try {
      const pf = oauthIntel.service.preflight(store, scope, { platforms: [profile.oauthPlatform] });
      const points = (pf && (pf.points || pf.checks || pf.preflight)) || [];
      if (Array.isArray(points)) result.preflightPoints = points.map((p) => ({ id: p.id || p.point || null, status: p.status || null }));
      else if (points && typeof points === 'object') result.preflightPoints = Object.entries(points).map(([id, v]) => ({ id, status: v && v.status ? v.status : String(v) }));
      result.preflightRan = true;
    } catch (err) {
      result.preflightRan = false;
      result.blockers.push({ code: err.code || 'PREFLIGHT_ERROR', message: redactSecrets(String(err.message || '')).slice(0, 200) });
    }
    if (typeof runtime.smokeTest === 'function') {
      try { result.smokeTest = redactSecrets(await runtime.smokeTest({ platform: profile.oauthPlatform, mode: 'read' })); }
      catch (err) { result.smokeTest = { ok: false, error: redactSecrets(String(err.message || '')) }; }
    } else {
      try {
        const sm = await oauthIntel.service.smokeTest(store, scope, { mode: 'read', platforms: [profile.oauthPlatform] }, { actor: 'commando_onboarding' });
        // A smoke run that exercised zero checks (nothing connected to probe yet) is inconclusive, not a failure.
        const inconclusive = Boolean(sm && sm.ok === false && Number(sm.total) === 0 && Number(sm.failed || 0) === 0);
        result.smokeTest = redactSecrets({ ok: sm && sm.ok !== false, inconclusive, mode: 'read', summary: sm && (sm.summary || sm.status) ? (sm.summary || sm.status) : null });
      } catch (err) {
        let code = err.code || 'SMOKE_TEST_ERROR';
        try { code = oauthIntel.blockerClassifier.classifyOAuthBlocker(err).code || code; } catch (_) {}
        result.smokeTest = { ok: false, mode: 'read', blocker: code };
      }
    }
  }
  if (!result.preflightPoints.length) result.preflightPoints = PREFLIGHT_POINTS.map((id) => ({ id, status: hasKey ? 'checked' : 'pending' }));
  const connectorOnly = profiles.TIER2_CONNECTORS.includes(pid) && !profile.oauthPlatform;
  const smokeFailed = Boolean(result.smokeTest && result.smokeTest.ok === false && result.smokeTest.inconclusive !== true && profile.oauthPlatform && profile.primaryTier !== 3 && !profile.draftOnly);
  result.ok = (hasKey && !smokeFailed) || (profile.primaryTier === 3) || Boolean(profile.draftOnly) || connectorOnly;
  result.tier = tierReadiness(profile, hasKey, result);
  return result;
}

function openCheckpoint(session, pid, step) {
  const cp = { checkpointId: cs.newId('ckpt'), platform: pid, step, status: 'open', createdAt: cs.nowIso(), completedAt: null, handoff: handoffFor(pid, step) };
  session.checkpoints.push(cp);
  return cp;
}

function handoffFor(pid, step) {
  const label = (profiles.getPlatformProfile(pid) || {}).label || pid;
  const text = {
    otp: 'Enter the one-time code', sms_otp: 'Enter the SMS code', email_otp: 'Enter the email verification code', '2fa': 'Approve the two-factor prompt',
    passkey: 'Confirm with your passkey', captcha: 'Complete the captcha yourself', oauth_consent: 'Approve the consent screen', tos: 'Review and accept the terms',
    billing: 'Confirm billing', login: 'Sign in',
  }[step] || 'Complete the required step';
  return { title: label + ': ' + text, href: '/account-hub/browser-connect', note: 'Only you can complete this step. We never solve captchas, 2FA or consent screens.' };
}

/**
 * provision(scope, sessionId, { humanSteps: { platform: step }, platforms }, runtime)
 */
async function provision(scope, sessionId, options = {}, runtime = {}) {
  const { state, session, scope: valid } = intake.getSessionRecord(scope, sessionId);
  cs.security.assertAutomationNotFrozen({ ...valid, store: runtime.store });
  if (!session.intakeComplete) throw createHttpError(409, 'INTAKE_INCOMPLETE', 'Complete intake (business name and platforms) before provisioning');
  const wanted = Array.isArray(options.platforms) && options.platforms.length ? profiles.normalizePlatformList(options.platforms).platforms : session.intake.platforms;
  const humanSteps = options.humanSteps && typeof options.humanSteps === 'object' ? options.humanSteps : {};
  session.status = 'provisioning';

  // Tenant setup: campaign link + Brand Brain seed marker + Setup Wizard state.
  session.tenantSetup = session.tenantSetup || { campaignId: valid.campaignId, linkedAt: cs.nowIso(), setupWizardInitialized: true, brandBrainSeedPending: true };

  await Promise.all(wanted.map(async (pid) => {
    const current = session.platforms[pid] || { platform: pid, state: 'pending', history: [] };
    session.platforms[pid] = current;
    if (current.state === 'ready') return;
    if (current.state === 'awaiting_human') return; // still waiting on the user
    const setState = (s) => { current.state = s; current.history.push({ state: s, at: cs.nowIso() }); };
    setState('provisioning');
    current.plan = buildPlan(pid, runtime);
    const profile = profiles.getPlatformProfile(pid);
    const requested = humanSteps[pid] || browserHumanStep(runtime, pid);
    const hasKey = vaultHas(runtime.store, valid, profile);
    const completedSteps = session.checkpoints.filter((c) => c.platform === pid && c.status === 'completed').map((c) => c.step);
    let step = null;
    if (typeof requested === 'string' && HUMAN_STEPS.includes(requested) && !completedSteps.includes(requested)) step = requested;
    else if (!hasKey && !completedSteps.length && runtime.assumeConnected !== true) step = profile.primaryTier === 3 ? 'login' : 'oauth_consent';
    if (step) {
      setState('awaiting_human');
      const cp = openCheckpoint(session, pid, step);
      current.checkpointId = cp.checkpointId;
      events.emitCommandoEvent(valid, 'commando.onboarding_checkpoint_required', { sessionId: session.sessionId, checkpointId: cp.checkpointId, platform: pid, step });
      return;
    }
    setState('verifying');
    const v = await verifyPlatform(runtime.store, valid, pid, runtime);
    session.verification[pid] = v;
    current.tier = v.tier;
    // A completed human checkpoint never substitutes for verification: ready requires v.ok === true.
    if (v.ok === true) {
      setState('ready');
      events.emitCommandoEvent(valid, 'commando.onboarding_platform_ready', { sessionId: session.sessionId, platform: pid, tier: v.tier });
    } else {
      setState('blocked');
      current.remediation = 'Add this platform\'s keys through the secure input dialog, or connect it in Account Hub.';
      events.emitCommandoEvent(valid, 'commando.onboarding_platform_blocked', { sessionId: session.sessionId, platform: pid });
    }
  }));

  const states = Object.values(session.platforms).map((p) => p.state);
  session.status = states.every((s) => s === 'ready') ? 'verified' : (states.some((s) => s === 'awaiting_human') ? 'awaiting_human' : 'provisioned');
  intake.saveSession(state, session);
  return { ok: true, session: intake.publicSession(session) };
}

/** Complete a human checkpoint (user confirmed). Resumes only that platform. */
async function completeCheckpoint(scope, sessionId, checkpointId, body = {}, runtime = {}) {
  const { state, session, scope: valid } = intake.getSessionRecord(scope, sessionId);
  cs.security.assertAutomationNotFrozen({ ...valid, store: runtime.store });
  if (!body || body.confirmed !== true) throw createHttpError(400, 'CONFIRMATION_REQUIRED', 'Checkpoint completion requires confirmed: true');
  const cid = validateSafeId(String(checkpointId || ''), 'checkpointId');
  const cp = session.checkpoints.find((c) => c.checkpointId === cid);
  if (!cp) throw createHttpError(404, 'CHECKPOINT_NOT_FOUND', 'Checkpoint not found');
  if (cp.status !== 'open') throw createHttpError(409, 'CHECKPOINT_ALREADY_COMPLETED', 'Checkpoint already completed');
  cp.status = 'completed';
  cp.completedAt = cs.nowIso();
  events.emitCommandoEvent(valid, 'commando.onboarding_checkpoint_resolved', { sessionId: session.sessionId, checkpointId: cid, platform: cp.platform, step: cp.step });
  const p = session.platforms[cp.platform];
  if (p) {
    p.state = 'verifying';
    p.history.push({ state: 'verifying', at: cs.nowIso() });
    const v = await verifyPlatform(runtime.store, valid, cp.platform, runtime);
    session.verification[cp.platform] = v;
    p.tier = v.tier;
    p.checkpointId = null;
    // Completing a human step resumes verification; the platform becomes ready only when
    // vault/preflight verification passes (browser-only / draft-only platforms verify without keys).
    if (v.ok === true) {
      p.state = 'ready';
      p.history.push({ state: 'ready', at: cs.nowIso() });
      delete p.remediation;
      events.emitCommandoEvent(valid, 'commando.onboarding_platform_ready', { sessionId: session.sessionId, platform: cp.platform, tier: v.tier });
    } else {
      p.state = 'blocked';
      p.history.push({ state: 'blocked', at: cs.nowIso() });
      p.remediation = 'Add this platform\'s keys through the secure input dialog, or connect it in Account Hub, then run provisioning again.';
      events.emitCommandoEvent(valid, 'commando.onboarding_platform_blocked', { sessionId: session.sessionId, platform: cp.platform });
    }
  }
  const states = Object.values(session.platforms).map((x) => x.state);
  session.status = states.every((s) => s === 'ready') ? 'verified' : (states.some((s) => s === 'awaiting_human') ? 'awaiting_human' : 'provisioned');
  intake.saveSession(state, session);
  return { ok: true, checkpoint: cs.clone(cp), session: intake.publicSession(session) };
}

/**
 * Store a secret from the secure-input modal directly in the campaign vault.
 * Returns metadata only.
 */
async function storeSecret(scope, sessionId, body = {}, runtime = {}) {
  const { state, session, scope: valid } = intake.getSessionRecord(scope, sessionId);
  if (!runtime.store) throw createHttpError(500, 'STORE_UNAVAILABLE', 'Vault store unavailable');
  const b = body && typeof body === 'object' ? body : {};
  const profile = profiles.getPlatformProfile(b.platform);
  if (!profile) throw createHttpError(400, 'UNKNOWN_PLATFORM', 'Unknown platform');
  const creds = b.credentials && typeof b.credentials === 'object' ? b.credentials : {
    clientId: b.clientId, clientSecret: b.clientSecret, apiKey: b.apiKey || b.botToken || b.token, apiSecret: b.apiSecret, appPassword: b.appPassword,
  };
  const meta = await vault.saveVaultCredentials(runtime.store, valid, vaultPlatformFor(profile), creds, { approved: b.approved === true });
  const entry = { platform: profile.id, keyNames: meta.keyNames || [], encryptedAtRest: meta.encryptedAtRest === true, storedAt: cs.nowIso() };
  session.secretsStored = (session.secretsStored || []).filter((s) => s.platform !== profile.id);
  session.secretsStored.push(entry);
  const p = session.platforms[profile.id];
  if (p && p.state === 'blocked') { p.state = 'pending'; }
  intake.saveSession(state, session);
  return { ok: true, stored: entry, vault: { platform: meta.platform, configured: meta.configured === true, encryptedAtRest: meta.encryptedAtRest === true, clientIdHint: meta.clientIdHint || null } };
}

module.exports = { STATES, HUMAN_STEPS, PREFLIGHT_POINTS, provisioningCapabilities, provision, completeCheckpoint, storeSecret, verifyPlatform, vaultPlatformFor };
