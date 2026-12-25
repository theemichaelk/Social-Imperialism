import { Platform, Linking } from 'react-native';
import { storage } from '@/lib/storage';
import {
  CAMPAIGN_KEY,
  PROJECT_KEY,
  TOKEN_KEY,
  asTextPayload,
  isRetryableStatus,
  isStaleProjectError,
  pickActiveProjectId,
  sanitizeProjectId,
} from '@/lib/session';

export type BrandProject = {
  id: string;
  name?: string;
  brandName?: string;
  domain?: string;
  description?: string;
  isActive?: boolean;
  organizationId?: string;
};

export type MeResponse = {
  user?: { id: string; email?: string; name?: string; isAdmin?: boolean };
  project?: { id: string; name?: string };
  projects?: BrandProject[];
  allProjects?: BrandProject[];
  organization?: { id: string; name?: string; plan?: string };
  hasActiveSubscription?: boolean;
  needsPasswordSetup?: string | boolean;
  subscribeUrl?: string;
  setupUrl?: string;
  billing?: {
    plan?: string;
    planName?: string;
    status?: string;
    priceLabel?: string;
    billingEmail?: string;
    limits?: Record<string, unknown>;
  };
};

export type ApiError = Error & {
  code?: string;
  status?: number;
  subscribeUrl?: string;
  setupUrl?: string;
  planLimit?: boolean;
  retryable?: boolean;
};

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  unauthorizedHandler = handler;
}

function getApiBase(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return process.env.EXPO_PUBLIC_API_URL || 'http://127.0.0.1:4000';
    }
    return window.location.origin;
  }
  return process.env.EXPO_PUBLIC_API_URL || 'https://api.socialimperialism.com';
}

function asError(message: string, extra: Partial<ApiError> = {}): ApiError {
  const err = new Error(message) as ApiError;
  Object.assign(err, extra);
  return err;
}

