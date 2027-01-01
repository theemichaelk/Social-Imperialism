'use client';
import { Suspense, useEffect, useState, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { invoke } from '@/lib/api';
import { checkPlatformAdmin } from '@/lib/adminAccess';

import { PageShell } from '@/components/PageShell';
import { DashboardKnowledgeCard } from '@/components/knowledge/DashboardKnowledgeCard';
import { InvokePanel } from '@/components/InvokePanel';
import { StudioHomeSection } from '@/components/dashboard/StudioHomeSection';
import StudioAnalyticsBand from '@/components/dashboard/StudioAnalyticsBand';
import CommandHomeStrip from '@/components/dashboard/CommandHomeStrip';
import GrowthInsightsPanel from '@/components/dashboard/GrowthInsightsPanel';
import { BarChart, DataPanel, RingChart, SparkRow, platformBreakdown } from '@/components/DashboardViz';
import { useIntelligence } from '@/hooks/useIntelligence';
import { FetchProfileFilters } from '@/lib/fetchProfiles';
import { SectionLivePanel } from '@/components/SectionLivePanel';

function PanelSlot({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" style={{ minHeight: 72, display: 'grid', placeItems: 'center' }}>
      <p style={{ margin: 0, color: '#cbd5e1' }}>{label}</p>
    </div>
  );
}

const CompetitorReportsPanel = dynamic(
  () => import('@/components/suite/CompetitorReportsPanel'),
  { ssr: false, loading: () => <PanelSlot label="Opening competitor reports…" /> },
);
const ChiefOfStaffMissionControl = dynamic(
  () => import('@/components/ChiefOfStaffMissionControl').then((m) => m.ChiefOfStaffMissionControl),
  { ssr: false, loading: () => <PanelSlot label="Opening Chief of Staff Mission Control…" /> },
);
const QaSettingsPanel = dynamic(
  () => import('@/components/QaSettingsPanel').then((m) => m.QaSettingsPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening quality checks…" /> },
);
const PredictiveMotivationPanel = dynamic(
  () => import('@/components/PredictiveMotivationPanel').then((m) => m.PredictiveMotivationPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening the next-step panel…" /> },
);
const CampaignMasteryPanel = dynamic(
  () => import('@/components/CampaignMasteryPanel').then((m) => m.CampaignMasteryPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening campaign mastery…" /> },
);
const WeeklyGrowthStoryPanel = dynamic(
  () => import('@/components/WeeklyGrowthStoryPanel').then((m) => m.WeeklyGrowthStoryPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening the growth story…" /> },
);
const AdminTrafficPanel = dynamic(
  () => import('@/components/AdminTrafficPanel').then((m) => m.AdminTrafficPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening traffic…" /> },
);
const IntelligenceRecommendations = dynamic(
  () => import('@/components/IntelligenceRecommendations').then((m) => m.IntelligenceRecommendations),
  { ssr: false, loading: () => <PanelSlot label="Opening recommendations…" /> },
);
const FetchProfilesPanel = dynamic(
  () => import('@/components/FetchProfilesPanel').then((m) => m.FetchProfilesPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening saved filters…" /> },
);
const PostExplorerModal = dynamic(
  () => import('@/components/PostExplorerModal').then((m) => m.PostExplorerModal),
  { ssr: false },
);
import { useSiEvents } from '@/hooks/useSiEvents';
import { ManageableTabNav } from '@/components/ManageableTabNav';
import {
  DASHBOARD_COLLAPSE_GROUPS,
  DASHBOARD_FOCUS_TABS,
  DASHBOARD_LEGACY_TAB_MAP,
  DASHBOARD_SILOED_TAB_ROUTES,
  DASHBOARD_TABS,
  resolveLegacyTab,
} from '@/lib/smartTabs';
import { decodeHtmlEntities } from '@/lib/textUtils';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';
import { ResearchLibraryPanel } from '@/components/ResearchLibraryPanel';
import { MultiAccountOperationsPanel } from '@/components/MultiAccountOperationsPanel';

type Post = {
  platform: string;
  content: string;
  url?: string;
  author?: string;
  externalId?: string;
  isWebDiscovery?: boolean;
  stats?: { likes?: number; comments?: number };
  matchedKeyword?: string;
};
type EngagementQueueItem = {
  id: string;
  platform: string;
  action: string;
  status: string;
  content?: string;
  error?: string;
  queuedAt?: string;
};
type Question = { content?: string; platform?: string; url?: string; externalId?: string };
type TrendItem = {
  topic?: string;
  title?: string;
  momentum?: string;
  platform?: string;
  type?: 'topic' | 'hashtag';
  url?: string;
  searchVolume?: string | number;
};

const DAILY_SOCIAL_PLATFORMS = [
  'X (Twitter)', 'TikTok', 'LinkedIn', 'Instagram', 'Facebook', 'YouTube',
] as const;

type DailySocialTrendsMeta = { tiktokNeedsLogin?: boolean };

function parseDailySocialTrends(data: unknown): { trends: TrendItem[]; meta: DailySocialTrendsMeta } {
  if (Array.isArray(data)) {
    return { trends: asTrending(data), meta: {} };
  }
  if (data && typeof data === 'object') {
    const obj = data as { trends?: unknown; items?: unknown; meta?: DailySocialTrendsMeta };
    const raw = obj.trends ?? obj.items ?? [];
    return { trends: asTrending(raw), meta: obj.meta || {} };
  }
  return { trends: [], meta: {} };
}
type NewsItem = { title: string; url?: string; source?: string };
type DashboardStats = {
  totalPosts?: number;
  aiDrafts?: number;
  activeKeywords?: number;
  leadsGenerated?: number;
  totalEngagement?: number;
  linkedAccounts?: number;
  scheduled?: number;
  workerStatus?: string;
  autoRulesEnabled?: boolean;
  apiMetrics?: Record<string, string>;
};
type WorkerStatus = {
  running?: boolean;
  isRunning?: boolean;
  pendingTasks?: number;
  statusString?: string;
  tasks?: unknown[];
};

function asArray<T>(data: unknown): T[] {
  return Array.isArray(data) ? data : [];
}

function asNews(data: unknown): NewsItem[] {
  if (Array.isArray(data)) {
    return data.map((n) => {
      const item = n as NewsItem;
      return { ...item, title: decodeHtmlEntities(item.title) };
    });
  }
  if (data && typeof data === 'object' && 'error' in (data as object)) return [];
  return [];
}

function asTrending(data: unknown): TrendItem[] {
  return asArray<TrendItem>(data).map((t) => ({
    ...t,
    topic: decodeHtmlEntities(String(t.topic || t.title || 'Trending')),
    platform: t.platform ? decodeHtmlEntities(String(t.platform)) : t.platform,
  }));
}

function isEngageablePost(post: Post): boolean {
  if (post.isWebDiscovery) return false;
  const id = post.externalId || '';
  if (!id) return false;
  if (/^(reddit|quora|twitter)_/i.test(id)) return false;
  if (/^t3_[a-z0-9]+$/i.test(id)) return true;
  if (/^[a-z0-9]{5,10}$/i.test(id)) return true;
  return !id.includes('_');
}

type DashboardTabId = (typeof DASHBOARD_TABS)[number]['id'];

function DashboardPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { settings, accounts, isSurfaceEnabled } = useIntelligence();
  const [stats, setStats] = useState<DashboardStats>({});
  const [setup, setSetup] = useState<Record<string, unknown>>({});
  const [feed, setFeed] = useState<Post[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [trending, setTrending] = useState<TrendItem[]>([]);
  const [socialTrends, setSocialTrends] = useState<TrendItem[]>([]);
  const [socialTrendsMeta, setSocialTrendsMeta] = useState<DailySocialTrendsMeta>({});
  const [socialTrendsLoading, setSocialTrendsLoading] = useState(false);
  const [tiktokLoginMsg, setTiktokLoginMsg] = useState('');
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [leads, setLeads] = useState<unknown[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [worker, setWorker] = useState<WorkerStatus>({});
  const [domain, setDomain] = useState<Record<string, unknown>>({});
  const [projectMetrics, setProjectMetrics] = useState<Record<string, unknown>>({});
  const [fanpage, setFanpage] = useState<Record<string, unknown>>({});
  const rawTab = searchParams.get('tab');
  const initialTab = resolveLegacyTab(rawTab, DASHBOARD_TABS, DASHBOARD_LEGACY_TAB_MAP, 'overview');
  const [tab, setTab] = useState<DashboardTabId>(initialTab as DashboardTabId);
  const [draft, setDraft] = useState('');
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [topicAnalysis, setTopicAnalysis] = useState('');
  const [campaign, setCampaign] = useState<Record<string, string>>({});
  const [feedPlatform, setFeedPlatform] = useState('All');
  const [feedSort, setFeedSort] = useState('recent');
  const [loading, setLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState('');
  const [curatedPosts, setCuratedPosts] = useState<Array<{ content?: string; platform?: string }>>([]);
  const [engagementQueue, setEngagementQueue] = useState<EngagementQueueItem[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [explorerPost, setExplorerPost] = useState<Post | null>(null);
  const [feedLanguage, setFeedLanguage] = useState('all');
  const [feedLocation, setFeedLocation] = useState('global');
  const [feedTime, setFeedTime] = useState('all');
  const [feedMinEngage, setFeedMinEngage] = useState('0');
  const [loadError, setLoadError] = useState('');
  const dashboardTabs = useMemo(() => [...DASHBOARD_TABS], []);
  const dashboardFocusTabs = useMemo(() => [...DASHBOARD_FOCUS_TABS], []);
  const dashboardCollapseGroups = useMemo(() => [...DASHBOARD_COLLAPSE_GROUPS], []);

  const setTabAndUrl = useCallback((id: string) => {
    const siloed = DASHBOARD_SILOED_TAB_ROUTES[id];
    if (siloed) {
      router.replace(siloed);
      return;
    }
    const resolved = resolveLegacyTab(id, DASHBOARD_TABS, DASHBOARD_LEGACY_TAB_MAP, 'overview') as DashboardTabId;
    setTab(resolved);
    const params = new URLSearchParams(searchParams.toString());
    if (resolved === 'overview') params.delete('tab');
    else params.set('tab', resolved);
    const qs = params.toString();
    router.replace(qs ? `/dashboard?${qs}` : '/dashboard', { scroll: false });
  }, [router, searchParams]);

  useEffect(() => {
    const q = searchParams.get('tab');
    if (!q) {
      setTab('overview');
      return;
    }
    const siloed = DASHBOARD_SILOED_TAB_ROUTES[q];
    if (siloed) {
      router.replace(siloed);
      return;
    }
    setTab(resolveLegacyTab(q, DASHBOARD_TABS, DASHBOARD_LEGACY_TAB_MAP, 'overview') as DashboardTabId);
  }, [searchParams, router]);

  const loadFeed = useCallback(async (opts?: { refresh?: boolean; quick?: boolean }) => {
    setFeedLoading(true);
    try {
      const f = await invoke<Post[]>('get-live-feed', {
        platform: feedPlatform,
        sort: feedSort,
        quick: opts?.quick !== false,
        refresh: opts?.refresh === true,
        language: feedLanguage !== 'all' ? feedLanguage : undefined,
        location: feedLocation !== 'global' ? feedLocation : undefined,
        time: feedTime !== 'all' ? feedTime : undefined,
        minEngage: feedMinEngage !== '0' ? parseInt(feedMinEngage, 10) : undefined,
      });
      setFeed(asArray<Post>(f));
    } catch (e) {
      setActionMsg((e as Error).message);
    } finally {
      setFeedLoading(false);
    }
  }, [feedPlatform, feedSort, feedLanguage, feedLocation, feedTime, feedMinEngage]);

  const currentFetchFilters: FetchProfileFilters = {
    platform: feedPlatform !== 'All' ? feedPlatform : undefined,
    sort: feedSort,
    language: feedLanguage,
    location: feedLocation,
    time: feedTime,
    minEngage: feedMinEngage,
  };

  function applyFetchProfile(filters: FetchProfileFilters) {
    if (filters.platform) setFeedPlatform(filters.platform);
    if (filters.sort) setFeedSort(filters.sort);
    if (filters.language) setFeedLanguage(filters.language);
    if (filters.location) setFeedLocation(filters.location);
    if (filters.time) setFeedTime(filters.time);
    if (filters.minEngage) setFeedMinEngage(filters.minEngage);
    loadFeed({ refresh: false, quick: true });
  }

  const refresh = useCallback(async (fullFeed = false) => {
    setLoading(true);
    setActionMsg('');
    setLoadError('');
    const failures: string[] = [];
    const note = (label: string, err: unknown) => {
      failures.push(`${label}: ${(err as Error).message || 'failed'}`);
    };
    try {
      // Each section paints as soon as its own call returns. One failure no longer
      // throws away the sections that already succeeded. Daily social trends stay
      // off this wait — live scrapes used to hang the board for 45–90s.
      const core = [
        invoke<DashboardStats>('get-dashboard-stats')
          .then((s) => setStats(s || {}))
          .catch((e) => note('Stats', e)),
        invoke<unknown>('get-live-news', 'technology')
          .then((n) => setNews(asNews(n)))
          .catch((e) => note('News', e)),
        invoke<unknown>('get-trending-topics')
          .then((t) => {
            const topicTrends = asTrending(t);
            setTrending(topicTrends);
            setSocialTrendsLoading(true);
            invoke<unknown>('get-daily-social-trends')
              .then((social) => {
                const { trends: socialItems, meta: socialMeta } = parseDailySocialTrends(social);
                setSocialTrends(socialItems);
                setSocialTrendsMeta(socialMeta);
                if (socialItems.length) setTrending(socialItems);
                else if (!topicTrends.length) setTrending([]);
              })
              .catch((e) => {
                console.warn('get-daily-social-trends:', (e as Error).message);
              })
              .finally(() => setSocialTrendsLoading(false));
          })
          .catch((e) => note('Trending', e)),
        invoke<Record<string, string>>('get-active-campaign')
          .then((c) => {
            const campaignRow = c || {};
            setCampaign(campaignRow);
            if (campaignRow.domain) {
              invoke<Record<string, unknown>>('get-domdetailer-metrics', campaignRow.domain)
                .then((d) => {
                  if (d && typeof d === 'object' && 'error' in d && (d as { error?: string }).error) {
                    setDomain({ error: String((d as { error: string }).error) });
                  } else {
                    setDomain(d || {});
                  }
                })
                .catch((e) => setDomain({ error: (e as Error).message || 'Domain metrics request failed' }));
              if (campaignRow.id) {
                invoke('get-project-metrics', campaignRow.id).then(setProjectMetrics).catch(() => setProjectMetrics({}));
              }
            } else {
              setDomain({});
            }
          })
          .catch((e) => note('Campaign', e)),
        invoke<WorkerStatus>('get-worker-status')
          .then((w) => setWorker(w || {}))
          .catch((e) => note('Worker', e)),
        invoke<Record<string, unknown>>('get-setup-status')
          .then((st) => setSetup(st || {}))
          .catch((e) => note('Setup', e)),
        invoke<unknown[]>('get-leads')
          .then((ld) => setLeads(asArray(ld)))
          .catch((e) => note('Leads', e)),
        invoke<Record<string, unknown>>('get-fanpage-settings')
          .then((fp) => setFanpage(fp || {}))
          .catch((e) => note('Fan page', e)),
        invoke<EngagementQueueItem[]>('get-engagement-queue')
          .then((eq) => setEngagementQueue(asArray(eq)))
          .catch((e) => note('Engagement queue', e)),
      ];
      const feedTask = loadFeed({ refresh: fullFeed, quick: !fullFeed }).catch((e) => note('Feed', e));
      await Promise.all([...core, feedTask]);
      if (failures.length) {
        const msg = failures.length === 1
          ? `${failures[0]}. The other sections still loaded.`
          : `${failures.length} sections could not refresh. ${failures[0]}. The other sections still loaded.`;
        setLoadError(msg);
        setActionMsg(msg);
      }
    } catch (e) {
      const msg = (e as Error).message || 'Dashboard refresh failed';
      setLoadError(msg);
      setActionMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [loadFeed]);

  useEffect(() => { refresh().catch(console.error); }, [refresh]);

  useEffect(() => {
    checkPlatformAdmin().then(setIsPlatformAdmin).catch(() => setIsPlatformAdmin(false));
  }, []);

  useEffect(() => {
    if (tab !== 'feed') return;
    loadFeed({ refresh: false, quick: true }).catch(console.error);
  }, [tab, feedPlatform, feedSort, feedLanguage, feedLocation, feedTime, feedMinEngage, loadFeed]);

  useEffect(() => {
    const onCampaignSwitch = () => { refresh(false).catch(console.error); };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onCampaignSwitch);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onCampaignSwitch);
  }, [refresh]);

  useSiEvents({
    onEvent: (evt) => {
      const syncTypes = new Set([
        'post.published', 'post.scheduled', 'keywords.updated', 'campaign.switched',
        'search.completed', 'engagement.queued', 'reply.generated', 'keyword.matched',
      ]);
      if (syncTypes.has(evt.type)) refresh(false).catch(console.error);
    },
  });

  async function draftReply(post: Post) {
    setSelectedPost(post);
    setActionMsg('');
    try {
      const text = await invoke<string>('draft-post-reply', {
        post, postContent: post.content, platform: post.platform,
      });
      setDraft(text);
    } catch (e) {
      setActionMsg((e as Error).message);
    }
  }

  async function engage(action: string, postOverride?: Post | null) {
    const target = postOverride || selectedPost;
    if (!target) {
      setActionMsg('Select a post and draft a reply first.');
      return;
    }
    if (postOverride) setSelectedPost(postOverride);
    setActionMsg('');
    try {
      const engRes = await invoke<{ queued?: boolean; message?: string }>('engage-post', {
        action,
        platform: target.platform,
        postContent: target.content,
        content: draft,
        url: target.url,
        externalId: target.externalId,
        postId: target.externalId,
      });
      if (action === 'reply' || draft.trim()) {
        await invoke('save-ai-reply', {
          originalPost: target.content,
          replyContent: draft || (action === 'like' ? '(liked)' : action === 'share' ? '(shared)' : ''),
          platform: target.platform,
          status: action === 'reply' ? 'published' : 'draft',
          externalId: target.externalId,
          url: target.url,
        });
      }
      const verb = action === 'like' ? 'Liked' : action === 'share' ? 'Shared' : 'Replied on';
      setActionMsg(engRes?.queued
        ? (engRes.message || `Engagement queued for ${target.platform}.`)
        : `${verb} ${target.platform} successfully.`);
      refresh();
    } catch (e) {
      setActionMsg((e as Error).message);
    }
  }

  async function analyzeTopic(topic: string, platform = 'Twitter') {
    setTopicAnalysis('Analyzing…');
    try {
      const res = await invoke<{ analysis?: { textAnalysis?: string }; textAnalysis?: string }>('analyze-topic', {
        topic, platform, brandName: campaign.brandName || 'Brand', audience: campaign.description || 'professionals',
      });
      setTopicAnalysis(res.analysis?.textAnalysis || res.textAnalysis || JSON.stringify(res));
    } catch (e) {
      setTopicAnalysis((e as Error).message);
    }
  }

  async function refreshSocialTrends(force = true) {
    setSocialTrendsLoading(true);
    setTiktokLoginMsg('');
    try {
      const social = await invoke<unknown>('get-daily-social-trends', { forceRefresh: force });
      const { trends, meta } = parseDailySocialTrends(social);
      setSocialTrends(trends);
      setSocialTrendsMeta(meta);
      if (trends.length) setTrending(trends);
    } catch (e) {
      setActionMsg((e as Error).message || 'Failed to refresh social trends');
    } finally {
      setSocialTrendsLoading(false);
    }
  }

  async function openTikTokTrendsLogin() {
    setTiktokLoginMsg('Opening browser…');
    const fallbackUrl = 'https://ads.tiktok.com/';
    try {
      const res = await invoke<{ message?: string; success?: boolean; url?: string }>('open-tiktok-trends-login');
      setTiktokLoginMsg(res?.message || 'Browser opened — log in to TikTok Ads, then refresh trends.');
      // Always open the URL client-side when provided (SaaS cannot launch a server GUI browser).
      if (res?.url && typeof window !== 'undefined' && res.success === false) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
      }
    } catch (e) {
      const msg = (e as Error).message || 'Could not open TikTok login browser';
      // Unknown channel on older API deploys — still open TikTok Ads for the user.
      if (/unknown channel|not available|headless|saas|ENOENT|spawn/i.test(msg)) {
        setTiktokLoginMsg('Open TikTok Ads in a new tab, log in, then click Refresh trends. Live cookie scrape works best in the desktop app.');
        if (typeof window !== 'undefined') window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
      } else {
        setTiktokLoginMsg(msg);
      }
    }
  }

  async function loadQuestions() {
    try {
      const res = await invoke<{ questions?: Question[] } | Question[]>('discover-best-questions');
      const q = Array.isArray(res) ? res : (res.questions || []);
      setQuestions(q);
      setActionMsg(`${q.length} questions loaded.`);
    } catch (e) {
      setActionMsg((e as Error).message);
    }
  }

  async function scheduleCurated(post: { content?: string; platform?: string }) {
    if (!post.content) return;
    setActionMsg('');
    try {
      const accs = await invoke<Array<{ id: string; platform: string }>>('get-linked-accounts');
      const acc = Array.isArray(accs) ? accs[0] : undefined;
      if (!acc) {
        setActionMsg('Link an account in Account Hub to schedule posts.');
        return;
      }
      await invoke('schedule-post', {
        platform: post.platform || acc.platform,
        accountId: acc.id,
        content: post.content,
        scheduleTime: new Date(Date.now() + 86400000).toISOString(),
      });
      setActionMsg('Post scheduled for tomorrow.');
      refresh();
    } catch (e) {
      setActionMsg(`Schedule failed: ${(e as Error).message || 'unknown error'}`);
    }
  }

  const onDashboardTab = (id: string) => {
    setTabAndUrl(id);
  };
  const isActionError = /fail|error|unable|could not|invalid|empty|required|link an account|select a post|unavailable/i.test(actionMsg);
  const feedPlatforms = platformBreakdown(feed);
  const workerTasks = asArray<{ action?: string; platform?: string }>(worker.tasks);
  const taskBars = workerTasks.slice(0, 6).map((t, i) => ({
    label: (t.platform || 'T').slice(0, 4),
    value: 6 - i,
    color: i % 2 ? '#a855f7' : '#38bdf8',
  }));
  const qaPlatforms = platformBreakdown(questions.map((q) => ({ platform: q.platform || 'Q' })));
  const domainError = typeof (domain as { error?: string }).error === 'string' ? (domain as { error: string }).error : '';
  const hasDomainMetrics =
    (domain as { da?: number }).da != null
    || (domain as { data?: { mozDA?: number } }).data?.mozDA != null
    || (domain as { success?: boolean }).success === true;

  return (
    <div>
      {/* Top: Today's outcome + Imperialism Center */}
      <PageShell
        title={campaign.brandName || 'Dashboard'}
        subtitle={campaign.domain ? `${campaign.domain}` : undefined}
        eyebrow="Dashboard"
        useFocusSubtitle={false}
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <Link
              href="/download"
              className="btn"
              data-testid="dashboard-download-desktop"
              style={{
                borderColor: 'rgba(56, 189, 248, 0.48)',
                background: 'rgba(14, 165, 233, 0.14)',
                color: '#e0f2fe',
                textDecoration: 'none',
                fontWeight: 600,
              }}
            >
              ⬇ Download Desktop App
            </Link>
            <button type="button" className="btn" onClick={() => refresh(false)} disabled={loading}>Quick Refresh</button>
            <button type="button" className="btn primary" onClick={() => refresh(true)} disabled={loading || feedLoading}>
              {loading || feedLoading ? 'Scanning…' : 'Full Scan'}
            </button>
          </div>
        }
        focusStats={{
          Drafts: stats.aiDrafts ?? 0,
          Leads: stats.leadsGenerated ?? 0,
          Queue: engagementQueue.length,
        }}
        onFocusAction={(a) => {
          if (a.label === 'Full Scan') refresh(true);
        }}
        onFocusTab={setTabAndUrl}
      />

      <ManageableTabNav
        pageId="dashboard"
        catalog={dashboardTabs}
        active={tab}
        onChange={onDashboardTab}
        grouped
        focusTabIds={dashboardFocusTabs}
        collapseGroups={dashboardCollapseGroups}
      />

      {loadError && (
        <div role="alert" className="card" style={{ marginBottom: 12, borderColor: '#ef4444' }}>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>
            {loadError} Try{' '}
            <button type="button" className="btn" onClick={() => refresh(false)} disabled={loading}>
              {loading ? 'Refreshing…' : 'Quick Refresh'}
            </button>
            {' '}or log out and back in if this persists.
          </p>
        </div>
      )}

      {actionMsg && (
        <div
          role={isActionError ? 'alert' : 'status'}
          aria-live="polite"
          className="card"
          style={{
            marginBottom: 12,
            borderColor: isActionError ? '#f59e0b' : '#10b981',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <p style={{ margin: 0, fontSize: '0.9rem' }}>{actionMsg}</p>
          <button
            type="button"
            className="btn"
            style={{ padding: '2px 8px', fontSize: '0.75rem', flexShrink: 0 }}
            aria-label="Dismiss message"
            title="Dismiss message"
            onClick={() => setActionMsg('')}
          >
            ×
          </button>
        </div>
      )}

      {tab === 'worker' && <ChiefOfStaffMissionControl />}

      {tab === 'overview' && (
        <>
        <CommandHomeStrip />
        <StudioHomeSection campaignName={campaign.brandName} />
        <DashboardKnowledgeCard />

        <StudioAnalyticsBand />
        <ResearchLibraryPanel surface="dashboard" />
        <MultiAccountOperationsPanel surface="dashboard" />

        {/* Competitor Reports anchor bar — module navigation lives in the Sidebar and Command Home Quick Links */}
        <div
          className="card"
          style={{
            marginBottom: 16,
            borderRadius: 14,
            border: '1px solid rgba(56, 189, 248, 0.28)',
            background: 'rgba(7, 17, 36, 0.92)',
            padding: '12px 16px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div>
            <span
              style={{
                display: 'block',
                fontSize: 10.5,
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                color: '#fbbf24',
                fontWeight: 700,
              }}
            >
              Competitor Intelligence &amp; White-Label Reports
            </span>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#e2e8f0', marginTop: 2 }}>
              Benchmark competitors, best-time heatmaps, and scheduled PDF reports below
            </div>
          </div>
          <a
            href="#imperial-analytics-suite"
            style={{
              padding: '7px 13px',
              borderRadius: 8,
              background: '#fbbf24',
              color: '#020617',
              fontSize: 12,
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Jump to Competitor Reports ↓
          </a>
        </div>

        <PredictiveMotivationPanel status={setup as Record<string, unknown>} />
        <CampaignMasteryPanel />
        <WeeklyGrowthStoryPanel />

        <SectionLivePanel section="dashboard" className="dash-section-live" />

        {isSurfaceEnabled('dashboard') && accounts[0] && (
          <div className="card" style={{ marginBottom: '1rem' }}>
            <IntelligenceRecommendations
              account={accounts[0]}
              settings={settings}
              title="Account intelligence — recommended next actions"
              maxItems={3}
            />
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 12,
            marginBottom: 12,
          }}
        >
          <DataPanel title="Campaign Pulse" live>
            <p style={{ color: '#e2e8f0', fontSize: '0.95rem', margin: '0 0 8px' }}>
              <strong>{campaign.brandName || 'Campaign'}</strong> · {campaign.domain || 'no domain'}
            </p>
            <SparkRow items={[
              { label: 'Mode', value: stats.autoRulesEnabled ? 'Auto' : 'Manual', status: stats.autoRulesEnabled ? 'ok' : 'warn' },
              { label: 'Setup', value: String(setup.nextStep ?? '—') },
              { label: 'Queue', value: engagementQueue.length, status: engagementQueue.length ? 'warn' : 'ok' },
              { label: 'Worker', value: worker.running || worker.isRunning ? 'Active' : 'Idle', status: (worker.running || worker.isRunning) ? 'ok' : 'off' },
            ]} />
            <p style={{ color: '#94a3b8', fontSize: '0.85rem', marginTop: 12, marginBottom: 0 }}>
              {worker.statusString || stats.workerStatus || 'Worker idle'}
              {' · '}
              <Link href="/settings?tab=live-probes" style={{ color: '#38bdf8' }}>API health → Live Audit</Link>
            </p>
          </DataPanel>
          <DataPanel title="Topic analysis" live>
            {trending.slice(0, 4).map((t, i) => (
              <div key={`${t.platform || 'trend'}-${t.topic}-${i}`} style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem' }}>
                  {t.platform && <span className="badge" style={{ marginRight: 6 }}>{t.platform}</span>}
                  {t.topic}
                </span>
                <button type="button" className="btn" style={{ padding: '2px 8px', fontSize: '0.7rem' }} onClick={() => analyzeTopic(t.topic || '', t.platform || 'Twitter')}>Analyze</button>
              </div>
            ))}
            {!trending.length && <p className="settings-panel-desc">Live trends from X, TikTok, LinkedIn, Instagram, Facebook, and YouTube.</p>}
            {topicAnalysis && <div className="post-card" style={{ marginTop: 8, fontSize: '0.85rem' }}>{topicAnalysis}</div>}
          </DataPanel>
          <DataPanel title="Live Headlines" live>
            {news.map((n, i) => (
              <div key={i} style={{ marginBottom: 8, fontSize: '0.85rem' }}>
                {n.url ? <a href={n.url} target="_blank" rel="noreferrer">{n.title}</a> : n.title}
                {n.source && <span style={{ color: '#64748b', fontSize: '0.7rem', marginLeft: 6 }}>{n.source}</span>}
              </div>
            ))}
          </DataPanel>
        </div>

        <div style={{ marginBottom: 12 }}>
          <DataPanel title="Daily Social Trends LIVE" live>
            <div className="dash-social-trends-header">
              <p className="settings-panel-desc" style={{ margin: 0 }}>
                Today&apos;s topics and hashtags — live from X, TikTok Creative Center, LinkedIn News, and web discovery
              </p>
              <div className="dash-social-trends-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => refreshSocialTrends(true)}
                  disabled={socialTrendsLoading}
                >
                  {socialTrendsLoading ? 'Refreshing…' : 'Refresh trends'}
                </button>
                <button type="button" className="btn btn-sm" onClick={openTikTokTrendsLogin}>
                  Open TikTok login
                </button>
              </div>
            </div>
            {tiktokLoginMsg && (
              <p className="settings-panel-desc" style={{ margin: '8px 0 0', color: '#38bdf8' }}>{tiktokLoginMsg}</p>
            )}
            <div className="dash-social-trends-grid">
              {DAILY_SOCIAL_PLATFORMS.map((platform) => {
                const items = socialTrends.filter((t) => t.platform === platform);
                const tiktokLoginRequired = platform === 'TikTok' && socialTrendsMeta.tiktokNeedsLogin;
                return (
                  <div key={platform} className="dash-social-trends-col">
                    <h4 className="dash-social-trends-platform">{platform}</h4>
                    {items.length ? items.map((t, i) => (
                      <div key={`${platform}-${t.topic}-${i}`} className="dash-social-trend-item">
                        <span className={`dash-social-trend-tag ${t.type === 'hashtag' ? 'is-hashtag' : ''}`}>
                          {t.topic}
                        </span>
                        <span className="dash-social-trend-meta">{t.momentum || t.searchVolume || 'Live'}</span>
                        {t.url ? (
                          <a href={t.url} target="_blank" rel="noopener noreferrer" className="dash-social-trend-link">Open</a>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '2px 6px', fontSize: '0.68rem' }}
                            onClick={() => analyzeTopic(t.topic || '', platform)}
                          >
                            Analyze
                          </button>
                        )}
                      </div>
                    )) : (
                      <p className="settings-panel-desc" style={{ margin: 0, fontSize: '0.78rem' }}>
                        {socialTrendsLoading
                          ? 'Scanning…'
                          : tiktokLoginRequired
                            ? 'Log in via Open TikTok login, then refresh.'
                            : 'No live trends yet — try Refresh trends.'}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            {!socialTrends.length && !socialTrendsLoading && (
              <p className="settings-panel-desc" style={{ marginBottom: 0, marginTop: 8 }}>
                X and LinkedIn use live browser scraping. TikTok uses Creative Center (login once). Other platforms use SerpAPI or web search when keys are configured.
              </p>
            )}
          </DataPanel>
        </div>
      </>
      )}

      {tab === 'feed' && (
        <div className="grid grid-2">
          {feedPlatforms.length > 0 && (
            <DataPanel title="Engagement by Platform" live>
              <BarChart items={feedPlatforms} />
              <SparkRow items={[
                { label: 'Posts', value: feed.length },
                { label: 'Engageable', value: feed.filter(isEngageablePost).length, status: 'ok' },
                { label: 'Queued', value: engagementQueue.filter((q) => q.status === 'queued').length, status: 'warn' },
              ]} />
            </DataPanel>
          )}
          <DataPanel title={`Live Feed (${feed.length})`} live>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>{feedLoading ? 'Streaming…' : 'Real-time discovery'}</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <select className="input" style={{ width: 'auto', padding: '4px 8px' }} value={feedPlatform} onChange={(e) => { setFeedPlatform(e.target.value); }}>
                  {['All', 'Twitter', 'Reddit', 'LinkedIn', 'News'].map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
                <select className="input" style={{ width: 'auto', padding: '4px 8px' }} value={feedSort} onChange={(e) => { setFeedSort(e.target.value); }}>
                  {['recent', 'engagement', 'relevance'].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <FetchProfilesPanel currentFilters={currentFetchFilters} onApply={applyFetchProfile} />
              </div>
            </div>
            {feed.length === 0 && <p style={{ color: '#94a3b8' }}>No posts yet — add keywords in Setup or run Full Auto Search.</p>}
            {feed.map((p, i) => {
              const engageable = isEngageablePost(p);
              return (
              <div key={i} className="post-card">
                <div className="post-meta">
                  <span className="badge">{p.platform}</span>
                  <span className={engageable ? 'status-ok' : 'status-partial'} style={{ fontSize: '0.7rem' }}>
                    {engageable ? 'API engageable' : 'View only'}
                  </span>
                  {p.author && <span>{p.author}</span>}
                  {p.matchedKeyword && <span style={{ color: '#64748b' }}>#{p.matchedKeyword}</span>}
                </div>
                <div>{(p.content || '').slice(0, 280)}</div>
                {(p.stats?.likes || p.stats?.comments) ? (
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4 }}>
                    {p.stats.likes ?? 0} likes · {p.stats.comments ?? 0} comments
                  </div>
                ) : null}
                <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn primary" onClick={() => draftReply(p)}>Draft Reply</button>
                  <button type="button" className="btn" onClick={() => setExplorerPost(p)}>View Post</button>
                  {engageable ? (
                    <>
                      <button type="button" className="btn" onClick={() => engage('like', p)}>Like</button>
                      <button type="button" className="btn" onClick={() => engage('share', p)}>Share</button>
                    </>
                  ) : null}
                  {p.url && <a href={p.url} target="_blank" rel="noreferrer">Open →</a>}
                </div>
              </div>
            );})}
          </DataPanel>
          <DataPanel title={`Engagement Queue (${engagementQueue.length})`} live>
            {engagementQueue.length === 0 && <p style={{ color: '#94a3b8', fontSize: '0.85rem' }}>Queued likes/replies appear here when live API is unavailable.</p>}
            {engagementQueue.slice(0, 5).map((q) => (
              <div key={q.id} className="post-card" style={{ fontSize: '0.8rem' }}>
                <span className="badge">{q.platform}</span> {q.action} — <span className={q.status === 'completed' ? 'status-ok' : 'status-partial'}>{q.status}</span>
                <div style={{ color: '#64748b', marginTop: 4 }}>{(q.content || '').slice(0, 80)}</div>
                {q.error && <div style={{ color: '#f59e0b', marginTop: 4 }}>{q.error}</div>}
              </div>
            ))}
            {engagementQueue.some((q) => q.status === 'queued') && (
              <button type="button" className="btn" style={{ marginTop: 8 }} onClick={async () => {
                try {
                  const r = await invoke<{ retried?: number; results?: Array<{ success: boolean; error?: string }> }>('retry-engagement-queue');
                  const ok = r.results?.filter((x) => x.success).length ?? 0;
                  setActionMsg(`Retried ${r.retried ?? 0} queued actions — ${ok} succeeded.`);
                  refresh(false);
                } catch (e) {
                  setActionMsg(`Retry failed: ${(e as Error).message || 'unknown error'}`);
                }
              }}>Retry Queued</button>
            )}
          </DataPanel>
          <DataPanel title="AI Draft Reply">
            {selectedPost && <p style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Replying on {selectedPost.platform}</p>}
            <textarea className="input" rows={10} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Draft a reply…" />
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn primary" onClick={() => engage('reply')}>Save & Engage</button>
              <button type="button" className="btn" onClick={() => engage('share')}>Share</button>
              <button type="button" className="btn" onClick={async () => {
                if (!draft.trim()) {
                  setActionMsg('Draft is empty — write or generate a reply first.');
                  return;
                }
                try {
                  await invoke('save-ai-reply', { originalPost: selectedPost?.content || '', replyContent: draft, platform: selectedPost?.platform || 'Twitter', status: 'draft' });
                  setActionMsg('Draft saved to AI Replies inbox.');
                  refresh();
                } catch (e) {
                  setActionMsg(`Save draft failed: ${(e as Error).message || 'unknown error'}`);
                }
              }}>Save Draft Only</button>
            </div>
          </DataPanel>
        </div>
      )}

      {tab === 'growth' && (
        <div className="grid grid-2">
          <DataPanel title="Growth Pipeline" live>
            <SparkRow items={[
              { label: 'Leads', value: leads.length, status: leads.length ? 'ok' : 'warn' },
              { label: 'Curated', value: curatedPosts.length },
              { label: 'RSS', value: fanpage.rssUrl ? 1 : 0, status: fanpage.rssUrl ? 'ok' : 'off' },
            ]} />
            <BarChart items={[
              { label: 'Leads', value: leads.length, color: '#22c55e' },
              { label: 'Curated', value: curatedPosts.length, color: '#38bdf8' },
              { label: 'Keywords', value: stats.activeKeywords ?? 0, color: '#a855f7' },
            ]} maxHeight={100} />
          </DataPanel>
          <InvokePanel title="Reddit Prospector" channel="scan-reddit-now" buttonLabel="Scan Now" renderResult={(d) => {
            const l = asArray((d as { leads?: unknown[] })?.leads ?? d);
            setLeads(l);
            return <p>{l.length} leads captured</p>;
          }} />
          <InvokePanel title="Fan Acquisition" channel="run-fan-acquisition-now" buttonLabel="Run" />
          <InvokePanel title="Hands-Free Fanpage" channel="run-fanpage-hands-free-now" buttonLabel="Run Cycle" />
          <InvokePanel title="RSS Curate" channel="curate-from-rss" args={[{ rssUrl: String(fanpage.rssUrl || 'https://feeds.feedburner.com/TechCrunch'), numItems: 2 }]} buttonLabel="Curate" renderResult={(d) => {
            const posts = asArray<{ content?: string; platform?: string }>((d as { posts?: unknown[] })?.posts ?? d);
            setCuratedPosts(posts);
            return <p>{posts.length} curated posts ready</p>;
          }} />
          <div className="card">
            <h3>Fanpage Automation</h3>
            <label className="ac-check"><input type="checkbox" checked={!!(fanpage as { handsFree?: boolean }).handsFree} onChange={async (e) => {
              const prev = fanpage;
              const next = { ...fanpage, handsFree: e.target.checked, enabled: true };
              setFanpage(next);
              try {
                await invoke('save-fanpage-settings', next);
              } catch (err) {
                setFanpage(prev);
                setActionMsg(`Could not save fanpage setting: ${(err as Error).message}`);
              }
            }} /> Hands-free growth mode</label>
            <label className="ac-check"><input type="checkbox" checked={(fanpage as { autoPost?: boolean }).autoPost !== false} onChange={async (e) => {
              const prev = fanpage;
              const next = { ...fanpage, autoPost: e.target.checked };
              setFanpage(next);
              try {
                await invoke('save-fanpage-settings', next);
              } catch (err) {
                setFanpage(prev);
                setActionMsg(`Could not save fanpage setting: ${(err as Error).message}`);
              }
            }} /> Auto-post curated RSS content</label>
            <label className="ac-check"><input type="checkbox" checked={(fanpage as { targetedFan?: boolean }).targetedFan !== false} onChange={async (e) => {
              const prev = fanpage;
              const next = { ...fanpage, targetedFan: e.target.checked };
              setFanpage(next);
              try {
                await invoke('save-fanpage-settings', next);
              } catch (err) {
                setFanpage(prev);
                setActionMsg(`Could not save fanpage setting: ${(err as Error).message}`);
              }
            }} /> Targeted fan acquisition</label>
            <input className="input" placeholder="RSS feed URL" value={String((fanpage as { rssUrl?: string }).rssUrl || (fanpage as { rssUrls?: string[] }).rssUrls?.[0] || '')} onChange={(e) => setFanpage({ ...fanpage, rssUrls: [e.target.value], rssUrl: e.target.value })} style={{ marginTop: 8 }} />
            <input className="input" placeholder="Acquisition keywords (comma-separated)" value={((fanpage as { acquisitionKeywords?: string[] }).acquisitionKeywords || []).join(', ')} onChange={(e) => setFanpage({ ...fanpage, acquisitionKeywords: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} style={{ marginTop: 8 }} />
            <button type="button" className="btn primary" style={{ marginTop: 8 }} onClick={async () => {
              try {
                await invoke('save-fanpage-settings', fanpage);
                setActionMsg('Fanpage settings saved.');
              } catch (err) {
                setActionMsg(`Save fanpage settings failed: ${(err as Error).message}`);
              }
            }}>Save Fanpage Settings</button>
          </div>
          <InvokePanel title="Fanpage Metrics" channel="get-fanpage-metrics" args={[[]]} buttonLabel="Load" />
          <div className="card">
            <h3>Leads ({leads.length})</h3>
            {!leads.length && (
              <p style={{ color: '#94a3b8', fontSize: '0.85rem', margin: 0 }}>
                No leads captured yet — click Scan Now in Reddit Prospector to discover opportunities.
              </p>
            )}
            {leads.slice(0, 5).map((l, i) => {
              const rec = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
              const title = String(rec.title || rec.name || rec.handle || rec.author || rec.content || '').slice(0, 140);
              const platform = rec.platform ? String(rec.platform) : '';
              const summary = rec.content && rec.content !== title ? String(rec.content).slice(0, 180) : (rec.snippet ? String(rec.snippet).slice(0, 180) : '');
              const url = typeof rec.url === 'string' && /^https?:\/\//i.test(rec.url) ? rec.url : '';
              return (
                <div key={String(rec.id || rec.url || i)} className="post-card" style={{ fontSize: '0.82rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <strong>{title || `Lead #${i + 1}`}</strong>
                    {platform && <span className="badge">{platform}</span>}
                  </div>
                  {summary && <p style={{ margin: '4px 0 0', color: '#cbd5e1', fontSize: '0.78rem' }}>{summary}</p>}
                  {url && <a href={url} target="_blank" rel="noreferrer" style={{ display: 'inline-block', marginTop: 4, fontSize: '0.76rem' }}>Open lead →</a>}
                </div>
              );
            })}
          </div>
          {curatedPosts.length > 0 && (
            <div className="card">
              <h3>Curated Posts — Schedule</h3>
              {curatedPosts.map((p, i) => (
                <div key={i} className="post-card">
                  <div>{(p.content || '').slice(0, 200)}</div>
                  <button type="button" className="btn primary" style={{ marginTop: 8 }} onClick={() => scheduleCurated(p)}>Schedule Tomorrow</button>
                </div>
              ))}
            </div>
          )}
          <DataPanel title="Q&A Discovery" live>
            <SparkRow items={[
              { label: 'Questions', value: questions.length, status: questions.length ? 'ok' : 'warn' },
              { label: 'Platforms', value: qaPlatforms.length },
              { label: 'Drafts', value: stats.aiDrafts ?? 0 },
            ]} />
            {qaPlatforms.length > 0 && <BarChart items={qaPlatforms} maxHeight={90} />}
            <button type="button" className="btn primary" style={{ marginTop: 12 }} onClick={loadQuestions}>Auto-Discover Questions</button>
          </DataPanel>
          <InvokePanel title="Discover Best Questions" channel="discover-best-questions" buttonLabel="Discover" renderResult={(d) => {
            const q = asArray<Question>((d as { questions?: Question[] })?.questions ?? d);
            setQuestions(q);
            return <p>{q.length} questions found</p>;
          }} />
          <div style={{ gridColumn: '1 / -1' }}><QaSettingsPanel /></div>
          <div style={{ gridColumn: '1 / -1' }}>
            <DataPanel title={`Q&A Queue (${questions.length})`} live>
              {questions.slice(0, 8).map((q, i) => (
                <div key={i} className="post-card">
                  <span className="badge">{q.platform}</span>
                  <div>{(q.content || '').slice(0, 200)}</div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn" onClick={async () => {
                      try {
                        const res = await invoke<{ formatted?: string; answer?: string }>('compose-qa-answer', { question: q });
                        setDraft(res.formatted || res.answer || '');
                        setActionMsg('Answer composed and loaded in your draft editor.');
                        setTabAndUrl('feed');
                      } catch (err) {
                        setActionMsg(`Compose answer failed: ${(err as Error).message || 'unknown error'}`);
                      }
                    }}>Compose Answer</button>
                    {q.url && <a href={q.url} target="_blank" rel="noreferrer">Open →</a>}
                  </div>
                </div>
              ))}
            </DataPanel>
          </div>
        </div>
      )}

      {tab === 'worker' && (
        <div className="grid grid-2">
          <DataPanel title="Background Worker" live>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <RingChart percent={worker.running || worker.isRunning ? 85 : 15} label="Activity" color={(worker.running || worker.isRunning) ? '#22c55e' : '#64748b'} />
              <div>
                <p style={{ color: worker.running || worker.isRunning ? '#10b981' : '#94a3b8', margin: 0 }}>
                  {worker.statusString || ((worker.running || worker.isRunning) ? 'Running' : 'Idle')}
                </p>
                <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '4px 0 0' }}>{worker.pendingTasks ?? workerTasks.length} pending tasks</p>
              </div>
            </div>
            {taskBars.length > 0 && <BarChart items={taskBars} maxHeight={90} />}
            <div style={{ marginTop: 12, fontSize: '0.75rem', color: '#94a3b8', maxHeight: 100, overflow: 'auto' }}>
              {workerTasks.slice(0, 5).map((t, i) => (
                <div key={i} style={{ marginBottom: 4 }}>• {(t as { action?: string }).action || 'Task'} <span className="badge">{(t as { platform?: string }).platform}</span></div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <button type="button" className="btn primary" onClick={async () => {
                try {
                  const r = await invoke<Record<string, unknown>>('trigger-full-auto-search');
                  setActionMsg(`Full auto search started — ${typeof r?.message === 'string' ? r.message : 'running in background'}.`);
                  refresh();
                } catch (err) {
                  setActionMsg(`Full auto search failed: ${(err as Error).message || 'unknown error'}`);
                }
              }}>Full Auto Search</button>
              <button type="button" className="btn" onClick={async () => {
                try {
                  await invoke('start-worker');
                  setActionMsg('Background worker started.');
                  refresh();
                } catch (err) {
                  setActionMsg(`Start worker failed: ${(err as Error).message || 'unknown error'}`);
                }
              }}>Start</button>
              <button type="button" className="btn" onClick={async () => {
                try {
                  await invoke('stop-worker');
                  setActionMsg('Background worker stopped.');
                  refresh();
                } catch (err) {
                  setActionMsg(`Stop worker failed: ${(err as Error).message || 'unknown error'}`);
                }
              }}>Stop</button>
            </div>
          </DataPanel>
          <InvokePanel title="Watched Monitors" channel="get-watched-monitors" buttonLabel="Refresh" />
          <InvokePanel title="Auto Search Settings" channel="get-auto-search-settings" buttonLabel="Load" />
        </div>
      )}

      {tab === 'analytics' && (
        <>
          <GrowthInsightsPanel />
          {isPlatformAdmin && (
            <div style={{ marginBottom: 16 }}>
              <AdminTrafficPanel />
            </div>
          )}
          <div className="grid grid-2">
            <DataPanel title={`Domain Authority — ${campaign.domain || '—'}`} live>
              {hasDomainMetrics ? (
                <>
                  <BarChart items={[
                    { label: 'DA', value: Number((domain as { da?: number }).da ?? (domain as { data?: { mozDA?: number } }).data?.mozDA) || 0, color: '#38bdf8' },
                    { label: 'PA', value: Number((domain as { pa?: number }).pa ?? (domain as { data?: { mozPA?: number } }).data?.mozPA) || 0, color: '#a855f7' },
                    { label: 'TF', value: Number((domain as { trustFlow?: number }).trustFlow) || 0, color: '#22c55e' },
                    { label: 'CF', value: Number((domain as { citationFlow?: number }).citationFlow) || 0, color: '#f59e0b' },
                  ]} />
                  <SparkRow items={[
                    { label: 'DA', value: (domain as { da?: number }).da ?? (domain as { data?: { mozDA?: number } }).data?.mozDA ?? '—' },
                    { label: 'PA', value: (domain as { pa?: number }).pa ?? (domain as { data?: { mozPA?: number } }).data?.mozPA ?? '—' },
                    { label: 'Replies', value: (projectMetrics as { repliesDraft?: number }).repliesDraft ?? 0 },
                    { label: 'Leads', value: (projectMetrics as { leads?: number }).leads ?? 0 },
                  ]} />
                </>
              ) : domainError ? (
                <p style={{ color: '#f59e0b', fontSize: '0.85rem' }}>
                  Domain metrics unavailable: {domainError}. Add your DomDetailer API key in Settings → API Keys, then run Full Scan.
                </p>
              ) : !campaign.domain ? (
                <p style={{ color: '#94a3b8', fontSize: '0.85rem' }}>Set a campaign domain in Setup Wizard to load domain authority.</p>
              ) : (
                <p style={{ color: '#94a3b8', fontSize: '0.85rem' }}>No domain metrics yet — run Full Scan or check DomDetailer in Integrations.</p>
              )}
            </DataPanel>
            <DataPanel title="Project Performance" live>
              <BarChart items={[
                { label: 'Drafts', value: (projectMetrics as { repliesDraft?: number }).repliesDraft ?? stats.aiDrafts ?? 0, color: '#a855f7' },
                { label: 'Sent', value: (projectMetrics as { repliesSent?: number }).repliesSent ?? 0, color: '#22c55e' },
                { label: 'Leads', value: (projectMetrics as { leads?: number }).leads ?? stats.leadsGenerated ?? 0, color: '#f59e0b' },
                { label: 'Posts', value: stats.totalPosts ?? 0, color: '#38bdf8' },
              ]} />
            </DataPanel>
            <InvokePanel title="Export Data" channel="export-data" buttonLabel="Export Snapshot" />
            <InvokePanel title="Stock Photo Search" channel="search-stock-photo" args={['marketing technology']} buttonLabel="Search" renderResult={(d) => {
              const img = (d as { imageUrl?: string; source?: string }).imageUrl;
              const src = (d as { source?: string }).source;
              return img ? (
                <div>
                  {src && <p style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Source: {src}</p>}
                  <img src={img} alt="Stock photo search preview" style={{ maxWidth: '100%', borderRadius: 8 }} />
                </div>
              ) : <p>No image returned</p>;
            }} />
            <InvokePanel title="Serp Research" channel="serp-search" args={['social media automation']} buttonLabel="Search" />
          </div>
        </>
      )}

      <PostExplorerModal
        post={explorerPost}
        onClose={() => setExplorerPost(null)}
        onDraft={(text) => {
          setDraft(text);
          if (explorerPost) setSelectedPost(explorerPost);
        }}
      />

      {tab === 'overview' && (
        <div id="imperial-analytics-suite" style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <CompetitorReportsPanel />
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={
      <div className="dash-loading" style={{ minHeight: '40vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: '#94a3b8', fontSize: '0.9rem' }}>Loading dashboard…</p>
      </div>
    }>
      <DashboardPageInner />
    </Suspense>
  );
}