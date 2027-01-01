'use strict';

/**
 * 6 Automated Cross-Feature Playbooks with strict per-tenant re-entrancy cycle guards
 * (inFlightTenantTriggers + _fromWorkflowTrigger).
 */
const { MEMORY_TIERS } = require('./types');
const { assertTenantCampaignScope, isAutomationFrozen, redactSecrets } = require('./security');
const { defaultQuantumBus } = require('./quantumBus');
const { defaultContextGraph } = require('./contextGraph');
const { defaultLiveSupportOperator } = require('./liveSupportOperator');

const PLAYBOOK_SPECS = Object.freeze([
  {
    id: 'oauth_node_triage',
    name: 'OAuth / Node Failure -> Live Support Auto-Triage',
    events: ['account.oauth_error', 'node.verification_failed'],
  },
  {
    id: 'brand_brain_studio_pipeline',
    name: 'Brand Brain Content Listener -> Multi-Format Studio Pipeline',
    events: ['brand_brain.new_url_detected'],
  },
  {
    id: 'trending_feed_campaign_brief',
    name: 'Trending Sheet / RSS Spike -> Campaign & Video Brief',
    events: ['sheet_feed.outlier_detected', 'rss.item_ingested'],
  },
  {
    id: 'engagement_outlier_repurpose',
    name: 'High-Engagement Post Outlier -> Repurpose & Multiply',
    events: ['analytics.engagement_outlier'],
  },
  {
    id: 'inbox_priority_lead_reply',
    name: 'Inbox Priority Lead / Comment -> Human-Voice Draft Reply',
    events: ['inbox.high_intent_thread'],
  },
  {
    id: 'issue_recurrence_prevention',
    name: 'Self-Heal / PlatformIssue Recurrence -> Prevention Rule Promotion',
    events: ['issue.recurrence_detected'],
  },
]);

/**
 * Default Commando Auto-Rules triggers. Kept outside PLAYBOOK_SPECS so the published
 * playbook catalogue is unchanged; Auto-Rules can enable them per campaign.
 */
const COMMANDO_PLAYBOOK_SPECS = Object.freeze([
  { id: 'commando_publish_watch', name: 'Post Published -> Start 2h First-Comment Watch', events: ['post.published'] },
  { id: 'commando_warm_lead_notify', name: 'Commando Warm Lead -> Tag CRM & Notify', events: ['commando.warm_lead_detected'] },
  { id: 'commando_rate_limit_backoff', name: 'Commando Rate Limited -> Backoff & Pause Platform', events: ['commando.rate_limited'] },
]);

class WorkflowTriggerEngine {
  constructor(options = {}) {
    this.bus = options.bus || defaultQuantumBus;
    this.contextGraph = options.contextGraph || defaultContextGraph;
    this.liveSupportOperator = options.liveSupportOperator || defaultLiveSupportOperator;
    this.orchestrator = options.orchestrator || null;
    this.wisdomLoop = options.wisdomLoop || null;
    this.inFlightTenantTriggers = new Set();
    this.unsubscribers = [];
  }

  listPlaybooks() {
    return PLAYBOOK_SPECS.map((p) => ({ ...p }));
  }

  listCommandoPlaybooks() {
    return COMMANDO_PLAYBOOK_SPECS.map((p) => ({ ...p }));
  }

  attach() {
    if (this.unsubscribers.length > 0) return;
    this.attachOauthConnectedListener();
    for (const playbook of PLAYBOOK_SPECS) {
      for (const evt of playbook.events) {
        const unsub = this.bus.subscribe(evt, (envelope) => {
          this.handleEvent(playbook.id, envelope).catch((err) => {
            console.warn(`[workflowTriggers] ${playbook.id}:`, err.message);
          });
        });
        this.unsubscribers.push(unsub);
      }
    }
  }