function safeString(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v;
  if (v == null) return fallback;
  try {
    return String(v);
  } catch {
    return fallback;
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getToken() {
  return storage.getItem(TOKEN_KEY);
}

export async function getProjectId() {
  const id = sanitizeProjectId(await storage.getItem(PROJECT_KEY))
    || sanitizeProjectId(await storage.getItem(CAMPAIGN_KEY));
  return id;
}

async function persistProjectId(id: string | null) {
  if (id) {
    await storage.setItem(PROJECT_KEY, id);
    await storage.setItem(CAMPAIGN_KEY, id);
  } else {
    await storage.removeItem(PROJECT_KEY);
    await storage.removeItem(CAMPAIGN_KEY);
  }
}

export async function setSession(data: { token: string; project?: { id: string } }) {
  if (!data?.token || typeof data.token !== 'string') {
    throw asError('Invalid login response — missing token.');
  }
  await storage.setItem(TOKEN_KEY, data.token);
  const projectId = sanitizeProjectId(data.project?.id);
  if (projectId) await persistProjectId(projectId);
}

export async function clearSession() {
  await storage.removeItem(TOKEN_KEY);
  await persistProjectId(null);
}

export async function setProjectId(id: string | null) {
  await persistProjectId(sanitizeProjectId(id));
}

export async function apiFetch(
  path: string,
  options: RequestInit = {},
  retryState: { allowSessionRetry?: boolean; attempt?: number } = {},
): Promise<Record<string, unknown>> {
  const { allowSessionRetry = true, attempt = 0 } = retryState;
  const token = await getToken();
  const projectId = await getProjectId();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (projectId) headers['x-project-id'] = projectId;

  let res: Response;
  try {
    res = await fetch(`${getApiBase()}${path}`, { ...options, headers });
  } catch (e) {
    throw asError(
      `Network error — check Wi-Fi and API reachability. (${safeString((e as Error)?.message, 'fetch failed')})`,
    );
  }

  let json: Record<string, unknown> = {};
  try {
    const text = await res.text();
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const msg = safeString(json.error || json.message, res.statusText || 'Request failed');
    const planLimit =
      json.planLimit === true
      || safeString(json.code) === 'PLAN_BRAND_LIMIT'
      || /free plan|plan limit|1 brand|upgrade to create|brand limit/i.test(msg);

    if (res.status === 401 && token && !path.includes('/api/auth/login')) {
      await clearSession();
      unauthorizedHandler?.();
      throw asError(msg || 'Session expired. Please sign in again.', {
        status: 401,
        code: safeString(json.code) || 'UNAUTHORIZED',
      });
    }

    if (allowSessionRetry && isStaleProjectError(msg)) {
      await persistProjectId(null);
      await repairSession().catch(() => undefined);
      return apiFetch(path, options, { allowSessionRetry: false, attempt });
    }

    if (attempt < 2 && isRetryableStatus(res.status, json)) {
      await sleep(400 * (attempt + 1));
      return apiFetch(path, options, { allowSessionRetry, attempt: attempt + 1 });
    }

    throw asError(msg, {
      status: res.status,
      code: safeString(json.code) || undefined,
      subscribeUrl: safeString(json.subscribeUrl) || undefined,
      setupUrl: safeString(json.setupUrl) || undefined,
      planLimit,
      retryable: json.retryable === true,
    });
  }

  return json;
}

/** Normalize projects list from /api/auth/me — never throw on shape drift. */
export function normalizeProjects(me: MeResponse | null | undefined): BrandProject[] {
  if (!me || typeof me !== 'object') return [];
  const raw = Array.isArray(me.projects)
    ? me.projects
    : Array.isArray(me.allProjects)
      ? me.allProjects
      : [];
  return raw
    .filter((p): p is BrandProject => !!p && typeof p === 'object' && typeof p.id === 'string')
    .map((p) => ({
      id: p.id,
      name: safeString(p.name || p.brandName, 'Untitled brand'),
      brandName: safeString(p.brandName || p.name, 'Untitled brand'),
      domain: safeString(p.domain),
      description: safeString(p.description),
      isActive: !!p.isActive,
      organizationId: p.organizationId,
    }));
}

export async function fetchMe(): Promise<MeResponse> {
  const me = (await apiFetch('/api/auth/me')) as MeResponse;
  return me && typeof me === 'object' ? me : {};
}

export async function repairSession(): Promise<MeResponse | null> {
  const token = await getToken();
  if (!token) return null;
  const me = await fetchMe();
  const projects = normalizeProjects(me);
  const stored = await getProjectId();
  const active = pickActiveProjectId({
    storedId: stored,
    meProjectId: me.project?.id,
    projects,
  });
  await persistProjectId(active);
  return me;
}

export async function listProjects(): Promise<BrandProject[]> {
  try {
    const res = await apiFetch('/api/orgs/projects');
    const list = Array.isArray(res.projects) ? res.projects : [];
    return list
      .filter((p): p is BrandProject => !!p && typeof p === 'object' && typeof (p as BrandProject).id === 'string')
      .map((p) => {
        const proj = p as BrandProject;
        return {
          id: proj.id,
          name: safeString(proj.name || proj.brandName, 'Untitled brand'),
          brandName: safeString(proj.brandName || proj.name, 'Untitled brand'),
          domain: safeString(proj.domain),
          description: safeString(proj.description),
          isActive: !!proj.isActive,
        };
      });
  } catch {
    const me = await fetchMe();
    return normalizeProjects(me);
  }
}

export async function createProject(input: {
  name: string;
  brandName?: string;
  domain?: string;
  description?: string;
}): Promise<BrandProject> {
  const res = await apiFetch('/api/orgs/projects', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const project = res.project as BrandProject | undefined;
  if (!project?.id) throw asError('Could not create brand — empty response.');
  return {
    id: project.id,
    name: safeString(project.name || project.brandName, input.name),
    brandName: safeString(project.brandName || project.name, input.name),
    domain: safeString(project.domain || input.domain),
    description: safeString(project.description || input.description),
    isActive: !!project.isActive,
  };
}

export async function activateProject(id: string): Promise<void> {
  const projectId = sanitizeProjectId(id);
  if (!projectId) throw asError('Invalid campaign id.');
  await apiFetch(`/api/orgs/projects/${encodeURIComponent(projectId)}/activate`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  await persistProjectId(projectId);
}

export async function updateProject(
  id: string,
  patch: Partial<Pick<BrandProject, 'name' | 'brandName' | 'domain' | 'description'>>,
): Promise<BrandProject> {
  const projectId = sanitizeProjectId(id);
  if (!projectId) throw asError('Invalid campaign id.');
  const res = await apiFetch(`/api/orgs/projects/${encodeURIComponent(projectId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  const project = (res.project || res) as BrandProject;
  return {
    id: project.id || projectId,
    name: safeString(project.name || project.brandName, 'Untitled brand'),
    brandName: safeString(project.brandName || project.name, 'Untitled brand'),
    domain: safeString(project.domain),
    description: safeString(project.description),
    isActive: !!project.isActive,
  };
}

export async function invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T> {
  if (!channel || typeof channel !== 'string') {
    throw asError('Invalid invoke channel.');
  }
  const res = await apiFetch(`/api/invoke/${encodeURIComponent(channel)}`, {
    method: 'POST',
    body: JSON.stringify({ args }),
  });

  const data = ('data' in res ? res.data : res) as T;
  const checkoutUrl =
    (data as { checkoutUrl?: string } | null | undefined)?.checkoutUrl
    || (res.checkoutUrl as string | undefined);
  const oauthUrl = (res.pendingOAuthUrl as string | undefined)
    || (data as { pendingOAuthUrl?: string } | null | undefined)?.pendingOAuthUrl;

  const openCheckout = checkoutUrl && Platform.OS !== 'ios' ? checkoutUrl : undefined;
  const openUrl = openCheckout || oauthUrl;
  if (openUrl && typeof openUrl === 'string') {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(openUrl, '_blank');
    } else {
      await Linking.openURL(openUrl).catch(() => undefined);
    }
  }

  return data;
}

export async function invokeText(channel: string, ...args: unknown[]): Promise<string> {
  const data = await invoke<unknown>(channel, ...args);
  return asTextPayload(data).trim();
}

export const auth = {
  login: async (email: string, password: string) => {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (typeof res.token !== 'string') {
      throw asError('Login failed — server did not return a token.');
    }
    return res as { token: string; project?: { id: string }; user?: MeResponse['user'] };
  },
  logout: () => apiFetch('/api/auth/logout', { method: 'POST' }),
  deleteAccount: () => apiFetch('/api/auth/account', { method: 'DELETE' }),
  me: fetchMe,
};

export const IOS_SUBSCRIPTION_NOTICE = 'Subscriptions are managed outside the app.';

export function webUrl(path = '/'): string {
  const base = (process.env.EXPO_PUBLIC_WEB_URL || 'https://www.socialimperialism.com').replace(/\/$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export { asTextPayload };
