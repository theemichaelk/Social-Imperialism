import { apiFetch } from '@/lib/api';

export const SI_BRAND_FLOW_UPDATED = 'si-brand-flow-updated';
const STORAGE_KEY = 'si_brand_flow_snapshot_v1';

export interface KeywordPillarItem {
  term: string;
  pillar?: 'client_getting' | 'seo_ranking' | 'traffic_getting' | string;
  intent?: string;
  contentType?: string;
  platforms?: string[];
}

export interface KeywordStrategy {
  clientGetting: KeywordPillarItem[];
  seoRanking: KeywordPillarItem[];
  trafficGetting: KeywordPillarItem[];
  allKeywords?: KeywordPillarItem[];
  videoHooks?: Array<{
    pillar: string;
    keyword: string;
    title: string;
    hook: string;
    cta: string;
  }>;
  qaAngles?: Array<{
    pillar: string;
    keyword: string;
    question: string;
    angle: string;
  }>;
}

export interface ModuleFlowEntry {
  section: string;
  module: string;
  href: string;
  hint?: string;
  data: string;
  status: string;
}

export interface BrandFlowSnapshot {
  brand: {
    brandName?: string;
    domain?: string;
    websiteUrl?: string;
    description?: string;
    tone?: string;
    audience?: string;
    products?: string[];
  };
  palette: string[];
  logoUrl?: string | null;
  products?: string[];
  topics?: string[];
  rotatingCtas?: string[];
  keywordStrategy?: KeywordStrategy | null;
  keywords: KeywordPillarItem[];
  videoHooks?: Array<{
    pillar: string;
    keyword: string;
    title: string;
    hook: string;
    cta: string;
  }>;
  qaAngles?: Array<{
    pillar: string;
    keyword: string;
    question: string;
    angle: string;
  }>;
  socialLinks?: Array<{ platform: string; url: string }>;
  globalPrompt?: string;
  scheduledCount: number;
  videoProjectsCount: number;
  layoutsCount?: number;
  pillarCounts?: {
    client_getting: number;
    seo_ranking: number;
    traffic_getting: number;
  } | null;
  readyCount: number;
  totalModules: number;
  moduleFlow: ModuleFlowEntry[];
  updatedAt?: string;
}

export interface LaunchDomainResponse {
  success: boolean;
  brand: BrandFlowSnapshot['brand'];
  dna: Record<string, unknown>;
  keywordStrategy: KeywordStrategy;
  keywords: KeywordPillarItem[];
  videoHooks: NonNullable<BrandFlowSnapshot['videoHooks']>;
  qaAngles: NonNullable<BrandFlowSnapshot['qaAngles']>;
  socialLinks: NonNullable<BrandFlowSnapshot['socialLinks']>;
  globalPrompt: string;
  campaign30Day?: {
    batchId: string;
    count: number;
    scheduledCount: number;
    videoProjectsCount: number;
    pillarCounts: { client_getting: number; seo_ranking: number; traffic_getting: number };
    posts?: Array<Record<string, unknown>>;
    videoProjects?: Array<{ id: string; title: string; pillar: string; keyword: string }>;
  } | null;
  moduleFlow: ModuleFlowEntry[];
  readyCount: number;
  totalModules: number;
  brandFlowSnapshot: BrandFlowSnapshot;
  steps?: Array<{ step: string; ok: boolean; error?: string }>;
  targetUrl?: string;
}

export function readBrandFlowSnapshot(): BrandFlowSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BrandFlowSnapshot;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeBrandFlowSnapshot(snapshot: BrandFlowSnapshot | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (snapshot) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    window.dispatchEvent(new CustomEvent(SI_BRAND_FLOW_UPDATED, { detail: snapshot }));
  } catch {
    /* ignore quota errors */
  }
}

