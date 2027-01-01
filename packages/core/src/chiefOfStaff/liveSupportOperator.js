'use strict';

/**
 * Proactive LIVE SUPPORT Diagnostic Engine.
 * Runs read-only health probes across OAuth tokens, Verified Platform Nodes,
 * ScheduledPost/Job queues, PlatformIssue ledgers, BYO-storage connectivity,
 * and CreditLedger balance — emitting structured root causes & 1-click Decision Cards.
 */
const crypto = require('crypto');
const { MEMORY_TIERS, RISK_TIERS } = require('./types');
const { assertTenantCampaignScope, redactSecrets } = require('./security');
const { defaultContextGraph } = require('./contextGraph');

class LiveSupportOperator {
  constructor(options = {}) {
    this.contextGraph = options.contextGraph || defaultContextGraph;
    this.bus = options.bus || null;
  }

  async diagnose(scope, snapshot = {}) {
    const valid = assertTenantCampaignScope(scope);
    const now = Date.now();
    const checks = [];
    const decisionCards = [];

    // 1. OAuth token freshness probe
    const accounts = Array.isArray(snapshot.socialAccounts) ? snapshot.socialAccounts : [];
    const expiredAccounts = accounts.filter((a) => {
      if (a.status === 'expired' || a.status === 'revoked' || a.oauthError) return true;
      if (a.expiresAt) {
        const expMs = new Date(a.expiresAt).getTime();
        return Number.isFinite(expMs) && expMs < now + 24 * 60 * 60 * 1000;
      }
      return false;
    });
    checks.push({
      id: 'oauth_health',
      label: 'OAuth & Connected Accounts',
      status: expiredAccounts.length > 0 ? 'degraded' : 'healthy',
      total: accounts.length,
      issues: expiredAccounts.length,
      details: expiredAccounts.length > 0
        ? `${expiredAccounts.length} account(s) expired or expiring within 24h: ${expiredAccounts.map((a) => a.platform || a.handle || a.id).join(', ')}`
        : `All ${accounts.length} connected account(s) healthy`,
    });
    if (expiredAccounts.length > 0) {
      decisionCards.push({
        cardId: `ls_card_${crypto.randomBytes(4).toString('hex')}`,
        action: 'revalidate_oauth',
        moduleId: 'account-hub',
        riskTier: RISK_TIERS.HIGH,
        title: 'Re-validate OAuth Token(s)',
        description: `Refresh or re-authorize ${expiredAccounts.length} expiring/broken account(s)`,
        suggestedHref: '/account-hub',
        status: 'pending',
      });
    }

    // 1b. OAuth Intelligence: 6-point OAuth Preflight & Blocker Matrix (when a tenant store is supplied)
    let oauthPreflight = null;
    if (snapshot.store && typeof snapshot.store.getItem === 'function') {
      try {
        const { runOauthPreflight } = require('../oauthIntelligence/oauthSupportDiagnostics');
        oauthPreflight = runOauthPreflight({
          store: snapshot.store,
          scope: valid,
          accounts: Array.isArray(snapshot.oauthAccounts) ? snapshot.oauthAccounts : undefined,
          redirectUri: snapshot.redirectUri,
          registeredRedirectUris: snapshot.registeredRedirectUris,
          fallbackKeyPresence: snapshot.fallbackKeyPresence,
        });
        for (const pt of oauthPreflight.points) {
          checks.push({
            id: 'oauth_' + pt.id,
            label: 'OAuth · ' + pt.label,
            status: pt.status,
            issues: Array.isArray(pt.issues) ? pt.issues.length : 0,
            details: pt.details,
          });
        }
        for (const c of oauthPreflight.decisionCards) {
          if (c.action === 'oauth_discover' && oauthPreflight.overallStatus === 'healthy') continue;
          if (decisionCards.some((d) => d.action === c.action)) continue;
          decisionCards.push({ ...c });
        }
      } catch (_) {
        oauthPreflight = null;
      }
    }

    // 2. Verified Platform Nodes probe
    const nodes = Array.isArray(snapshot.verifiedNodes) ? snapshot.verifiedNodes : [];
    const failedNodes = nodes.filter((n) => n.status === 'failed' || n.status === 'unverified' || n.healthy === false);
    checks.push({
      id: 'verified_nodes',
      label: 'Verified Platform Nodes',
      status: failedNodes.length > 0 ? 'degraded' : 'healthy',
      total: nodes.length,
      issues: failedNodes.length,
      details: failedNodes.length > 0
        ? `${failedNodes.length} verified node(s) need attention`
        : `All ${nodes.length} verified node(s) operational`,
    });

    // 3. Stuck Jobs & ScheduledPost queue probe
    const jobs = Array.isArray(snapshot.jobs) ? snapshot.jobs : [];
    const posts = Array.isArray(snapshot.scheduledPosts) ? snapshot.scheduledPosts : [];
    const stuckJobs = jobs.filter((j) => j.status === 'failed' || j.status === 'stuck');
    const failedPosts = posts.filter((p) => p.status === 'failed' || p.status === 'missed');
    const queueIssues = stuckJobs.length + failedPosts.length;
    checks.push({
      id: 'queue_health',
      label: 'Jobs & Scheduled Post Queue',
      status: queueIssues > 0 ? 'degraded' : 'healthy',
      total: jobs.length + posts.length,
      issues: queueIssues,
      details: queueIssues > 0
        ? `${stuckJobs.length} stuck job(s), ${failedPosts.length} failed/missed scheduled post(s)`
        : 'All queued jobs and scheduled posts on track',
    });
    if (failedPosts.length > 0) {
      decisionCards.push({
        cardId: `ls_card_${crypto.randomBytes(4).toString('hex')}`,
        action: 'retry_failed_posts',
        moduleId: 'scheduler',
        riskTier: RISK_TIERS.HIGH,
        title: 'Retry Failed Scheduled Posts',
        description: `Re-queue ${failedPosts.length} failed/missed scheduled post(s) after verifying account health`,
        suggestedHref: '/scheduler',
        status: 'pending',
      });
    }

    // 4. PlatformIssue ledger probe
    const issues = Array.isArray(snapshot.platformIssues) ? snapshot.platformIssues : [];
    const openIssues = issues.filter((i) => i.status !== 'resolved' && i.status !== 'closed');
    checks.push({
      id: 'platform_issues',
      label: 'Platform Issue Ledger',
      status: openIssues.length > 0 ? 'warning' : 'healthy',
      total: issues.length,
      issues: openIssues.length,
      details: openIssues.length > 0
        ? `${openIssues.length} open platform issue(s) tracked`
        : 'Zero open platform issues',
    });

    // 5. BYO-Storage connectivity probe
    const storage = snapshot.storage || { provider: 'default', healthy: true };
    const storageHealthy = storage.healthy !== false && !storage.error;
    checks.push({
      id: 'byo_storage',
      label: 'BYO-Storage Connectivity',
      status: storageHealthy ? 'healthy' : 'degraded',
      provider: storage.provider || 'default',
      issues: storageHealthy ? 0 : 1,
      details: storageHealthy
        ? `Storage provider (${storage.provider || 'default'}) connected`
        : `Storage error: ${redactSecrets(String(storage.error || 'connectivity check failed'))}`,
    });
    if (!storageHealthy) {
      decisionCards.push({
        cardId: `ls_card_${crypto.randomBytes(4).toString('hex')}`,
        action: 'switch_storage_fallback',
        moduleId: 'settings',
        riskTier: RISK_TIERS.HIGH,
        title: 'Switch Storage Fallback',
        description: 'Temporarily fall back to default cloud storage while BYO-storage credentials are repaired',
        suggestedHref: '/settings',
        status: 'pending',
      });
    }

    // 6. Credit ledger balance probe
    const credits = snapshot.credits || { balance: 100, lowThreshold: 10 };
    const balance = Number(credits.balance ?? 100);
    const lowThreshold = Number(credits.lowThreshold ?? 10);
    const creditsLow = Number.isFinite(balance) && balance <= lowThreshold;
    checks.push({
      id: 'credit_ledger',
      label: 'Credit Ledger Balance',
      status: creditsLow ? 'warning' : 'healthy',
      balance,
      issues: creditsLow ? 1 : 0,
      details: creditsLow
        ? `Low credit balance (${balance} remaining; threshold ${lowThreshold})`
        : `Credit balance healthy (${balance} available)`,
    });

    // COD75_COMMANDO: route Commando / onboarding questions to live Commando diagnostics.
    let commando = null;
    const commandoQuery = String(snapshot.query || snapshot.question || snapshot.prompt || '');
    if (commandoQuery) {
      try {
        const diag = require('../commando/commandoSupportDiagnostics');
        const intent = diag.classifyCommandoSupportIntent(commandoQuery);
        if (intent) {
          const d = diag.diagnose(valid, { store: snapshot.store });
          commando = { intent, diagnostics: d, actions: d.actions, checkpointHandoffs: intent === 'onboarding' ? [{ title: 'Secure onboarding pipeline', href: '/support', note: 'Enter API keys only in the secure input; complete OTP / 2FA / captcha / consent checkpoints yourself.' }] : [] };
          checks.push({ id: 'commando_engagement', label: 'Engagement Commando', status: d.freeze.frozen ? 'degraded' : d.findings.length ? 'warning' : 'healthy', findings: d.findings });
        }
      } catch (_) {
        commando = null;
      }
    }

    const degradedCount = checks.filter((c) => c.status === 'degraded').length;
    const warningCount = checks.filter((c) => c.status === 'warning').length;
    const healthScore = Math.max(0, 100 - degradedCount * 22 - warningCount * 10);
    const overallStatus = degradedCount > 0 ? 'degraded' : warningCount > 0 ? 'warning' : 'healthy';

    const report = redactSecrets({
      diagnosticId: `diag_${crypto.randomBytes(5).toString('hex')}`,
      scope: {
        organizationId: valid.organizationId,
        projectId: valid.projectId,
        campaignId: valid.campaignId,
      },
      overallStatus,
      healthScore,
      checks,
      decisionCards,
      oauthPreflight,
      ...(commando ? { commando } : {}),
      diagnosedAt: new Date(now).toISOString(),
    });

    this.contextGraph.remember(valid, MEMORY_TIERS.EPISODIC, {
      category: 'live_support_diagnostic',
      title: `Live Support Diagnostic: ${overallStatus} (${healthScore}/100)`,
      content: { diagnosticId: report.diagnosticId, overallStatus, healthScore, decisionCardCount: decisionCards.length },
      source: 'live_support_operator',
    });

    if (this.bus) {
      this.bus.publish(valid, 'live_support.diagnostic_completed', {
        diagnosticId: report.diagnosticId,
        overallStatus,
        healthScore,
        decisionCards: decisionCards.length,
      });
    }

    return report;
  }
}

