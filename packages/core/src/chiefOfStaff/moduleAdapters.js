'use strict';

/**
 * Bidirectional Adapters for all 32 Social Imperialism Sidebar Modules.
 * Strict white-label descriptions and skill playbook bindings.
 */
const { assertTenantCampaignScope, redactSecrets } = require('./security');
const { defaultQuantumBus } = require('./quantumBus');

const SIDEBAR_MODULES = Object.freeze([
  // Command & Intelligence
  { id: 'dashboard', href: '/dashboard', label: 'Dashboard', group: 'command', skills: ['si-campaign-overview'] },
  { id: 'support', href: '/support', label: 'Imperialism Brain', group: 'command', skills: ['si-live-support-triage'] },
  { id: 'brand-brain', href: '/brand-brain', label: 'Brand Brain', group: 'command', skills: ['si-brand-dna-compiler'] },
  { id: 'campaign-manager', href: '/campaign-manager', label: 'Campaign Manager', group: 'command', skills: ['si-multi-account-isolation'] },
  { id: 'dashboard-issues', href: '/dashboard/issues', label: 'Issue Control', group: 'command', skills: ['si-live-support-triage'] },
  { id: 'dashboard-admin', href: '/dashboard/admin', label: 'Admin', group: 'command', skills: ['si-sovereign-gatekeeper'] },
  { id: 'dashboard-users', href: '/dashboard/users', label: 'My Account', group: 'command', skills: ['si-account-security'] },
  { id: 'settings', href: '/settings', label: 'Settings', group: 'command', skills: ['si-byo-storage-ops'] },

  // Creation & Studios
  { id: 'onboarding', href: '/onboarding', label: 'Setup Wizard', group: 'creation', skills: ['si-brand-dna-compiler'] },
  { id: 'content-hub', href: '/content-hub', label: 'Create', group: 'creation', skills: ['si-human-voice-guard'] },
  { id: 'content-library', href: '/content-library', label: 'Library', group: 'creation', skills: ['si-media-asset-curation'] },
  { id: 'design-studio', href: '/design-studio', label: 'Design Studio', group: 'creation', skills: ['si-carousel-design'] },
  { id: 'video-studio', href: '/video-studio', label: 'Video Studio', group: 'creation', skills: ['si-six-mode-video-studio'] },
  { id: 'podcast-studio', href: '/podcast-studio', label: 'AI Podcast Studio', group: 'creation', skills: ['si-podcast-repurpose'] },
  { id: 'prompt-vault', href: '/prompt-vault', label: 'Prompt Vault', group: 'creation', skills: ['si-human-voice-guard'] },
  { id: 'brand', href: '/brand', label: 'Brand', group: 'creation', skills: ['si-brand-dna-compiler'] },

  // Distribution & Automation
  { id: 'calendar', href: '/calendar', label: 'Calendar', group: 'distribution', skills: ['si-scheduling-guard'] },
  { id: 'scheduler', href: '/scheduler', label: 'Scheduler', group: 'distribution', skills: ['si-scheduling-guard'] },
  { id: 'automations', href: '/automations', label: 'Automations', group: 'distribution', skills: ['si-automation-playbooks'] },
  { id: 'rules', href: '/rules', label: 'Auto-Rules', group: 'distribution', skills: ['si-automation-playbooks'] },
  { id: 'sheet-automation', href: '/sheet-automation', label: 'Sheet Automation', group: 'distribution', skills: ['si-feed-ingestion'] },
  { id: 'account-hub', href: '/account-hub', label: 'Accounts', group: 'distribution', skills: ['si-multi-account-isolation'] },
  { id: 'account-creator', href: '/account-creator', label: 'Acct Creator', group: 'distribution', skills: ['si-multi-account-isolation'] },
  { id: 'integrations', href: '/integrations', label: 'Integrations', group: 'distribution', skills: ['si-oauth-health'] },
  { id: 'dns', href: '/dns', label: 'DNS', group: 'distribution', skills: ['si-dns-guard'] },

  // Growth & Discovery
  { id: 'browse-posts', href: '/browse-posts', label: 'Browse Posts', group: 'growth', skills: ['si-outlier-discovery'] },
  { id: 'engagement', href: '/engagement', label: 'Engagement', group: 'growth', skills: ['si-human-voice-guard'] },
  { id: 'history', href: '/history', label: 'AI Replies', group: 'growth', skills: ['si-human-voice-guard'] },
  { id: 'keywords', href: '/keywords', label: 'Keywords', group: 'growth', skills: ['si-seo-war-room'] },
  { id: 'seo-tools', href: '/seo-tools', label: 'SEO Tools', group: 'growth', skills: ['si-seo-war-room'] },
  { id: 'reddit-ai', href: '/reddit-ai', label: 'Growth Lab', group: 'growth', skills: ['si-community-growth'] },
  { id: 'quora-traffic', href: '/quora-traffic', label: 'Quora Ops', group: 'growth', skills: ['si-community-growth'] },
]);

