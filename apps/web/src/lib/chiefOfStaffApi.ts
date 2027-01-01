import { apiFetch } from '@/lib/api';

async function cosFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const data = await apiFetch(path, options);
  return data as unknown as T;
}

export type CosCommandMode = 'plan_only' | 'execute' | 'approve' | 'reject' | 'rollback';

export type CosRunStatus =
  | 'planned'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'cancelled'
  | 'rolled_back'
  | 'failed';

export interface CosTaskNode {
  id: string;
  wave: number;
  title: string;
  action: string;
  moduleId: string;
  description: string;
  status: string;
  risk: {
    tier: 'low' | 'medium' | 'high' | 'critical';
    policy: string;
    requiresApproval: boolean;
    requiresExplicitConfirm: boolean;
    reversible: boolean;
    reason: string;
  };
  output?: unknown;
  error?: string | null;
}

export interface CosDecisionCard {
  cardId: string;
  runId?: string;
  nodeId?: string;
  title: string;
  description: string;
  action: string;
  moduleId: string;
  riskTier: 'low' | 'medium' | 'high' | 'critical';
  requiresExplicitConfirm?: boolean;
  reversible?: boolean;
  rationale?: string;
  suggestedHref?: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  createdAt?: string;
}

export interface CosCommandResponse {
  ok: boolean;
  runId: string;
  status: CosRunStatus;
  mode: CosCommandMode;
  prompt: string;
  summary: string;
  nodes: CosTaskNode[];
  decisionCards: CosDecisionCard[];
  pendingDecisionCards: CosDecisionCard[];
  critique?: {
    passed: boolean;
    humanVoiceOk: boolean;
    whiteLabelOk: boolean;
    isolationOk: boolean;
    warnings: Array<{ code: string; severity: string; message: string }>;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface CosRoutine {
  routineId: string;
  name: string;
  description: string;
  schedule: 'manual' | 'hourly' | '6h' | '12h' | 'daily' | 'weekly';
  enabled: boolean;
  builtin: boolean;
  moduleId: string;
  commandPrompt: string;
  lastRunAt: string | null;
  lastStatus: string;
  runCount: number;
}

export interface CosDiagnosticCheck {
  id: string;
  label: string;
  status: 'healthy' | 'warning' | 'degraded';
  total?: number;
  issues: number;
  details: string;
}

export interface CosDiagnosticReport {
  diagnosticId: string;
  overallStatus: 'healthy' | 'warning' | 'degraded';
  healthScore: number;
  checks: CosDiagnosticCheck[];
  decisionCards: CosDecisionCard[];
  diagnosedAt: string;
  oauthPreflight?: {
    overallStatus: 'healthy' | 'warning' | 'degraded';
    score: number;
    points: Array<{ id: string; label: string; status: string; details: string }>;
  } | null;
}

export interface CosKnowledgeHit {
  id: string;
  file: string;
  heading: string;
  sha256: string;
  excerpt: string;
  score: number;
}

export interface CosContextResponse {
  ok: boolean;
  activeRoute: string;
  persona: string;
  brandName: string;
  memory: {
    counts: { working: number; episodic: number; semantic: number; sovereign_wisdom: number };
    tiers: {
      working: Array<{ id: string; title: string; category: string; createdAt: string }>;
      episodic: Array<{ id: string; title: string; category: string; createdAt: string }>;
      semantic: Array<{ id: string; title: string; category: string; content: unknown; createdAt: string }>;
      sovereign_wisdom: Array<{ id: string; title: string; category: string; createdAt: string }>;
    };
  };
  pendingDecisionCards: CosDecisionCard[];
  recentRuns: CosCommandResponse[];
  routines: CosRoutine[];
  playbooks: Array<{ id: string; name: string; events: string[] }>;
  modulesCount: number;
  knowledge: { fileCount: number; chunkCount: number; lastIndexedAt: string | null };
  metrics: {
    approvals: number;
    rejections: number;
    approvalRate: number;
    avgResolutionMs: number;
    promotedRulesCount: number;
    docPatchProposalsCount: number;
  };
  freeze: { frozen: boolean; reason?: string };
}

export async function fetchChiefOfStaffContext(route = '/support', campaignId?: string): Promise<CosContextResponse> {
  const qs = new URLSearchParams({ route });
  if (campaignId) qs.set('campaignId', campaignId);
  return cosFetch<CosContextResponse>('/api/chief-of-staff/context?' + qs.toString(), { method: 'GET' });
}

export async function runChiefOfStaffCommand(body: {
  prompt?: string;
  mode?: CosCommandMode;
  runId?: string;
  reason?: string;
  route?: string;
  moduleId?: string;
  campaignId?: string;
  confirmCritical?: boolean;
}): Promise<CosCommandResponse> {
  return cosFetch<CosCommandResponse>('/api/chief-of-staff/command', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function runLiveSupportDiagnostics(campaignId?: string): Promise<{ ok: boolean; report: CosDiagnosticReport }> {
  return cosFetch<{ ok: boolean; report: CosDiagnosticReport }>('/api/chief-of-staff/live-support/diagnose', {
    method: 'POST',
    body: JSON.stringify(campaignId ? { campaignId } : {}),
  });
}

export async function createChiefOfStaffRoutine(body: {
  name: string;
  schedule: CosRoutine['schedule'];
  commandPrompt: string;
  description?: string;
  moduleId?: string;
}): Promise<{ ok: boolean; routine: CosRoutine }> {
  return cosFetch<{ ok: boolean; routine: CosRoutine }>('/api/chief-of-staff/routines', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function updateChiefOfStaffRoutine(
  routineId: string,
  patch: Partial<Pick<CosRoutine, 'name' | 'description' | 'schedule' | 'enabled' | 'commandPrompt'>>
): Promise<{ ok: boolean; routine: CosRoutine }> {
  return cosFetch<{ ok: boolean; routine: CosRoutine }>('/api/chief-of-staff/routines/' + encodeURIComponent(routineId), {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function deleteChiefOfStaffRoutine(routineId: string): Promise<{ ok: boolean; deleted: boolean }> {
  return cosFetch<{ ok: boolean; deleted: boolean }>('/api/chief-of-staff/routines/' + encodeURIComponent(routineId), {
    method: 'DELETE',
  });
}

export async function runChiefOfStaffRoutineNow(routineId: string): Promise<{ ok: boolean; routine: CosRoutine; result: CosCommandResponse }> {
  return cosFetch<{ ok: boolean; routine: CosRoutine; result: CosCommandResponse }>(
    '/api/chief-of-staff/routines/' + encodeURIComponent(routineId) + '/run',
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}

export async function searchChiefOfStaffKnowledge(query: string, limit = 8): Promise<{
  ok: boolean;
  query: string;
  status: { fileCount: number; chunkCount: number; lastIndexedAt: string | null };
  hits: CosKnowledgeHit[];
}> {
  const qs = new URLSearchParams({ q: query, limit: String(limit) });
  return cosFetch<{
    ok: boolean;
    query: string;
    status: { fileCount: number; chunkCount: number; lastIndexedAt: string | null };
    hits: CosKnowledgeHit[];
  }>('/api/chief-of-staff/knowledge/search?' + qs.toString(), { method: 'GET' });
}
