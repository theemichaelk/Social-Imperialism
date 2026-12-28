'use strict';

/**
 * Parallel-Wave Chief of Staff DAG Planner & Executor.
 *
 * - Decomposes compound directives into ordered waves of TaskNodes
 * - Classifies risk strictly per-node (action + moduleId) via wisdomCore
 * - Executes low/medium waves in parallel with ONE atomic saveRunAtomic() per wave
 * - Pauses at high/critical nodes and emits Decision Cards
 * - Enforces freeze guard, tenant isolation, 409 idempotent approval, and explicit 'cancelled' status
 */
const crypto = require('crypto');
const { RUN_STATUSES, NODE_STATUSES, MEMORY_TIERS } = require('./types');
const {
  assertTenantCampaignScope,
  assertPayloadLimits,
  assertAutomationNotFrozen,
  redactSecrets,
  createHttpError,
} = require('./security');
const { classifyActionRisk, assembleLivingWisdomPrompt, critiqueOutput } = require('./wisdomCore');
const { defaultContextGraph } = require('./contextGraph');
const { defaultTaskGraphStore } = require('./taskGraphStore');

// Optional polite prefixes followed by a reversible draft/read verb at the start of the clause.
const LEADING_REVERSIBLE_VERB_RE =
  /^(?:(?:please|kindly|pls|can you|could you|would you)\s+)?(?:draft|write|compose|outline|research|audit|check|summari[sz]e)\b/;

/**
 * OAuth Intelligence intents (natural-language OAuth operations).
 * Destructive key/account mutations are handled earlier (mutate_oauth etc.).
 */
function classifyOauthIntent(lower) {
  const l = String(lower || '');
  const oauthCtx = /\b(oauth|token|tokens|account|accounts|channel|channels|facebook|instagram|youtube|linkedin|tiktok|brand groups?|developer console|console setup|smoke)\b/.test(l);
  if (!oauthCtx) return null;
  if (/\b(smoke|live api|api connectivity|connectivity test|test live)\b/.test(l) && /\b(publish|post live|live post)\b/.test(l) && !/\bdraft\b/.test(l)) {
    return { action: 'oauth_smoke_publish' };
  }
  if (/\b(smoke|live api|api connectivity|connectivity)\b/.test(l) && /\bdraft\b/.test(l)) return { action: 'oauth_smoke_draft' };
  if (/\b(setup[- ]guide|console (?:setup|guide|walkthrough)|developer console)\b/.test(l)) return { action: 'oauth_setup_guide' };
  if (/\brefresh\b/.test(l) && /\b(tokens?|oauth)\b/.test(l)) return { action: 'oauth_refresh' };
  if (/\b(discover|discovery|re-?scan)\b/.test(l) && /\b(accounts?|pages|channels|instagram|facebook|youtube|linkedin|brand groups?|sub-?accounts?)\b/.test(l)) return { action: 'oauth_discover' };
  if (/\b(smoke|live api|api connectivity|connectivity)\b/.test(l) || (/\btest\b/.test(l) && /\b(oauth|api|channels?|connectivity)\b/.test(l))) return { action: 'oauth_smoke_test' };
  if (/\boauth\b/.test(l) && /\b(audit|health|preflight|check|diagnose)\b/.test(l)) return { action: 'oauth_audit' };
  return null;
}

