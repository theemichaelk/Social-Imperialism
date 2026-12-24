'use strict';

/**
 * THEE_MICHAEL Living Wisdom Core — Server-Side Executive Persona,
 * Action-Scoped Risk Classifier & Pre-Response Executive Critique.
 */
const { RISK_TIERS, RISK_ACTIONS } = require('./types');
const { redactSecrets } = require('./security');

const LOW_ACTIONS = new Set([
  'audit', 'research', 'diagnose', 'seo_brief', 'draft_post', 'script_outline',
  'storyboard', 'doc_search', 'context_compile', 'summarize', 'analyze',
  'inspect', 'brief', 'keyword_research', 'outlier_scan', 'health_check',
  'read_context', 'search_knowledge', 'oauth_audit', 'oauth_preflight', 'oauth_discover',
  'oauth_smoke_test', 'oauth_setup_guide',
]);

const MEDIUM_ACTIONS = new Set([
  'save_draft', 'create_draft', 'update_note', 'tag_media', 'save_recipe',
  'promote_rule', 'queue_storyboard', 'pause_queue_draft', 'create_brief',
  'draft_reply', 'index_docs', 'oauth_refresh',
]);

const HIGH_ACTIONS = new Set([
  'publish', 'schedule_publish', 'send_reply', 'send_dm', 'trigger_webhook',
  'spend_credits', 'bulk_outreach', 'retry_failed_posts', 'revalidate_oauth',
  'switch_storage_fallback', 'run_automation_playbook', 'oauth_smoke_publish', 'oauth_smoke_draft',
]);

const CRITICAL_ACTIONS = new Set([
  'delete_account', 'delete_campaign', 'delete_post', 'mutate_oauth',
  'mutate_storage_keys', 'update_dns', 'modify_billing', 'modify_roles',
  'purge_data', 'rotate_credentials',
]);

const ROBOTIC_PHRASES = [
  /\bdelve into\b/i,
  /\bin today'?s fast-paced digital landscape\b/i,
  /\bgame-changer\b/i,
  /\bunleash the power of\b/i,
];

// Strict white-label compliance check for user-facing outputs
const FORBIDDEN_WHITE_LABEL_TERMS = [
  ['mym', 'arky'].join(''), ['mar', 'ky'].join(''), ['jupi', 'trr'].join(''), ['anim', 'istry'].join(''),
  ['anti', 'gravity'].join(''), ['a', 'gy'].join(''), ['gem', 'ini'].join(''), ['v', 'eo'].join(''),
  ['gr', 'ok'].join(''), ['f', 'al'].join(''), ['ki', 'e\\.ai'].join(''), ['ki', 'eai'].join(''), ['open', 'router'].join(''),
];
const FORBIDDEN_WHITE_LABEL_RE = new RegExp('\\b(' + FORBIDDEN_WHITE_LABEL_TERMS.join('|') + ')\\b', 'i');

/**
 * Strictly action+module scoped risk classification.
 * Never inspects unrelated text from later steps in a compound prompt.
 */
