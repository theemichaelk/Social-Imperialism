'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { findActiveNavSectionId, isNavItemActive, NAV_SECTIONS } from '@/lib/nav';
import { executeLiveSupportAction, resolveNavigationIntent } from '@/lib/liveSupportActions';
import { SI_GUIDE_EXPAND_SIDEBAR } from '@/lib/guide_executor';
import { Logo } from '@/components/Logo';
import { CampaignSwitcher } from '@/components/CampaignSwitcher';
import { ModuleVectorIcon } from '@/components/ModuleVectorIcon';
import { Download } from '@/components/ui/app-dashboard-shell-utils/icons';
import { auth, invoke, logout } from '@/lib/api';
import { checkPlatformAdmin } from '@/lib/adminAccess';

const COLLAPSE_KEY = 'siWebNavCollapsed';
const SECTION_COLLAPSE_KEY = 'siWebSectionCollapsed';

/** Browser autofill often drops login emails into the nav filter — never treat as a module search. */
function isNavFilterNoise(q: string): boolean {
  const t = q.trim();
  if (!t) return false;
  if (t.includes('@')) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return true;
  return false;
}

type SidebarProps = {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
};

export function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab');
  const navActiveCtx = useMemo(
    () => ({ pathname, tab: activeTab }),
    [pathname, activeTab],
  );
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [searchReady, setSearchReady] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [sectionCollapsed, setSectionCollapsed] = useState<Record<string, boolean>>({});
  const [health, setHealth] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [planBadge, setPlanBadge] = useState<{ planName: string; status: string } | null>(null);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1');
      const raw = localStorage.getItem(SECTION_COLLAPSE_KEY);
      if (raw) setSectionCollapsed(JSON.parse(raw));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    checkPlatformAdmin().then(setIsAdmin).catch(() => setIsAdmin(false));
    auth.me()
      .then((me) => {
        if (me.billing?.planName || me.billing?.plan) {
          setPlanBadge({
            planName: me.billing.planName || me.billing.plan || 'Starter',
            status: me.billing.status || 'active',
          });
        } else if (me.user?.isAdmin) {
          setPlanBadge({ planName: 'Enterprise', status: 'admin' });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    invoke<{ summary?: { ok?: number; warn?: number; broken?: number }; ok?: boolean }>('get-page-health')
      .then((h) => {
        const s = h?.summary;
        if (s) {
          setHealth(s.broken ? 'Degraded' : s.warn ? `${s.ok}/${s.ok + s.warn} OK` : 'Healthy');
        } else {
          setHealth(h?.ok !== false ? 'Healthy' : 'Degraded');
        }
      })
      .catch(() => setHealth('Offline'));
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      const next = !c;
      try { localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const persistSections = useCallback((next: Record<string, boolean>) => {
    try { localStorage.setItem(SECTION_COLLAPSE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }, []);

  const toggleSection = useCallback((id: string) => {
    setSectionCollapsed((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      persistSections(next);
      return next;
    });
  }, [persistSections]);

  const searchNav = useMemo(() => resolveNavigationIntent(search, { pathname, preferExecute: true }), [search, pathname]);

  const activeSection = useMemo(
    () => findActiveNavSectionId(navActiveCtx),
    [navActiveCtx],
  );

  const collapseAllSections = useCallback(() => {
    const next = Object.fromEntries(NAV_SECTIONS.map((s) => [s.id, true]));
    if (activeSection) next[activeSection] = false;
    setSectionCollapsed(next);
    persistSections(next);
  }, [activeSection, persistSections]);

  const expandAllSections = useCallback(() => {
    setSectionCollapsed({});
    persistSections({});
  }, [persistSections]);

  const visibleSections = useMemo(() => {
    if (isAdmin) return NAV_SECTIONS;
    return NAV_SECTIONS.map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.adminOnly),
    })).filter((s) => s.items.length > 0);
  }, [isAdmin]);

  useEffect(() => {
    const el = searchRef.current;
    if (!el) return;
    const autofilled = el.value.trim();
    if (autofilled && isNavFilterNoise(autofilled)) {
      el.value = '';
      setSearch('');
    }
  }, []);

  useEffect(() => {
    if (isNavFilterNoise(search)) setSearch('');
  }, [search]);

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || isNavFilterNoise(q)) return visibleSections;
    const extraMatch = (label: string) =>
      (q.includes('thee') && label.toLowerCase().includes('support'))
      || (q.includes('admin') && label.toLowerCase().includes('support'))
      || (q.includes('help') && label.toLowerCase().includes('support'));
    return visibleSections.map((section) => ({
      ...section,
      items: section.items.filter((item) =>
        item.label.toLowerCase().includes(q)
        || (item.hint || '').toLowerCase().includes(q)
        || section.label.toLowerCase().includes(q)
        || extraMatch(item.label),
      ),
    })).filter((s) => s.items.length > 0);
  }, [search, visibleSections]);

  useEffect(() => {
    if (!activeSection) return;
    setSectionCollapsed((prev) => {
      if (!prev[activeSection]) return prev;
      const next = { ...prev, [activeSection]: false };
      persistSections(next);
      return next;
    });
  }, [pathname, activeSection, persistSections]);

  useEffect(() => {
    const onExpandSidebar = (ev: Event) => {
      const { sectionId, expandAll } = (ev as CustomEvent<{ sectionId?: string; expandAll?: boolean }>).detail || {};
      if (expandAll) {
        expandAllSections();
        return;
      }
      if (sectionId) {
        setSectionCollapsed((prev) => {
          const next = { ...prev, [sectionId]: false };
          persistSections(next);
          return next;
        });
      }
    };
    window.addEventListener(SI_GUIDE_EXPAND_SIDEBAR, onExpandSidebar);
    return () => window.removeEventListener(SI_GUIDE_EXPAND_SIDEBAR, onExpandSidebar);
  }, [expandAllSections, persistSections]);

  return (
    <aside className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'sidebar-mobile-open' : ''}`}>
      <div className="sidebar-brand">
        <Link href="/" style={{ textDecoration: 'none' }} title="Home">
          <Logo size="sm" showText={!collapsed} />
        </Link>
        <button type="button" className="sidebar-collapse-btn" onClick={toggleCollapsed} title="Toggle sidebar">
          {collapsed ? '»' : '«'}
        </button>
      </div>

      {!collapsed && (
        <div className="sidebar-search">
          <div className="sidebar-search-row">
            <input
              ref={searchRef}
              type="text"
              name="si-module-filter"
              role="searchbox"
              aria-label="Filter sidebar modules"
              placeholder="Search modules, Imperialism Brain, admin…"
              value={search}
              readOnly={!searchReady}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              data-1p-ignore
              data-lpignore="true"
              data-form-type="other"
              onFocus={() => setSearchReady(true)}
              onChange={(e) => {
                const next = e.target.value;
                if (isNavFilterNoise(next)) {
                  setSearch('');
                  return;
                }
                setSearch(next);
              }}
              className="sidebar-search-input"
            />
            {search && (
              <button
                type="button"
                className="sidebar-search-clear"
                onClick={() => {
                  setSearch('');
                  searchRef.current?.focus();
                }}
                title="Clear search"
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>
          {searchNav && (
            <button
              type="button"
              className="sidebar-search-route"
              onClick={() => { executeLiveSupportAction(searchNav); onMobileClose?.(); }}
            >
              {searchNav.label} → take me there
            </button>
          )}
          <div className="sidebar-section-controls">
            <button type="button" className="sidebar-section-ctrl" onClick={expandAllSections} title="Expand all sections">
              Expand all
            </button>
            <button type="button" className="sidebar-section-ctrl" onClick={collapseAllSections} title="Collapse all sections">
              Collapse all
            </button>
          </div>
          <CampaignSwitcher variant="sidebar" onSwitch={() => router.refresh()} onNavigate={onMobileClose} />
        </div>
      )}

      <div className="sidebar-nav-scroll">
        {filteredSections.map((section) => {
          const isSecCollapsed = sectionCollapsed[section.id] && section.id !== activeSection && !search;
          return (
            <div key={section.id} data-nav-section={section.id} className={`nav-section ${isSecCollapsed ? 'nav-section-collapsed' : ''}`}>
              {!collapsed && (
                <button
                  type="button"
                  className="nav-section-toggle"
                  onClick={() => toggleSection(section.id)}
                  aria-expanded={!isSecCollapsed}
                  title={isSecCollapsed ? `Expand ${section.label}` : `Collapse ${section.label}`}
                >
                  <span className="nav-section-label">{section.label}</span>
                  <span className={`nav-section-chevron ${isSecCollapsed ? 'is-collapsed' : ''}`} aria-hidden>▾</span>
                </button>
              )}
              <div className={`nav-section-items ${isSecCollapsed && !collapsed ? 'is-collapsed' : ''}`}>
                  {section.items.map((item) => {
                    const isActive = isNavItemActive(item, navActiveCtx);
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        prefetch={false}
                        data-nav-id={item.id}
                        className={`nav-link ${isActive ? 'active' : ''}`}
                        aria-current={isActive ? 'page' : undefined}
                        title={item.hint ? `${item.label} — ${item.hint}` : item.label}
                        onMouseEnter={() => router.prefetch(item.href)}
                        onFocus={() => router.prefetch(item.href)}
                        onClick={() => onMobileClose?.()}
                      >
                        <span className="nav-link-icon"><ModuleVectorIcon id={item.id} size={16} /></span>
                        {!collapsed && <span className="nav-link-label">{item.label}</span>}
                      </Link>
                    );
                  })}
                </div>
            </div>
          );
        })}
        {!collapsed && search && filteredSections.length === 0 && (
          <p className="sidebar-no-results">No modules match &ldquo;{search}&rdquo;</p>
        )}
      </div>

      <div style={{ padding: collapsed ? '0 8px 8px' : '0 12px 8px' }}>
        <Link
          href="/download"
          prefetch={false}
          onMouseEnter={() => router.prefetch('/download')}
          onFocus={() => router.prefetch('/download')}
          onClick={() => onMobileClose?.()}
          title="Download Social Imperialism Windows Desktop App"
          data-testid="sidebar-download-desktop"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'space-between',
            gap: 8,
            padding: collapsed ? '8px' : '8px 10px',
            minHeight: 44,
            borderRadius: 9,
            background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.2), rgba(16, 185, 129, 0.16))',
            border: '1px solid rgba(56, 189, 248, 0.42)',
            color: '#e0f2fe',
            fontSize: '0.76rem',
            fontWeight: 700,
            textDecoration: 'none',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Download size={14} aria-hidden="true" />
            {!collapsed && <span>Download Desktop App</span>}
          </span>
          {!collapsed && (
            <span style={{ fontSize: '0.66rem', color: '#7dd3fc', fontWeight: 600 }}>Win</span>
          )}
        </Link>
      </div>

      {!collapsed && planBadge && (
        <div style={{ padding: '0 12px 8px', display: 'flex', gap: 6, alignItems: 'center' }}>
          <Link
            href="/dashboard/users"
            onClick={() => onMobileClose?.()}
            title="View live subscription & billing"
            style={{
              flex: 1,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '6px 10px',
              borderRadius: 8,
              background: 'rgba(56, 189, 248, 0.08)',
              border: '1px solid rgba(56, 189, 248, 0.24)',
              color: '#e2e8f0',
              fontSize: '0.74rem',
              textDecoration: 'none',
            }}
          >
            <span><strong>{planBadge.planName}</strong> Plan</span>
            <span style={{ color: planBadge.status === 'active' || planBadge.status === 'admin' ? '#4ade80' : '#fbbf24', textTransform: 'capitalize' }}>
              {planBadge.status}
            </span>
          </Link>
          {isAdmin && (
            <Link
              href="/dashboard/admin"
              onClick={() => onMobileClose?.()}
              title="Manage client subscriptions"
              style={{
                padding: '6px 8px',
                borderRadius: 8,
                background: 'rgba(168, 85, 247, 0.14)',
                border: '1px solid rgba(168, 85, 247, 0.35)',
                color: '#d8b4fe',
                fontSize: '0.72rem',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              Admin
            </Link>
          )}
        </div>
      )}

      <div className="sidebar-footer">
        <button
          type="button"
          className="sidebar-sign-out-btn"
          onClick={() => logout()}
          title="Sign out"
        >
          {collapsed ? '⎋' : 'Sign Out'}
        </button>
        <span className={`sidebar-health ${health === 'Healthy' ? 'ok' : health === 'Offline' ? 'err' : 'warn'}`}>
          <span className="live-pulse-dot" /> {collapsed ? '' : health || 'Checking…'}
        </span>
      </div>
    </aside>
  );
}