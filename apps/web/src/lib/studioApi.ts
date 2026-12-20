import { getApiBase, getProjectId, getToken } from '@/lib/api';

export async function studioFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const projectId = getProjectId();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (projectId) headers['x-project-id'] = projectId;

  const res = await fetch(`${getApiBase()}/api/studio${path}`, {
    ...init,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Studio request failed (${res.status})`);
  }
  return data as T;
}
