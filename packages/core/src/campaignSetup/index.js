'use strict';

/** Full-platform campaign setup & audit facade (registry + auditor + secure token intake). */
const registry = require('./moduleSetupRegistry');
const auditor = require('./setupAuditor');
const intake = require('./tokenIntake');

const INTENTS = Object.freeze({
  'campaign.setup_audit': { cli: 'campaign_setup_audit', endpoint: 'GET /api/campaign-setup/audit', description: 'Audit setup readiness across all 32 modules for the active campaign.' },
  'campaign.where_am_i': { cli: 'where_am_i', endpoint: 'GET /api/campaign-setup/where-am-i', description: 'Report the current module, its status and the next action.' },
  'campaign.setup_plan': { cli: 'module_setup_guide', endpoint: 'GET /api/campaign-setup/modules', description: 'Show the setup and campaign blueprint for one module or all modules.' },
  'campaign.token_status': { cli: 'token_vault_status', endpoint: 'GET /api/campaign-setup/tokens', description: 'Report token presence by name only (never values).' },
  'campaign.accounts_inventory': { cli: 'accounts_inventory', endpoint: 'GET /api/campaign-setup/accounts', description: 'Inventory created and connected accounts (OAuth vs Browser Backup).' },
  'campaign.resource_lookup': { cli: 'module_setup_guide', endpoint: 'GET /api/campaign-setup/resources', description: 'Look up official internet resources for setup.' },
});

