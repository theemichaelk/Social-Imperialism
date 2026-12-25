
/**
 * THEE_MICHAEL runtime capability manifest loader (web / Imperialism Brain prompt).
 * Bundles brain/thee-michael-capabilities.json, which scripts/sync-thee-michael.js
 * regenerates deterministically on every commit, so the prompt always reflects the
 * live capability set (platforms, CLI, IPC, API, Commando, OAuth, Chief of Staff, sidebar).
 */
import manifest from '../../../../brain/thee-michael-capabilities.json';

export interface TheeMichaelCapabilityManifest {
  schema: string;
  counts: Record<string, number>;
  platforms: { id: string; label: string }[];
  cliCommands: string[];
  ipcHandlers: string[];
  commando?: {
    present: boolean;
    restEndpoints: string[];
    ipcChannels: string[];
    cliCommands: string[];
    quantumBusHooks: string[];
    onboarding?: { endpoints: string[]; humanCheckpoints: string[]; readyRequiresVerification: boolean };
  };
  oauthIntelligence?: { present: boolean; modules: string[]; mount: string | null };
  chiefOfStaff?: { present: boolean; modules: string[]; endpoints: string[] };
  platformFeaturePlaybooks?: { present: boolean; version?: string; count: number; playbooks?: { id: string; title: string; category: string; route: string; badge: string }[]; cliCommand?: string };
  orchestration?: Record<string, string>;
}

export const THEE_MICHAEL_CAPABILITY_MANIFEST = manifest as unknown as TheeMichaelCapabilityManifest;

export function summarizeTheeMichaelCapabilities(m: TheeMichaelCapabilityManifest = THEE_MICHAEL_CAPABILITY_MANIFEST): string {
  if (!m || !m.counts) return '';
  const c = m.counts;
  const lines = [
    'THEE_MICHAEL live capability manifest (auto-synced from the codebase):',
    '- Platforms (' + c.platforms + '): ' + (m.platforms || []).map((p) => p.label).join(', '),
    '- CLI commands: ' + c.cliCommands + '; IPC / universal-invoke handlers: ' + c.ipcHandlers + '; API mounts/endpoints: ' + c.apiMounts + '/' + c.apiEndpoints,
    '- Sidebar modules: ' + c.sidebarModules + ' (EXPECTED_MODULES ' + c.expectedSidebarModules + ')',
  ];
  const cm = m.commando;
  if (cm && cm.present) {
    lines.push('- Engagement Commando: ' + cm.restEndpoints.length + ' REST endpoints, ' + cm.ipcChannels.length + ' IPC channels, ' + cm.cliCommands.length + ' CLI commands; QuantumBus hooks: ' + cm.quantumBusHooks.join(', '));
    lines.push('- Commando REST: ' + cm.restEndpoints.join('; '));
    if (cm.onboarding) lines.push('- Autonomous SaaS onboarding: ' + cm.onboarding.endpoints.length + ' endpoints; human checkpoints: ' + cm.onboarding.humanCheckpoints.join(', ') + '; platform ready only after verification: ' + cm.onboarding.readyRequiresVerification);
  }
  if (m.oauthIntelligence && m.oauthIntelligence.present) lines.push('- Social OAuth Intelligence: ' + m.oauthIntelligence.modules.length + ' modules' + (m.oauthIntelligence.mount ? ' at ' + m.oauthIntelligence.mount : ''));
  if (m.chiefOfStaff && m.chiefOfStaff.present) lines.push('- Chief of Staff: ' + m.chiefOfStaff.modules.length + ' modules, ' + m.chiefOfStaff.endpoints.length + ' endpoints');
  if (m.platformFeaturePlaybooks && m.platformFeaturePlaybooks.present) {
    lines.push('- Platform Feature Playbooks & How-To Guides (' + m.platformFeaturePlaybooks.count + '): ' + (m.platformFeaturePlaybooks.playbooks || []).map((p) => p.title + ' (' + p.route + ')').join('; ') + ' · CLI: ' + (m.platformFeaturePlaybooks.cliCommand || 'si knowledge howto'));
  }
  lines.push('- CLI: ' + (m.cliCommands || []).join(', '));
  if (m.orchestration) lines.push('- Guardrails: ' + Object.values(m.orchestration).join('. '));
  return lines.join('\n');
}

export const THEE_MICHAEL_CAPABILITY_APPEND = '\n\n' + summarizeTheeMichaelCapabilities() + '\n';