  /**
   * Post-connect trigger: oauth.connected -> Deep Account Discovery PREVIEW + Brand Group
   * reconciliation diff (never writes; non-destructive). Kept outside PLAYBOOK_SPECS so the
   * published playbook catalogue is unchanged. Respects freeze + re-entrancy guards.
   */
  attachOauthConnectedListener() {
    const unsub = this.bus.subscribe('oauth.connected', (envelope) => {
      this.handleOauthConnected(envelope).catch((err) => {
        console.warn('[workflowTriggers] oauth_post_connect_discovery:', err.message);
      });
    });
    this.unsubscribers.push(unsub);
  }

  async handleOauthConnected(envelope) {
    const playbookId = 'oauth_post_connect_discovery';
    if (!envelope || !envelope.scope) return { skipped: true, reason: 'missing_scope' };
    if (envelope._fromWorkflowTrigger) return { skipped: true, reason: 'cycle_guard_from_workflow_trigger' };
    const valid = assertTenantCampaignScope(envelope.scope);
    if (isAutomationFrozen(valid).frozen) {
      this.bus.recordReceipt(valid, { eventType: envelope.type, playbookId, status: 'blocked_frozen', summary: 'Post-connect discovery blocked by automation freeze' });
      return { skipped: true, reason: 'automation_frozen' };
    }
    const lockKey = valid.scopeKey + '::' + playbookId;
    if (this.inFlightTenantTriggers.has(lockKey)) return { skipped: true, reason: 'reentrancy_blocked' };
    this.inFlightTenantTriggers.add(lockKey);
    try {
      // Stores are never carried on bus payloads; a runtime store may be injected on the engine.
      const store = this.runtimeStore || null;
      let preview = null;
      if (store && typeof store.getItem === 'function') {
        const { runDiscoveryOrchestration } = require('../oauthIntelligence/discoveryOrchestrator');
        preview = await runDiscoveryOrchestration({ store, scope: valid, apply: false });
      }
      this.bus.recordReceipt(valid, {
        eventType: envelope.type,
        playbookId,
        status: 'executed',
        summary: preview ? 'Post-connect discovery preview: ' + preview.brandGroups.length + ' Brand Group(s)' : 'Post-connect discovery preview queued (no store attached)',
      });
      this.bus.publish(valid, 'oauth.discovery_completed', {
        trigger: playbookId,
        mode: 'preview',
        brandGroups: preview ? preview.brandGroups.length : 0,
      }, { _fromWorkflowTrigger: true, playbookId, recordEpisodic: false });
      return { skipped: false, playbookId, preview };
    } finally {
      this.inFlightTenantTriggers.delete(lockKey);
    }
  }

  detach() {
    for (const unsub of this.unsubscribers) {
      try { unsub(); } catch (_) {}
    }
    this.unsubscribers = [];
  }

