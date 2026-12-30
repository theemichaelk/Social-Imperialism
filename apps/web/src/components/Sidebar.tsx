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
const PINNED_NAV_KEY = 'siWebPinnedNavIds';
const RECENT_NAV_KEY = 'siWebRecentNavIds';

/** Friendly everyday search aliases so users always find the right module instantly. */
const NAV_SEARCH_ALIASES: Record<string, string[]> = {
  support: ['thee', 'michael', 'help', 'copilot', 'brain', 'support', 'admin', 'chat'],
  'video-studio': ['video', 'reel', 'reels', 'tiktok', 'short', 'shorts', 'youtube', 'mp4', 'clip', 'avatar', 'audiogram', 'explainer'],
  'content-hub': ['compose', 'composer', 'post', 'write', 'ai writer', 'quick prompt', 'campaign'],
  'content-library': ['media', 'assets', 'files', 'uploads', 'images', 'stock', 'folders'],
  'dashboard-users': ['billing', 'plan', 'subscription', 'credits', 'account', 'profile', 'team'],
  'dashboard-admin': ['admin', 'governance', 'clients', 'subscriptions', 'overlord'],
  'account-hub': ['oauth', 'connect', 'login', 'facebook', 'instagram', 'linkedin', 'twitter', 'x', 'youtube', 'tiktok'],
  'sheet-automation': ['google sheets', 'excel', 'csv', 'spreadsheet', 'bulk'],
  'podcast-studio': ['audio', 'podcast', 'rss', 'episode', 'voiceover'],
  brand: ['bio', 'link in bio', 'short link', 'utm', 'dna', 'report'],
  dns: ['domain', 'custom domain', 'ssl', 'cname'],
  integrations: ['api', 'keys', 'webhook', 'webhooks', 'cli', 'openapi', 'mcp'],
  engagement: ['inbox', 'dm', 'dms', 'comment', 'comments', 'reply', 'replies'],
};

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
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [selectedMatchIdx, setSelectedMatchIdx] = useState(0);
  const [planBadge, setPlanBadge] = useState<{ planName: string; status: string } | null>(null);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1');
      const raw = localStorage.getItem(SECTION_COLLAPSE_KEY);
      if (raw) setSectionCollapsed(JSON.parse(raw));
      const rawPins = localStorage.getItem(PINNED_NAV_KEY);
      if (rawPins) {
        const parsed = JSON.parse(rawPins);
        if (Array.isArray(parsed)) setPinnedIds(parsed.filter((id): id is string => typeof id === 'string'));
      }
      const rawRecent = localStorage.getItem(RECENT_NAV_KEY);
      if (rawRecent) {
        const parsed = JSON.parse(rawRecent);
        if (Array.isArray(parsed)) setRecentIds(parsed.filter((id): id is string => typeof id === 'string'));
      }
    } catch { /* ignore */ }
  }, []);

  const togglePin = useCallback((id: string) => {
    setPinnedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-8);
      try { localStorage.setItem(PINNED_NAV_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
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
    return visibleSections.map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        const aliases = NAV_SEARCH_ALIASES[item.id] || [];
        return (
          item.label.toLowerCase().includes(q)
          || item.id.toLowerCase().includes(q)
          || (item.hint || '').toLowerCase().includes(q)
          || section.label.toLowerCase().includes(q)
          || aliases.some((a) => a.includes(q) || (a.length >= 3 && q.includes(a)))
        );
      }),
    })).filter((s) => s.items.length > 0);
  }, [search, visibleSections]);

  const flatMatches = useMemo(
    () => filteredSections.flatMap((s) => s.items),
    [filteredSections],
  );
  const filteredCount = flatMatches.length;
  const activeMatchItem = search.trim() ? (flatMatches[selectedMatchIdx] || flatMatches[0] || null) : null;

  useEffect(() => {
    setSelectedMatchIdx(0);
  }, [search]);

  const pinnedItems = useMemo(() => {
    if (!pinnedIds.length) return [];
    const byId = new Map(visibleSections.flatMap((s) => s.items).map((it) => [it.id, it]));
    return pinnedIds.map((id) => byId.get(id)).filter((it): it is NonNullable<typeof it> => Boolean(it));
  }, [pinnedIds, visibleSections]);

  const recentItems = useMemo(() => {
    if (!recentIds.length) return [];
    const byId = new Map(visibleSections.flatMap((s) => s.items).map((it) => [it.id, it]));
    const pinnedSet = new Set(pinnedIds);
    return recentIds
      .filter((id) => !pinnedSet.has(id))
      .map((id) => byId.get(id))
      .filter((it): it is NonNullable<typeof it> => Boolean(it))
      .slice(0, 4);
  }, [recentIds, pinnedIds, visibleSections]);

  // Track recently visited modules for 1-click return
  useEffect(() => {
    const current = NAV_SECTIONS.flatMap((s) => s.items).find((it) => isNavItemActive(it, navActiveCtx));
    if (!current || current.id === 'dashboard') return;
    setRecentIds((prev) => {
      if (prev[0] === current.id) return prev;
      const next = [current.id, ...prev.filter((id) => id !== current.id)].slice(0, 6);
      try { localStorage.setItem(RECENT_NAV_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [navActiveCtx]);

  // Global keyboard shortcuts: `/` or Ctrl/Cmd+K focuses sidebar search; Escape closes mobile drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileOpen) {
        onMobileClose?.();
        return;
      }
      const isCmdK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      const target = e.target as HTMLElement | null;
      const isTyping = target && (/^(INPUT|TEXTAREA|SELECT)$/i.test(target.tagName) || target.isContentEditable);
      if (isCmdK || (e.key === '/' && !isTyping)) {
        e.preventDefault();
        if (collapsed) {
          setCollapsed(false);
          try { localStorage.setItem(COLLAPSE_KEY, '0'); } catch { /* ignore */ }
        }
        setSearchReady(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [collapsed, mobileOpen, onMobileClose]);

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
        <button
          type="button"
          className="sidebar-collapse-btn"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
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
              aria-keyshortcuts="Control+K /"
              placeholder="Search modules… (Ctrl+K or /)"
              value={search}
              readOnly={!searchReady}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              data-1p-ignore
              data-lpignore="true"
              data-form-type="other"
              onFocus={() => setSearchReady(true)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  if (search) {
                    e.preventDefault();
                    setSearch('');
                  } else {
                    searchRef.current?.blur();
                  }
                } else if (e.key === 'ArrowDown' && search.trim() && flatMatches.length > 0) {
                  e.preventDefault();
                  setSelectedMatchIdx((i) => (i + 1) % flatMatches.length);
                } else if (e.key === 'ArrowUp' && search.trim() && flatMatches.length > 0) {
                  e.preventDefault();
                  setSelectedMatchIdx((i) => (i - 1 + flatMatches.length) % flatMatches.length);
                } else if (e.key === 'Enter' && search.trim()) {
                  e.preventDefault();
                  if (searchNav && selectedMatchIdx === 0) {
                    executeLiveSupportAction(searchNav);
                    onMobileClose?.();
                  } else if (activeMatchItem) {
                    router.push(activeMatchItem.href);
                    setSearch('');
                    onMobileClose?.();
                  }
                }
              }}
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
            {!search && (
              <kbd className="sidebar-search-kbd" aria-hidden="true">⌘K</kbd>
            )}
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
          {search.trim() && (
            <div className="sidebar-search-meta" role="status" aria-live="polite">
              <span>{filteredCount} {filteredCount === 1 ? 'module' : 'modules'} match</span>
              {activeMatchItem && <span className="sidebar-search-enter">↑↓ · Enter ↵</span>}
            </div>
          )}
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

      <nav className="sidebar-nav-scroll" aria-label="Main navigation">
        {!collapsed && !search && pinnedItems.length > 0 && (
          <div className="nav-section" data-nav-section="pinned">
            <div className="nav-section-label">Pinned</div>
            <div className="nav-section-items">
              {pinnedItems.map((item) => {
                const isActive = isNavItemActive(item, navActiveCtx);
                return (
                  <div key={`pin-${item.id}`} className="nav-link-row">
                    <Link
                      href={item.href}
                      prefetch={false}
                      data-nav-id={`pin-${item.id}`}
                      className={`nav-link ${isActive ? 'active' : ''}`}
                      aria-current={isActive ? 'page' : undefined}
                      title={item.hint ? `${item.label} — ${item.hint}` : item.label}
                      onMouseEnter={() => router.prefetch(item.href)}
                      onFocus={() => router.prefetch(item.href)}
                      onClick={() => onMobileClose?.()}
                    >
                      <span className="nav-link-icon"><ModuleVectorIcon id={item.id} size={16} /></span>
                      <span className="nav-link-label">{item.label}</span>
                    </Link>
                    <button
                      type="button"
                      className="nav-pin-btn is-pinned"
                      onClick={() => togglePin(item.id)}
                      aria-label={`Unpin ${item.label}`}
                      title={`Unpin ${item.label}`}
                    >
                      ★
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {!collapsed && !search && recentItems.length > 0 && (
          <div className="nav-section" data-nav-section="recent">
            <div className="nav-section-label">Recent</div>
            <div className="nav-section-items">
              {recentItems.map((item) => {
                const isActive = isNavItemActive(item, navActiveCtx);
                return (
                  <div key={`recent-${item.id}`} className="nav-link-row">
                    <Link
                      href={item.href}
                      prefetch={false}
                      data-nav-id={`recent-${item.id}`}
                      className={`nav-link ${isActive ? 'active' : ''}`}
                      aria-current={isActive ? 'page' : undefined}
                      title={item.hint ? `${item.label} — ${item.hint}` : item.label}
                      onMouseEnter={() => router.prefetch(item.href)}
                      onFocus={() => router.prefetch(item.href)}
                      onClick={() => onMobileClose?.()}
                    >
                      <span className="nav-link-icon"><ModuleVectorIcon id={item.id} size={16} /></span>
                      <span className="nav-link-label">{item.label}</span>
                    </Link>
                    <button
                      type="button"
                      className="nav-pin-btn"
                      onClick={() => togglePin(item.id)}
                      aria-label={`Pin ${item.label}`}
                      title={`Pin ${item.label}`}
                    >
                      ☆
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {filteredSections.map((section) => {
          const isSingleSelfNamed =
            section.items.length === 1 &&
            section.label.trim().toLowerCase() === section.items[0].label.trim().toLowerCase();
          const isSecCollapsed =
            !isSingleSelfNamed && sectionCollapsed[section.id] && section.id !== activeSection && !search;
          const itemsId = `nav-section-items-${section.id}`;
          return (
            <div key={section.id} data-nav-section={section.id} className={`nav-section ${isSecCollapsed ? 'nav-section-collapsed' : ''}`}>
              {!collapsed && !isSingleSelfNamed && (
                <button
                  type="button"
                  className="nav-section-toggle"
                  onClick={() => toggleSection(section.id)}
                  aria-expanded={!isSecCollapsed}
                  aria-controls={itemsId}
                  title={isSecCollapsed ? `Expand ${section.label}` : `Collapse ${section.label}`}
                >
                  <span className="nav-section-label">{section.label}</span>
                  <span className={`nav-section-chevron ${isSecCollapsed ? 'is-collapsed' : ''}`} aria-hidden="true">▾</span>
                </button>
              )}
              <div id={itemsId} className={`nav-section-items ${isSecCollapsed && !collapsed ? 'is-collapsed' : ''}`}>
                  {section.items.map((item) => {
                    const isActive = isNavItemActive(item, navActiveCtx);
                    const isPinned = pinnedIds.includes(item.id);
                    const isKbdSelected = Boolean(search.trim() && activeMatchItem?.id === item.id);
                    return (
                      <div key={item.id} className="nav-link-row">
                        <Link
                          href={item.href}
                          prefetch={false}
                          data-nav-id={item.id}
                          className={`nav-link ${isActive ? 'active' : ''} ${isKbdSelected ? 'is-kbd-selected' : ''}`}
                          aria-current={isActive ? 'page' : undefined}
                          title={item.hint ? `${item.label} — ${item.hint}` : item.label}
                          onMouseEnter={() => router.prefetch(item.href)}
                          onFocus={() => router.prefetch(item.href)}
                          onClick={() => { setSearch(''); onMobileClose?.(); }}
                        >
                          <span className="nav-link-icon"><ModuleVectorIcon id={item.id} size={16} /></span>
                          {!collapsed && <span className="nav-link-label">{item.label}</span>}
                        </Link>
                        {!collapsed && (
                          <button
                            type="button"
                            className={`nav-pin-btn ${isPinned ? 'is-pinned' : ''}`}
                            onClick={() => togglePin(item.id)}
                            aria-label={isPinned ? `Unpin ${item.label}` : `Pin ${item.label}`}
                            title={isPinned ? `Unpin ${item.label}` : `Pin ${item.label}`}
                          >
                            {isPinned ? '★' : '☆'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
            </div>
          );
        })}
        {!collapsed && search && filteredSections.length === 0 && (
          <div className="sidebar-no-results">
            <p style={{ margin: '0 0 8px' }}>No modules match &ldquo;{search}&rdquo;</p>
            <button type="button" className="sidebar-section-ctrl" onClick={() => { setSearch(''); searchRef.current?.focus(); }}>
              Reset search
            </button>
          </div>
        )}
      </nav>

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
          aria-label="Sign out"
          title="Sign out"
        >
          {collapsed ? '⎋' : 'Sign Out'}
        </button>
        <Link
          href="/settings?tab=live-probes"
          prefetch={false}
          onClick={() => onMobileClose?.()}
          title="Open live system & connection audit"
          style={{ textDecoration: 'none' }}
          className={`sidebar-health ${health === 'Healthy' ? 'ok' : health === 'Offline' ? 'err' : 'warn'}`}
        >
          <span className="live-pulse-dot" /> {collapsed ? '' : health || 'Checking…'}
        </Link>
      </div>
    </aside>
  );
}