import { reportClientThreat } from '@/lib/sovereignThreatCapture';

export function getApiBase(): string {
  // Browser: same-origin /api proxy (Next.js rewrites → production API, no CORS issues).
  if (typeof window !== 'undefined') return '';
  return process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
}

export const SESSION_EXPIRED_MESSAGE = 'Your session expired or is no longer valid. Please sign in again.';
export const AUTH_ERROR_CODES = new Set(['AUTH_REQUIRED', 'TOKEN_EXPIRED', 'INVALID_TOKEN', 'SESSION_EXPIRED']);

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem('si_token');
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return null;
  return trimmed;
}

export function normalizeAuthMessage(status?: number, rawMessage?: string): string {
  const msg = String(rawMessage || '').trim();
  if (status === 401 || /^invalid token$/i.test(msg) || /^unauthorized$/i.test(msg)) {
    if (!msg || /^invalid token$/i.test(msg) || /^unauthorized$/i.test(msg)) {
      return SESSION_EXPIRED_MESSAGE;
    }
    return msg;
  }
  return msg || SESSION_EXPIRED_MESSAGE;
}

export function isAuthError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; code?: string; authExpired?: boolean; message?: string };
  if (e.authExpired === true || e.status === 401) return true;
  if (e.code && AUTH_ERROR_CODES.has(e.code)) return true;
  const msg = String(e.message || '');
  return /invalid token|session expired|no longer valid|please sign in|^unauthorized$/i.test(msg);
}

export function buildLoginRedirectUrl(reason?: string): string {
  const params = new URLSearchParams();
  if (reason) params.set('reason', reason);
  if (typeof window !== 'undefined') {
    const raw = (window.location.pathname || '/dashboard') + (window.location.search || '');
    if (raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/login')) {
      params.set('returnTo', raw);
    }
  }
  const qs = params.toString();
  return qs ? '/login?' + qs : '/login';
}

function decodeJwtExpMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof json.exp === 'number' ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function getProjectId(): string | null {
  if (typeof window === 'undefined') return null;
  const id = localStorage.getItem('si_project_id');
  if (id?.startsWith('camp_')) return null;
  return id;
}

export function setProjectId(id: string | null) {
  if (typeof window === 'undefined') return;
  if (id) localStorage.setItem('si_project_id', id);
  else localStorage.removeItem('si_project_id');
  meCache = null;
}

export function setSession(data: { token: string; project?: { id: string } }) {
  localStorage.setItem('si_token', data.token);
  if (data.project?.id) setProjectId(data.project.id);
  meCache = null;
  meInFlight = null;
}

export function clearSession() {
  localStorage.removeItem('si_token');
  setProjectId(null);
  bootstrapPromise = null;
  meCache = null;
  meInFlight = null;
}

export async function logout() {
  const token = getToken();
  if (token) {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      /* still clear local session */
    }
  }
  clearSession();
  if (typeof window !== 'undefined') {
    window.location.replace('/login');
  }
}

export type ApiError = Error & {
  status?: number;
  retryable?: boolean;
  code?: string;
  subscribeUrl?: string;
  setupUrl?: string;
};

export type MeResponse = {
  user?: { id: string; email?: string; name?: string; isAdmin?: boolean };
  project?: { id: string; name?: string };
  projects?: Array<{ id: string; name?: string; isActive?: boolean }>;
  hasActiveSubscription?: boolean;
  needsPasswordSetup?: boolean;
  subscribeUrl?: string;
  setupUrl?: string;
  billing?: {
    plan?: string;
    planName?: string;
    status?: string;
    priceLabel?: string;
    billingEmail?: string;
    nextBillingDate?: string;
    limits?: { accounts?: number; aiGenerations?: number; crisisMonitoring?: boolean };
  };
};

let bootstrapPromise: Promise<void> | null = null;
let refreshInFlight: Promise<void> | null = null;
let meCache: { data: MeResponse; at: number } | null = null;
let meInFlight: Promise<MeResponse> | null = null;
const ME_CACHE_TTL_MS = 120000;
const REFRESH_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Proactively rotate an active JWT when it is within 24 hours of expiry. */
export async function maybeRefreshSession(): Promise<void> {
  const token = getToken();
  if (!token) return;
  const expMs = decodeJwtExpMs(token);
  if (!expMs || expMs - Date.now() > REFRESH_WINDOW_MS) return;
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(getApiBase() + '/api/auth/refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token,
        },
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({})) as { token?: string };
      if (data?.token && typeof data.token === 'string') {
        localStorage.setItem('si_token', data.token.trim());
      }
    } catch {
      /* best-effort proactive refresh */
    } finally {
      refreshInFlight = null;
    }
  })();
  await refreshInFlight;
}