/** COD75_COMMANDO: natural-language Engagement Commando / onboarding directives. */
function classifyCommandoIntent(lower) {
  const l = String(lower || '');
  const diag = require('../commando/commandoSupportDiagnostics');
  const kind = diag.classifyCommandoSupportIntent(l);
  if (!kind) return null;
  if (/\b(delete|remove|purge|destroy)\b/.test(l)) return null;
  if (kind === 'onboarding') return { action: 'commando_onboarding_start', moduleId: 'support' };
  if (/\b(why|diagnos|status|health|didn'?t|did not|not comment|failed)\b/.test(l)) return { action: 'commando_diagnose', moduleId: 'support' };
  if (/\b(analytics|attribution|metrics|performance)\b/.test(l)) return { action: 'commando_analytics', moduleId: 'engagement' };
  if (/\b(seed|routine|schedule|every\s+\d+)\b/.test(l)) return { action: 'commando_schedule_routine', moduleId: 'automations' };
  if (/\b(sweep|run|scan|radar now)\b/.test(l)) return { action: 'commando_run_sweep', moduleId: 'engagement' };
  if (/\b(create|add|set up|setup|watch|monitor|track)\b/.test(l)) return { action: 'commando_create_watchlist', moduleId: 'engagement' };
  return { action: 'commando_diagnose', moduleId: 'support' };
}

/** Content Sourcing & Publishing intents (profile style analyzer, RSS pipeline, Auto-Source & Publish rules). */
function classifySourcingIntent(lower) {
  const l = String(lower || '');
  const hit = /\b(auto[- ]source|content sourcing|source (and|&) publish|profile link|profile style|rss|atom feed|feed poll|poll (the )?feed|cadence rule)\b/.test(l)
    || (/\b(profile|feed)\b/.test(l) && /\b(analy[sz]e|style|viral posts?|top posts?)\b/.test(l));
  if (!hit) return null;
  const moduleId = /\b(schedule|calendar|timing|cadence)\b/.test(l) ? 'scheduler' : (/\b(library|template)\b/.test(l) ? 'content-library' : (/\bengagement\b/.test(l) ? 'engagement' : 'content-hub'));
  return { action: 'content_sourcing', moduleId };
}

/** Viral Format Deconstructor intents (Viral Format Studio). Export always returns a plan and asks for approval. */
function classifyViralFormatIntent(lower) {
  const l = String(lower || '');
  if (!/\b(deconstruct|break down|study|variations?|replicate|remix|export|upload)\b/.test(l) && /\b(templates?|formats?)\b/.test(l) && /\b(seo|geo|aeo|ai|news|puzzles?|quotes?|lead[- ]magnet|library|categor(y|ies)|recommend|sports?|start[- ]?ups?|faith|business|humou?r|lifestyle)\b/.test(l)) return { action: 'recommend_viral_templates', moduleId: /\b(seo|geo|aeo)\b/.test(l) ? 'seo-tools' : 'content-library' };
  if (!/\b(deconstruct|break down|study|variations?|replicate|remix|export|upload)\b/.test(l) && /\b(seo|geo|aeo|ai|news)\b/.test(l) && /\b(post|posts|card|image)\b/.test(l) && /\b(template|format|viral|make|create|recommend)\b/.test(l)) return { action: 'recommend_viral_templates', moduleId: /\b(seo|geo|aeo)\b/.test(l) ? 'seo-tools' : 'content-hub' };
  if (/\b(export|upload|save)\b/.test(l) && /\b(drive|kit)\b/.test(l) && /\b(format|kit|deconstruct)/.test(l)) return { action: 'export_format_kit_to_drive', moduleId: 'content-library' };
  if (/\b(variation|variations|replicate|remix)\b/.test(l) && /\b(format|viral|kit)\b/.test(l)) return { action: 'generate_format_variations', moduleId: 'content-hub' };
  if (/\b(deconstruct|break down|study)\b/.test(l) && /\b(viral|format|post|image|url)\b/.test(l)) return { action: 'deconstruct_viral_format', moduleId: 'design-studio' };
  if (/\bdeconstruct this viral post\b/.test(l)) return { action: 'deconstruct_viral_format', moduleId: 'design-studio' };
  return null;
}

const KNOWLEDGE_NODE_ACTIONS = new Set([
  'video.plan_pacing',
  'video.score_originality',
  'video.build_cue_sheet',
  'video.triage_retention',
  'video.pass_everywhere_check',
  'knowledge.import_pack',
  'knowledge.how_to_playbook',
  'campaign.brief_to_matrix',
]);

/** Full-platform campaign setup & audit intents (read-only, draft-first). */
const CAMPAIGN_SETUP_NODE_ACTIONS = new Set([
  'campaign.setup_audit',
  'campaign.where_am_i',
  'campaign.setup_plan',
  'campaign.token_status',
  'campaign.accounts_inventory',
  'campaign.resource_lookup',
]);

function classifyCampaignSetupIntent(lower) {
  try { return require('../campaignSetup').classifySetupIntent(lower); } catch (_) { return null; }
}

async function executeCampaignSetupNode(scope, node, runtimeOpts = {}) {
  const setup = require('../campaignSetup');
  const text = String(node.description || node.title || '');
  let snapshot = null;
  let store = runtimeOpts && runtimeOpts.store;
  if (!store && scope && scope.projectId && scope.organizationId) {
    try {
      const { createPrismaStore } = require('../prismaStore');
      store = await createPrismaStore({ projectId: scope.projectId, organizationId: scope.organizationId });
    } catch (_) { store = null; }
  }
  if (store) {
    try {
      snapshot = setup.buildSnapshot({ store, scope, campaignId: scope && scope.campaignId && scope.campaignId !== 'default' ? scope.campaignId : null, route: (runtimeOpts && runtimeOpts.route) || null, hasUser: true });
    } catch (_) { snapshot = null; }
  }
  return setup.runSetupIntent(node.action, text, snapshot);
}
/** Video engineering knowledge intents (draft-first, approval-gated). */
function classifyKnowledgeIntent(lower) {
  const l = String(lower || '');
  if (/\b(import|upload)\b/.test(l) && /\bknowledge\b/.test(l) && /\b(pack|sheet|xlsx|docx|csv|document|file)\b/.test(l)) return { action: 'knowledge.import_pack', moduleId: 'sheet-automation' };
  if (/\b(brief)\b/.test(l) && /\b(matrix|coverage|topic x channel|topic \u00d7 channel)\b/.test(l)) return { action: 'campaign.brief_to_matrix', moduleId: 'campaign-manager' };
  if (/\b(triage|retention (curve|graph|drop)|cliff drop|sawtooth|rewind spike|terminal plunge)\b/.test(l) && /\b(retention|video|reel|short|curve|graph|hold|drop|triage)\b/.test(l)) return { action: 'video.triage_retention', moduleId: 'video-studio' };
  if (/\bpass[- ]everywhere\b|\bpasses every platform\b|\bpass all (7|seven) platforms\b/.test(l)) return { action: 'video.pass_everywhere_check', moduleId: 'video-studio' };
  if (/\b(cue[- ]sheet|shot[- ]sheet|shot list)\b/.test(l) && /\b(build|make|create|generate|plan|show|video)\b/.test(l)) return { action: 'video.build_cue_sheet', moduleId: 'video-studio' };
  if (/\b(originality score|score (the |this |my )?(video|originality)|universal score)\b/.test(l)) return { action: 'video.score_originality', moduleId: 'video-studio' };
  if (/\bpacing\b/.test(l) && /\b(plan|video|genre|cuts?|asl)\b/.test(l)) return { action: 'video.plan_pacing', moduleId: 'video-studio' };
  if (/\b(how to use|how do i use|playbook|step[- ]by[- ]step guide|show.*playbooks?|all new features)\b/.test(l)) return { action: 'knowledge.how_to_playbook', moduleId: 'support' };
  return null;
}

function knowledgeIntentFromText(text) {
  const t = String(text || '');
  const k = require('../knowledge/videoEngineeringKnowledge');
  const lower = t.toLowerCase();
  const genre = k.genrePack().find((g) => lower.includes(g.name.toLowerCase()) || g.name.toLowerCase().split(' / ').some((p) => p.length > 3 && lower.includes(p)));
  const dur = /(\d{1,4})\s*(?:s|sec|seconds)\b(?!\s*(?:hold|hook))/i.exec(t);
  return { genre: genre ? genre.id : undefined, durationSec: dur ? Number(dur[1]) : undefined };
}

async function executeKnowledgeNode(scope, node) {
  const k = require('../knowledge/videoEngineeringKnowledge');
  const text = String(node.description || node.title || '');
  const hints = knowledgeIntentFromText(text);
  const base = { executed: false, planned: true, action: node.action, moduleId: node.moduleId, draftFirst: true, requiresApproval: true, approvalDefault: 'approval_queue', knowledgeVersion: k.KNOWLEDGE_VERSION };
  switch (node.action) {
    case 'video.plan_pacing': {
      const pacing = k.planPacing({ genre: hints.genre, durationSec: hints.durationSec || 60 });
      return { ...base, pacing, summary: 'Pacing plan drafted for ' + pacing.genre + ' at ' + pacing.durationSec + 's: about ' + pacing.estTotalCuts + ' cuts, completion target ' + pacing.expectedCompletionPct + '%.', endpoint: 'POST /api/knowledge/pacing' };
    }
    case 'video.score_originality': {
      const result = k.scoreOriginality({ genre: hints.genre, durationSec: hints.durationSec });
      return { ...base, result, summary: 'Originality score ' + result.originalityScore + ', universal score ' + result.universalScore + ', platforms passed ' + result.platformsPassed + '/' + result.totalPlatforms + '.', endpoint: 'POST /api/knowledge/score' };
    }
    case 'video.build_cue_sheet': {
      const template = /how[- ]?to|tutorial|90/.test(text.toLowerCase()) ? 'howto-90' : 'affiliate-45';
      const shotSheet = k.buildShotSheet(template, {});
      return { ...base, shotSheet, summary: 'Draft shot sheet prepared: ' + shotSheet.title + '. Review it in Video Studio before production.', endpoint: 'POST /api/knowledge/shot-sheet' };
    }
    case 'video.triage_retention': {
      const answer = k.answerSupportQuestion(text);
      const triage = answer && answer.triage ? answer.triage : k.triageRetention({});
      return { ...base, triage, summary: 'Retention triage drafted: ' + ((triage.diagnostics || []).map((d) => d.anomaly).join('; ') || 'no anomaly detected') + '. ' + (triage.recommendedAction || ''), endpoint: 'POST /api/knowledge/triage' };
    }
    case 'video.pass_everywhere_check': {
      const result = k.passEverywhere({ genre: hints.genre, durationSec: hints.durationSec });
      return { ...base, result, summary: 'Pass-everywhere check (strictest overlap): ' + result.verdict + ', ' + result.platformsPassed + '/' + result.totalPlatforms + ' platforms.', endpoint: 'POST /api/knowledge/pass-everywhere' };
    }
    case 'knowledge.import_pack':
      return { ...base, summary: 'Knowledge import plan prepared. Upload the .xlsx/.docx/.csv in Sheet Automation for a dry-run diff; an organization admin must approve before anything is applied.', endpoint: 'POST /api/knowledge/import' };
    case 'knowledge.how_to_playbook': {
      const pb = require('../knowledge/platformFeaturePlaybooks');
      const hit = pb.answerFeatureHowTo(text) || pb.formatPlaybookAnswer(pb.findBestPlaybook(text));
      if (hit) {
        return { ...base, executed: true, requiresApproval: false, playbook: hit.playbook || null, summary: hit.answer, openIn: hit.openIn || { label: 'Feature Playbooks', href: '/support' }, endpoint: 'POST /api/knowledge/how-to' };
      }
      return {
        ...base,
        executed: true,
        requiresApproval: false,
        playbooks: pb.listPlaybooks().map((p) => ({ id: p.id, title: p.title, route: p.route })),
        summary: 'Available Feature Playbooks (' + pb.PLATFORM_FEATURE_PLAYBOOKS.length + '): ' + pb.PLATFORM_FEATURE_PLAYBOOKS.map((p) => p.title + ' (' + p.route + ')').join('; '),
        endpoint: 'GET /api/knowledge/playbooks',
      };
    }
    case 'campaign.brief_to_matrix': {
      const brief = text.replace(/^.*?\bbrief\b[:\s-]*/i, '').trim() || text;
      const matrix = k.campaignMatrix({ brief });
      return { ...base, matrix, summary: 'Campaign matrix drafted: ' + matrix.pillars.length + ' pillars x ' + matrix.channels.length + ' channels = ' + matrix.plannedAssets + ' draft assets for the Approval Queue.', endpoint: 'POST /api/knowledge/campaign-matrix' };
    }
    default:
      return { ...base, executed: false };
  }
}

const VIRAL_NODE_ACTIONS = new Set(['deconstruct_viral_format', 'generate_format_variations', 'export_format_kit_to_drive', 'recommend_viral_templates']);

async function executeViralNode(scope, node) {
  const base = { executed: false, planned: true, action: node.action, moduleId: node.moduleId, draftFirst: true };
  if (node.action === 'recommend_viral_templates') {
    const lib = require('../commando/viralDeconstructor/templateLibrary');
    const text = String(node.title || node.prompt || node.text || '');
    const lower = text.toLowerCase();
    const cat = ['seo', 'geo', 'aeo', 'ai', 'news', 'sports', 'startups', 'faith', 'business', 'humor', 'lifestyle'].find((c) => new RegExp('\\b' + c + '\\b').test(lower)) || (/\bstart[- ]?ups?\b/.test(lower) ? 'startups' : (/\bpuzzles?\b/.test(lower) ? 'puzzles' : (/\bquotes?\b/.test(lower) ? 'quotes' : (/\blead[- ]magnet\b/.test(lower) ? 'lead-magnet' : null))));
    const characterFor = (id) => { try { const cv = require('../commando/viralDeconstructor/characterVault'); const c = cv.getCharacterForTemplate(id, { topic: text }); return c && c.ok ? { poseFolder: c.poseFolder, stylingMode: c.stylingMode, likenessReferences: c.scene.likenessReferences.map((f) => f.path), sceneDirective: c.scene.promptDirective, ...(c.layoutRule ? { layoutRule: c.layoutRule } : {}) } : null; } catch (_) { return null; } };
    let recommendations = [];
    try { recommendations = lib.recommendTemplatesForTopic(text, cat, null, { scope, previews: false, limit: 3 }).recommendations.map((r) => ({ templateId: r.templateId, formatName: r.formatName, categories: r.categories, score: r.score, examples: r.examples.map((e) => e.fileName), character: characterFor(r.templateId) })); } catch (_) { recommendations = []; }
    return { ...base, category: cat, recommendations, summary: 'Recommended categorized viral templates' + (cat ? ' for ' + cat : '') + ': ' + (recommendations.map((r) => r.templateId).join(', ') || 'none'), endpoint: 'GET /api/commando/deconstruct/templates' };
  }
  if (node.action === 'export_format_kit_to_drive') {
    return { ...base, requiresApproval: true, summary: 'Drive export plan prepared for review; nothing is written to Drive until approved === true', endpoint: 'POST /api/commando/deconstruct/kits/:kitId/drive-export/plan' };
  }
  if (node.action === 'generate_format_variations') {
    return { ...base, summary: 'Planned unique format variations (draft-first); generate them from the kit', endpoint: 'POST /api/commando/deconstruct/kits/:kitId/variations' };
  }
  return { ...base, summary: 'Ready to deconstruct a viral image or public post URL into Words, Backgrounds and Characters', endpoint: 'POST /api/commando/deconstruct/jobs' };
}

const COMMANDO_NODE_ACTIONS = new Set([
  'commando_diagnose', 'commando_analytics', 'commando_schedule_routine', 'commando_run_sweep',
  'commando_create_watchlist', 'commando_onboarding_start',
]);

/** Cross-module targets named in a directive ("send hot questions to Create + Podcast Studio"). */
function commandoCrossModuleTargets(text) {
  const l = String(text || '').toLowerCase();
  const out = [];
  const map = [['create', 'content-hub'], ['content hub', 'content-hub'], ['podcast', 'podcast-studio'], ['video studio', 'video-studio'], ['design', 'design-studio'], ['calendar', 'calendar'], ['inbox', 'engagement'], ['keywords', 'keywords']];
  for (const [word, id] of map) if (l.includes(word) && !out.includes(id)) out.push(id);
  return out;
}

/** Commando nodes are read-only or draft-first plans; nothing here posts or approves autonomously. */
async function executeCommandoNode(scope, node, runtimeOpts = {}) {
  const valid = validScopeForNode(scope);
  const base = { executed: true, action: node.action, moduleId: node.moduleId, tier: node.risk && node.risk.tier, draftFirst: true };
  const targets = commandoCrossModuleTargets(node.description);
  try {
    switch (node.action) {
      case 'commando_diagnose': {
        const d = require('../commando/commandoSupportDiagnostics').diagnose(valid, { store: runtimeOpts.store });
        return { ...base, summary: 'Commando diagnostics: ' + d.watchlists.total + ' watchlist(s), ' + d.pendingDrafts + ' pending draft(s), ' + d.findings.length + ' finding(s)', diagnostics: d, crossModuleTargets: targets };
      }
      case 'commando_analytics': {
        const a = require('../commando/commandoAnalytics').computeAnalytics(valid, {});
        return { ...base, summary: 'Commando attribution analytics ready', analytics: a, crossModuleTargets: targets };
      }
      case 'commando_schedule_routine': {
        const r = require('../commando/commandoRoutines');
        const templates = typeof r.listCommandoRoutineTemplates === 'function' ? r.listCommandoRoutineTemplates() : [];
        return { ...base, executed: false, planned: true, summary: 'Planned Commando routine seeding (' + templates.length + ' templates); confirm in Automations to seed', templates, crossModuleTargets: targets };
      }
      case 'commando_run_sweep':
        return { ...base, executed: false, planned: true, summary: 'Planned draft-first Commando sweep; run it from Engagement or approve the plan', crossModuleTargets: targets };
      case 'commando_create_watchlist':
        return { ...base, executed: false, planned: true, summary: 'Planned Commando watchlist (draft_first by default); confirm creation in Engagement', directive: String(node.description || '').slice(0, 300), crossModuleTargets: targets };
      case 'commando_onboarding_start':
        return { ...base, executed: false, planned: true, summary: 'Open the secure onboarding pipeline; secrets are entered only through the secure input, never chat', endpoint: 'POST /api/commando/onboarding/start', crossModuleTargets: targets };
      default:
        return { ...base, executed: false };
    }
  } catch (err) {
    return { ...base, executed: false, error: String((err && err.message) || 'Commando node failed') };
  }
}

function inferStepSpec(clause, idx, defaultModule = 'support') {
  const lower = String(clause || '').trim().toLowerCase();
  let action = 'research';
  let moduleId = defaultModule;
  let title = String(clause || '').trim().slice(0, 120) || `Step ${idx + 1}`;

  if (/\b(delete|remove|purge|destroy)\b.*\b(account|campaign|post|data)\b/.test(lower)) {
    action = lower.includes('account') ? 'delete_account' : lower.includes('campaign') ? 'delete_campaign' : 'delete_post';
    moduleId = lower.includes('account') ? 'account-hub' : lower.includes('campaign') ? 'campaign-manager' : 'content-library';
  } else if (/\b(dns|domain|cname|txt record)\b/.test(lower) && /\b(update|change|set|delete|modify)\b/.test(lower)) {
    action = 'update_dns';
    moduleId = 'dns';
  } else if (/\b(oauth|credential|api key|storage key)\b/.test(lower) && /\b(mutate|rotate|revoke|overwrite|change|delete)\b/.test(lower)) {
    action = lower.includes('storage') ? 'mutate_storage_keys' : 'mutate_oauth';
    moduleId = lower.includes('storage') ? 'settings' : 'account-hub';
  } else if (/\b(billing|role|permission)\b/.test(lower) && /\b(change|modify|update|upgrade)\b/.test(lower)) {
    action = lower.includes('billing') ? 'modify_billing' : 'modify_roles';
    moduleId = 'settings';
  } else if (classifyCampaignSetupIntent(lower)) {
    const csi = classifyCampaignSetupIntent(lower);
    action = csi.action;
    moduleId = csi.moduleId;
  } else if (classifyKnowledgeIntent(lower)) {
    const ki = classifyKnowledgeIntent(lower);
    action = ki.action;
    moduleId = ki.moduleId;
  } else if (classifySourcingIntent(lower)) {
    const si = classifySourcingIntent(lower);
    action = si.action;
    moduleId = si.moduleId;
  } else if (classifyViralFormatIntent(lower)) {
    const vi = classifyViralFormatIntent(lower);
    action = vi.action;
    moduleId = vi.moduleId;
  } else if (classifyCommandoIntent(lower)) {
    const ci = classifyCommandoIntent(lower);
    action = ci.action;
    moduleId = ci.moduleId;
  } else if (classifyOauthIntent(lower)) {
    const oi = classifyOauthIntent(lower);
    action = oi.action;
    moduleId = 'account-hub';
  } else if (LEADING_REVERSIBLE_VERB_RE.test(lower)) {
    // Leading draft/read verbs describe reversible preparation or inspection, even when
    // the clause later mentions publishing/scheduling (e.g. "draft a post to publish tomorrow").
    // Critical/destructive intents above still take precedence.
    if (/^(?:(?:please|kindly|can you|could you|pls)\s+)?(?:audit|check)\b/.test(lower)) {
      action = /^(?:(?:please|kindly|can you|could you|pls)\s+)?audit\b/.test(lower) ? 'audit' : 'diagnose';
      moduleId = action === 'diagnose' ? 'support' : defaultModule;
    } else if (/^(?:(?:please|kindly|can you|could you|pls)\s+)?(?:research|summari[sz]e)\b/.test(lower)) {
      action = 'research';
      moduleId = defaultModule;
    } else {
      action = /\breply\b/.test(lower) ? 'draft_reply' : 'draft_post';
      moduleId = action === 'draft_reply' ? 'history' : 'content-hub';
    }
  } else if (/\b(publish|go live|post live|post to|blast|broadcast)\b/.test(lower)) {
    action = 'publish';
    moduleId = 'scheduler';
  } else if (/\b(schedule)\b/.test(lower) && !/\b(check|audit|inspect|list)\b/.test(lower)) {
    action = 'schedule_publish';
    moduleId = 'calendar';
  } else if (/\b(send|reply|dm|outreach|message)\b/.test(lower) && !/\b(draft)\b/.test(lower)) {
    action = lower.includes('dm') ? 'send_dm' : lower.includes('outreach') ? 'bulk_outreach' : 'send_reply';
    moduleId = 'engagement';
  } else if (/\b(webhook|spend|credits)\b/.test(lower) && !/\b(check|audit|balance)\b/.test(lower)) {
    action = lower.includes('webhook') ? 'trigger_webhook' : 'spend_credits';
    moduleId = 'integrations';
  } else if (/\b(diagnos|health|troubleshoot|oauth status|node health|check)\b/.test(lower)) {
    action = 'diagnose';
    moduleId = 'support';
  } else if (/\b(seo|keyword|ranking|serp)\b/.test(lower)) {
    action = 'seo_brief';
    moduleId = 'seo-tools';
  } else if (/\b(video|storyboard|reel|short|clip)\b/.test(lower)) {
    action = /\b(queue|save|create)\b/.test(lower) ? 'queue_storyboard' : 'storyboard';
    moduleId = 'video-studio';
  } else if (/\b(podcast|audio|episode)\b/.test(lower)) {
    action = 'script_outline';
    moduleId = 'podcast-studio';
  } else if (/\b(carousel|design|thumbnail|graphic)\b/.test(lower)) {
    action = 'create_draft';
    moduleId = 'design-studio';
  } else if (/\b(draft|write|compose|outline)\b/.test(lower)) {
    action = lower.includes('reply') ? 'draft_reply' : 'draft_post';
    moduleId = lower.includes('reply') ? 'history' : 'content-hub';
  } else if (/\b(save|store|tag|note|recipe|promote)\b/.test(lower)) {
    action = lower.includes('promote') ? 'promote_rule' : 'save_draft';
    moduleId = 'content-library';
  } else if (/\b(audit|brief|summar|analyz|inspect|research|scout|outlier)\b/.test(lower)) {
    action = lower.includes('audit') ? 'audit' : lower.includes('brief') ? 'brief' : 'research';
    moduleId = lower.includes('outlier') ? 'browse-posts' : defaultModule;
  }

  const risk = classifyActionRisk({ action, moduleId });
  return {
    id: `node_${idx + 1}_${crypto.randomBytes(3).toString('hex')}`,
    wave: 0,
    title,
    action,
    moduleId,
    description: String(clause || '').trim(),
    risk,
    status: NODE_STATUSES.PENDING,
    output: null,
    error: null,
  };
}

const OAUTH_NODE_ACTIONS = new Set([
  'oauth_audit', 'oauth_preflight', 'oauth_discover', 'oauth_smoke_test', 'oauth_smoke_draft',
  'oauth_smoke_publish', 'oauth_setup_guide', 'oauth_refresh',
]);

function validScopeForNode(scope) {
  return scope && scope.scopeKey ? scope : assertTenantCampaignScope(scope);
}

/** Execute an OAuth Intelligence node against the tenant-bound store. Never returns secrets. */
async function executeOauthNode(scope, node, runtimeOpts = {}) {
  const svc = require('../oauthIntelligence/oauthService');
  const store = runtimeOpts.store;
  const desc = String(node.description || '').toLowerCase();
  const base = { executed: true, action: node.action, moduleId: node.moduleId, tier: node.risk?.tier };
  switch (node.action) {
    case 'oauth_audit':
    case 'oauth_preflight': {
      const pf = svc.preflight(store, scope, {});
      return { ...base, summary: 'OAuth preflight ' + pf.report.overallStatus + ' (' + pf.report.score + '/100)', preflight: pf.report };
    }
    case 'oauth_discover': {
      const apply = /\b(save|apply|link)\b/.test(desc) && !/\bpreview\b/.test(desc);
      const res = await svc.discover(store, scope, { apply }, runtimeOpts.oauthRuntime || {});
      return { ...base, summary: 'Deep discovery ' + res.mode + ': ' + res.discoveredCount + ' discovered, ' + res.brandGroups.length + ' Brand Group(s)', discovery: res };
    }
    case 'oauth_smoke_test': {
      const res = await svc.smokeTest(store, scope, { mode: 'read' }, runtimeOpts.oauthRuntime || {});
      return { ...base, summary: 'Read smoke test score ' + res.score + '/100', smokeTest: res };
    }
    case 'oauth_smoke_draft':
    case 'oauth_smoke_publish': {
      // Approving the Decision Card only GRANTS the approval. The write smoke check runs
      // exactly once when the caller retries with approvalRunId (which consumes the approval),
      // so approving here must never execute the write itself (prevents duplicate runs).
      return {
        ...base,
        executed: false,
        approvalGranted: Boolean(node.approvedAt),
        summary: node.action + ' approved; the write smoke check runs once when retried with approvalRunId',
      };
    }
    case 'oauth_setup_guide': {
      const ids = [];
      for (const [word, id] of [['meta', 'meta'], ['facebook', 'meta'], ['instagram', 'meta'], ['threads', 'threads'], ['linkedin', 'linkedin'], ['youtube', 'google'], ['google', 'google'], ['tiktok', 'tiktok'], ['pinterest', 'pinterest'], ['reddit', 'reddit'], ['tumblr', 'tumblr'], ['discord', 'discord'], ['twitch', 'twitch'], ['snapchat', 'snapchat'], ['medium', 'medium'], ['bluesky', 'bluesky'], ['flickr', 'flickr'], ['twitter', 'twitter']]) {
        if (new RegExp('\\b' + word + '\\b').test(desc) && !ids.includes(id)) ids.push(id);
      }
      const res = svc.setupGuide(ids);
      return { ...base, summary: 'Console setup guide for ' + res.guides.length + ' platform(s)', guides: res.guides };
    }
    case 'oauth_refresh': {
      const res = await svc.refreshTokens(store, scope, {}, runtimeOpts.oauthRuntime || {});
      return { ...base, summary: 'Refresh wave: ' + res.refreshed + ' refreshed, ' + res.needsAttention + ' need attention', refresh: res };
    }
    default:
      return { ...base, executed: false };
  }
}

function decomposeDirective(prompt, options = {}) {
  const cleaned = String(prompt || '').trim();
  if (!cleaned) {
    throw createHttpError(400, 'EMPTY_PROMPT', 'Command prompt cannot be empty');
  }
  const defaultModule = options.moduleId || 'support';

  // Split sequential boundaries ("then", "and then", ";", numbered lines)
  const sequentialParts = cleaned
    .split(/(?:\s*;\s*|\s+and\s+then\s+|\s+then\s+|\n+(?=\d+[.)]\s*))/i)
    .map((s) => s.replace(/^\d+[.)]\s*/, '').trim())
    .filter(Boolean);

  const nodes = [];
  let waveIndex = 0;

  for (const part of sequentialParts) {
    // Inside a wave, split parallel "and" clauses when both halves carry action verbs
    const subClauses = part
      .split(/\s+and\s+(?=(?:audit|research|diagnose|draft|write|create|save|publish|schedule|send|delete|update|check|run|generate|build|scout|queue|promote)\b)/i)
      .map((s) => s.trim())
      .filter(Boolean);

    const lowMed = [];
    const gated = [];
    for (const clause of subClauses) {
      const node = inferStepSpec(clause, nodes.length + lowMed.length + gated.length, defaultModule);
      if (node.risk.requiresApproval) gated.push(node);
      else lowMed.push(node);
    }

    if (lowMed.length > 0) {
      for (const n of lowMed) {
        n.wave = waveIndex;
        nodes.push(n);
      }
      waveIndex += 1;
    }
    if (gated.length > 0) {
      for (const n of gated) {
        n.wave = waveIndex;
        nodes.push(n);
      }
      waveIndex += 1;
    }
  }

  return nodes;
}

