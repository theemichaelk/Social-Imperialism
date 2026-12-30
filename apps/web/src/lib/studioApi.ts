import {
  clearSession,
  getApiBase,
  getProjectId,
  getToken,
  normalizeAuthMessage,
  repairSession,
  setProjectId,
  waitForSessionBootstrap,
} from '@/lib/api';

export class StudioApiError extends Error {
  status: number;
  code?: string;
  retryable?: boolean;
  authExpired?: boolean;

  constructor(
    message: string,
    status: number,
    opts: { code?: string; retryable?: boolean; authExpired?: boolean } = {},
  ) {
    super(message);
    this.name = 'StudioApiError';
    this.status = status;
    this.code = opts.code;
    this.retryable = opts.retryable;
    this.authExpired = opts.authExpired;
  }
}

function isStaleProjectError(msg: string) {
  return /project not found|no project/i.test(msg);
}

function isSafeToRetry(method: string, status: number, data: Record<string, unknown>) {
  const upper = (method || 'GET').toUpperCase();
  if (data?.code === 'AUTH_UNAVAILABLE' && data?.retryable === true) return true;
  if (upper !== 'GET' && upper !== 'HEAD') return false;
  return status === 502 || status === 503 || status === 504 || status === 429 || data?.retryable === true;
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function studioFetch<T = any>(
  path: string,
  init: RequestInit = {},
  retryState: { allowProjectRetry?: boolean; attempt?: number } = {},
): Promise<T> {
  const { allowProjectRetry = true, attempt = 0 } = retryState;
  await waitForSessionBootstrap();

  const token = getToken();
  if (!token) {
    throw new StudioApiError(
      normalizeAuthMessage(401, 'Unauthorized'),
      401,
      { code: 'AUTH_REQUIRED', authExpired: true },
    );
  }

  const projectId = getProjectId();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  headers.Authorization = `Bearer ${token}`;
  if (projectId) headers['x-project-id'] = projectId;

  let res: Response;
  try {
    res = await fetch(`${getApiBase()}/api/studio${path}`, {
      ...init,
      headers,
    });
  } catch {
    const upper = (init.method || 'GET').toUpperCase();
    if (attempt < 2 && (upper === 'GET' || upper === 'HEAD')) {
      await sleep(500 * (attempt + 1));
      return studioFetch<T>(path, init, { allowProjectRetry, attempt: attempt + 1 });
    }
    throw new StudioApiError(
      'Cannot reach the Studio API. Check your connection and try again.',
      0,
      { retryable: true },
    );
  }

  const data = res.status === 204
    ? ({} as Record<string, unknown>)
    : ((await res.json().catch(() => ({}))) as Record<string, unknown>);

  if (!res.ok) {
    const rawMsg = typeof data?.error === 'string' ? data.error : '';
    const code = typeof data?.code === 'string' ? data.code : undefined;

    if (res.status === 401) {
      clearSession();
      throw new StudioApiError(
        normalizeAuthMessage(401, rawMsg),
        401,
        { code: code || 'AUTH_REQUIRED', authExpired: true },
      );
    }

    if (allowProjectRetry && typeof window !== 'undefined' && isStaleProjectError(rawMsg)) {
      setProjectId(null);
      await repairSession();
      return studioFetch<T>(path, init, { allowProjectRetry: false, attempt });
    }

    if (attempt < 2 && isSafeToRetry(init.method || 'GET', res.status, data)) {
      await sleep(500 * (attempt + 1));
      return studioFetch<T>(path, init, { allowProjectRetry, attempt: attempt + 1 });
    }

    const fallbackMsg = (res.status === 502 || res.status === 504)
      ? 'The video studio request timed out or the server is restarting. Please try again.'
      : `Studio request failed (${res.status})`;

    throw new StudioApiError(rawMsg || fallbackMsg, res.status, {
      code,
      retryable: data?.retryable === true || res.status === 502 || res.status === 503 || res.status === 504,
    });
  }

  return data as T;
}