/** Await any in-flight session bootstrap without triggering a new one. */
export async function waitForSessionBootstrap(): Promise<void> {
  if (bootstrapPromise) await bootstrapPromise;
}

/** Sync si_project_id from server (fixes stale local dev IDs in production). */
export async function repairSession(): Promise<void> {
  const token = getToken();
  if (!token) return;
  if (typeof window !== 'undefined') {
    const raw = localStorage.getItem('si_project_id');
    if (raw?.startsWith('camp_')) localStorage.removeItem('si_project_id');
  }
  try {
    const me = await auth.me() as MeResponse;
    const active =
      me.project?.id
      || me.projects?.find((p) => p.isActive)?.id
      || me.projects?.[0]?.id;
    if (active) setProjectId(active);
    else setProjectId(null);
    void maybeRefreshSession();
  } catch (err) {
    const status = (err as ApiError)?.status;
    bootstrapPromise = null;
    // Only log the user out when the API explicitly rejects the session token (401).
    // Never nuke a valid session on a transient 500/502/503 or network hiccup.
    if (status === 401) {
      clearSession();
      if (typeof window !== 'undefined') window.location.replace(buildLoginRedirectUrl('session_expired'));
    }
  }
}

export async function bootstrapSession(): Promise<void> {
  if (!getToken()) return;
  if (!bootstrapPromise) bootstrapPromise = repairSession();
  await bootstrapPromise;
}

/** Enforce subscription + password setup after session bootstrap (non-admin). */
export async function enforceAccessGate(): Promise<void> {
  const token = getToken();
  if (!token || typeof window === 'undefined') return;
  const me = await auth.me() as MeResponse;
  if (me.user?.isAdmin) return;
  if (me.needsPasswordSetup && me.setupUrl) {
    window.location.replace(me.setupUrl);
    return;
  }
  if (me.hasActiveSubscription === false) {
    window.location.replace(me.subscribeUrl || '/subscribe');
  }
}

function isStaleProjectError(msg: string) {
  return /project not found|no project/i.test(msg);
}

function isRetryableResponse(status: number, json: Record<string, unknown>, statusText = '') {
  if (status === 503 || status === 502 || status === 504 || status === 429 || json.retryable === true) return true;
  // Next.js dev proxy returns empty-body 500 ("Internal Server Error") if the API briefly restarts.
  if (status === 500 && !json.error && /Internal Server Error/i.test(statusText)) return true;
  return /timeout|ECONNRESET|ECONNREFUSED|503|502|429/i.test(String(json.error || ''));
}

const SOVEREIGN_CODES = new Set([
  'SOVEREIGN_CONTAINED',
  'SOVEREIGN_THREAT_CAPTURED',
  'SOVEREIGN_LIVE_FROZEN',
  'SOVEREIGN_CHANNEL_BLOCKED',
]);

export function isSovereignError(code?: string) {
  return !!code && SOVEREIGN_CODES.has(code);
}

function reportSovereignClientAnomaly(_path: string, code: string, _msg: string) {
  // Do not re-capture SOVEREIGN_* client errors — that creates a feedback loop and spurious pending actions.
  if (SOVEREIGN_CODES.has(code)) return;
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function apiFetch(path: string, options: RequestInit = {}, retryState: { allowSessionRetry?: boolean; attempt?: number } = {}) {
  const { allowSessionRetry = true, attempt = 0 } = retryState;
  const token = getToken();
  const projectId = getProjectId();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (projectId) headers['x-project-id'] = projectId;

  const res = await fetch(`${getApiBase()}${path}`, { ...options, headers });
  const json = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok) {
    const msg = (json.error as string) || res.statusText;
    if (allowSessionRetry && typeof window !== 'undefined' && isStaleProjectError(msg)) {
      setProjectId(null);
      await repairSession();
      return apiFetch(path, options, { allowSessionRetry: false, attempt });
    }
    if (attempt < 2 && isRetryableResponse(res.status, json, res.statusText)) {
      await sleep(500 * (attempt + 1));
      return apiFetch(path, options, { allowSessionRetry, attempt: attempt + 1 });
    }
    const isLoginAuthPath = path.startsWith('/api/auth/login') || path.startsWith('/api/auth/setup-password');
    const normalizedMsg = (res.status === 401 && !isLoginAuthPath)
      ? normalizeAuthMessage(401, msg)
      : msg;
    if (res.status === 401 && !isLoginAuthPath && token) {
      clearSession();
    }
    const err = new Error(normalizedMsg) as ApiError;
    err.status = res.status;
    err.retryable = !!json.retryable;
    err.code = (json.code as string | undefined) || (res.status === 401 && !isLoginAuthPath ? 'AUTH_REQUIRED' : undefined);
    if (typeof json.subscribeUrl === 'string') err.subscribeUrl = json.subscribeUrl;
    if (typeof json.setupUrl === 'string') err.setupUrl = json.setupUrl;
    if (isSovereignError(err.code)) {
      reportSovereignClientAnomaly(path, err.code!, msg);
    }
    if (typeof window !== 'undefined' && err.code === 'SUBSCRIPTION_REQUIRED' && err.subscribeUrl) {
      window.location.replace(err.subscribeUrl);
    }
    if (typeof window !== 'undefined' && err.code === 'PASSWORD_SETUP_REQUIRED' && err.setupUrl) {
      window.location.replace(err.setupUrl);
    }
    throw err;
  }
  return json;
}

