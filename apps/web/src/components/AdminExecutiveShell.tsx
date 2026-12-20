'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Blocks,
  ChartNoAxesCombined,
  LayoutDashboard,
  Package,
  RefreshCw,
  Settings,
  Users,
  UsersRound,
} from '@/components/ui/app-dashboard-shell-utils/icons';
import {
  AppDashboardShell,
  type DashboardNavGroup,
  type DashboardOrder,
  type DashboardPoint,
  type DashboardRange,
  type DashboardSeries,
  type OrderStatus,
} from '@/components/ui/app-dashboard-shell';
import { AdminDirectoryPanel } from '@/components/AdminDirectoryPanel';
import { AdminTrafficPanel } from '@/components/AdminTrafficPanel';
import { AdminAiProvidersPanel } from '@/components/AdminAiProvidersPanel';
import { AdminLiveDataGatewayPanel } from '@/components/AdminLiveDataGatewayPanel';
import { SectionLivePanel } from '@/components/SectionLivePanel';
import { LiveGuideRedirectPanel } from '@/components/LiveGuideRedirectPanel';
import { apiFetch, auth, invoke } from '@/lib/api';

type DirectoryMember = {
  id?: string;
  email?: string;
  name?: string | null;
  role?: string;
};

type DirectoryOrg = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  createdAt?: string;
  memberCount: number;
  members?: DirectoryMember[];
  billing?: {
    plan?: string;
    planName?: string;
    price?: number | null;
    priceLabel?: string;
    status?: string;
    billingEmail?: string;
    nextBillingDate?: string;
    paymentProvider?: string;
  };
  projects: Array<{ id: string; name: string }>;
};

type DirectoryPayload = {
  summary?: {
    userCount?: number;
    orgCount?: number;
    projectCount?: number;
    generatedAt?: string;
  };
  users?: Array<{ id: string; email: string; name?: string | null; createdAt?: string; isAdmin?: boolean }>;
  organizations?: DirectoryOrg[];
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];


const PLAN_PRICES_USD: Record<string, number> = {
  starter: 49,
  growth: 149,
  enterprise: 499,
};

function orgMonthlyUsd(org: DirectoryOrg): number {
  const status = String(org.billing?.status || 'active').toLowerCase();
  if (status === 'canceled' || status === 'suspended') return 0;
  if (typeof org.billing?.price === 'number' && Number.isFinite(org.billing.price) && org.billing.price > 0) {
    return org.billing.price;
  }
  const planKey = String(org.billing?.plan || org.plan || 'starter').toLowerCase();
  return PLAN_PRICES_USD[planKey] ?? 49;
}

function mapBillingStatus(raw?: string): OrderStatus {
  const s = String(raw || 'active').toLowerCase();
  if (s === 'active' || s === 'paid') return 'paid';
  if (s === 'trialing' || s === 'pending' || s === 'incomplete') return 'pending';
  if (s === 'suspended' || s === 'past_due' || s === 'refunded') return 'refunded';
  return 'failed';
}

