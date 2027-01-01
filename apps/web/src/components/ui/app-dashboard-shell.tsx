'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type SVGProps,
} from 'react';
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Bell,
  Blocks,
  ChartArea,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Download,
  FileText,
  LayoutDashboard,
  LifeBuoy,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShoppingBag,
  Table2,
  Users,
  UsersRound,
  X,
} from '@/components/ui/app-dashboard-shell-utils/icons';
import {
  BlockButton,
  BlockDrawer,
  IconButton,
  InitialsAvatar,
  Kbd,
  blockRoot,
  focusRing,
  useAnnouncer,
  useAppBlockTheme,
  useBlockReducedMotion,
  useElementWidth,
  type AppBlockTheme,
} from '@/components/ui/app-dashboard-shell-utils/app-block-kit';
import { cn } from '@/lib/utils';
import './app-dashboard-shell.css';

/* ----------------------------------------------------------------------------------------------------------
 * Types
 * -------------------------------------------------------------------------------------------------------- */

export type DashboardRange = '7d' | '30d' | '90d' | '12m';

export type OrderStatus = 'paid' | 'pending' | 'refunded' | 'failed';

export interface DashboardOrder {
  id: string;
  customer: string;
  email: string;
  status: OrderStatus;
  channel: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** Minor units (cents). */
  amount: number;
}

export interface DashboardNavItem {
  id: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  badge?: string;
}

export interface DashboardNavGroup {
  label?: string;
  items: DashboardNavItem[];
}

export interface DashboardPoint {
  label: string;
  tick: string;
  current: number;
  previous: number;
}

export interface DashboardKpi {
  id: string;
  label: string;
  value: number;
  previous: number;
  format: 'currency' | 'number' | 'percent';
  lowerIsBetter?: boolean;
  spark: number[];
}

export interface DashboardSeries {
  points: DashboardPoint[];
  kpis: DashboardKpi[];
  channels: { label: string; value: number }[];
}

export interface DashboardQuota {
  label: string;
  usedLabel: string;
  percent: number;
  note: string;
}

export interface AppDashboardShellProps {
  workspace?: { name: string; plan: string };
  user?: { name: string; email: string };
  nav?: DashboardNavGroup[];
  defaultActive?: string;
  activeView?: string;
  onNavigate?: (id: string) => void;
  orders?: DashboardOrder[];
  getSeries?: (range: DashboardRange) => DashboardSeries;
  defaultRange?: DashboardRange;
  onRangeChange?: (range: DashboardRange) => void;
  defaultCollapsed?: boolean;
  currency?: string;
  locale?: string;
  theme?: AppBlockTheme;
  disableAnimation?: boolean;
  className?: string;
  /** Optional custom view content rendered inside the shell for non-overview admin tabs. */
  customSection?: ReactNode;
  /** Optional labels for Executive Admin adaptation. */
  chartTitle?: string;
  channelTitle?: string;
  tableTitle?: string;
  searchPlaceholder?: string;
  quota?: DashboardQuota;
  notificationsCount?: number;
  onNotificationsClick?: () => void;
  onExport?: () => void;
  onHelpClick?: () => void;
}

/* ----------------------------------------------------------------------------------------------------------
 * Default navigation & deterministic sample data
 * -------------------------------------------------------------------------------------------------------- */

