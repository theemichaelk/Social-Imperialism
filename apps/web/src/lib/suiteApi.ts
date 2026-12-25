import { clearSession, getApiBase, getProjectId, getToken, normalizeAuthMessage, waitForSessionBootstrap } from '@/lib/api';

export interface NetworkSpec {
  id: string;
  label: string;
  maxChars: number;
  supportsFirstComment: boolean;
  supportsCarousel: boolean;
  aspect: string;
}

import { PLATFORM_REGISTRY, suiteNetworkId } from '@/lib/platforms';

const SUITE_NETWORK_TRAITS: Record<string, { supportsFirstComment: boolean; supportsCarousel: boolean; aspect: string }> = {
  x: { supportsFirstComment: true, supportsCarousel: true, aspect: '16:9' },
  linkedin: { supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  instagram: { supportsFirstComment: true, supportsCarousel: true, aspect: '1:1' },
  facebook: { supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  tiktok: { supportsFirstComment: true, supportsCarousel: false, aspect: '9:16' },
  youtube: { supportsFirstComment: true, supportsCarousel: false, aspect: '16:9' },
  pinterest: { supportsFirstComment: false, supportsCarousel: true, aspect: '2:3' },
  threads: { supportsFirstComment: true, supportsCarousel: true, aspect: '1:1' },
  bluesky: { supportsFirstComment: true, supportsCarousel: true, aspect: '16:9' },
  google_business: { supportsFirstComment: false, supportsCarousel: false, aspect: '4:3' },
  facebook_business_page: { supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  facebook_pages: { supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  snapchat: { supportsFirstComment: false, supportsCarousel: false, aspect: '9:16' },
  twitch: { supportsFirstComment: false, supportsCarousel: false, aspect: '16:9' },
  linkedin_company_page: { supportsFirstComment: true, supportsCarousel: true, aspect: '1.91:1' },
  quora: { supportsFirstComment: false, supportsCarousel: false, aspect: '16:9' },
  reddit: { supportsFirstComment: true, supportsCarousel: false, aspect: '16:9' },
  discord: { supportsFirstComment: false, supportsCarousel: false, aspect: '16:9' },
  tumblr: { supportsFirstComment: false, supportsCarousel: true, aspect: '16:9' },
  flickr: { supportsFirstComment: false, supportsCarousel: false, aspect: '4:3' },
  medium: { supportsFirstComment: false, supportsCarousel: false, aspect: '16:9' },
  whatsapp: { supportsFirstComment: false, supportsCarousel: false, aspect: '1:1' },
  telegram: { supportsFirstComment: false, supportsCarousel: false, aspect: '16:9' },
};

const SUITE_NETWORK_ORDER = [
  'x', 'linkedin', 'instagram', 'facebook', 'tiktok', 'youtube', 'pinterest', 'threads', 'bluesky', 'google_business',
];

/** All 23 platforms, original 10 suite networks first (stable order for existing users). */
export const SUITE_NETWORKS: NetworkSpec[] = PLATFORM_REGISTRY
  .map((p) => {
    const id = suiteNetworkId(p.id);
    const traits = SUITE_NETWORK_TRAITS[id] || { supportsFirstComment: false, supportsCarousel: false, aspect: '1:1' };
    return { id, label: id === 'youtube' ? 'YouTube' : p.label, maxChars: p.maxChars, ...traits };
  })
  .sort((a, b) => {
    const ia = SUITE_NETWORK_ORDER.indexOf(a.id);
    const ib = SUITE_NETWORK_ORDER.indexOf(b.id);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

export async function suiteFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  await waitForSessionBootstrap();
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
    if (res.status === 401) {
      if (token) clearSession();
      throw new Error(normalizeAuthMessage(401, data?.error));
    }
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
    if (res.status === 401) {
      if (token) clearSession();
      throw new Error(normalizeAuthMessage(401, data?.error));
    }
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

/** Engagement Commando: all 23 platforms (canonical Commando ids). SUITE_NETWORKS stays unchanged. */
export const COMMANDO_PLATFORMS = [
  'facebook_business_page', 'facebook_pages', 'facebook_personal', 'instagram', 'twitter', 'youtube', 'tiktok',
  'pinterest', 'snapchat', 'threads', 'twitch', 'bluesky', 'linkedin', 'linkedin_company', 'quora', 'google_business',
  'reddit', 'discord', 'tumblr', 'flickr', 'medium', 'whatsapp', 'telegram',
] as const;