function toIsoDate(input?: string): string {
  if (!input) return new Date().toISOString().slice(0, 10);
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function flatSpark(value: number) {
  const n = Math.max(0, Math.round(value));
  return Array.from({ length: 12 }, () => n);
}

function buildLiveSeries(
  range: DashboardRange,
  directory: DirectoryPayload | null,
  anchorMs: number,
): DashboardSeries {
  const orgs = directory?.organizations || [];
  const summary = directory?.summary || {};
  const userCount = summary.userCount ?? directory?.users?.length ?? 0;
  const orgCount = summary.orgCount ?? orgs.length;

  const activeOrgs = orgs.filter((o) => {
    const s = String(o.billing?.status || 'active').toLowerCase();
    return s === 'active' || s === 'trialing';
  });
  const liveMrr = activeOrgs.reduce((sum, o) => sum + orgMonthlyUsd(o), 0);
  const activeRate = orgCount > 0 ? Math.round((activeOrgs.length / orgCount) * 10000) / 100 : 100;

  const periodRevenue = Math.round(liveMrr);
  const today = new Date(anchorMs);
  const todayLabel = `${MONTHS[today.getUTCMonth()]} ${today.getUTCDate()}, ${today.getUTCFullYear()}`;
  const points: DashboardPoint[] = [{
    label: todayLabel,
    tick: 'Today',
    current: periodRevenue,
    previous: periodRevenue,
  }];
  void range;

  const tierTotals: Record<string, number> = {
    'Growth ($149/mo)': 0,
    'Starter ($49/mo)': 0,
    'Enterprise (Custom)': 0,
    'Trialing / Pending': 0,
  };
  for (const org of orgs) {
    const status = String(org.billing?.status || 'active').toLowerCase();
    const planKey = String(org.billing?.plan || org.plan || 'starter').toLowerCase();
    const usd = orgMonthlyUsd(org);
    if (status === 'trialing') {
      tierTotals['Trialing / Pending'] += usd;
    } else if (planKey === 'enterprise') {
      tierTotals['Enterprise (Custom)'] += usd;
    } else if (planKey === 'growth') {
      tierTotals['Growth ($149/mo)'] += usd;
    } else {
      tierTotals['Starter ($49/mo)'] += usd;
    }
  }

  const channels = Object.entries(tierTotals)
    .map(([label, value]) => ({ label, value }))
    .filter((c) => c.value > 0);

  if (channels.length === 0) {
    channels.push({ label: 'No saved plans', value: 0 });
  }

  return {
    points,
    kpis: [
      {
        id: 'mrr',
        label: 'Saved plan total',
        value: periodRevenue,
        previous: periodRevenue,
        format: 'currency',
        spark: flatSpark(periodRevenue),
      },
      {
        id: 'subscriptions',
        label: 'Active Subscriptions',
        value: activeOrgs.length,
        previous: activeOrgs.length,
        format: 'number',
        spark: flatSpark(activeOrgs.length),
      },
      {
        id: 'users',
        label: 'Registered Users',
        value: userCount,
        previous: userCount,
        format: 'number',
        spark: flatSpark(userCount),
      },
      {
        id: 'retention',
        label: 'Active Health Rate',
        value: activeRate,
        previous: activeRate,
        format: 'percent',
        spark: flatSpark(activeRate),
      },
    ],
    channels,
  };
}

export function AdminExecutiveShell() {
  const router = useRouter();
  const [directory, setDirectory] = useState<DirectoryPayload | null>(null);
  const [adminUser, setAdminUser] = useState<{ name: string; email: string }>({
    name: 'Platform Admin',
    email: 'admin@socialimperialism.com',
  });
  const [workspace, setWorkspace] = useState<{ name: string; plan: string }>({
    name: 'Social Imperialism',
    plan: 'Platform Admin',
  });
  const [activeIssuesCount, setActiveIssuesCount] = useState(0);
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [anchorMs] = useState<number>(() => Date.now());

  const loadTelemetry = useCallback(async (silent = false) => {
    if (silent) setSyncing(true);
    else setLoading(true);
    setLoadError('');

    // Load core directory metrics immediately without blocking on secondary calls.
    const dirPromise = (apiFetch('/api/admin/directory') as Promise<DirectoryPayload>)
      .then((dirData) => {
        if (dirData) setDirectory(dirData);
      })
      .catch((err) => {
        setLoadError((err as Error)?.message || 'Failed to load live admin directory.');
      })
      .finally(() => {
        setLoading(false);
        setSyncing(false);
      });

    // Hydrate admin profile independently (uses 5s cached auth.me()).
    auth.me()
      .then((meRaw) => {
        const me = meRaw as {
          user?: { name?: string; email?: string };
          organization?: { name?: string; plan?: string };
        };
        if (me?.user?.email) {
          setAdminUser({
            name: me.user.name || me.user.email.split('@')[0] || 'Platform Admin',
            email: me.user.email,
          });
        }
        if (me?.organization?.name) {
          setWorkspace({
            name: me.organization.name,
            plan: `${String(me.organization.plan || 'Enterprise').toUpperCase()} · Admin`,
          });
        }
      })
      .catch(() => {});

    // Hydrate open Issue Control badge independently so it never blocks the KPI cards.
    invoke('get-active-issues')
      .then((val) => {
        const list = Array.isArray(val)
          ? val
          : Array.isArray((val as { issues?: unknown[] })?.issues)
            ? (val as { issues: unknown[] }).issues
            : [];
        setActiveIssuesCount(list.length);
      })
      .catch(() => {});

    await dirPromise;
  }, []);

  useEffect(() => {
    loadTelemetry(false).catch(() => {});
  }, [loadTelemetry]);

  const orgs = directory?.organizations || [];
  const activeOrgsCount = useMemo(
    () =>
      orgs.filter((o) => {
        const s = String(o.billing?.status || 'active').toLowerCase();
        return s === 'active' || s === 'trialing';
      }).length,
    [orgs],
  );

  const orders = useMemo<DashboardOrder[]>(() => {
    return orgs.map((org) => {
      const planLabel = org.billing?.planName || org.plan || 'Starter';
      const provider = org.billing?.paymentProvider ? String(org.billing.paymentProvider).toUpperCase() : 'STRIPE';
      const email =
        org.billing?.billingEmail ||
        org.members?.[0]?.email ||
        'No billing email';
      return {
        id: (org.slug || org.id).slice(0, 18),
        customer: org.name,
        email,
        status: mapBillingStatus(org.billing?.status),
        channel: `${planLabel} · ${provider}`,
        date: toIsoDate(org.billing?.nextBillingDate || org.createdAt),
        amount: Math.round(orgMonthlyUsd(org) * 100),
      };
    });
  }, [orgs]);

  const getSeries = useCallback(
    (range: DashboardRange) => buildLiveSeries(range, directory, anchorMs),
    [directory, anchorMs],
  );

  const nav = useMemo<DashboardNavGroup[]>(
    () => [
      {
        label: 'Admin Command',
        items: [
          { id: 'overview', label: 'Executive Overview', icon: LayoutDashboard },
          {
            id: 'subscriptions',
            label: 'Subscriptions & Users',
            icon: Users,
            badge: orgs.length > 0 ? String(orgs.length) : undefined,
          },
          { id: 'ai-providers', label: 'AI Providers & Rules', icon: Package, badge: 'Live' },
          { id: 'live-data', label: 'Live Data & COGS', icon: ChartNoAxesCombined, badge: 'Capped' },
          { id: 'traffic', label: 'Traffic & SEO', icon: ChartNoAxesCombined },
          { id: 'guide', label: 'Live Guide & Health', icon: Blocks },
        ],
      },
      {
        label: 'Platform Shortcuts',
        items: [
          {
            id: 'jump-issues',
            label: 'Issue Control',
            icon: Bell,
            badge: activeIssuesCount > 0 ? String(activeIssuesCount) : undefined,
          },
          { id: 'jump-integrations', label: 'Integrations', icon: Package },
          { id: 'jump-settings', label: 'Billing & Settings', icon: Settings },
          { id: 'jump-account', label: 'My Account', icon: UsersRound },
        ],
      },
    ],
    [orgs.length, activeIssuesCount],
  );

  const handleNavigate = useCallback(
    (id: string) => {
      if (id === 'jump-issues') {
        router.push('/dashboard/issues');
        return;
      }
      if (id === 'jump-integrations') {
        router.push('/integrations');
        return;
      }
      if (id === 'jump-settings') {
        router.push('/settings');
        return;
      }
      if (id === 'jump-account' || id === 'customers') {
        router.push('/dashboard/users');
        return;
      }
      setActiveTab(id);
      if (id === 'overview') {
        loadTelemetry(true).catch(() => {});
      }
    },
    [router, loadTelemetry],
  );

  const quota = useMemo(() => {
    const total = Math.max(1, orgs.length);
    const pct = Math.min(100, Math.round((activeOrgsCount / total) * 100));
    const campaigns = directory?.summary?.projectCount ?? 0;
    return {
      label: 'Active workspaces',
      usedLabel: `${activeOrgsCount} / ${orgs.length} live`,
      percent: pct,
      note: `${campaigns} campaigns on file`,
    };
  }, [activeOrgsCount, orgs.length, directory?.summary?.projectCount]);

  const customSection = useMemo(() => {
    if (activeTab === 'subscriptions') {
      return <AdminDirectoryPanel />;
    }
    if (activeTab === 'ai-providers') {
      return <AdminAiProvidersPanel />;
    }
    if (activeTab === 'live-data') {
      return <AdminLiveDataGatewayPanel />;
    }
    if (activeTab === 'traffic') {
      return <AdminTrafficPanel />;
    }
    if (activeTab === 'guide') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <SectionLivePanel section="dashboard-admin" />
          <LiveGuideRedirectPanel />
        </div>
      );
    }
    return undefined;
  }, [activeTab]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          padding: '8px 14px',
          borderRadius: 12,
          border: '1px solid rgba(56, 189, 248, 0.2)',
          background: 'rgba(11, 20, 38, 0.72)',
          fontSize: 12.5,
          color: '#cbd5e1',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ color: '#38bdf8', fontWeight: 700 }}>LIVE ADMIN COMMAND</span>
          <span style={{ color: loadError ? '#fca5a5' : undefined }}>
            {loading
              ? 'Loading live workspace & billing metrics…'
              : loadError
                ? `Live telemetry error: ${loadError}`
                : `${directory?.summary?.orgCount ?? orgs.length} organizations · ${directory?.summary?.userCount ?? 0} users · ${directory?.summary?.projectCount ?? 0} campaigns`}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {activeTab !== 'subscriptions' && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setActiveTab('subscriptions')}
            >
              Manage Subscriptions &amp; Provision Client
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => loadTelemetry(true)}
            disabled={syncing}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw size={13} style={syncing ? { animation: 'spin 1s linear infinite' } : undefined} />
            {syncing ? 'Refreshing…' : 'Refresh Live Data'}
          </button>
        </div>
      </div>

      <AppDashboardShell
        workspace={workspace}
        user={adminUser}
        nav={nav}
        activeView={activeTab}
        onNavigate={handleNavigate}
        orders={orders}
        getSeries={getSeries}
        defaultRange="30d"
        theme="imperial"
        chartTitle="Saved plan total today"
        channelTitle="Revenue by Plan Tier"
        tableTitle="Client Workspaces & Subscriptions"
        searchPlaceholder="Search clients, plans, or emails"
        quota={quota}
        notificationsCount={activeIssuesCount}
        onNotificationsClick={() => router.push('/dashboard/issues')}
        onHelpClick={() => router.push('/support')}
        customSection={customSection}
      />
    </div>
  );
}