/** Drop-in replacement for Electron ipcRenderer.invoke */
export async function invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T> {
  if (bootstrapPromise) await bootstrapPromise;
  const res = await apiFetch(`/api/invoke/${channel}`, {
    method: 'POST',
    body: JSON.stringify({ args }),
  });
  const oauthUrl = res.pendingOAuthUrl as string | undefined;
  if (oauthUrl && typeof window !== 'undefined') {
    window.open(oauthUrl, 'si_oauth', 'noopener,noreferrer,width=520,height=720');
  }
  const checkoutUrl = (res.data as { checkoutUrl?: string } | undefined)?.checkoutUrl;
  if (checkoutUrl && typeof window !== 'undefined') {
    window.location.href = checkoutUrl;
  }
  return res.data as T;
}

type SessionResponse = { token: string; project?: { id: string; name?: string } };

export const auth = {
  login: (email: string, password: string) =>
    apiFetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }) as Promise<SessionResponse>,
  setupPassword: (email: string, password: string) =>
    apiFetch('/api/auth/setup-password', { method: 'POST', body: JSON.stringify({ email, password }) }) as Promise<SessionResponse>,
  forgotPassword: (email: string) =>
    apiFetch('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }) as Promise<{ success: boolean; message: string }>,
  resetPassword: (token: string, password: string) =>
    apiFetch('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) }) as Promise<{ success: boolean; message: string; email?: string }>,
  refresh: () =>
    apiFetch('/api/auth/refresh', { method: 'POST' }) as Promise<{ token: string }>,
  logout: () => {
    meCache = null;
    meInFlight = null;
    return apiFetch('/api/auth/logout', { method: 'POST' });
  },
  deleteAccount: () => apiFetch('/api/auth/account', { method: 'DELETE' }) as Promise<{ ok: boolean; deleted: boolean }>,
  me: (force = false): Promise<MeResponse> => {
    if (!force && meCache && Date.now() - meCache.at < ME_CACHE_TTL_MS) {
      return Promise.resolve(meCache.data);
    }
    if (!force && meInFlight) return meInFlight;
    const p = (apiFetch('/api/auth/me') as Promise<MeResponse>)
      .then((data) => {
        meCache = { data, at: Date.now() };
        return data;
      })
      .finally(() => {
        if (meInFlight === p) meInFlight = null;
      });
    meInFlight = p;
    return p;
  },
};

export type BillingPlanCatalogItem = {
  id: string;
  name: string;
  tagline?: string;
  price: number | null;
  priceLabel: string;
  accounts: number;
  aiGenerations: number;
  crisisMonitoring: boolean;
  popular?: boolean;
  features: string[];
};

export type BillingMeResponse = {
  isAdmin: boolean;
  organization: { id: string; name: string; plan: string } | null;
  billing: {
    plan: string;
    planName: string;
    tagline?: string;
    price: number | null;
    priceLabel: string;
    status: string;
    paymentProvider: string;
    billingEmail: string;
    startedAt: string | null;
    nextBillingDate: string | null;
    updatedAt: string | null;
    hasStripePortal: boolean;
    limits: { accounts: number; aiGenerations: number; crisisMonitoring: boolean };
    features: string[];
    history: Array<{
      id: string;
      date: string;
      action: string;
      plan?: string;
      planName?: string;
      priceLabel?: string;
      provider?: string;
      note?: string;
      actor?: string;
    }>;
  };
  usage: {
    socialAccounts: number;
    campaigns: number;
    scheduledPosts: number;
    workspaces: number;
  };
  plans: BillingPlanCatalogItem[];
  providers: { stripe: boolean; paypal: boolean; mode: string };
};

export const billingApi = {
  getPlans: () =>
    fetch(`${getApiBase()}/api/billing/plans`).then((r) => r.json()) as Promise<{
      plans: BillingPlanCatalogItem[];
      providers: { stripe: boolean; paypal: boolean; defaultProvider: string; mode: string; ready: boolean };
    }>,
  getMe: () => apiFetch('/api/billing/me') as Promise<BillingMeResponse>,
  openPortal: () =>
    apiFetch('/api/billing/portal', { method: 'POST' }) as Promise<{ success: boolean; portalUrl: string }>,
};