export const DASHBOARD_NAV: DashboardNavGroup[] = [
  {
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'analytics', label: 'Analytics', icon: ChartNoAxesCombined },
      { id: 'orders', label: 'Subscriptions', icon: ShoppingBag },
      { id: 'customers', label: 'Users', icon: Users },
      { id: 'products', label: 'Campaigns', icon: Package },
      { id: 'reports', label: 'Reports', icon: FileText },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { id: 'team', label: 'Live Guide', icon: UsersRound },
      { id: 'integrations', label: 'Integrations', icon: Blocks },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export const DASHBOARD_ORDERS: DashboardOrder[] = [
  {
    id: 'SI-48213',
    customer: 'Fieldnote Studio',
    email: 'ops@fieldnote.studio',
    status: 'paid',
    channel: 'Growth ($149/mo)',
    date: '2026-12-09',
    amount: 14_900,
  },
  {
    id: 'SI-48212',
    customer: 'Kilnworks Agency',
    email: 'billing@kilnworks.co',
    status: 'pending',
    channel: 'Enterprise',
    date: '2026-12-08',
    amount: 49_900,
  },
  {
    id: 'SI-48211',
    customer: 'Northpier Labs',
    email: 'team@northpier.no',
    status: 'paid',
    channel: 'Starter ($49/mo)',
    date: '2026-12-07',
    amount: 4_900,
  },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RANGE_SHAPE: Record<
  DashboardRange,
  { count: number; seed: number; base: number; unit: 'day' | 'week' | 'month' }
> = {
  '7d': { count: 7, seed: 7, base: 18_400, unit: 'day' },
  '30d': { count: 30, seed: 30, base: 17_600, unit: 'day' },
  '90d': { count: 13, seed: 90, base: 121_000, unit: 'week' },
  '12m': { count: 12, seed: 12, base: 486_000, unit: 'month' },
};

const ANCHOR = Date.UTC(2026, 11, 10);
const DAY = 86_400_000;

function utcLabel(ms: number) {
  const d = new Date(ms);
  return {
    day: d.getUTCDate(),
    month: MONTHS[d.getUTCMonth()],
    year: d.getUTCFullYear(),
  };
}

export function sampleDashboardSeries(range: DashboardRange): DashboardSeries {
  const { count, seed, base, unit } = RANGE_SHAPE[range];
  const rand = mulberry32(seed);
  const points: DashboardPoint[] = [];
  let level = base * 0.86;
  let prevLevel = base * 0.8;
  for (let i = 0; i < count; i += 1) {
    const progress = i / Math.max(1, count - 1);
    const weekly = unit === 'day' ? Math.sin(((i + 2) / 7) * Math.PI * 2) * 0.07 : 0;
    level = level * (1 + (rand() - 0.42) * 0.09) + base * 0.012;
    prevLevel = prevLevel * (1 + (rand() - 0.47) * 0.08) + base * 0.006;
    const current = Math.round(level * (1 + weekly) * (0.94 + progress * 0.12));
    const previous = Math.round(prevLevel * (1 + weekly * 0.8));
    let label: string;
    let tick: string;
    if (unit === 'month') {
      const m = (11 - (count - 1 - i) + 24) % 12;
      const y = 2026 - (11 - (count - 1 - i) < 0 ? 1 : 0);
      label = `${MONTHS[m]} ${y}`;
      tick = MONTHS[m];
    } else {
      const step = unit === 'week' ? 7 : 1;
      const ms = ANCHOR - (count - 1 - i) * step * DAY;
      const d = utcLabel(ms);
      label = unit === 'week' ? `Week of ${d.month} ${d.day}` : `${d.month} ${d.day}, ${d.year}`;
      tick = `${d.month} ${d.day}`;
    }
    points.push({ label, tick, current, previous });
  }

  const revenue = points.reduce((s, p) => s + p.current, 0);
  const revenuePrev = points.reduce((s, p) => s + p.previous, 0);
  const scale = Math.max(0.2, revenue / 520_000);
  const spark = (k: number, drift: number) => {
    const r = mulberry32(seed * 31 + k);
    let v = 50;
    return Array.from({ length: 14 }, () => (v = Math.max(8, v + (r() - 0.5 + drift) * 14)));
  };

  return {
    points,
    kpis: [
      {
        id: 'revenue',
        label: 'Net revenue',
        value: revenue,
        previous: revenuePrev,
        format: 'currency',
        spark: points.slice(-14).map((p) => p.current),
      },
      {
        id: 'customers',
        label: 'Active customers',
        value: Math.round(2_380 * Math.sqrt(scale)),
        previous: Math.round(2_210 * Math.sqrt(scale)),
        format: 'number',
        spark: spark(1, 0.12),
      },
      {
        id: 'conversion',
        label: 'Conversion',
        value: 3.84 + (seed % 5) * 0.07,
        previous: 3.62,
        format: 'percent',
        spark: spark(2, 0.06),
      },
      {
        id: 'churn',
        label: 'Churn',
        value: 1.92 - (seed % 3) * 0.08,
        previous: 2.31,
        format: 'percent',
        lowerIsBetter: true,
        spark: spark(3, -0.1),
      },
    ],
    channels: [
      { label: 'Growth ($149/mo)', value: Math.round(revenue * 0.48) },
      { label: 'Starter ($49/mo)', value: Math.round(revenue * 0.27) },
      { label: 'Enterprise (Custom)', value: Math.round(revenue * 0.25) },
    ],
  };
}

/* ----------------------------------------------------------------------------------------------------------
 * Formatting
 * -------------------------------------------------------------------------------------------------------- */

function useFormatters(currency: string, locale: string) {
  return useMemo(() => {
    const money = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    });
    const moneyCents = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
    });
    const compact = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    const number = new Intl.NumberFormat(locale);
    return {
      kpi(value: number, format: DashboardKpi['format']) {
        if (format === 'currency') return money.format(value);
        if (format === 'percent') return `${value.toFixed(1)}%`;
        return number.format(value);
      },
      money: (v: number) => money.format(v),
      cents: (v: number) => moneyCents.format(v / 100),
      compact: (v: number) => compact.format(v),
    };
  }, [currency, locale]);
}

function orderDate(iso: string) {
  const parts = String(iso || '').split('-').map(Number);
  if (parts.length !== 3 || !parts[1]) return iso || '—';
  return `${MONTHS[parts[1] - 1] || ''} ${parts[2]}, ${parts[0]}`;
}

/* ----------------------------------------------------------------------------------------------------------
 * Shell
 * -------------------------------------------------------------------------------------------------------- */

const RANGES: { id: DashboardRange; label: string; long: string }[] = [
  { id: '7d', label: '7D', long: 'Last 7 days' },
  { id: '30d', label: '30D', long: 'Last 30 days' },
  { id: '90d', label: '90D', long: 'Last 90 days' },
  { id: '12m', label: '12M', long: 'Last 12 months' },
];

const DRAWER_BELOW = 820;

