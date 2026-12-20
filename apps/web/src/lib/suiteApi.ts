import { getApiBase, getProjectId, getToken } from '@/lib/api';

export interface NetworkSpec {
  id: string;
  label: string;
  maxChars: number;
  supportsFirstComment: boolean;
  supportsCarousel: boolean;
  aspect: string;
}

export const SUITE_NETWORKS: NetworkSpec[] = [
  { id: 'x', label: 'X (Twitter)', maxChars: 280, supportsFirstComment: true, supportsCarousel: true, aspect: '16:9' },
  { id: 'linkedin', label: 'LinkedIn', maxChars: 3000, supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  { id: 'instagram', label: 'Instagram', maxChars: 2200, supportsFirstComment: true, supportsCarousel: true, aspect: '1:1' },
  { id: 'facebook', label: 'Facebook', maxChars: 63206, supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  { id: 'tiktok', label: 'TikTok', maxChars: 2200, supportsFirstComment: true, supportsCarousel: false, aspect: '9:16' },
  { id: 'youtube', label: 'YouTube', maxChars: 5000, supportsFirstComment: true, supportsCarousel: false, aspect: '16:9' },
  { id: 'pinterest', label: 'Pinterest', maxChars: 500, supportsFirstComment: false, supportsCarousel: true, aspect: '2:3' },
  { id: 'threads', label: 'Threads', maxChars: 500, supportsFirstComment: true, supportsCarousel: true, aspect: '1:1' },
  { id: 'bluesky', label: 'Bluesky', maxChars: 300, supportsFirstComment: true, supportsCarousel: true, aspect: '16:9' },
  { id: 'google_business', label: 'Google Business', maxChars: 1500, supportsFirstComment: false, supportsCarousel: false, aspect: '4:3' },
];

export async function suiteFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const projectId = getProjectId();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (projectId) headers['x-project-id'] = projectId;

  const res = await fetch(`${getApiBase()}/api/suite${path}`, {
    ...init,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function suiteUpload<T = any>(file: File): Promise<T> {
  const token = getToken();
  const projectId = getProjectId();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (projectId) headers['x-project-id'] = projectId;
  const form = new FormData();
  form.append('file', file);

  const res = await fetch(`${getApiBase()}/api/suite/media/upload`, {
    method: 'POST',
    headers,
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Upload failed (${res.status})`);
  }
  return data as T;
}

export async function publicSuiteFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${getApiBase()}/api/public${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}