function formatCommandResponse(run) {
  if (!run) {
    return {
      ok: false,
      status: RUN_STATUSES.FAILED,
      error: 'Run not found',
    };
  }

  const validStatuses = new Set(Object.values(RUN_STATUSES));
  const status = validStatuses.has(run.status) ? run.status : RUN_STATUSES.FAILED;

  return {
    ok: status !== RUN_STATUSES.FAILED,
    runId: run.runId,
    status,
    mode: run.mode,
    scope: {
      organizationId: run.organizationId,
      projectId: run.projectId,
      campaignId: run.campaignId,
    },
    prompt: run.prompt,
    summary: run.summary || '',
    nodes: run.nodes || [],
    decisionCards: run.decisionCards || [],
    pendingDecisionCards: (run.decisionCards || []).filter((c) => c.status === 'pending'),
    critique: run.critique || null,
    rollbackReceipts: run.rollbackReceipts || [],
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
  };
}

class ChiefOfStaffOrchestrator {
  constructor(options = {}) {
    this.contextGraph = options.contextGraph || defaultContextGraph;
    this.taskGraphStore = options.taskGraphStore || defaultTaskGraphStore;
    this.bus = options.bus || null;
    this.moduleAdapters = options.moduleAdapters || null;
    this.liveSupportOperator = options.liveSupportOperator || null;
    this.wisdomLoop = options.wisdomLoop || null;
    this.nodeExecutor = options.nodeExecutor || null;
  }

