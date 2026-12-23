/** Campaign / project id helpers shared by the mobile API client. */

export const TOKEN_KEY = 'si_token';
export const PROJECT_KEY = 'si_project_id';
/** Product-facing alias for the active campaign (SaaS project id). */
export const CAMPAIGN_KEY = 'siActiveCampaignId';

export function isLogicalCampaignId(id: string | null | undefined): boolean {
  return !id || String(id).startsWith('camp_');
}

export function sanitizeProjectId(id: string | null | undefined): string | null {
  if (!id || typeof id !== 'string') return null;
  const trimmed = id.trim();
  if (!trimmed || isLogicalCampaignId(trimmed)) return null;
  return trimmed;
}

export function isStaleProjectError(msg: string): boolean {
  return /project not found|no project|not authorized for this organization/i.test(msg || '');
}

export function isRetryableStatus(status: number, json: Record<string, unknown> = {}): boolean {
  if (status === 502 || status === 503 || status === 429) return true;
  if (json.retryable === true) return true;
  const err = String(json.error || json.message || '');
  return /timeout|ECONNRESET|503|502|429/i.test(err);
}

export function pickActiveProjectId(input: {
  storedId?: string | null;
  meProjectId?: string | null;
  projects?: Array<{ id?: string; isActive?: boolean }>;
}): string | null {
  const stored = sanitizeProjectId(input.storedId);
  const projects = Array.isArray(input.projects) ? input.projects : [];
  if (stored && projects.some((p) => p.id === stored)) return stored;
  const fromMe = sanitizeProjectId(input.meProjectId);
  if (fromMe) return fromMe;
  const active = projects.find((p) => p.isActive && sanitizeProjectId(p.id));
  if (active?.id) return sanitizeProjectId(active.id);
  const first = projects.find((p) => sanitizeProjectId(p.id));
  return first?.id ? sanitizeProjectId(first.id) : stored;
}

export function accountStableId(account: {
  id?: string;
  accountId?: string;
} | null | undefined): string {
  if (!account) return '';
  return String(account.accountId || account.id || '');
}

export function asTextPayload(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value == null) return '';
  if (typeof value === 'object') {
    const obj = value as { text?: unknown; content?: unknown; prompt?: unknown };
    if (typeof obj.text === 'string') return obj.text;
    if (typeof obj.content === 'string') return obj.content;
    if (typeof obj.prompt === 'string') return obj.prompt;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}
