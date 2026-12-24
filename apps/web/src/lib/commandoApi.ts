/** Typed frontend client for /api/commando/* (Engagement Commando — First-Comment Radar). */
import { apiFetch } from '@/lib/api';

/** apiFetch is untyped; narrow its JSON result to the declared Commando response shape. */
async function commandoFetch<T>(path: string, options?: RequestInit): Promise<T> {
  return (await apiFetch(path, options)) as T;
}

export type CommandoMode = 'draft_first' | 'auto_approved';

export interface CommandoScopeQuery {
  campaignId?: string;
  projectId?: string;
}

export interface CommandoPlatform {
  id: string;
  label: string;
  primaryTier: number;
  fallbackTier: number | null;
  tiers: number[];
  draftOnly: boolean;
  tone: string;
  readiness: string;
  keyConfigured: boolean;
  hourlyUtilization: number;
}

export interface CommandoWatchlist {
  id: string;
  name: string;
  niches: string[];
  keywords: string[];
  hashtags: string[];
  brandsToWatch: string[];
  targetAccounts: string[];
  platforms: string[];
  replyStyle: 'standard' | 'puzzle_tease' | 'authority_insight';
  schedule: string;
  maxCommentsPerRun: number;
  mode: CommandoMode;
  enabled: boolean;
  lastRunAt: string | null;
}

export interface CommandoDraft {
  id: string;
  platform: string;
  postId: string | null;
  targetUrl: string | null;
  comment: string;
  status: 'pending' | 'approved' | 'rejected';
  replyStyle: string;
  createdAt: string;
}

export interface CommandoApiError extends Error {
  status?: number;
  code?: string;
  requiresApproval?: boolean;
  secureInputRequired?: boolean;
}

export const COMMANDO_PLATFORMS = [
  'facebook_business_page', 'facebook_pages', 'facebook_personal', 'instagram', 'twitter', 'youtube', 'tiktok',
  'pinterest', 'snapchat', 'threads', 'twitch', 'bluesky', 'linkedin', 'linkedin_company', 'quora', 'google_business',
  'reddit', 'discord', 'tumblr', 'flickr', 'medium', 'whatsapp', 'telegram',
] as const;

function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

const enc = (s: string) => encodeURIComponent(s);

