import { cache } from 'react';
import { defaultSiteGa4Id, emptyPublicSiteTracking, resolveSiteGa4Id, type PublicSiteTrackingPayload } from '@/lib/siteTracking';

const API_BASE =
  process.env.API_URL
  || process.env.NEXT_PUBLIC_API_URL
  || (process.env.NODE_ENV === 'production' ? 'https://api.socialimperialism.com' : 'http://localhost:4000');

async function loadPublicSiteTracking(pathname = '/'): Promise<PublicSiteTrackingPayload | null> {
  const path = pathname.split('?')[0] || '/';
  try {
    const res = await fetch(
      `${API_BASE}/api/public/site-tracking?path=${encodeURIComponent(path)}`,
      { next: { revalidate: 60 }, signal: AbortSignal.timeout(800) },
    );
    if (res.ok) {
      const json = await res.json() as { data?: PublicSiteTrackingPayload };
      if (json.data) {
        return { ...json.data, ga4MeasurementId: resolveSiteGa4Id(json.data) };
      }
    }
  } catch {
    // Keep the platform tag available even when the settings API is unavailable.
  }
  const fallback = emptyPublicSiteTracking(path);
  const serverId = (process.env.PLATFORM_GA4_MEASUREMENT_ID || process.env.GA4_MEASUREMENT_ID || '').trim();
  fallback.ga4MeasurementId = serverId || defaultSiteGa4Id();
  return fallback;
}

export const fetchPublicSiteTracking = cache(loadPublicSiteTracking);