export async function fetchBrandFlowContext(): Promise<BrandFlowSnapshot | null> {
  try {
    const res = await apiFetch('/api/onboarding/context') as {
      success?: boolean;
      brandFlowSnapshot?: BrandFlowSnapshot;
    };
    if (res?.brandFlowSnapshot) {
      writeBrandFlowSnapshot(res.brandFlowSnapshot);
      return res.brandFlowSnapshot;
    }
  } catch {
    /* fall back to local cache */
  }
  return readBrandFlowSnapshot();
}

export async function launchBrandFromDomainApi(payload: {
  domain: string;
  brandName?: string;
  tone?: string;
  days?: number;
  generate30Day?: boolean;
  autoSchedule?: boolean;
  createVideoProjects?: boolean;
}): Promise<LaunchDomainResponse> {
  const res = await apiFetch('/api/onboarding/launch-domain', {
    method: 'POST',
    body: JSON.stringify(payload),
  }) as unknown as LaunchDomainResponse;
  if (res?.brandFlowSnapshot) {
    writeBrandFlowSnapshot(res.brandFlowSnapshot);
  }
  return res;
}

export interface ModuleFlowAction {
  summary: string;
  primaryLabel: string;
  primaryHref: string;
  handoffKind?: 'content-hub' | 'video-studio' | 'design-studio' | 'keywords' | 'none';
  nextLabel: string;
  nextHref: string;
}

