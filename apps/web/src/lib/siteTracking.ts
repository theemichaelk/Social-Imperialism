export type SitePageConfig = {
  id: string;
  path: string;
  title: string;
  type: string;
  enabled: boolean;
  headerHtml?: string;
  footerHtml?: string;
  bodyHtml?: string;
};

export type SiteTrackingSettings = {
  globalHeaderHtml: string;
  globalFooterHtml: string;
  ga4MeasurementId: string;
  ga4Enabled: boolean;
  ga4DisabledByAdmin?: boolean;
  /** Numeric GA4 property id for Data API (admin traffic) — not G-XXXXXXXX */
  ga4PropertyId: string;
  /** GSC property: sc-domain:example.com or https://www.example.com/ */
  gscSiteUrl: string;
  gtmContainerId: string;
  gtmEnabled: boolean;
  googleSearchConsoleVerification: string;
  bingWebmasterVerification: string;
  yahooSiteVerification: string;
  facebookPixelId: string;
  microsoftClarityId: string;
  hotjarSiteId: string;
  customHeadHtml: string;
  customBodyHtml: string;
  pages: SitePageConfig[];
  updatedAt?: string | null;
};

export type PublicSiteTrackingPayload = {
  path: string;
  page: {
    path: string;
    title: string;
    headerHtml: string;
    footerHtml: string;
    bodyHtml: string;
  } | null;
  globalHeaderHtml: string;
  globalFooterHtml: string;
  ga4MeasurementId: string;
  ga4Disabled?: boolean;
  gtmContainerId: string;
  googleSearchConsoleVerification: string;
  bingWebmasterVerification: string;
  yahooSiteVerification: string;
  facebookPixelId: string;
  microsoftClarityId: string;
  hotjarSiteId: string;
  customHeadHtml: string;
  customBodyHtml: string;
  updatedAt?: string | null;
};

export const EMPTY_SITE_TRACKING: SiteTrackingSettings = {
  globalHeaderHtml: '',
  globalFooterHtml: '',
  ga4MeasurementId: '',
  ga4Enabled: false,
  ga4PropertyId: '',
  gscSiteUrl: '',
  gtmContainerId: '',
  gtmEnabled: false,
  googleSearchConsoleVerification: '',
  bingWebmasterVerification: '',
  yahooSiteVerification: '',
  facebookPixelId: '',
  microsoftClarityId: '',
  hotjarSiteId: '',
  customHeadHtml: '',
  customBodyHtml: '',
  pages: [],
};

export const SEARCH_CONSOLE_LINKS = {
  google: 'https://search.google.com/search-console',
  bing: 'https://www.bing.com/webmasters',
  yahoo: 'https://search.yahoo.com/',
} as const;
export function defaultSiteGa4Id(): string {
  return (process.env.NEXT_PUBLIC_GA4_ID || '').trim() || 'G-PHQRD7HEVV';
}

/** Fill in the platform tag for unconfigured sites without overriding an admin opt-out. */
export function resolveSiteGa4Id(tracking: Pick<PublicSiteTrackingPayload, 'ga4MeasurementId' | 'ga4Disabled' | 'updatedAt'> | null): string {
  if (tracking?.ga4Disabled) return '';
  const configured = tracking?.ga4MeasurementId?.trim();
  if (configured) return configured;
  // An older API returns an empty ID without saying whether an admin disabled tracking.
  if (tracking && tracking.ga4Disabled === undefined && tracking.updatedAt) return '';
  return defaultSiteGa4Id();
}

export function emptyPublicSiteTracking(path = '/'): PublicSiteTrackingPayload {
  return {
    path,
    page: null,
    globalHeaderHtml: '',
    globalFooterHtml: '',
    ga4MeasurementId: defaultSiteGa4Id(),
    ga4Disabled: false,
    gtmContainerId: '',
    googleSearchConsoleVerification: '',
    bingWebmasterVerification: '',
    yahooSiteVerification: '',
    facebookPixelId: '',
    microsoftClarityId: '',
    hotjarSiteId: '',
    customHeadHtml: '',
    customBodyHtml: '',
    updatedAt: null,
  };
}