export function AppDashboardShell({
  workspace = { name: 'Social Imperialism', plan: 'Platform Admin' },
  user = { name: 'Platform Admin', email: 'admin@socialimperialism.com' },
  nav = DASHBOARD_NAV,
  defaultActive = 'overview',
  activeView,
  onNavigate,
  orders = DASHBOARD_ORDERS,
  getSeries = sampleDashboardSeries,
  defaultRange = '30d',
  onRangeChange,
  defaultCollapsed = false,
  currency = 'USD',
  locale = 'en-US',
  theme = 'imperial',
  disableAnimation = false,
  className,
  customSection,
  chartTitle = 'Revenue',
  channelTitle = 'Revenue by channel',
  tableTitle = 'Recent orders',
  searchPlaceholder = 'Search clients, orgs, or emails',
  quota,
  notificationsCount = 0,
  onNotificationsClick,
  onExport,
  onHelpClick,
}: AppDashboardShellProps) {
  const { style } = useAppBlockTheme(theme);
  const rootRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(rootRef);
  const narrow = width > 0 && width < DRAWER_BELOW;

  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [internalActive, setInternalActive] = useState(defaultActive);
  const active = activeView ?? internalActive;
  const [range, setRange] = useState<DashboardRange>(defaultRange);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const { announce, region } = useAnnouncer();
  const fmt = useFormatters(currency, locale);

  const series = useMemo(() => getSeries(range), [getSeries, range]);
  const rangeLong = RANGES.find((r) => r.id === range)?.long ?? '';
  const activeLabel = nav.flatMap((g) => g.items).find((i) => i.id === active)?.label ?? 'Overview';

  const navigate = (id: string) => {
    setInternalActive(id);
    onNavigate?.(id);
    setDrawerOpen(false);
  };

  const changeRange = (next: DashboardRange) => {
    setRange(next);
    onRangeChange?.(next);
    announce(`Showing ${RANGES.find((r) => r.id === next)?.long.toLowerCase()}`);
  };

  const onRootKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable=true]')) return;
    event.preventDefault();
    searchRef.current?.focus();
  };

  const handleExport = () => {
    if (onExport) {
      onExport();
      return;
    }
    const header = ['ID', 'Customer', 'Email', 'Status', 'Plan / Channel', 'Date', 'Monthly Amount'];
    const lines = [
      header.join(','),
      ...orders.map((o) =>
        [o.id, o.customer, o.email, o.status, o.channel, o.date, (o.amount / 100).toFixed(2)]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `social-imperialism-admin-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sidebar = (mode: 'rail' | 'drawer') => (
    <SidebarContent
      mode={mode}
      collapsed={mode === 'rail' && collapsed}
      workspace={workspace}
      user={user}
      nav={nav}
      active={active}
      quota={quota}
      onNavigate={navigate}
      onToggleCollapsed={() => setCollapsed((v) => !v)}
      onClose={() => setDrawerOpen(false)}
      onHelpClick={onHelpClick}
    />
  );

  return (
    <div
      ref={rootRef}
      className={cn(blockRoot, className)}
      style={style}
      onKeyDown={onRootKeyDown}
    >
      {!narrow && (
        <aside aria-label="Admin sections" className={cn('ads-rail', collapsed && 'is-collapsed')}>
          {sidebar('rail')}
        </aside>
      )}

      <div className="ads-body">
        <header className="ads-header">
          {narrow && (
            <IconButton label="Open navigation" onClick={() => setDrawerOpen(true)} aria-expanded={drawerOpen}>
              <Menu />
            </IconButton>
          )}
          <nav aria-label="Breadcrumb" style={{ minWidth: 0 }}>
            <ol className="ads-crumbs">
              <li style={{ color: 'var(--bjork-text-muted)' }}>{workspace.name}</li>
              <li aria-hidden="true" style={{ color: 'var(--bjork-text-faint)' }}>/</li>
              <li aria-current="page" style={{ fontWeight: 600 }}>{activeLabel}</li>
            </ol>
          </nav>

          <div className="ads-header-right">
            <label className="ads-search-wrap">
              <span className="ads-sr-only">{searchPlaceholder}</span>
              <Search aria-hidden="true" className="ads-search-icon" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && query) {
                    e.stopPropagation();
                    setQuery('');
                  }
                }}
                placeholder={searchPlaceholder}
                className="ads-search-input"
              />
              <Kbd>/</Kbd>
            </label>

            <IconButton
              label={notificationsCount > 0 ? `Notifications, ${notificationsCount} pending` : 'Notifications'}
              onClick={onNotificationsClick}
            >
              <Bell />
              {notificationsCount > 0 && <span aria-hidden="true" className="ads-bell-dot" />}
            </IconButton>

            <BlockButton variant="secondary" size="sm" onClick={handleExport}>
              <Download aria-hidden="true" />
              Export CSV
            </BlockButton>
          </div>
        </header>

        <div className="ads-main">
          <div className="ads-main-inner">
            <div className="ads-title-row">
              <div>
                <h2 className="ads-title">{activeLabel}</h2>
                <p className="ads-subtitle">{rangeLong} · live platform telemetry &amp; client subscriptions</p>
              </div>
              <RangeControl value={range} onChange={changeRange} />
            </div>

            {customSection ? (
              customSection
            ) : (
              <>
                <section aria-label="Key metrics" className="ads-kpi-grid">
                  {series.kpis.map((kpi) => (
                    <KpiCard key={kpi.id} kpi={kpi} format={fmt.kpi} />
                  ))}
                </section>

                <div className="ads-viz-grid">
                  <RevenueChart
                    key={range}
                    title={chartTitle}
                    points={series.points}
                    rangeLabel={rangeLong}
                    money={fmt.money}
                    compact={fmt.compact}
                    animate={!disableAnimation}
                  />
                  <ChannelBreakdown
                    title={channelTitle}
                    channels={series.channels}
                    money={fmt.compact}
                  />
                </div>

                <OrdersTable
                  title={tableTitle}
                  orders={orders}
                  query={query}
                  onQueryChange={setQuery}
                  cents={fmt.cents}
                  announce={announce}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {narrow && (
        <BlockDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} label="Admin navigation">
          {sidebar('drawer')}
        </BlockDrawer>
      )}
      {region}
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------------------
 * Sidebar
 * -------------------------------------------------------------------------------------------------------- */

function SidebarContent({
  mode,
  collapsed,
  workspace,
  user,
  nav,
  active,
  quota,
  onNavigate,
  onToggleCollapsed,
  onClose,
  onHelpClick,
}: {
  mode: 'rail' | 'drawer';
  collapsed: boolean;
  workspace: { name: string; plan: string };
  user: { name: string; email: string };
  nav: DashboardNavGroup[];
  active: string;
  quota?: DashboardQuota;
  onNavigate: (id: string) => void;
  onToggleCollapsed: () => void;
  onClose: () => void;
  onHelpClick?: () => void;
}) {
  const q = quota || {
    label: 'Active Subscriptions',
    usedLabel: 'Live',
    percent: 100,
    note: 'Stripe + PayPal synced live',
  };

  return (
    <>
      <div className="ads-rail-head">
        <button
          type="button"
          className={cn('ads-ws-btn', focusRing)}
          aria-label={collapsed ? `Workspace: ${workspace.name}` : undefined}
          title={collapsed ? workspace.name : undefined}
          onClick={() => onNavigate('overview')}
        >
          <WorkspaceMark />
          {!collapsed && (
            <>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span className="ads-ws-name">{workspace.name}</span>
                <span className="ads-ws-plan">{workspace.plan}</span>
              </span>
              <ChevronsUpDown aria-hidden="true" style={{ width: 14, height: 14, color: 'var(--bjork-text-soft)', flexShrink: 0 }} />
            </>
          )}
        </button>
        {mode === 'drawer' && (
          <IconButton label="Close navigation" size="sm" onClick={onClose}>
            <X />
          </IconButton>
        )}
      </div>

      <nav aria-label="Admin views" className="ads-nav">
        {nav.map((group, gi) => (
          <div key={group.label ?? gi} className="ads-nav-group">
            {group.label && (
              collapsed ? <div aria-hidden="true" className="ads-nav-sep" /> : <h3 className="ads-nav-group-label">{group.label}</h3>
            )}
            <ul className="ads-nav-list">
              {group.items.map((item) => {
                const isActive = item.id === active;
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(item.id);
                      }}
                      aria-current={isActive ? 'page' : undefined}
                      title={collapsed ? item.label : undefined}
                      className={cn('ads-nav-link', isActive && 'is-active', focusRing)}
                    >
                      <Icon
                        aria-hidden="true"
                        style={{
                          width: 17,
                          height: 17,
                          flexShrink: 0,
                          color: isActive ? 'var(--blk-accent-ink)' : 'var(--bjork-text-muted)',
                        }}
                      />
                      {collapsed ? (
                        <span className="ads-sr-only">{item.label}</span>
                      ) : (
                        <>
                          <span style={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.label}
                          </span>
                          {item.badge && (
                            <span className={cn('ads-nav-badge', item.badge === 'Live' && 'is-new')}>
                              {item.badge}
                            </span>
                          )}
                        </>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="ads-rail-foot">
        {!collapsed && (
          <div className="ads-quota">
            <div className="ads-quota-head">
              <span style={{ fontWeight: 600 }}>{q.label}</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--bjork-text-muted)' }}>{q.usedLabel}</span>
            </div>
            <div
              role="meter"
              aria-label={q.label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(100, Math.max(0, q.percent))}
              className="ads-quota-bar"
            >
              <div className="ads-quota-fill" style={{ width: `${Math.min(100, Math.max(4, q.percent))}%` }} />
            </div>
            <p className="ads-quota-note">{q.note}</p>
          </div>
        )}
        <div className="ads-user-row">
          <button
            type="button"
            className={cn('ads-user-btn', focusRing)}
            aria-label={`Account: ${user.name}`}
            onClick={() => onNavigate('customers')}
          >
            <InitialsAvatar name={user.name} size={28} />
            {!collapsed && (
              <span style={{ minWidth: 0, flex: 1 }}>
                <span className="ads-ws-name" style={{ fontSize: 12.5 }}>{user.name}</span>
                <span className="ads-ws-plan" style={{ fontSize: 11 }}>{user.email}</span>
              </span>
            )}
          </button>
          {!collapsed && (
            <IconButton label="Open Imperialism Brain support" size="sm" onClick={onHelpClick}>
              <LifeBuoy />
            </IconButton>
          )}
          {mode === 'rail' && (
            <IconButton
              label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              size="sm"
              onClick={onToggleCollapsed}
              aria-expanded={!collapsed}
            >
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </IconButton>
          )}
        </div>
      </div>
    </>
  );
}

function WorkspaceMark() {
  return (
    <span aria-hidden="true" className="ads-ws-mark">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} />
    </span>
  );
}

/* ----------------------------------------------------------------------------------------------------------
 * Range control
 * -------------------------------------------------------------------------------------------------------- */

function RangeControl({
  value,
  onChange,
}: {
  value: DashboardRange;
  onChange: (range: DashboardRange) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = RANGES.findIndex((r) => r.id === value);
  const onKeyDown = (event: ReactKeyboardEvent) => {
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % RANGES.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + RANGES.length) % RANGES.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = RANGES.length - 1;
    else return;
    event.preventDefault();
    onChange(RANGES[next].id);
    refs.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-label="Date range" onKeyDown={onKeyDown} className="ads-range-group">
      <span aria-hidden="true" className="ads-range-pill" style={{ transform: `translateX(${index * 100}%)` }} />
      {RANGES.map((r, i) => (
        <button
          key={r.id}
          ref={(el) => { refs.current[i] = el; }}
          type="button"
          role="radio"
          aria-checked={r.id === value}
          aria-label={r.long}
          tabIndex={r.id === value ? 0 : -1}
          onClick={() => onChange(r.id)}
          className={cn('ads-range-btn', r.id === value && 'is-checked', focusRing)}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------------------
 * KPI card + smooth monotone-cubic Sparkline
 * -------------------------------------------------------------------------------------------------------- */

function KpiCard({
  kpi,
  format,
}: {
  kpi: DashboardKpi;
  format: (v: number, f: DashboardKpi['format']) => string;
}) {
  const change = kpi.previous === 0 ? (kpi.value > 0 ? 100 : 0) : ((kpi.value - kpi.previous) / kpi.previous) * 100;
  const up = change >= 0;
  const good = kpi.lowerIsBetter ? !up : up;
  const Arrow = up ? ArrowUpRight : ArrowDownRight;
  const changeText = `${up ? '+' : '−'}${Math.abs(change).toFixed(1)}%`;

  return (
    <article className="ads-card">
      <h3 className="ads-kpi-label">{kpi.label}</h3>
      <div className="ads-kpi-body">
        <div style={{ minWidth: 0 }}>
          <p className="ads-kpi-val">{format(kpi.value, kpi.format)}</p>
          <p className="ads-kpi-delta-row">
            <span className={cn('ads-delta-pill', good ? 'is-good' : 'is-bad')}>
              <Arrow aria-hidden="true" style={{ width: 12, height: 12 }} strokeWidth={2.25} />
              {changeText}
            </span>
            <span style={{ color: 'var(--bjork-text-soft)' }}>vs prior</span>
          </p>
        </div>
        <Sparkline values={kpi.spark} good={good} />
      </div>
    </article>
  );
}

function Sparkline({ values, good }: { values: number[]; good: boolean }) {
  const safeVals = values.length >= 2 ? values : [1, 1];
  const w = 74;
  const h = 30;
  const min = Math.min(...safeVals);
  const max = Math.max(...safeVals);
  const pts = safeVals.map((v, i) => [
    (i / (safeVals.length - 1)) * (w - 4) + 2,
    h - 3 - ((v - min) / (max - min || 1)) * (h - 6),
  ]);
  const d = smoothPath(pts);
  const last = pts[pts.length - 1];
  const gid = useId();
  return (
    <svg aria-hidden="true" width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ flexShrink: 0, overflow: 'visible' }}>
      <defs>
        <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--bjork-accent)" stopOpacity="0.22" />
          <stop offset="1" stopColor="var(--bjork-accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L ${last[0]} ${h} L ${pts[0][0]} ${h} Z`} fill={`url(#${gid})`} />
      <path d={d} fill="none" stroke="var(--bjork-accent)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle
        cx={last[0]}
        cy={last[1]}
        r="2.8"
        fill={good ? 'var(--blk-success)' : 'var(--blk-error)'}
        stroke="var(--bjork-surface)"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function smoothPath(pts: number[][]) {
  if (pts.length < 2) return '';
  const n = pts.length;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    slope.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1));
  }
  const m: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i += 1) {
    m.push(
      slope[i - 1] * slope[i] <= 0
        ? 0
        : (3 * (dx[i - 1] + dx[i])) /
            ((2 * dx[i] + dx[i - 1]) / slope[i - 1] + (dx[i] + 2 * dx[i - 1]) / slope[i]),
    );
  }
  m.push(slope[n - 2]);
  let d = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const h = dx[i] / 3;
    d += ` C ${(x0 + h).toFixed(2)} ${(y0 + m[i] * h).toFixed(2)}, ${(x1 - h).toFixed(2)} ${(y1 - m[i + 1] * h).toFixed(2)}, ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  return d;
}

/* ----------------------------------------------------------------------------------------------------------
 * Revenue area chart with table toggle + crosshair tooltip + keyboard navigation
 * -------------------------------------------------------------------------------------------------------- */

const CHART_H = 236;
const PAD = { top: 16, right: 14, bottom: 28, left: 54 };

function niceMax(value: number) {
  const safe = Math.max(1, value);
  const exp = Math.pow(10, Math.floor(Math.log10(safe)));
  const f = safe / exp;
  const nice = f <= 1 ? 1 : f <= 1.5 ? 1.5 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 3 ? 3 : f <= 4 ? 4 : f <= 5 ? 5 : f <= 6 ? 6 : f <= 8 ? 8 : 10;
  return nice * exp;
}

function RevenueChart({
  title,
  points,
  rangeLabel,
  money,
  compact,
  animate,
}: {
  title: string;
  points: DashboardPoint[];
  rangeLabel: string;
  money: (v: number) => string;
  compact: (v: number) => string;
  animate: boolean;
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [hover, setHover] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(plotRef);
  const reduce = useBlockReducedMotion();
  const [revealed, setRevealed] = useState(!animate);
  const titleId = useId();
  const descId = useId();
  const gradId = useId();
  const clipId = useId();

  useEffect(() => {
    if (!animate || reduce) return;
    const id = window.requestAnimationFrame(() => setRevealed(true));
    return () => window.cancelAnimationFrame(id);
  }, [animate, reduce]);
  const shown = revealed || reduce;

  const safePoints = points.length >= 2 ? points : [
    { label: 'Prior', tick: 'Prior', current: 0, previous: 0 },
    { label: 'Today', tick: 'Today', current: 0, previous: 0 },
  ];

  const total = safePoints.reduce((s, p) => s + p.current, 0);
  const totalPrev = safePoints.reduce((s, p) => s + p.previous, 0);
  const max = niceMax(Math.max(...safePoints.map((p) => Math.max(p.current, p.previous)), 4) * 1.15);
  const w = Math.max(width, 280);
  const innerW = w - PAD.left - PAD.right;
  const innerH = CHART_H - PAD.top - PAD.bottom;
  const x = useCallback(
    (i: number) => PAD.left + (safePoints.length === 1 ? innerW / 2 : (i / (safePoints.length - 1)) * innerW),
    [innerW, safePoints.length],
  );
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;

  const cur = safePoints.map((p, i) => [x(i), y(p.current)]);
  const prev = safePoints.map((p, i) => [x(i), y(p.previous)]);
  const curD = smoothPath(cur);
  const prevD = smoothPath(prev);
  const areaD = `${curD} L ${x(safePoints.length - 1)} ${PAD.top + innerH} L ${x(0)} ${PAD.top + innerH} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const labelEvery = Math.ceil(safePoints.length / Math.max(2, Math.floor(innerW / 68)));

  const pickIndex = (clientX: number) => {
    const rect = plotRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const px = clientX - rect.left - PAD.left;
    return Math.max(0, Math.min(safePoints.length - 1, Math.round((px / innerW) * (safePoints.length - 1))));
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    const last = safePoints.length - 1;
    const at = hover ?? last;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = Math.min(last, hover === null ? last : at + 1);
    else if (event.key === 'ArrowLeft') next = Math.max(0, hover === null ? last : at - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    else if (event.key === 'Escape') { setHover(null); return; }
    else return;
    event.preventDefault();
    setHover(next);
  };

  const active = hover !== null ? safePoints[hover] : null;
  const delta = active && active.previous > 0 ? ((active.current - active.previous) / active.previous) * 100 : 0;
  const tipLeft = hover !== null ? x(hover) : 0;
  const tipFlip = tipLeft > w - 200;
  const change = totalPrev > 0 ? ((total - totalPrev) / totalPrev) * 100 : 0;

  return (
    <section aria-labelledby={titleId} className="ads-chart-card">
      <div className="ads-chart-head">
        <div>
          <h3 id={titleId} className="ads-section-title">{title}</h3>
          <p className="ads-chart-total">
            <strong>{money(total)}</strong>
            <span>{change >= 0 ? '+' : '−'}{Math.abs(change).toFixed(1)}% vs prior period</span>
          </p>
        </div>
        <div className="ads-chart-tools">
          <ul className="ads-legend" aria-label="Legend">
            <li>
              <span aria-hidden="true" style={{ width: 14, height: 2, borderRadius: 99, background: 'var(--bjork-accent)', display: 'inline-block' }} />
              This period
            </li>
            <li>
              <svg aria-hidden="true" width="14" height="2">
                <line x1="0" x2="14" y1="1" y2="1" stroke="var(--blk-chart-ghost)" strokeWidth="1.5" strokeDasharray="3 3" />
              </svg>
              Prior period
            </li>
          </ul>
          <div className="ads-view-toggle" role="group" aria-label="Chart view toggle">
            <IconButton label="Chart view" size="sm" pressed={view === 'chart'} onClick={() => setView('chart')}>
              <ChartArea />
            </IconButton>
            <IconButton label="Table view" size="sm" pressed={view === 'table'} onClick={() => setView('table')}>
              <Table2 />
            </IconButton>
          </div>
        </div>
      </div>

      {view === 'chart' ? (
        <div
          ref={plotRef}
          role="img"
          tabIndex={0}
          aria-labelledby={titleId}
          aria-describedby={descId}
          onKeyDown={onKeyDown}
          onPointerMove={(e) => setHover(pickIndex(e.clientX))}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          className={cn('ads-plot', focusRing)}
        >
          <p id={descId} className="ads-sr-only">
            {rangeLabel}: {money(total)} against {money(totalPrev)} in the prior period.
          </p>
          {width > 0 && (
            <svg width={w} height={CHART_H} style={{ display: 'block', overflow: 'visible' }} aria-hidden="true">
              <defs>
                <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor="var(--bjork-accent)" stopOpacity="0.26" />
                  <stop offset="1" stopColor="var(--bjork-accent)" stopOpacity="0" />
                </linearGradient>
                <clipPath id={clipId}>
                  <rect
                    x={0}
                    y={0}
                    width={w}
                    height={CHART_H}
                    style={{
                      transformOrigin: `${PAD.left}px 0`,
                      transform: shown ? 'scaleX(1)' : 'scaleX(0)',
                      transition: animate && !reduce ? 'transform 680ms cubic-bezier(0.23,1,0.32,1)' : 'none',
                    }}
                  />
                </clipPath>
              </defs>
              {ticks.map((t) => (
                <g key={t}>
                  <line
                    x1={PAD.left}
                    x2={w - PAD.right}
                    y1={y(t)}
                    y2={y(t)}
                    stroke="var(--bjork-border)"
                    strokeDasharray={t === 0 ? undefined : '2 4'}
                  />
                  <text
                    x={PAD.left - 10}
                    y={y(t)}
                    dy="0.32em"
                    textAnchor="end"
                    fill="var(--bjork-text-soft)"
                    style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}
                  >
                    {compact(t)}
                  </text>
                </g>
              ))}
              {safePoints.map((p, i) => {
                const last = safePoints.length - 1;
                const show = i === last || (i % labelEvery === 0 && last - i >= labelEvery * 0.7);
                if (!show) return null;
                return (
                  <text
                    key={`${p.label}-${i}`}
                    x={x(i)}
                    y={CHART_H - 8}
                    textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'}
                    fill="var(--bjork-text-soft)"
                    style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}
                  >
                    {p.tick}
                  </text>
                );
              })}
              <g clipPath={`url(#${clipId})`}>
                <path d={prevD} fill="none" stroke="var(--blk-chart-ghost)" strokeWidth="1.5" strokeDasharray="4 4" strokeLinecap="round" />
                <path d={areaD} fill={`url(#${gradId})`} />
                <path d={curD} fill="none" stroke="var(--bjork-accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </g>
              {hover !== null && (
                <g>
                  <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--bjork-border-strong)" />
                  <circle cx={x(hover)} cy={y(safePoints[hover].previous)} r="3.5" fill="var(--bjork-surface)" stroke="var(--blk-chart-ghost)" strokeWidth="1.5" />
                  <circle cx={x(hover)} cy={y(safePoints[hover].current)} r="4.5" fill="var(--bjork-accent)" stroke="var(--bjork-surface)" strokeWidth="2" />
                </g>
              )}
            </svg>
          )}
          {active && (
            <div aria-hidden="true" className="ads-tooltip" style={{ left: tipFlip ? Math.max(8, tipLeft - 196) : tipLeft + 12 }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--bjork-text-muted)' }}>{active.label}</div>
              <div style={{ marginTop: 6, display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                <span style={{ color: 'var(--bjork-text-medium)' }}>This period</span>
                <strong style={{ fontFamily: 'var(--font-mono)' }}>{money(active.current)}</strong>
              </div>
              <div style={{ marginTop: 3, display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--bjork-text-muted)' }}>
                <span>Prior</span>
                <span style={{ fontFamily: 'var(--font-mono)' }}>{money(active.previous)}</span>
              </div>
              <div style={{
                marginTop: 6,
                paddingTop: 6,
                borderTop: '1px solid var(--bjork-border)',
                fontFamily: 'var(--font-mono)',
                fontSize: 11,
                color: delta >= 0 ? 'var(--blk-success)' : 'var(--blk-error)',
              }}>
                {delta >= 0 ? '+' : '−'}{Math.abs(delta).toFixed(1)}%
              </div>
            </div>
          )}
        </div>
      ) : (
        <div style={{ margin: '8px 12px 12px', maxHeight: 236, overflow: 'auto' }}>
          <table className="ads-table" style={{ fontSize: 12.5 }}>
            <thead>
              <tr>
                <th style={{ padding: '8px 10px' }}>Period</th>
                <th style={{ padding: '8px 10px', textAlign: 'right' }}>This period</th>
                <th style={{ padding: '8px 10px', textAlign: 'right' }}>Prior</th>
              </tr>
            </thead>
            <tbody>
              {safePoints.map((p, i) => (
                <tr key={`${p.label}-${i}`}>
                  <td style={{ padding: '6px 10px', color: 'var(--bjork-text-medium)' }}>{p.label}</td>
                  <td style={{ padding: '6px 10px', textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{money(p.current)}</td>
                  <td style={{ padding: '6px 10px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: 'var(--bjork-text-muted)' }}>{money(p.previous)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ----------------------------------------------------------------------------------------------------------
 * Plan / Channel breakdown
 * -------------------------------------------------------------------------------------------------------- */

function ChannelBreakdown({
  title,
  channels,
  money,
}: {
  title: string;
  channels: { label: string; value: number }[];
  money: (v: number) => string;
}) {
  const total = channels.reduce((s, c) => s + c.value, 0);
  const max = Math.max(...channels.map((c) => c.value), 1);
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="ads-card" style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h3 id={titleId} className="ads-section-title">{title}</h3>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--bjork-text-muted)' }}>
          {money(total)}
        </span>
      </div>
      <ul className="ads-channel-list">
        {channels.map((c, i) => {
          const share = total > 0 ? Math.round((c.value / total) * 100) : 0;
          return (
            <li key={c.label}>
              <div className="ads-channel-row">
                <span style={{ color: 'var(--bjork-text-medium)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.label}</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, flexShrink: 0 }}>
                  {money(c.value)} <span style={{ color: 'var(--bjork-text-soft)', marginLeft: 4 }}>{share}%</span>
                </span>
              </div>
              <div aria-hidden="true" className="ads-channel-bar">
                <div
                  style={{
                    width: `${Math.max(4, (c.value / max) * 100)}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: i === 0 ? 'linear-gradient(90deg,#38bdf8,#818cf8)' : i === 1 ? '#34d399' : '#c084fc',
                    opacity: Math.max(0.45, 1 - i * 0.12),
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ----------------------------------------------------------------------------------------------------------
 * Sortable, filterable, paginated table
 * -------------------------------------------------------------------------------------------------------- */

const STATUS: Record<OrderStatus, { label: string; ink: string; soft: string }> = {
  paid: { label: 'Active', ink: 'var(--blk-success)', soft: 'var(--blk-success-soft)' },
  pending: { label: 'Trialing', ink: 'var(--blk-warning)', soft: 'var(--blk-warning-soft)' },
  refunded: { label: 'Suspended', ink: 'var(--bjork-text-muted)', soft: 'var(--bjork-surface-active)' },
  failed: { label: 'Canceled', ink: 'var(--blk-error)', soft: 'var(--blk-error-soft)' },
};

type SortKey = 'id' | 'customer' | 'date' | 'amount';
const PAGE_SIZE = 6;

function OrdersTable({
  title,
  orders,
  query,
  onQueryChange,
  cents,
  announce,
}: {
  title: string;
  orders: DashboardOrder[];
  query: string;
  onQueryChange: (q: string) => void;
  cents: (v: number) => string;
  announce: (message: string) => void;
}) {
  const [filter, setFilter] = useState<OrderStatus | 'all'>('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'date', dir: 'desc' });
  const [page, setPage] = useState(0);
  const titleId = useId();

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = orders.filter(
      (o) =>
        (filter === 'all' || o.status === filter) &&
        (!q ||
          o.customer.toLowerCase().includes(q) ||
          o.id.toLowerCase().includes(q) ||
          o.email.toLowerCase().includes(q) ||
          o.channel.toLowerCase().includes(q)),
    );
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
  }, [orders, filter, query, sort]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  const shapeKey = `${filter}|${query}|${sort.key}|${sort.dir}`;
  const [lastShape, setLastShape] = useState(shapeKey);
  if (lastShape !== shapeKey) {
    setLastShape(shapeKey);
    setPage(0);
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: orders.length };
    for (const o of orders) c[o.status] = (c[o.status] ?? 0) + 1;
    return c;
  }, [orders]);

  const toggleSort = (key: SortKey) => {
    const next = { key, dir: sort.key === key && sort.dir === 'desc' ? ('asc' as const) : ('desc' as const) };
    setSort(next);
    announce(`Sorted by ${key}, ${next.dir}`);
  };

  const renderHeader = (key: SortKey, label: string, alignRight = false) => {
    const isSorted = sort.key === key;
    const Icon = !isSorted ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
    return (
      <th
        scope="col"
        aria-sort={isSorted ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
        style={{ textAlign: alignRight ? 'right' : 'left' }}
      >
        <button type="button" onClick={() => toggleSort(key)} className={cn('ads-sort-btn', focusRing)}>
          {label}
          <Icon aria-hidden="true" style={{ width: 12, height: 12, opacity: isSorted ? 1 : 0.45 }} />
        </button>
      </th>
    );
  };

  return (
    <section aria-labelledby={titleId} className="ads-table-card">
      <div className="ads-table-head">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <h3 id={titleId} className="ads-section-title">{title}</h3>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--bjork-text-soft)' }}>
            {rows.length}
          </span>
        </div>
        <div className="ads-filter-row" role="group" aria-label="Filter by status">
          {(['all', 'paid', 'pending', 'refunded', 'failed'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={filter === s}
              onClick={() => setFilter(s)}
              className={cn('ads-filter-pill', filter === s && 'is-active', focusRing)}
            >
              {s !== 'all' && (
                <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 99, background: STATUS[s].ink }} />
              )}
              {s === 'all' ? 'All' : STATUS[s].label}
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--bjork-text-soft)' }}>
                {counts[s] ?? 0}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="ads-table-scroll">
        <table className="ads-table">
          <thead>
            <tr>
              {renderHeader('id', 'Workspace')}
              {renderHeader('customer', 'Client')}
              <th>Status</th>
              <th>Plan / Provider</th>
              {renderHeader('date', 'Joined / Renews')}
              {renderHeader('amount', 'MRR', true)}
            </tr>
          </thead>
          <tbody>
            {visible.map((o) => (
              <tr key={o.id}>
                <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--bjork-text-muted)' }}>
                  {o.id}
                </td>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <InitialsAvatar name={o.customer} size={26} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, lineHeight: 1.25 }}>{o.customer}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--bjork-text-muted)' }}>{o.email}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <span className="ads-status-badge" style={{ background: STATUS[o.status].soft, color: STATUS[o.status].ink }}>
                    <StatusGlyph status={o.status} />
                    {STATUS[o.status].label}
                  </span>
                </td>
                <td style={{ color: 'var(--bjork-text-medium)' }}>{o.channel}</td>
                <td style={{ color: 'var(--bjork-text-medium)', whiteSpace: 'nowrap' }}>{orderDate(o.date)}</td>
                <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>
                  {o.amount > 0 ? cents(o.amount) : 'Custom'}
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} style={{ padding: '28px 16px', textAlign: 'center' }}>
                  <div style={{ fontWeight: 600 }}>No matching client records</div>
                  <div style={{ fontSize: 12.5, color: 'var(--bjork-text-muted)', marginTop: 4 }}>
                    Try another search term or clear filters.
                  </div>
                  <BlockButton
                    size="sm"
                    variant="secondary"
                    style={{ marginTop: 10 }}
                    onClick={() => { setFilter('all'); onQueryChange(''); }}
                  >
                    Clear filters
                  </BlockButton>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="ads-table-foot">
        <span>
          {rows.length === 0
            ? '0 results'
            : `${current * PAGE_SIZE + 1}–${Math.min(rows.length, (current + 1) * PAGE_SIZE)} of ${rows.length}`}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <IconButton label="Previous page" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>
            <ChevronLeft />
          </IconButton>
          <span style={{ fontFamily: 'var(--font-mono)', minWidth: 36, textAlign: 'center' }}>
            {current + 1}/{pages}
          </span>
          <IconButton label="Next page" size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            <ChevronRight />
          </IconButton>
        </div>
      </div>
    </section>
  );
}

function StatusGlyph({ status }: { status: OrderStatus }): ReactNode {
  const common = {
    width: 10,
    height: 10,
    viewBox: '0 0 10 10',
    'aria-hidden': true as const,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
  };
  if (status === 'paid') return <svg {...common}><path d="M2 5.2 4.1 7.2 8 2.8" strokeLinejoin="round" /></svg>;
  if (status === 'pending') return <svg {...common}><circle cx="5" cy="5" r="3.6" /><path d="M5 3.2V5l1.2.8" /></svg>;
  if (status === 'failed') return <svg {...common}><path d="M2.8 2.8l4.4 4.4M7.2 2.8 2.8 7.2" /></svg>;
  return <svg {...common}><path d="M7.8 4.2A3 3 0 1 0 7.4 7M7.8 1.8v2.4H5.4" strokeLinejoin="round" /></svg>;
}

export default AppDashboardShell;