  async handleEvent(playbookId, envelope) {
    if (!envelope || !envelope.scope) return { skipped: true, reason: 'missing_scope' };
    // Cycle guard 1: never re-trigger on events emitted by a workflow trigger
    if (envelope._fromWorkflowTrigger) {
      return { skipped: true, reason: 'cycle_guard_from_workflow_trigger' };
    }

    const valid = assertTenantCampaignScope(envelope.scope);
    const freeze = isAutomationFrozen(valid);
    if (freeze.frozen) {
      this.bus.recordReceipt(valid, {
        eventType: envelope.type,
        playbookId,
        status: 'blocked_frozen',
        summary: `Playbook ${playbookId} blocked by automation freeze`,
      });
      return { skipped: true, reason: 'automation_frozen' };
    }

    // Cycle guard 2: per-tenant in-flight re-entrancy lock
    const lockKey = `${valid.scopeKey}::${playbookId}`;
    if (this.inFlightTenantTriggers.has(lockKey)) {
      this.bus.recordReceipt(valid, {
        eventType: envelope.type,
        playbookId,
        status: 'blocked_reentrancy',
        summary: `Re-entrancy guard prevented recursive ${playbookId}`,
      });
      return { skipped: true, reason: 'reentrancy_blocked' };
    }

    this.inFlightTenantTriggers.add(lockKey);
    try {
      const payload = redactSecrets(envelope.payload || {});
      let result = null;

      switch (playbookId) {
        case 'oauth_node_triage': {
          const diag = await this.liveSupportOperator.diagnose(valid, {
            socialAccounts: payload.socialAccounts || [{ platform: payload.platform || 'social', status: 'expired', oauthError: true }],
            verifiedNodes: payload.verifiedNodes || [],
            scheduledPosts: payload.scheduledPosts || [],
          });
          result = {
            playbookId,
            diagnosticId: diag.diagnosticId,
            pausedPosts: true,
            decisionCards: diag.decisionCards,
          };
          break;
        }
        case 'brand_brain_studio_pipeline': {
          const url = String(payload.url || 'new brand article');
          const directive = `draft 3 social posts for ${url} and queue a 60s video storyboard then schedule publish`;
          result = this.orchestrator
            ? await this.orchestrator.executeCommand(valid, { prompt: directive, mode: 'execute', moduleId: 'brand-brain' })
            : { playbookId, directive, queued: true };
          break;
        }
        case 'trending_feed_campaign_brief': {
          const topic = String(payload.title || payload.topic || 'trending outlier');
          const directive = `run seo keyword research for ${topic} and draft cross-platform social posts`;
          result = this.orchestrator
            ? await this.orchestrator.executeCommand(valid, { prompt: directive, mode: 'execute', moduleId: 'sheet-automation' })
            : { playbookId, directive, queued: true };
          break;
        }
        case 'engagement_outlier_repurpose': {
          const hook = String(payload.hook || payload.title || 'High-performing campaign hook');
          this.contextGraph.remember(valid, MEMORY_TIERS.SEMANTIC, {
            category: 'winning_hook',
            title: `Winning Hook: ${hook.slice(0, 80)}`,
            content: hook,
            source: 'playbook:engagement_outlier_repurpose',
            tags: ['outlier', 'repurpose'],
          });
          const directive = `draft podcast episode outline and storyboard short video and create carousel draft for ${hook}`;
          result = this.orchestrator
            ? await this.orchestrator.executeCommand(valid, { prompt: directive, mode: 'execute', moduleId: 'video-studio' })
            : { playbookId, promotedHook: true };
          break;
        }
        case 'inbox_priority_lead_reply': {
          const lead = String(payload.sender || payload.threadId || 'priority lead');
          const directive = `draft reply for ${lead} then send reply`;
          result = this.orchestrator
            ? await this.orchestrator.executeCommand(valid, { prompt: directive, mode: 'execute', moduleId: 'engagement' })
            : { playbookId, lead, requiresApproval: true };
          break;
        }
        case 'issue_recurrence_prevention': {
          const pattern = String(payload.pattern || payload.rootCause || 'Recurring platform issue');
          const fix = String(payload.fix || payload.resolution || 'Apply verified self-heal remediation');
          this.contextGraph.remember(valid, MEMORY_TIERS.SEMANTIC, {
            category: 'prevention_rule',
            title: `Prevention Rule: ${pattern.slice(0, 80)}`,
            content: fix,
            source: 'playbook:issue_recurrence_prevention',
            tags: ['self-heal', 'prevention'],
          });
          if (this.wisdomLoop) {
            this.wisdomLoop.recordOutcome(valid, {
              type: 'self_heal_verified',
              pattern,
              resolution: fix,
              verified: true,
            });
          }
          result = { playbookId, promotedRule: true, pattern };
          break;
        }
        default:
          return { skipped: true, reason: 'unknown_playbook' };
      }

      this.bus.recordReceipt(valid, {
        eventType: envelope.type,
        playbookId,
        status: 'executed',
        summary: `Playbook ${playbookId} completed`,
      });

      this.bus.publish(valid, `playbook.${playbookId}.completed`, { playbookId, ok: true }, {
        _fromWorkflowTrigger: true,
        playbookId,
        recordEpisodic: false,
      });

      return { skipped: false, playbookId, result };
    } finally {
      this.inFlightTenantTriggers.delete(lockKey);
    }
  }
}

const defaultWorkflowTriggers = new WorkflowTriggerEngine();

module.exports = {
  PLAYBOOK_SPECS,
  COMMANDO_PLAYBOOK_SPECS,
  WorkflowTriggerEngine,
  defaultWorkflowTriggers,
};