export const commandoApi = {
  platforms: (q: CommandoScopeQuery = {}) => commandoFetch<{ ok: boolean; platforms: CommandoPlatform[] }>(`/api/commando/platforms${qs({ ...q })}`),
  listWatchlists: (q: CommandoScopeQuery = {}) => commandoFetch<{ ok: boolean; watchlists: CommandoWatchlist[]; settings: Record<string, unknown> }>(`/api/commando/watchlists${qs({ ...q })}`),
  createWatchlist: (body: Partial<CommandoWatchlist> & { confirmCritical?: boolean; campaignId?: string }) =>
    commandoFetch<{ ok: boolean; watchlist: CommandoWatchlist }>('/api/commando/watchlists', { method: 'POST', body: JSON.stringify(body) }),
  updateWatchlist: (id: string, body: Partial<CommandoWatchlist> & { confirmCritical?: boolean }) =>
    commandoFetch<{ ok: boolean; watchlist: CommandoWatchlist }>(`/api/commando/watchlists/${enc(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteWatchlist: (id: string) => commandoFetch<{ ok: boolean }>(`/api/commando/watchlists/${enc(id)}`, { method: 'DELETE' }),
  runSweep: (id: string, body: { dryRun?: boolean; mode?: CommandoMode; confirmCritical?: boolean; candidates?: unknown[] } = {}) =>
    commandoFetch<Record<string, unknown>>(`/api/commando/watchlists/${enc(id)}/run`, { method: 'POST', body: JSON.stringify(body) }),
  queue: (status = 'pending') => commandoFetch<{ ok: boolean; total: number; drafts: CommandoDraft[] }>(`/api/commando/queue${qs({ status })}`),
  approveDraft: (draftId: string, body: { comment?: string } = {}) =>
    commandoFetch<Record<string, unknown>>(`/api/commando/queue/${enc(draftId)}/approve`, { method: 'POST', body: JSON.stringify(body) }),
  rejectDraft: (draftId: string) => commandoFetch<Record<string, unknown>>(`/api/commando/queue/${enc(draftId)}/reject`, { method: 'POST', body: '{}' }),
  ledger: (q: { limit?: number; offset?: number } = {}) => commandoFetch<{ ok: boolean; total: number; entries: Record<string, unknown>[]; stats: Record<string, number> }>(`/api/commando/ledger${qs(q)}`),
  diagnostics: () => commandoFetch<Record<string, unknown>>('/api/commando/diagnostics'),
  seedRoutines: () => commandoFetch<Record<string, unknown>>('/api/commando/routines/seed', { method: 'POST', body: '{}' }),
  analytics: (q: { range?: '7d' | '30d' | '90d'; platform?: string } = {}) => commandoFetch<{ ok: boolean; metrics: Record<string, number | null>; rateBudget: unknown[] }>(`/api/commando/analytics${qs(q)}`),
  rateBudget: () => commandoFetch<{ ok: boolean; platforms: Array<{ platform: string; hourly: { used: number; cap: number; utilization: number }; backoff: unknown }> }>('/api/commando/rate-budget'),
  publishWatch: () => commandoFetch<{ ok: boolean; entries: Array<Record<string, unknown>>; windowMinutes: number }>('/api/commando/publish-watch'),
  updatePublishWatch: (postId: string, body: { action: 'pause' | 'resume' | 'extend' | 'stop'; minutes?: number }) =>
    commandoFetch<Record<string, unknown>>(`/api/commando/publish-watch/${enc(postId)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  moduleContext: (moduleId: string) => commandoFetch<CommandoModuleContext>(`/api/commando/modules/${enc(moduleId)}`),
  onboardingStart: (body: { source?: string } = {}) => commandoFetch<{ ok: boolean; session: OnboardingSession }>('/api/commando/onboarding/start', { method: 'POST', body: JSON.stringify(body) }),
  onboardingStatus: (sessionId: string) => commandoFetch<{ ok: boolean; session: OnboardingSession }>(`/api/commando/onboarding/${enc(sessionId)}`),
  onboardingIntake: (sessionId: string, fields: Record<string, unknown>) =>
    commandoFetch<{ ok: boolean; status: string; session?: OnboardingSession; secureInputRequired?: boolean }>(`/api/commando/onboarding/${enc(sessionId)}/intake`, { method: 'POST', body: JSON.stringify(fields) }),
  /** Secure-input modal only. Values are never placed in chat state. */
  onboardingSecrets: (sessionId: string, body: { platform: string; credentials: Record<string, string>; approved?: boolean }) =>
    commandoFetch<{ ok: boolean; stored: Record<string, unknown> }>(`/api/commando/onboarding/${enc(sessionId)}/secrets`, { method: 'POST', body: JSON.stringify(body) }),
  onboardingProvision: (sessionId: string, body: Record<string, unknown> = {}) =>
    commandoFetch<{ ok: boolean; session: OnboardingSession }>(`/api/commando/onboarding/${enc(sessionId)}/provision`, { method: 'POST', body: JSON.stringify(body) }),
  onboardingCompleteCheckpoint: (sessionId: string, checkpointId: string) =>
    commandoFetch<{ ok: boolean; session: OnboardingSession }>(`/api/commando/onboarding/${enc(sessionId)}/checkpoints/${enc(checkpointId)}/complete`, { method: 'POST', body: JSON.stringify({ confirmed: true }) }),
  onboardingLaunch: (sessionId: string, body: { mode?: CommandoMode; confirmCritical?: boolean } = {}) =>
    commandoFetch<{ ok: boolean; launch: Record<string, unknown>; session: OnboardingSession }>(`/api/commando/onboarding/${enc(sessionId)}/launch`, { method: 'POST', body: JSON.stringify(body) }),
};

export interface CommandoModuleContext {
  ok: boolean;
  moduleId: string;
  group: string;
  label: string;
  capability: string;
  enabled: boolean;
  whiteLabel: string;
  data: Record<string, unknown>;
  commandCenter: string;
}

export interface OnboardingCheckpoint {
  checkpointId: string;
  platform: string;
  step: string;
  status: 'open' | 'completed';
  handoff: { title: string; href: string; note: string };
}

export interface OnboardingSession {
  sessionId: string;
  status: string;
  intake: Record<string, unknown>;
  intakeComplete: boolean;
  platforms: Record<string, { platform: string; state: string; tier?: string; checkpointId?: string | null; remediation?: string }>;
  checkpoints: OnboardingCheckpoint[];
  secretsStored: Array<{ platform: string; encryptedAtRest: boolean }>;
  verification: Record<string, unknown>;
  launch: Record<string, unknown> | null;
}