function classifySetupIntent(text) {
  const l = String(text || '').toLowerCase();
  if (!l.trim()) return null;
  if (/\b(where am i|where are we|where do i stand|current position)\b/.test(l)) return { action: 'campaign.where_am_i', moduleId: 'support' };
  if (/\b(what needs to be done|what'?s left( to do)?|what is left( to do)?|next steps? (for|in|to) (setup|set up|the setup|campaign setup))\b/.test(l)) return { action: 'campaign.setup_audit', moduleId: 'support' };
  if (/\b(setup|set up|readiness|onboarding)\b/.test(l) && /\b(audit|status|progress|readiness|check)\b/.test(l)) return { action: 'campaign.setup_audit', moduleId: 'support' };
  if (/\bcampaign setup\b|\bset up (a |the |my |all )?campaigns?\b|\bfull platform setup\b/.test(l)) return { action: 'campaign.setup_plan', moduleId: 'campaign-manager' };
  if (/\b(tokens?|api keys?|credentials?|vault)\b/.test(l) && /\b(status|missing|which|present|configured|saved)\b/.test(l)) return { action: 'campaign.token_status', moduleId: 'integrations' };
  if (/\b(accounts? inventory|connected accounts|created accounts|which accounts|list (my )?accounts)\b/.test(l)) return { action: 'campaign.accounts_inventory', moduleId: 'account-hub' };
  if (/\b(resources?|documentation links?|official docs|developer consoles?)\b/.test(l) && (/\bresources? for\b/.test(l) || /\b(setup|set up|connect|tokens?|oauth|campaign|find|look ?up|where|show|list)\b/.test(l))) return { action: 'campaign.resource_lookup', moduleId: 'support' };
  if (/\b(setup guide|how (do i|to) set up|module guide)\b/.test(l)) return { action: 'campaign.setup_plan', moduleId: 'support' };
  return null;
}

function moduleFromText(text) {
  const l = String(text || '').toLowerCase();
  const route = /(\/[a-z0-9\-\/]+)/.exec(l);
  if (route) {
    const m = registry.findModuleSetupBlueprint(route[1]);
    if (m) return m.id;
  }
  for (const m of registry.MODULE_SETUP_REGISTRY) {
    if (l.includes(m.label.toLowerCase()) && m.label.length > 3) return m.id;
  }
  return null;
}

/** Draft-first execution for THEE_MICHAEL / Chief of Staff nodes. snapshot is optional. */
function runSetupIntent(action, text, snapshot) {
  const base = { executed: false, planned: true, action, draftFirst: true, requiresApproval: false };
  const audit = snapshot ? auditor.auditSnapshot(snapshot, { route: snapshot.route }) : null;
  switch (action) {
    case 'campaign.setup_audit':
      return audit
        ? { ...base, executed: true, planned: false, audit, summary: 'Setup readiness ' + audit.readinessPct + '%: ' + audit.summary.complete + ' complete, ' + audit.summary.partial + ' partial, ' + audit.summary.missing + ' missing, ' + audit.summary.blocked + ' blocked.' }
        : { ...base, summary: 'Run the setup audit: GET /api/campaign-setup/audit or si run campaign_setup_audit.', endpoint: INTENTS[action].endpoint };
    case 'campaign.where_am_i':
      return audit
        ? { ...base, executed: true, planned: false, currentPosition: audit.currentPosition, readinessPct: audit.readinessPct, nextActions: audit.nextActions.slice(0, 5), summary: 'Readiness ' + audit.readinessPct + '%. ' + (audit.nextActions[0] ? 'Next: ' + audit.nextActions[0].label + ' — ' + audit.nextActions[0].action : 'All modules complete.') }
        : { ...base, summary: 'Ask where you are: GET /api/campaign-setup/where-am-i?route=/current-page or si run where_am_i.', endpoint: INTENTS[action].endpoint };
    case 'campaign.setup_plan': {
      const id = moduleFromText(text);
      const guide = auditor.moduleSetupGuide(id);
      return { ...base, executed: true, planned: false, guide, summary: id ? 'Setup blueprint for ' + guide.module.label + ' (' + guide.module.route + ').' : 'Setup blueprints for all ' + guide.count + ' modules.' };
    }
    case 'campaign.token_status':
      return audit
        ? { ...base, executed: true, planned: false, tokens: audit.tokens, summary: 'Tokens present: ' + (audit.tokens.present.join(', ') || 'none') + '. Missing: ' + (audit.tokens.missing.join(', ') || 'none') + '. Values are never shown.' }
        : { ...base, summary: 'Token presence: GET /api/campaign-setup/tokens or si run token_vault_status. Values are never shown.', endpoint: INTENTS[action].endpoint };
    case 'campaign.accounts_inventory':
      return audit
        ? { ...base, executed: true, planned: false, accounts: audit.accounts, summary: audit.accounts.total + ' account(s): ' + audit.accounts.oauth + ' OAuth, ' + audit.accounts.browserBackup + ' Browser Backup, ' + audit.accounts.notConnected + ' not connected.' }
        : { ...base, summary: 'Accounts inventory: GET /api/campaign-setup/accounts or si run accounts_inventory.', endpoint: INTENTS[action].endpoint };
    case 'campaign.resource_lookup': {
      const id = moduleFromText(text);
      const lower = String(text || '').toLowerCase();
      const m = /\bresources?\s+(?:for|about|on)\s+(.+)$/.exec(lower);
      const topic = m ? m[1].replace(/[?.!]+$/, '').trim() : '';
      const res = auditor.resourceLookup(id || topic);
      return { ...base, executed: true, planned: false, resources: res.resources, summary: res.count + ' official resource(s).' };
    }
    default:
      return { ...base, summary: 'Unknown setup intent' };
  }
}

/** Deterministic Live Support answer for setup / audit / token questions. */
function answerSetupSupportQuestion(question, snapshot) {
  const intent = classifySetupIntent(question);
  if (!intent) return null;
  const routeMatch = /(\/[a-z0-9\-\/]+)/.exec(String(question || '').toLowerCase());
  const snap = snapshot ? { ...snapshot, route: snapshot.route || (routeMatch ? routeMatch[1] : null) } : null;
  const result = runSetupIntent(intent.action, question, snap);
  const lines = ['**Full-Platform Campaign Setup & Audit**', '', result.summary];
  if (result.audit || result.nextActions) {
    const next = (result.audit ? result.audit.nextActions : result.nextActions) || [];
    if (next.length) {
      lines.push('', '**Next actions**');
      for (const n of next.slice(0, 5)) lines.push(n.priority + '. ' + n.label + ' (' + n.route + ') — ' + n.status + ': ' + (n.step || n.action));
    }
  }
  if (result.guide && result.guide.module) {
    const m = result.guide.module;
    lines.push('', '**Setup steps**');
    m.setupSteps.forEach((s, i) => lines.push((i + 1) + '. ' + s));
    if (m.tokens.length) lines.push('', 'Tokens (names only): ' + m.tokens.join(', '));
    if (m.resources.length) lines.push('', 'Resources: ' + m.resources.map((r) => r.label + ' — ' + r.url).join('; '));
  } else if (result.guide && result.guide.modules) {
    lines.push('', result.guide.modules.map((m) => '- ' + m.label + ' (' + m.route + ')').join('\n'));
  }
  if (result.resources) lines.push('', result.resources.slice(0, 12).map((r) => '- ' + r.label + ' — ' + r.url).join('\n'));
  lines.push('', 'Secure token entry: paste tokens only into the secure input on Integrations (/integrations), the Account Hub vault (/account-hub) or Settings (/settings). Never paste tokens into chat, CLI arguments or docs. Status replies show presence or a masked hint only.');
  lines.push('', registry.STANDING_RULE_6);
  const openIn = intent.action === 'campaign.accounts_inventory' ? { label: 'Accounts', href: '/account-hub' }
    : intent.action === 'campaign.token_status' ? { label: 'Integrations', href: '/integrations' }
    : result.guide && result.guide.module ? { label: result.guide.module.label, href: result.guide.module.route }
    : { label: 'Campaign Manager', href: '/campaign-manager' };
  return { matched: true, grounded: true, topic: intent.action, intent: intent.action, draftFirst: true, answer: lines.join('\n'), openIn, result };
}

const LIVE_SUPPORT_SETUP_GUIDANCE = [
  'Full-Platform Campaign Setup & Audit: every one of the 32 sidebar modules has a setup and campaign blueprint (route, steps, prerequisites, tokens by name, official resources, campaign wiring, audit checks, next actions).',
  'For "where am I at" / "what needs to be done", use GET /api/campaign-setup/audit or /where-am-i: report % readiness, per-module status (complete | partial | missing | blocked), current module, prioritized next actions, accounts inventory (OAuth vs Browser Backup per Standing Rule 6), and missing tokens by name only.',
  'Secure token entry: tokens go only into the secure Integrations / Vault / Settings input (POST /api/campaign-setup/tokens routes to the encrypted campaign vault or existing settings key storage). Never ask users to paste tokens in chat; never repeat, log or display token values.',
  'Guide: docs/FULL_PLATFORM_CAMPAIGN_SETUP_GUIDE.md. Skill: brain/skills/full-platform-campaign-setup-audit/SKILL.md. CLI: si run campaign_setup_audit | where_am_i | token_vault_status | accounts_inventory | module_setup_guide.',
].join(' ');

module.exports = {
  ...registry,
  ...auditor,
  ...intake,
  INTENTS,
  classifySetupIntent,
  runSetupIntent,
  answerSetupSupportQuestion,
  LIVE_SUPPORT_SETUP_GUIDANCE,
};