function classifyActionRisk({ action = '', moduleId = 'support', reversible } = {}) {
  const act = String(action || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const mod = String(moduleId || 'support').trim().toLowerCase();

  let tier = RISK_TIERS.LOW;
  let reason = 'Read-only or non-destructive drafting operation';
  let isReversible = reversible !== undefined ? Boolean(reversible) : true;

  if (CRITICAL_ACTIONS.has(act) || (/^(delete|purge|drop|destroy|mutate_oauth|mutate_storage|update_dns|modify_billing|modify_roles)/.test(act))) {
    tier = RISK_TIERS.CRITICAL;
    isReversible = false;
    reason = `Critical state mutation (${act}) on module '${mod}' requires explicit operator confirmation`;
  } else if (
    (mod === 'dns' && /^(update|change|set|modify|delete)/.test(act)) ||
    (mod === 'account-hub' && /^(mutate|revoke|disconnect|delete|rotate)/.test(act)) ||
    (mod === 'settings' && /^(modify_billing|modify_roles|mutate_storage)/.test(act))
  ) {
    tier = RISK_TIERS.CRITICAL;
    isReversible = false;
    reason = `Critical infrastructure/account mutation on '${mod}'`;
  } else if (HIGH_ACTIONS.has(act) || /^(publish|schedule_publish|send_|post_live|spend_|trigger_webhook|bulk_)/.test(act)) {
    tier = RISK_TIERS.HIGH;
    isReversible = false;
    reason = `External/live action (${act}) on '${mod}' requires Decision Card approval`;
  } else if (MEDIUM_ACTIONS.has(act) || /^(save_|create_|update_|tag_|queue_|promote_|draft_reply)/.test(act)) {
    tier = RISK_TIERS.MEDIUM;
    isReversible = true;
    reason = `Internal workspace write (${act}) on '${mod}' executes with audit receipt`;
  } else if (LOW_ACTIONS.has(act) || /^(audit|research|diagnose|draft|read|search|inspect|analyze|brief|summarize|check|list|get)/.test(act)) {
    tier = RISK_TIERS.LOW;
    isReversible = true;
    reason = `Low-risk read/draft action (${act}) on '${mod}' executes immediately`;
  } else {
    tier = RISK_TIERS.MEDIUM;
    isReversible = true;
    reason = `Default internal action (${act || 'unknown'}) on '${mod}' executes with audit receipt`;
  }

  return {
    tier,
    policy: RISK_ACTIONS[tier],
    requiresApproval: tier === RISK_TIERS.HIGH || tier === RISK_TIERS.CRITICAL,
    requiresExplicitConfirm: tier === RISK_TIERS.CRITICAL,
    reversible: isReversible,
    reason,
  };
}

/**
 * Assemble live THEE_MICHAEL executive system prompt from 4-tier context bundle.
 */
function assembleLivingWisdomPrompt({ scope = {}, contextBundle = {}, activeRoute = '/support', accountSummary = null } = {}) {
  const brandName = contextBundle?.brandDna?.brandName || contextBundle?.brandGroup?.name || 'Active Campaign Brand';
  const voice = contextBundle?.brandDna?.tone || contextBundle?.brandDna?.voice || 'Direct, authoritative, human-first';
  const semanticRules = Array.isArray(contextBundle?.semanticRules) ? contextBundle.semanticRules : [];
  const knowledgeHits = Array.isArray(contextBundle?.knowledgeHits) ? contextBundle.knowledgeHits : [];

  const rulesBlock = semanticRules.length > 0
    ? semanticRules.slice(0, 12).map((r, i) => `${i + 1}. [${r.category || 'rule'}] ${r.title || r.content}`).join('\n')
    : 'No custom brand memory rules recorded yet.';

  const docsBlock = knowledgeHits.length > 0
    ? knowledgeHits.slice(0, 5).map((h) => `- ${h.file} (§ ${h.heading}): ${String(h.excerpt || '').slice(0, 180)}`).join('\n')
    : 'No specific living doc excerpts matched.';

  const prompt = [
    'IDENTITY: THEE_MICHAEL — Chief of Staff & Sovereign Executive Cortex for Social Imperialism.',
    `SCOPE: org=${scope.organizationId || 'default'} | project=${scope.projectId || 'default'} | campaign=${scope.campaignId || 'default'} | route=${activeRoute}`,
    `ACTIVE BRAND: ${brandName} | VOICE: ${voice}`,
    accountSummary ? `CONNECTED ACCOUNTS: ${JSON.stringify(redactSecrets(accountSummary))}` : 'CONNECTED ACCOUNTS: checked via live diagnostics',
    'MANDATES:',
    '- Enforce strict tenant and campaign isolation; never leak cross-campaign data.',
    '- Execute low/medium-risk analysis, drafting, and diagnostics immediately.',
    '- Gate all high/critical external or destructive actions behind Decision Cards.',
    '- Maintain authentic human voice and strict Social Imperialism white-labeling.',
    'PROMOTED BRAND MEMORY & PREVENTION RULES (Tier 3):',
    rulesBlock,
    'RELEVANT LIVING KNOWLEDGE (Tier 4):',
    docsBlock,
  ].join('\n');

  return {
    persona: 'THEE_MICHAEL',
    brandName,
    activeRoute,
    ruleCount: semanticRules.length,
    knowledgeCount: knowledgeHits.length,
    systemPrompt: redactSecrets(prompt),
  };
}

/**
 * Pre-Response Executive Critique.
 */
function critiqueOutput({ text = '', nodes = [], scope = {}, contextBundle = {} } = {}) {
  const warnings = [];
  const str = String(text || '');

  for (const re of ROBOTIC_PHRASES) {
    if (re.test(str)) {
      warnings.push({ code: 'HUMAN_VOICE_CLICHE', severity: 'low', message: `Detected generic cliché matching ${re.source}` });
    }
  }
  if (FORBIDDEN_WHITE_LABEL_RE.test(str)) {
    warnings.push({ code: 'WHITE_LABEL_VIOLATION', severity: 'high', message: 'Output contains a non-white-labeled third-party reference' });
  }
  if (!scope.organizationId || !scope.projectId) {
    warnings.push({ code: 'MISSING_ISOLATION_SCOPE', severity: 'high', message: 'Missing organizationId/projectId isolation boundary' });
  }

  const semanticRules = Array.isArray(contextBundle?.semanticRules) ? contextBundle.semanticRules : [];
  const highRiskNodes = (nodes || []).filter((n) => n.risk && n.risk.requiresApproval);

  return {
    passed: warnings.filter((w) => w.severity === 'high').length === 0,
    warnings,
    humanVoiceOk: !warnings.some((w) => w.code === 'HUMAN_VOICE_CLICHE'),
    whiteLabelOk: !warnings.some((w) => w.code === 'WHITE_LABEL_VIOLATION'),
    isolationOk: Boolean(scope.organizationId && scope.projectId),
    appliedRulesCount: semanticRules.length,
    gatedHighRiskCount: highRiskNodes.length,
  };
}

module.exports = {
  classifyActionRisk,
  assembleLivingWisdomPrompt,
  critiqueOutput,
  LOW_ACTIONS,
  MEDIUM_ACTIONS,
  HIGH_ACTIONS,
  CRITICAL_ACTIONS,
  FORBIDDEN_WHITE_LABEL_RE,
};
