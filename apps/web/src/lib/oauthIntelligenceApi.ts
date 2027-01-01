import { apiFetch } from '@/lib/api';

/** Client for /api/oauth/intelligence/* (Social OAuth Intelligence). Responses never contain secrets. */

export type OauthRegistryPlatform = {
  id: string;
  name: string;
  aliases: string[];
  consoleUrl: string;
  appType: string;
  redirectUris: string[];
  requiredScopes: string[];
  optionalScopes: string[];
  envKeys: string[];
  refreshStrategy: string;
  tokenLifetime: string;
  discoveryCapabilities: string[];
  reviewGates: string[];
  smokeTests: string[];
};

export type OauthConsoleBlueprint = OauthRegistryPlatform & {
  desktopRedirectUri: string;
  allRedirectUris: string[];
  steps: string[];
};

export type OauthPreflightPoint = {
  id: string;
  label: string;
  status: 'healthy' | 'warning' | 'degraded';
  details: string;
  issues: Array<Record<string, unknown>>;
};

export type OauthDecisionCard = {
  cardId: string;
  action: string;
  riskTier: string;
  title: string;
  description: string;
  requiresApproval?: boolean;
  requiresExplicitConfirm?: boolean;
};

export type OauthPreflightReport = {
  preflightId: string;
  overallStatus: 'healthy' | 'warning' | 'degraded';
  score: number;
  accountsChecked: number;
  platforms: string[];
  points: OauthPreflightPoint[];
  decisionCards: OauthDecisionCard[];
  ranAt: string;
};

export type OauthVaultEntry = {
  platform: string;
  configured: boolean;
  keyNames?: string[];
  clientIdHint?: string | null;
  encryptedAtRest?: boolean;
  updatedAt?: string | null;
};

export type OauthDiscoveryResult = {
  mode: 'preview' | 'apply';
  discoveredCount: number;
  accountsAdded: number;
  accountsRefreshed: number;
  tokensPreserved: number;
  accountsTotal: number;
  brandGroups: Array<{ id: string; name: string; accountIds: string[]; manuallyEdited?: boolean; autoMatched?: boolean }>;
  brandGroupDiff: {
    added: Array<{ id: string; name: string }>;
    changed: Array<{ id: string; name: string; preservedManual?: boolean }>;
    removed: Array<{ id: string; name: string }>;
    preservedManual: Array<{ id: string; name: string }>;
  };
  linkDiagnostics: Array<{ code: string; message: string; remediation?: string }>;
};

export type OauthSmokeResult = {
  mode: string;
  total: number;
  passed: number;
  failed: number;
  score: number;
  results: Array<{ accountId: string; platform: string; handle: string; ok: boolean }>;
};

export class OauthApprovalRequired extends Error {
  status = 409;
}

const BASE = '/api/oauth/intelligence';

function qs(campaignId?: string) {
  return campaignId ? '?campaignId=' + encodeURIComponent(campaignId) : '';
}

function withCampaign(campaignId?: string, body: Record<string, unknown> = {}) {
  return campaignId ? { ...body, campaignId } : body;
}

async function call<T>(path: string, method: 'GET' | 'POST', body?: Record<string, unknown>): Promise<T> {
  try {
    return (await apiFetch(path, {
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
    })) as T;
  } catch (e) {
    const err = e as Error & { status?: number };
    if (err.status === 409) throw new OauthApprovalRequired(err.message);
    throw e;
  }
}

export function fetchOauthRegistry() {
  return call<{ ok: true; platforms: OauthRegistryPlatform[]; productionRedirectUris: string[]; desktopRedirectUri: string }>(BASE + '/registry', 'GET');
}

export function fetchConsoleBlueprint(platform: string) {
  return call<{ ok: true; blueprint: OauthConsoleBlueprint }>(BASE + '/console-blueprint/' + encodeURIComponent(platform), 'GET');
}

export function runOauthPreflight(campaignId?: string, body: Record<string, unknown> = {}) {
  return call<{ ok: true; report: OauthPreflightReport; vault: OauthVaultEntry[] }>(BASE + '/preflight' + qs(campaignId), 'POST', withCampaign(campaignId, body));
}

export function runOauthDiscovery(campaignId?: string, apply = false) {
  return call<OauthDiscoveryResult>(BASE + '/discover' + qs(campaignId), 'POST', withCampaign(campaignId, { apply }));
}

export function runOauthSmokeTest(campaignId?: string, mode: 'read' | 'draft' | 'publish' = 'read', approvalRunId?: string) {
  return call<OauthSmokeResult>(BASE + '/smoke-test' + qs(campaignId), 'POST', withCampaign(campaignId, { mode, ...(approvalRunId ? { approvalRunId } : {}) }));
}

export function runOauthRefresh(campaignId?: string) {
  return call<{ ok: true; refreshed: number; needsAttention: number; checked: number }>(BASE + '/refresh' + qs(campaignId), 'POST', withCampaign(campaignId));
}

export function fetchOauthVault(campaignId?: string) {
  return call<{ ok: true; vault: OauthVaultEntry[]; scope: { campaignId: string } }>(BASE + '/vault' + qs(campaignId), 'GET');
}