const defaultLiveSupportOperator = new LiveSupportOperator();

function routeCommandoSupportIntent(scope, text, runtime = {}) {
  const valid = assertTenantCampaignScope(scope);
  const diag = require('../commando/commandoSupportDiagnostics');
  if (isSourcingSupportIntent(text)) {
    const rules = require('../commando/sourcing/ruleEngine');
    const { redactCommando } = require('../commando/commandoStore');
    return redactCommando({ intent: 'content_sourcing', contentSourcing: rules.overview(valid, runtime), endpoint: 'GET /api/commando/sourcing/overview' });
  }
  const viral = classifyViralSupportIntent(text);
  if (viral === 'recommend_viral_templates') {
    const characterFor = (id) => { try { const cv = require('../commando/viralDeconstructor/characterVault'); const c = cv.getCharacterForTemplate(id, { topic: text }); return c && c.ok ? { poseFolder: c.poseFolder, stylingMode: c.stylingMode, likenessReferences: c.scene.likenessReferences.map((f) => f.path), sceneDirective: c.scene.promptDirective, ...(c.layoutRule ? { layoutRule: c.layoutRule } : {}) } : null; } catch (_) { return null; } };
    const lib = require('../commando/viralDeconstructor/templateLibrary');
    const lower = String(text || '').toLowerCase();
    const cat = ['seo', 'geo', 'aeo', 'ai', 'news', 'puzzles', 'quotes', 'sports', 'startups', 'faith', 'business', 'humor', 'lifestyle'].find((c) => new RegExp('\\b' + c + '\\b').test(lower)) || (/\blead[- ]magnet\b/.test(lower) ? 'lead-magnet' : (/\bstart[- ]?ups?\b/.test(lower) ? 'startups' : (/\bpuzzle\b/.test(lower) ? 'puzzles' : (/\bquotes?\b/.test(lower) ? 'quotes' : null))));
    const rec = lib.recommendTemplatesForTopic(String(text || ''), cat, null, { scope: valid, previews: false, limit: 3 });
    const { redactCommando } = require('../commando/commandoStore');
    return redactCommando({ intent: viral, category: cat, recommendations: rec.recommendations.map((r) => ({ templateId: r.templateId, formatName: r.formatName, categories: r.categories, score: r.score, examples: r.examples.map((e) => e.fileName), driveLink: r.drive && r.drive.link, character: characterFor(r.templateId) })), endpoint: 'GET /api/commando/deconstruct/templates?topic=' });
  }
  if (viral) {
    const pipeline = require('../commando/viralDeconstructor/pipeline');
    return cs_redact(viral, pipeline.supportDiagnostics(valid));
  }
  const intent = diag.classifyCommandoSupportIntent(text);
  if (!intent) return { intent: null };
  return redactSecrets({ intent, diagnostics: diag.diagnose(valid, runtime) });
}