  async _executeNode(scope, node, contextBundle, runtimeOpts = {}) {
    const startedAt = new Date().toISOString();
    if (typeof this.nodeExecutor === 'function') {
      const result = await this.nodeExecutor({ scope, node, contextBundle, runtimeOpts });
      return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(result) };
    }

    if (node.action === 'content_sourcing') {
      const rules = require('../commando/sourcing/ruleEngine');
      let contentSourcing = null;
      try { contentSourcing = rules.overview(scope, runtimeOpts); } catch (_) { contentSourcing = null; }
      const result = { executed: false, planned: true, action: node.action, moduleId: node.moduleId, draftFirst: true, contentSourcing, summary: 'Content Sourcing & Publishing: analyze profile links, poll RSS/Atom feeds, and manage Auto-Source & Publish rules (Approval Queue by default)', endpoint: 'GET /api/commando/sourcing/overview' };
      return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(result) };
    }

    if (CAMPAIGN_SETUP_NODE_ACTIONS.has(node.action)) {
      const result = await executeCampaignSetupNode(scope, node, runtimeOpts);
      return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(result) };
    }

    if (KNOWLEDGE_NODE_ACTIONS.has(node.action)) {
      const result = await executeKnowledgeNode(scope, node);
      return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(result) };
    }

    if (VIRAL_NODE_ACTIONS.has(node.action)) {
      const result = await executeViralNode(scope, node);
      return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(result) };
    }

    if (COMMANDO_NODE_ACTIONS.has(node.action)) {
      const result = await executeCommandoNode(scope, node, runtimeOpts);
      return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(result) };
    }

    if (OAUTH_NODE_ACTIONS.has(node.action) && runtimeOpts.store) {
      const result = await executeOauthNode(validScopeForNode(scope), node, runtimeOpts);
      return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(result) };
    }

    if (node.action === 'diagnose' && this.liveSupportOperator) {
      const diag = await this.liveSupportOperator.diagnose(scope, runtimeOpts.liveData || {});
      return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(diag) };
    }

    let moduleContext = null;
    if (this.moduleAdapters && typeof this.moduleAdapters.getModuleContext === 'function') {
      moduleContext = this.moduleAdapters.getModuleContext(node.moduleId, scope);
    }

    const result = {
      executed: true,
      action: node.action,
      moduleId: node.moduleId,
      tier: node.risk.tier,
      reversible: node.risk.reversible,
      summary: `Executed ${node.action} on ${node.moduleId} (${node.title})`,
      moduleLabel: moduleContext?.label || node.moduleId,
      brandName: contextBundle?.brandDna?.brandName || 'Active Campaign',
    };

    if (this.moduleAdapters && typeof this.moduleAdapters.emitModuleOutcome === 'function') {
      this.moduleAdapters.emitModuleOutcome(node.moduleId, scope, {
        eventType: `cos.node.${node.action}`,
        nodeId: node.id,
        summary: result.summary,
      });
    }

    return { startedAt, completedAt: new Date().toISOString(), result: redactSecrets(result) };
  }

  async _runWaves(scope, run, contextBundle, runtimeOpts = {}) {
    const waveNumbers = [...new Set((run.nodes || []).map((n) => n.wave))].sort((a, b) => a - b);

    for (const waveNum of waveNumbers) {
      const waveNodes = run.nodes.filter((n) => n.wave === waveNum && n.status === NODE_STATUSES.PENDING);
      if (waveNodes.length === 0) continue;

      // Check if any node in this wave requires approval and hasn't been approved yet
      const needsApproval = waveNodes.filter((n) => n.risk && n.risk.requiresApproval && !n.approvedAt);
      if (needsApproval.length > 0) {
        const now = new Date().toISOString();
        for (const n of needsApproval) {
          n.status = NODE_STATUSES.AWAITING_APPROVAL;
          const cardId = `card_${crypto.randomBytes(5).toString('hex')}`;
          run.decisionCards.push({
            cardId,
            runId: run.runId,
            nodeId: n.id,
            title: `Approve ${n.action} on ${n.moduleId}`,
            description: n.description,
            action: n.action,
            moduleId: n.moduleId,
            riskTier: n.risk.tier,
            requiresExplicitConfirm: Boolean(n.risk.requiresExplicitConfirm),
            reversible: Boolean(n.risk.reversible),
            rationale: n.risk.reason,
            status: 'pending',
            createdAt: now,
          });
        }
        run.status = RUN_STATUSES.AWAITING_APPROVAL;
        run.summary = `Paused for Decision Card approval (${needsApproval.length} gated action(s) in wave ${waveNum + 1})`;
        run = this.taskGraphStore.saveRunAtomic(scope, run);

        this.contextGraph.remember(scope, MEMORY_TIERS.EPISODIC, {
          category: 'decision_card_created',
          title: run.summary,
          content: { runId: run.runId, pendingCards: needsApproval.length },
          source: 'orchestrator',
        });

        if (this.bus) {
          this.bus.publish(scope, 'cos.run.awaiting_approval', {
            runId: run.runId,
            pendingCards: needsApproval.length,
          });
        }
        return run;
      }

      // Execute all nodes in this wave in parallel, then ONE atomic saveRunAtomic() for the wave!
      run.status = RUN_STATUSES.RUNNING;
      const settled = await Promise.all(
        waveNodes.map(async (node) => {
          try {
            const exec = await this._executeNode(scope, node, contextBundle, runtimeOpts);
            return { node, ok: true, exec };
          } catch (err) {
            return { node, ok: false, err };
          }
        })
      );

      let waveFailed = false;
      for (const item of settled) {
        if (item.ok) {
          item.node.status = NODE_STATUSES.COMPLETED;
          item.node.output = item.exec.result;
          item.node.startedAt = item.exec.startedAt;
          item.node.completedAt = item.exec.completedAt;
        } else {
          waveFailed = true;
          item.node.status = NODE_STATUSES.FAILED;
          item.node.error = redactSecrets(item.err?.message || 'Node execution failed');
        }
      }

      if (waveFailed) {
        for (const n of run.nodes) {
          if (n.status === NODE_STATUSES.PENDING) n.status = NODE_STATUSES.SKIPPED;
        }
        run.status = RUN_STATUSES.FAILED;
        run.summary = `Execution failed in wave ${waveNum + 1}`;
        run = this.taskGraphStore.saveRunAtomic(scope, run);
        return run;
      }

      // Single atomic write per wave
      run = this.taskGraphStore.saveRunAtomic(scope, run);
    }

    run.status = RUN_STATUSES.COMPLETED;
    const completedCount = (run.nodes || []).filter((n) => n.status === NODE_STATUSES.COMPLETED).length;
    run.summary = `Completed ${completedCount} step(s) across ${waveNumbers.length} wave(s)`;
    run = this.taskGraphStore.saveRunAtomic(scope, run);

    this.contextGraph.remember(scope, MEMORY_TIERS.EPISODIC, {
      category: 'cos_run_completed',
      title: run.summary,
      content: { runId: run.runId, prompt: run.prompt, completedCount },
      source: 'orchestrator',
    });

    if (this.bus) {
      this.bus.publish(scope, 'cos.run.completed', {
        runId: run.runId,
        completedCount,
      });
    }

    return run;
  }

  async executeCommand(scope, request = {}, runtimeOpts = {}) {
    const validScope = assertTenantCampaignScope(scope);
    assertPayloadLimits(request);

    const mode = request.mode || 'execute';
    const actor = String(request.actor || runtimeOpts.actor || 'operator');

    if (mode === 'approve') {
      assertAutomationNotFrozen({ ...validScope, store: runtimeOpts.store });
      const res = this.taskGraphStore.approveRun(validScope, request.runId, actor, { confirmCritical: Boolean(request.confirmCritical) });
      if (!res.ok) {
        throw createHttpError(res.status, res.code, res.error, { run: res.run });
      }
      const contextBundle = this.contextGraph.compileContextBundle(validScope, { query: res.run.prompt });
      const finalRun = await this._runWaves(validScope, res.run, contextBundle, runtimeOpts);
      if (this.wisdomLoop) {
        try { this.wisdomLoop.recordOutcome(validScope, { type: "decision_card_approved", pattern: res.run.prompt }); } catch (_) {}
      }
      return formatCommandResponse(finalRun);
    }

    if (mode === 'reject') {
      const res = this.taskGraphStore.rejectRun(validScope, request.runId, actor, request.reason);
      if (!res.ok) {
        throw createHttpError(res.status, res.code, res.error, { run: res.run });
      }
      this.contextGraph.remember(validScope, MEMORY_TIERS.EPISODIC, {
        category: 'decision_card_rejected',
        title: `Rejected run ${res.run.runId}`,
        content: { runId: res.run.runId, reason: request.reason || 'Rejected by operator' },
        source: 'orchestrator',
      });
      if (this.wisdomLoop) {
        try { this.wisdomLoop.recordOutcome(validScope, { type: "decision_card_rejected", pattern: res.run.prompt, resolution: request.reason || "Rejected" }); } catch (_) {}
      }
      if (this.bus) {
        this.bus.publish(validScope, 'cos.run.cancelled', { runId: res.run.runId, reason: request.reason || 'Rejected' });
      }
      return formatCommandResponse(res.run);
    }

    if (mode === 'rollback') {
      assertAutomationNotFrozen({ ...validScope, store: runtimeOpts.store });
      const res = this.taskGraphStore.rollbackRun(validScope, request.runId, actor, request.reason);
      if (!res.ok) {
        throw createHttpError(res.status, res.code, res.error, { run: res.run });
      }
      this.contextGraph.remember(validScope, MEMORY_TIERS.EPISODIC, {
        category: 'cos_run_rolled_back',
        title: `Rolled back run ${res.run.runId}`,
        content: { runId: res.run.runId, receipts: res.run.rollbackReceipts },
        source: 'orchestrator',
      });
      return formatCommandResponse(res.run);
    }

    // plan_only or execute
    const prompt = String(request.prompt || request.input || request.command || '').trim();
    if (!prompt) {
      throw createHttpError(400, 'EMPTY_PROMPT', 'prompt is required');
    }

    if (mode === 'execute') {
      assertAutomationNotFrozen({ ...validScope, store: runtimeOpts.store });
    }

    const contextBundle = this.contextGraph.compileContextBundle(validScope, { query: prompt });
    const wisdom = assembleLivingWisdomPrompt({
      scope: validScope,
      contextBundle,
      activeRoute: request.route || '/support',
    });

    const nodes = decomposeDirective(prompt, { moduleId: request.moduleId || 'support' });
    const critique = critiqueOutput({ text: prompt, nodes, scope: validScope, contextBundle });

    // Record working memory scratchpad
    this.contextGraph.remember(validScope, MEMORY_TIERS.WORKING, {
      category: 'command_plan',
      title: prompt.slice(0, 100),
      content: { mode, nodeCount: nodes.length, activeRoute: request.route || '/support' },
      source: 'orchestrator',
    });

    const run = this.taskGraphStore.createRun(validScope, {
      prompt,
      mode,
      status: RUN_STATUSES.PLANNED,
      nodes,
      decisionCards: [],
      summary: `Planned ${nodes.length} step(s) via ${wisdom.persona}`,
      critique,
      actor,
    });

    if (mode === 'plan_only') {
      return formatCommandResponse(run);
    }

    const finalRun = await this._runWaves(validScope, run, contextBundle, runtimeOpts);
    return formatCommandResponse(finalRun);
  }
}

const defaultOrchestrator = new ChiefOfStaffOrchestrator();

module.exports = {
  ChiefOfStaffOrchestrator,
  defaultOrchestrator,
  decomposeDirective,
  formatCommandResponse,
  classifyOauthIntent,
  OAUTH_NODE_ACTIONS,
  classifyCommandoIntent,
  classifyKnowledgeIntent,
  classifyCampaignSetupIntent,
  CAMPAIGN_SETUP_NODE_ACTIONS,
  KNOWLEDGE_NODE_ACTIONS,
  COMMANDO_NODE_ACTIONS,
  commandoCrossModuleTargets,
};
