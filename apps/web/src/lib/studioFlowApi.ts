'use client';

import { clearSession, getApiBase, getProjectId, getToken, normalizeAuthMessage, waitForSessionBootstrap } from '@/lib/api';

export class FlowApiError extends Error {
  status: number;
  code?: string;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = typeof data?.code === 'string' ? data.code : undefined;
    this.data = data || {};
  }
}

/** Authenticated JSON fetch against any /api/* path (Bearer + x-project-id). */
export async function flowFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  await waitForSessionBootstrap();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string> | undefined) || {}),
  };
  const token = getToken();
  const projectId = getProjectId();
  if (token) headers.Authorization = 'Bearer ' + token;
  if (projectId) headers['x-project-id'] = projectId;
  let res: Response;
  try {
    res = await fetch(getApiBase() + path, { ...init, headers });
  } catch {
    throw new FlowApiError('Cannot reach the API. Check your connection and try again.', 0, {});
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const rawMsg = typeof data.error === 'string' ? data.error : 'Request failed (' + res.status + ')';
    if (res.status === 401) {
      if (token) clearSession();
      throw new FlowApiError(normalizeAuthMessage(401, rawMsg), 401, { ...data, code: data.code || 'AUTH_REQUIRED' });
    }
    throw new FlowApiError(rawMsg, res.status, data);
  }
  return data as T;
}

export function userTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function formatInZone(iso: string | Date | null | undefined, timeZone: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

/** Convert a datetime-local input value (wall clock in timeZone) to a UTC ISO string. */
export function zonedLocalInputToIso(local: string, timeZone: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local || '');
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as unknown as number[];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    const offsetAt = (t: number) => {
      const parts = Object.fromEntries(dtf.formatToParts(new Date(t)).map((p) => [p.type, p.value]));
      const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
      return asUtc - t;
    };
    let utc = guess - offsetAt(guess);
    utc = guess - offsetAt(utc);
    return new Date(utc).toISOString();
  } catch {
    return new Date(y, mo - 1, d, h, mi).toISOString();
  }
}

/** Format a UTC ISO instant as a datetime-local value in timeZone. */
export function isoToZonedLocalInput(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    const p = Object.fromEntries(dtf.formatToParts(d).map((x) => [x.type, x.value]));
    return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
  } catch {
    return '';
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