function isSourcingSupportIntent(text) {
  const t = String(text || '').toLowerCase();
  return /\b(auto[- ]source|content sourcing|source (and|&) publish|profile link|profile style|rss|atom feed|feed poll|poll (the )?feed|cadence rule|approval queue rule)\b/.test(t)
    || (/\b(profile|feed)\b/.test(t) && /\b(analy[sz]e|style|viral posts?|top posts?)\b/.test(t));
}

function classifyViralSupportIntent(text) {
  const t = String(text || '').toLowerCase();
  if (!/\b(deconstruct|break down|study|variations?|replicate|remix|export|upload)\b/.test(t) && /\b(templates?|formats?)\b/.test(t) && /\b(seo|geo|aeo|ai|news|puzzle|puzzles|quote|quotes|lead[- ]magnet|library|categor(y|ies)|recommend|sports?|start[- ]?ups?|faith|business|humou?r|lifestyle)\b/.test(t)) return 'recommend_viral_templates';
  if (!/\b(deconstruct|break down|study|variations?|replicate|remix|export|upload)\b/.test(t) && /\b(seo|geo|aeo|ai|news)\b/.test(t) && /\b(post|posts|card|image)\b/.test(t) && /\b(template|format|viral|make|create|recommend)\b/.test(t)) return 'recommend_viral_templates';
  if (/\b(export|upload|save)\b/.test(t) && /\b(drive|kit)\b/.test(t) && /\b(format|kit|deconstruct)/.test(t)) return 'export_format_kit_to_drive';
  if (/\b(variations?|replicate|remix)\b/.test(t) && /\b(format|viral|kit)\b/.test(t)) return 'generate_format_variations';
  if (/\b(deconstruct|break down|study)\b/.test(t) && /\b(viral|format|post|image|url)\b/.test(t)) return 'deconstruct_viral_format';
  return null;
}

function cs_redact(intent, diagnostics) {
  const { redactCommando } = require('../commando/commandoStore');
  return redactCommando({
    intent,
    viralFormatStudio: diagnostics,
    approval: intent === 'export_format_kit_to_drive' ? 'Export returns the plan and asks for approval (approved === true)' : null,
    endpoint: 'POST /api/commando/deconstruct/jobs',
  });
}

module.exports = {
  routeCommandoSupportIntent,
  LiveSupportOperator,
  defaultLiveSupportOperator,
};