const MODULE_MAP = new Map(SIDEBAR_MODULES.map((m) => [m.id, m]));
const MODULE_ALIASES = Object.freeze({
  rss: 'sheet-automation',
  'verified-nodes': 'campaign-manager',
  brain: 'support',
  'live-support': 'support',
  oauth: 'account-hub',
  'oauth-intelligence': 'account-hub',
});

class ModuleAdapters {
  constructor(options = {}) {
    this.bus = options.bus || defaultQuantumBus;
    this.contextGraph = options.contextGraph || null;
  }

  resolveModule(moduleId) {
    const raw = String(moduleId || 'support').trim().toLowerCase();
    const normalized = MODULE_ALIASES[raw] || raw;
    return MODULE_MAP.get(normalized) || null;
  }

  listModules() {
    return SIDEBAR_MODULES.map((m) => ({ ...m }));
  }

  getModuleContext(moduleId, scope) {
    const valid = assertTenantCampaignScope(scope);
    const mod = this.resolveModule(moduleId);
    if (!mod) {
      return {
        found: false,
        moduleId: String(moduleId || ''),
        scope: { organizationId: valid.organizationId, projectId: valid.projectId, campaignId: valid.campaignId },
      };
    }

    let recentEvents = [];
    if (this.contextGraph) {
      const episodic = this.contextGraph.getTier(valid, 'episodic');
      recentEvents = episodic.filter((e) => e.meta?.moduleId === mod.id || e.tags?.includes(mod.id)).slice(-10);
    }

    return {
      found: true,
      ...mod,
      scope: {
        organizationId: valid.organizationId,
        projectId: valid.projectId,
        campaignId: valid.campaignId,
      },
      recentEvents,
      // COD75_COMMANDO: every sidebar module adapter exposes its Commando capability binding.
      commando: (() => {
        try {
          const bridge = require('../commando/sidebarModuleBridge');
          if (!bridge.isKnownModule(mod.id)) return null;
          const c = bridge.getModuleContext(mod.id, valid);
          return { moduleId: c.moduleId, group: c.group, capability: c.capability, enabled: c.enabled, commandCenter: c.commandCenter };
        } catch (_) {
          return null;
        }
      })(),
    };
  }

  emitModuleOutcome(moduleId, scope, outcome = {}) {
    const valid = assertTenantCampaignScope(scope);
    const mod = this.resolveModule(moduleId);
    const resolvedId = mod ? mod.id : String(moduleId || 'support');
    const eventType = String(outcome.eventType || `module.${resolvedId}.outcome`);
    return this.bus.publish(valid, eventType, redactSecrets({
      moduleId: resolvedId,
      moduleLabel: mod?.label || resolvedId,
      ...outcome,
    }));
  }
}

const defaultModuleAdapters = new ModuleAdapters();

module.exports = {
  SIDEBAR_MODULES,
  MODULE_ALIASES,
  ModuleAdapters,
  defaultModuleAdapters,
};