/** Module-specific guidance & next-step handoff across all 29 sidebar modules */
export function getModuleFlowGuidance(pathname: string, snapshot: BrandFlowSnapshot): ModuleFlowAction {
  const brand = snapshot.brand?.brandName || 'Your Brand';
  const domain = snapshot.brand?.domain || '';
  const cg = snapshot.keywordStrategy?.clientGetting?.[0]?.term || snapshot.keywords?.[0]?.term || brand;
  const seo = snapshot.keywordStrategy?.seoRanking?.[0]?.term || cg;
  const tr = snapshot.keywordStrategy?.trafficGetting?.[0]?.term || cg;

  const routes: Record<string, ModuleFlowAction> = {
    '/dashboard': {
      summary: `${snapshot.scheduledCount || 0} scheduled posts and ${snapshot.videoProjectsCount || 0} video drafts ready for ${brand}.`,
      primaryLabel: 'Open 30-Day Calendar',
      primaryHref: '/calendar',
      nextLabel: 'Create Brand Post',
      nextHref: '/content-hub?tab=quick-prompt&handoff=1',
      handoffKind: 'content-hub',
    },
    '/content-hub': {
      summary: `Client-getting angle loaded: "${cg}".`,
      primaryLabel: 'Turn Into Video',
      primaryHref: '/video-studio?tab=videos&handoff=1',
      handoffKind: 'video-studio',
      nextLabel: 'View Calendar',
      nextHref: '/calendar',
    },
    '/browse-posts': {
      summary: `Discover buyer conversations for "${cg}" and ${snapshot.keywords?.length || 0} brand keywords.`,
      primaryLabel: 'Draft AI Replies',
      primaryHref: '/history',
      nextLabel: 'Tune Keywords',
      nextHref: '/keywords',
    },
    '/content-library': {
      summary: `Reuse ${brand} brand visuals, logos, and campaign clips across your 30-day schedule.`,
      primaryLabel: 'Open Design Studio',
      primaryHref: '/design-studio?tab=freeform&handoff=1',
      handoffKind: 'design-studio',
      nextLabel: 'Video Studio',
      nextHref: '/video-studio',
    },
    '/design-studio': {
      summary: `${snapshot.layoutsCount || 27} visual templates synced to ${brand} colors and audience.`,
      primaryLabel: 'Send to Video Studio',
      primaryHref: '/video-studio?tab=videos&handoff=1',
      handoffKind: 'video-studio',
      nextLabel: 'Publish Post',
      nextHref: '/content-hub?tab=compose',
    },
    '/video-studio': {
      summary: `${snapshot.videoProjectsCount || 0} video drafts & ${snapshot.videoHooks?.length || 0} hooks ready for "${tr}".`,
      primaryLabel: 'Schedule Video Post',
      primaryHref: '/calendar',
      nextLabel: 'Create Caption',
      nextHref: '/content-hub?tab=quick-prompt&handoff=1',
      handoffKind: 'content-hub',
    },
    '/brand': {
      summary: `${brand} identity, tone (${snapshot.brand?.tone || 'Authoritative'}), and links synced across all 29 modules.`,
      primaryLabel: 'Re-Scan Domain',
      primaryHref: '/onboarding',
      nextLabel: 'Design Studio',
      nextHref: '/design-studio',
    },
    '/calendar': {
      summary: `${snapshot.scheduledCount || 0} scheduled slots covering Client-Getting, SEO-Ranking, and Traffic-Getting.`,
      primaryLabel: 'Open Scheduler Queue',
      primaryHref: '/scheduler',
      nextLabel: 'Edit Video Drafts',
      nextHref: '/video-studio',
    },
    '/scheduler': {
      summary: `Automated publishing queue synced for ${brand} (${snapshot.scheduledCount || 0} scheduled).`,
      primaryLabel: 'Connect Social Accounts',
      primaryHref: '/account-hub',
      nextLabel: 'Open Automations',
      nextHref: '/automations',
    },
    '/prompt-vault': {
      summary: `Client-getting, SEO, and short-form video prompts saved for ${brand}.`,
      primaryLabel: 'Run in Create',
      primaryHref: '/content-hub?tab=quick-prompt&handoff=1',
      handoffKind: 'content-hub',
      nextLabel: 'Video Studio',
      nextHref: '/video-studio?tab=videos&handoff=1',
    },
    '/engagement': {
      summary: `Brand voice ready for warm replies targeting ${snapshot.brand?.audience || 'buyers'}.`,
      primaryLabel: 'Review AI Replies',
      primaryHref: '/history',
      nextLabel: 'Auto-Rules',
      nextHref: '/rules',
    },
    '/history': {
      summary: `Global reply voice synced to ${brand} (${domain || 'active workspace'}).`,
      primaryLabel: 'Tune Auto-Rules',
      primaryHref: '/rules',
      nextLabel: 'Engagement Inbox',
      nextHref: '/engagement',
    },
    '/keywords': {
      summary: `${snapshot.keywords?.length || 0} keywords split across Client-Getting, SEO-Ranking & Traffic-Getting.`,
      primaryLabel: 'Run SEO Audit',
      primaryHref: '/seo-tools',
      nextLabel: 'Browse Matching Posts',
      nextHref: '/browse-posts',
    },
    '/seo-tools': {
      summary: `Top SEO ranking target: "${seo}".`,
      primaryLabel: 'Add SEO Keyword',
      primaryHref: '/keywords',
      handoffKind: 'keywords',
      nextLabel: 'Create SEO Post',
      nextHref: '/content-hub?tab=quick-prompt&handoff=1',
    },
    '/reddit-ai': {
      summary: `Community growth angles ready for ${brand} around "${tr}".`,
      primaryLabel: 'Open Quora Ops',
      primaryHref: '/quora-traffic',
      nextLabel: 'Turn Into Video',
      nextHref: '/video-studio?tab=videos&handoff=1',
      handoffKind: 'video-studio',
    },
    '/quora-traffic': {
      summary: `${snapshot.qaAngles?.length || 0} high-intent Q&A traffic angles built for ${brand}.`,
      primaryLabel: 'Create Answer Post',
      primaryHref: '/content-hub?tab=quick-prompt&handoff=1',
      handoffKind: 'content-hub',
      nextLabel: 'SEO Tools',
      nextHref: '/seo-tools',
    },
    '/automations': {
      summary: `Evergreen recycling and 30-day flows aligned with ${brand}.`,
      primaryLabel: 'Configure Auto-Rules',
      primaryHref: '/rules',
      nextLabel: 'Scheduler',
      nextHref: '/scheduler',
    },
    '/sheet-automation': {
      summary: `Feed ${brand}'s ${snapshot.keywords?.length || 0} strategic keywords into Sheet Automation & auto-rendering.`,
      primaryLabel: 'Open Video Studio',
      primaryHref: '/video-studio',
      nextLabel: 'Calendar',
      nextHref: '/calendar',
    },
    '/podcast-studio': {
      summary: `Turn ${brand} insights and "${seo}" into audio overviews and multi-platform podcasts.`,
      primaryLabel: 'Audio to Video',
      primaryHref: '/dashboard',
      nextLabel: 'Scheduler',
      nextHref: '/scheduler',
    },
    '/brand-brain': {
      summary: `Always-on Brand Brain listeners and recipes synced to ${brand} (${domain || 'active workspace'}).`,
      primaryLabel: 'Open Automations',
      primaryHref: '/automations',
      nextLabel: 'Dashboard',
      nextHref: '/dashboard',
    },
    '/rules': {
      summary: `Be-First monitors active for ${brand}'s highest-intent buyer keywords.`,
      primaryLabel: 'Check AI Replies',
      primaryHref: '/history',
      nextLabel: 'Automations',
      nextHref: '/automations',
    },
    '/account-hub': {
      summary: `Connect channels so ${brand}'s ${snapshot.scheduledCount || 0} scheduled posts publish automatically.`,
      primaryLabel: 'Open Scheduler',
      primaryHref: '/scheduler',
      nextLabel: 'Account Creator',
      nextHref: '/account-creator',
    },
    '/account-creator': {
      summary: `Brand kit (${brand}) ready to provision matching social profiles.`,
      primaryLabel: 'Manage Connected Accounts',
      primaryHref: '/account-hub',
      nextLabel: 'Brand Profile',
      nextHref: '/brand',
    },
    '/campaign-manager': {
      summary: `Verified target synced for ${domain || brand}.`,
      primaryLabel: 'View 30-Day Calendar',
      primaryHref: '/calendar',
      nextLabel: 'Dashboard',
      nextHref: '/dashboard',
    },
    '/dns': {
      summary: `Set up branded short links & bio pages for ${domain || brand}.`,
      primaryLabel: 'Brand Microsite',
      primaryHref: '/brand',
      nextLabel: 'Campaign Manager',
      nextHref: '/campaign-manager',
    },
    '/integrations': {
      summary: `Connect AI models, search intelligence, and webhooks for ${brand}.`,
      primaryLabel: 'Workspace Settings',
      primaryHref: '/settings',
      nextLabel: 'Connected Accounts',
      nextHref: '/account-hub',
    },
    '/settings': {
      summary: `Brand defaults and workspace preferences synced for ${brand}.`,
      primaryLabel: 'Re-Scan Brand Domain',
      primaryHref: '/onboarding',
      nextLabel: 'Dashboard',
      nextHref: '/dashboard',
    },
    '/dashboard/users': {
      summary: `Workspace account active for ${brand}.`,
      primaryLabel: 'Open Dashboard',
      primaryHref: '/dashboard',
      nextLabel: 'Settings',
      nextHref: '/settings',
    },
    '/dashboard/admin': {
      summary: `Governance and brand sync healthy (${snapshot.readyCount || 0}/${snapshot.totalModules || 29} modules).`,
      primaryLabel: 'Issue Control',
      primaryHref: '/dashboard/issues',
      nextLabel: 'Dashboard',
      nextHref: '/dashboard',
    },
    '/dashboard/issues': {
      summary: `Self-healing monitor active for ${brand}.`,
      primaryLabel: 'Open Dashboard',
      primaryHref: '/dashboard',
      nextLabel: 'Integrations',
      nextHref: '/integrations',
    },
  };

  return routes[pathname] || {
    summary: `${brand} synced across ${snapshot.readyCount || 0}/${snapshot.totalModules || 29} modules.`,
    primaryLabel: 'Open Setup Wizard',
    primaryHref: '/onboarding',
    nextLabel: 'Dashboard',
    nextHref: '/dashboard',
  };
}
