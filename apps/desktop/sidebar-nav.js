/**
 * Shared sidebar navigation for all Social Imperialism app sections.
 */
const NAV_ITEMS = [
  { id: 'dashboard', href: 'dashboard.html', icon: 'fa-home', label: 'Dashboard' },
  { id: 'browse-posts', href: 'dashboard.html#browse-posts', icon: 'fa-compass', label: 'Browse Posts' },
  { id: 'onboarding', href: 'onboarding.html', icon: 'fa-rocket', label: 'Setup Wizard' },
  { id: 'content-hub', href: 'content-hub.html', icon: 'fa-edit', label: 'Create' },
  { id: 'content-library', href: 'content-library.html', icon: 'fa-folder-open', label: 'Library' },
  { id: 'design-studio', href: 'design-studio.html', icon: 'fa-palette', label: 'Design Studio' },
  { id: 'video-studio', href: 'video-studio.html', icon: 'fa-film', label: 'Video Studio' },
  { id: 'brand', href: 'brand.html', icon: 'fa-bullseye', label: 'Brand' },
  { id: 'calendar', href: 'calendar.html', icon: 'fa-calendar-alt', label: 'Calendar' },
  { id: 'scheduler', href: 'scheduler.html', icon: 'fa-clock', label: 'Scheduler' },
  { id: 'prompt-vault', href: '#', icon: 'fa-archive', label: 'Prompt Vault', saasPath: '/prompt-vault' },
  { id: 'engagement', href: 'engagement.html', icon: 'fa-users', label: 'Engagement' },
  { id: 'history', href: 'history.html', icon: 'fa-history', label: 'AI Replies' },
  { id: 'keywords', href: 'keywords.html', icon: 'fa-tags', label: 'Keywords' },
  { id: 'seo-tools', href: 'seo-tools.html', icon: 'fa-search-plus', label: 'SEO Tools' },
  { id: 'reddit-ai', href: 'reddit-ai-suite.html', icon: 'fa-brain', label: 'Growth Lab' },
  { id: 'quora-traffic', href: 'quora-traffic-ops.html', icon: 'fa-quora', label: 'Quora Ops' },
  { id: 'automations', href: 'automations.html', icon: 'fa-project-diagram', label: 'Automations' },
  { id: 'sheet-automation', href: '#', icon: 'fa-table', label: 'Sheet Automation', saasPath: '/sheet-automation' },
  { id: 'podcast-studio', href: '#', icon: 'fa-podcast', label: 'AI Podcast Studio', saasPath: '/podcast-studio' },
  { id: 'brand-brain', href: '#', icon: 'fa-brain', label: 'Brand Brain', saasPath: '/brand-brain' },
  { id: 'rules', href: 'rules.html', icon: 'fa-cogs', label: 'Auto-Rules' },
  { id: 'account-hub', href: 'account-hub.html', icon: 'fa-link', label: 'Accounts' },
  { id: 'account-creator', href: 'account-creator.html', icon: 'fa-user-plus', label: 'Acct Creator' },
  { id: 'dashboard-users', href: '#', icon: 'fa-user', label: 'My Account', saasPath: '/dashboard/users' },
  { id: 'dashboard-admin', href: '#', icon: 'fa-shield-alt', label: 'Admin', saasPath: '/dashboard/admin' },
  { id: 'dashboard-issues', href: '#', icon: 'fa-tools', label: 'Issue Control', saasPath: '/dashboard/issues' },
  { id: 'dns', href: 'dns.html', icon: 'fa-globe', label: 'DNS' },
  { id: 'integrations', href: 'integrations.html', icon: 'fa-plug', label: 'Integrations' },
  { id: 'settings', href: 'settings.html', icon: 'fa-sliders-h', label: 'Settings' },
  { id: 'support', href: '#', icon: 'fa-comments', label: 'Imperialism Brain', saasPath: '/support' },
  { id: 'campaign-manager', href: '#', icon: 'fa-clipboard-list', label: 'Campaign Manager', saasPath: '/campaign-manager' },
];

const NAV_SECTIONS = [
  { id: 'mission', label: 'Dashboard', ids: ['dashboard'] },
  { id: 'create', label: 'Create & Publish', ids: ['onboarding', 'content-hub', 'browse-posts', 'content-library', 'design-studio', 'video-studio', 'brand', 'calendar', 'scheduler'] },
  { id: 'discovery', label: 'Discovery & Replies', ids: ['prompt-vault', 'engagement', 'history', 'keywords', 'seo-tools'] },
  { id: 'labs', label: 'Growth Labs', ids: ['reddit-ai', 'quora-traffic'] },
  { id: 'automation', label: 'Automation', ids: ['automations', 'sheet-automation', 'podcast-studio', 'brand-brain', 'rules'] },
  { id: 'accounts', label: 'Accounts', ids: ['account-hub', 'account-creator'] },
  { id: 'system', label: 'System', ids: ['dashboard-users', 'dashboard-admin', 'dashboard-issues', 'campaign-manager', 'support', 'dns', 'integrations', 'settings'] },
];

const NAV_BY_ID = Object.fromEntries(NAV_ITEMS.map((item) => [item.id, item]));

const FILE_TO_PAGE_ID = {
  dashboard: 'dashboard',
  onboarding: 'onboarding',
  engagement: 'engagement',
  history: 'history',
  keywords: 'keywords',
  'seo-tools': 'seo-tools',
  'reddit-ai-suite': 'reddit-ai',
  'quora-traffic-ops': 'quora-traffic',
  automations: 'automations',
  rules: 'rules',
  'account-hub': 'account-hub',
  'account-creator': 'account-creator',
  'content-hub': 'content-hub',
  'content-library': 'content-library',
  'design-studio': 'design-studio',
  'video-studio': 'video-studio',
  brand: 'brand',
  calendar: 'calendar',
  settings: 'settings',
  scheduler: 'scheduler',
  dns: 'dns',
  integrations: 'integrations',
};

const NAV_SEARCH_ALIASES = {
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

const COLLAPSE_KEY = 'siNavCollapsedSections';
const SIDEBAR_COLLAPSED_KEY = 'siSidebarCollapsed';
const PINNED_NAV_KEY = 'siDeskPinnedNavIds';
const RECENT_NAV_KEY = 'siDeskRecentNavIds';

function readIdList(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch (e) {
    return [];
  }
}

function saveIdList(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (e) { /* ignore */ }
}

function recordRecentPage(pageId) {
  if (!pageId || pageId === 'dashboard' || !NAV_BY_ID[pageId]) return;
  const prev = readIdList(RECENT_NAV_KEY);
  if (prev[0] === pageId) return;
  const next = [pageId, ...prev.filter((id) => id !== pageId)].slice(0, 6);
  saveIdList(RECENT_NAV_KEY, next);
}

function togglePinnedPage(pageId) {
  if (!pageId || !NAV_BY_ID[pageId]) return;
  const prev = readIdList(PINNED_NAV_KEY);
  const next = prev.includes(pageId)
    ? prev.filter((id) => id !== pageId)
    : [...prev, pageId].slice(-8);
  saveIdList(PINNED_NAV_KEY, next);
}

let _hashListenerBound = false;

function detectActivePageId() {
  if (typeof window !== 'undefined') {
    if (window.location?.hash === '#browse-posts') return 'browse-posts';
  }
  const path = (typeof window !== 'undefined' && window.location?.pathname) || '';
  const file = path.split('/').pop() || 'dashboard.html';
  const base = file.replace('.html', '');
  return FILE_TO_PAGE_ID[base] || 'dashboard';
}

function getCollapsedSections() {
  try {
    const raw = localStorage.getItem(COLLAPSE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveCollapsedSections(map) {
  try {
    localStorage.setItem(COLLAPSE_KEY, JSON.stringify(map));
  } catch (e) { /* ignore */ }
}

async function openSaasModule(path) {
  try {
    const { ipcRenderer } = require('electron');
    const base = await ipcRenderer.invoke('get-saas-web-url');
    const url = `${String(base || 'https://www.socialimperialism.com').replace(/\/$/, '')}${path}`;
    await ipcRenderer.invoke('open-external-url', url);
  } catch (e) {
    console.warn('SaaS nav open failed:', e.message);
  }
}

function sectionForPageId(pageId) {
  const sec = NAV_SECTIONS.find((s) => s.ids.includes(pageId));
  return sec?.id || null;
}

function buildNavLinkRowHtml(item, active, isPinned, keyPrefix = '') {
  const isActive = item.id === active;
  const cls = isActive ? 'nav-link active' : 'nav-link';
  const currentAttr = isActive ? ' aria-current="page"' : '';
  const saasAttr = item.saasPath ? ` data-saas-path="${item.saasPath}"` : '';
  const pinLabel = isPinned ? `Unpin ${item.label}` : `Pin ${item.label}`;
  const pinCls = isPinned ? 'nav-pin-btn is-pinned' : 'nav-pin-btn';
  const dataNavId = keyPrefix ? `${keyPrefix}-${item.id}` : item.id;
  return `<div class="nav-link-row">
    <a href="${item.href}" class="${cls}"${currentAttr} title="${item.label}" data-nav-id="${dataNavId}" data-item-id="${item.id}" data-nav-label="${item.label.toLowerCase()}"${saasAttr}><i class="fas ${item.icon}" aria-hidden="true"></i><span>${item.label}</span></a>
    <button type="button" class="${pinCls}" data-pin-id="${item.id}" aria-label="${pinLabel}" title="${pinLabel}">${isPinned ? '★' : '☆'}</button>
  </div>`;
}

function buildNavHtml(activeId) {
  const active = activeId || detectActivePageId();
  recordRecentPage(active);
  const collapsed = getCollapsedSections();
  const activeSection = sectionForPageId(active);
  const pinnedIds = readIdList(PINNED_NAV_KEY).filter((id) => !!NAV_BY_ID[id]);
  const pinnedSet = new Set(pinnedIds);
  const recentIds = readIdList(RECENT_NAV_KEY).filter((id) => !!NAV_BY_ID[id] && !pinnedSet.has(id)).slice(0, 4);

  const pinnedHtml = pinnedIds.length
    ? `<div class="nav-section nav-section-quick" data-section-id="pinned">
        <div class="nav-section-label nav-section-label-static">Pinned</div>
        <div class="nav-section-items">${pinnedIds.map((id) => buildNavLinkRowHtml(NAV_BY_ID[id], active, true, 'pin')).join('')}</div>
      </div>`
    : '';

  const recentHtml = recentIds.length
    ? `<div class="nav-section nav-section-quick" data-section-id="recent">
        <div class="nav-section-label nav-section-label-static">Recent</div>
        <div class="nav-section-items">${recentIds.map((id) => buildNavLinkRowHtml(NAV_BY_ID[id], active, false, 'recent')).join('')}</div>
      </div>`
    : '';

  const sectionsHtml = NAV_SECTIONS.map((section) => {
    const links = section.ids
      .map((id) => NAV_BY_ID[id])
      .filter(Boolean)
      .map((item) => buildNavLinkRowHtml(item, active, pinnedSet.has(item.id)))
      .join('');
    if (!links) return '';

    const singleItem = section.ids.length === 1 && NAV_BY_ID[section.ids[0]];
    const isSingleSelfNamed = singleItem && section.label.trim().toLowerCase() === singleItem.label.trim().toLowerCase();
    const isCollapsed = !isSingleSelfNamed && collapsed[section.id] === true && section.id !== activeSection;
    const collapsedCls = isCollapsed ? ' collapsed' : '';
    const itemsId = `nav-section-items-${section.id}`;
    const toggleHtml = isSingleSelfNamed
      ? ''
      : `<button type="button" class="nav-section-toggle" aria-expanded="${!isCollapsed}" aria-controls="${itemsId}" title="${isCollapsed ? 'Expand' : 'Collapse'} ${section.label}">
        <span class="nav-section-label">${section.label}</span>
        <i class="fas fa-chevron-down nav-section-chevron" aria-hidden="true"></i>
      </button>`;

    return `<div class="nav-section${collapsedCls}" data-section-id="${section.id}">
      ${toggleHtml}
      <div id="${itemsId}" class="nav-section-items">${links}</div>
    </div>`;
  }).join('');

  return `${pinnedHtml}${recentHtml}${sectionsHtml}`;
}

function updateSidebarActiveState(activeId) {
  if (typeof document === 'undefined') return;
  const active = activeId || detectActivePageId();
  document.querySelectorAll('.sidebar-nav-links .nav-link').forEach((el) => {
    const isAct = el.dataset.navId === active;
    el.classList.toggle('active', isAct);
    if (isAct) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });

  const secId = sectionForPageId(active);
  if (secId) {
    const collapsed = getCollapsedSections();
    if (collapsed[secId]) {
      collapsed[secId] = false;
      saveCollapsedSections(collapsed);
      const sec = document.querySelector(`.nav-section[data-section-id="${secId}"]`);
      if (sec) {
        sec.classList.remove('collapsed');
        sec.querySelector('.nav-section-toggle')?.setAttribute('aria-expanded', 'true');
      }
    }
  }
}

function bindSectionToggles() {
  document.querySelectorAll('.nav-section-toggle').forEach((btn) => {
    if (btn.dataset.bound === '1') return;
    btn.addEventListener('click', () => {
      const section = btn.closest('.nav-section');
      if (!section) return;
      const id = section.dataset.sectionId;
      const collapsed = getCollapsedSections();
      const willCollapse = !section.classList.contains('collapsed');
      collapsed[id] = willCollapse;
      saveCollapsedSections(collapsed);
      section.classList.toggle('collapsed', willCollapse);
      btn.setAttribute('aria-expanded', willCollapse ? 'false' : 'true');
      const secLabel = btn.querySelector('.nav-section-label')?.textContent?.trim() || '';
      if (secLabel) btn.setAttribute('title', `${willCollapse ? 'Expand' : 'Collapse'} ${secLabel}`);
    });
    btn.dataset.bound = '1';
  });
}

function applyAllSectionCollapse(map) {
  saveCollapsedSections(map);
  document.querySelectorAll('.nav-section').forEach((sec) => {
    const id = sec.dataset.sectionId;
    const isCollapsed = map[id] === true;
    sec.classList.toggle('collapsed', isCollapsed);
    sec.querySelector('.nav-section-toggle')?.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
  });
}

function collapseAllSections() {
  const active = sectionForPageId(detectActivePageId());
  const map = Object.fromEntries(NAV_SECTIONS.map((s) => [s.id, true]));
  if (active) map[active] = false;
  applyAllSectionCollapse(map);
}

function expandAllSections() {
  applyAllSectionCollapse({});
}

function bindSectionBulkControls() {
  document.getElementById('siExpandAllSections')?.addEventListener('click', expandAllSections);
  document.getElementById('siCollapseAllSections')?.addEventListener('click', collapseAllSections);
}

function bindNavSearch() {
  const input = document.getElementById('siNavSearch');
  if (!input || input.dataset.bound === '1') return;

  let selectedIdx = 0;

  const getVisibleLinks = () =>
    [...document.querySelectorAll('.sidebar-nav-links .nav-section:not(.nav-section-quick) .nav-link:not(.nav-hidden)')];

  const syncKbdHighlight = (hasQuery) => {
    const visibleLinks = getVisibleLinks();
    if (!visibleLinks.length || !hasQuery) {
      document.querySelectorAll('.sidebar-nav-links .nav-link.is-kbd-selected').forEach((el) => {
        el.classList.remove('is-kbd-selected');
      });
      selectedIdx = 0;
      return;
    }
    selectedIdx = ((selectedIdx % visibleLinks.length) + visibleLinks.length) % visibleLinks.length;
    visibleLinks.forEach((el, idx) => {
      el.classList.toggle('is-kbd-selected', idx === selectedIdx);
    });
    visibleLinks[selectedIdx]?.scrollIntoView?.({ block: 'nearest' });
  };

  const runFilter = () => {
    const q = input.value.trim().toLowerCase();
    let visible = 0;
    document.querySelectorAll('.sidebar-nav-links .nav-section-quick').forEach((sec) => {
      sec.style.display = q ? 'none' : '';
    });
    document.querySelectorAll('.sidebar-nav-links .nav-section:not(.nav-section-quick) .nav-link').forEach((link) => {
      const id = (link.dataset.itemId || link.dataset.navId || '').toLowerCase();
      const label = link.dataset.navLabel || link.textContent.toLowerCase();
      const aliases = NAV_SEARCH_ALIASES[id] || [];
      const show = !q
        || label.includes(q)
        || id.includes(q)
        || aliases.some((a) => a.includes(q) || (a.length >= 3 && q.includes(a)));
      link.classList.toggle('nav-hidden', !show);
      const row = link.closest('.nav-link-row');
      if (row) row.classList.toggle('nav-hidden', !show);
      if (show) visible += 1;
    });

    document.querySelectorAll('.nav-section:not(.nav-section-quick)').forEach((sec) => {
      const anyVisible = !!sec.querySelector('.nav-link:not(.nav-hidden)');
      sec.style.display = anyVisible ? '' : 'none';
      if (q && anyVisible) {
        sec.classList.remove('collapsed');
      }
    });

    const meta = document.getElementById('siNavSearchMeta');
    if (meta) {
      meta.textContent = q ? `${visible} ${visible === 1 ? 'module' : 'modules'} match · ↑↓ Enter ↵` : '';
      meta.style.display = q ? 'block' : 'none';
    }

    const empty = document.getElementById('siNavNoResults');
    if (empty) empty.classList.toggle('visible', q.length > 0 && visible === 0);

    selectedIdx = 0;
    syncKbdHighlight(q.length > 0);
  };

  input.addEventListener('input', runFilter);
  input.addEventListener('keydown', (e) => {
    const hasQuery = input.value.trim().length > 0;
    if (e.key === 'Escape') {
      input.value = '';
      runFilter();
      input.blur();
    } else if (e.key === 'ArrowDown' && hasQuery) {
      e.preventDefault();
      selectedIdx += 1;
      syncKbdHighlight(true);
    } else if (e.key === 'ArrowUp' && hasQuery) {
      e.preventDefault();
      selectedIdx -= 1;
      syncKbdHighlight(true);
    } else if (e.key === 'Enter' && hasQuery) {
      const visibleLinks = getVisibleLinks();
      const target = visibleLinks[selectedIdx] || visibleLinks[0];
      if (target) {
        e.preventDefault();
        target.click();
      }
    }
  });

  document.getElementById('siNavResetSearch')?.addEventListener('click', () => {
    input.value = '';
    runFilter();
    input.focus();
  });

  if (typeof window !== 'undefined' && !window.__siDeskNavShortcutBound) {
    window.__siDeskNavShortcutBound = true;
    window.addEventListener('keydown', (e) => {
      const isCmdK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      const el = e.target;
      const isTyping = el && (/^(INPUT|TEXTAREA|SELECT)$/i.test(el.tagName) || el.isContentEditable);
      if (isCmdK || (e.key === '/' && !isTyping)) {
        const searchEl = document.getElementById('siNavSearch');
        if (searchEl) {
          e.preventDefault();
          document.body.classList.remove('sidebar-collapsed');
          searchEl.focus();
        }
      }
    });
  }

  input.dataset.bound = '1';
}

function bindSidebarCollapse() {
  const btn = document.getElementById('siSidebarCollapseBtn');
  if (!btn || btn.dataset.bound === '1') return;

  const apply = (collapsed) => {
    document.body.classList.toggle('sidebar-collapsed', collapsed);
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    btn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    btn.setAttribute('title', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    const icon = btn.querySelector('i');
    if (icon) {
      icon.className = collapsed ? 'fas fa-angle-double-right' : 'fas fa-angle-double-left';
    }
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
    } catch (e) { /* ignore */ }
  };

  let collapsed = false;
  try {
    collapsed = localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch (e) { /* ignore */ }
  apply(collapsed);

  btn.addEventListener('click', () => {
    collapsed = !document.body.classList.contains('sidebar-collapsed');
    apply(collapsed);
  });
  btn.dataset.bound = '1';
}

function bindSidebarNavLinks() {
  if (typeof document === 'undefined') return;
  const nav = document.querySelector('.sidebar-nav-links');
  if (!nav || nav.dataset.bound === '1') return;

  nav.addEventListener('click', (e) => {
    const pinBtn = e.target.closest('button.nav-pin-btn');
    if (pinBtn) {
      e.preventDefault();
      e.stopPropagation();
      const pinId = pinBtn.dataset.pinId;
      if (pinId) {
        togglePinnedPage(pinId);
        renderAppSidebar(detectActivePageId());
      }
      return;
    }
    const link = e.target.closest('a.nav-link');
    if (!link) return;
    const saasPath = link.dataset.saasPath;
    if (saasPath) {
      e.preventDefault();
      openSaasModule(saasPath);
      return;
    }
    const href = link.getAttribute('href') || '';
    if (!href.includes('#')) return;

    const currentFile = location.pathname.split('/').pop() || 'dashboard.html';
    const [pathPart, hashPart] = href.split('#');
    const targetFile = pathPart || currentFile;
    if ((targetFile === currentFile || !pathPart) && hashPart) {
      const nextHash = `#${hashPart}`;
      if (location.hash !== nextHash) {
        e.preventDefault();
        location.hash = nextHash;
        updateSidebarActiveState(link.dataset.navId);
        window.dispatchEvent(new CustomEvent('si-nav-hash', { detail: { id: link.dataset.navId, hash: nextHash } }));
      }
    }
  });
  nav.dataset.bound = '1';
}

function bindSidebarFooterLinks() {
  const health = document.getElementById('siHealthLink');
  if (!health || health.dataset.bound === '1') return;
  health.addEventListener('click', (e) => {
    const saasPath = health.dataset.saasPath;
    if (!saasPath) return;
    e.preventDefault();
    openSaasModule(saasPath);
  });
  health.dataset.bound = '1';
}

function bindHashActiveSync() {
  if (typeof window === 'undefined' || _hashListenerBound) return;
  window.addEventListener('hashchange', () => {
    updateSidebarActiveState(detectActivePageId());
    window.dispatchEvent(new CustomEvent('si-nav-hash', { detail: { id: detectActivePageId(), hash: location.hash } }));
  });
  _hashListenerBound = true;
}

function renderAppSidebar(activeId) {
  if (typeof document === 'undefined') return false;
  const el = document.getElementById('app-sidebar');
  if (!el) return false;

  const navHtml = buildNavHtml(activeId);

  el.className = 'sidebar app-sidebar';
  el.innerHTML = `
    <div class="si-sidebar-header">
      <div class="sidebar-title-container">
        <img src="logo.png" alt="Social Imperialism" class="sidebar-logo" onerror="this.style.display='none'">
        <h2 class="sidebar-title">Social<br>Imperialism</h2>
      </div>
      <div class="si-sidebar-search">
        <i class="fas fa-search"></i>
        <input type="search" id="siNavSearch" placeholder="Filter menu… (Ctrl+K or /)" autocomplete="off" aria-label="Filter navigation" aria-keyshortcuts="Control+K /">
      </div>
      <div class="nav-search-meta" id="siNavSearchMeta" role="status" aria-live="polite" style="display:none;"></div>
      <div class="si-sidebar-section-controls">
        <button type="button" class="si-section-ctrl" id="siExpandAllSections" title="Expand all sections">Expand all</button>
        <button type="button" class="si-section-ctrl" id="siCollapseAllSections" title="Collapse all sections">Collapse all</button>
      </div>
      <div class="campaign-switcher-box">
        <select id="sidebarCampaignSwitcher" aria-label="Active campaign">
          <option value="">Loading campaigns…</option>
        </select>
      </div>
    </div>
    <nav class="sidebar-nav-links" aria-label="Main navigation">
      ${navHtml}
      <div class="nav-no-results" id="siNavNoResults">
        <div>No menu items match your search.</div>
        <button type="button" class="si-section-ctrl" id="siNavResetSearch" style="margin-top:6px;">Reset search</button>
      </div>
    </nav>
    <div class="si-sidebar-footer">
      <button type="button" class="si-collapse-btn" id="siSidebarCollapseBtn" title="Collapse sidebar">
        <i class="fas fa-angle-double-left"></i><span>Collapse</span>
      </button>
      <button type="button" class="si-sign-out-btn" id="siSignOutBtn" title="Sign out">
        <i class="fas fa-sign-out-alt"></i><span>Sign Out</span>
      </button>
      <a href="#" class="sidebar-footer-link" id="siHealthLink" data-saas-path="/settings?tab=system" title="System health">
        <i class="fas fa-circle si-health-dot" id="siHealthDot" style="font-size:0.45rem;color:#10b981;"></i>
        <span id="siHealthLabel">Checking…</span>
      </a>
      <div class="si-version-label" id="siAppVersion"></div>
    </div>`;

  try {
    const ver = require('./package.json').version;
    const verEl = document.getElementById('siAppVersion');
    if (verEl) verEl.textContent = `v${ver}`;
  } catch (e) { /* ignore */ }

  if (typeof window !== 'undefined') window.siOpenSaasModule = openSaasModule;
  bindSidebarNavLinks();
  bindSidebarFooterLinks();
  bindHashActiveSync();
  bindSectionToggles();
  bindSectionBulkControls();
  bindNavSearch();
  bindSidebarCollapse();
  return true;
}

async function initSidebarHealthBadge() {
  if (typeof document === 'undefined') return;
  const dot = document.getElementById('siHealthDot');
  const label = document.getElementById('siHealthLabel');
  if (!dot || !label) return;

  let ipcRenderer;
  try {
    ({ ipcRenderer } = require('electron'));
  } catch (e) {
    label.textContent = 'Live';
    return;
  }

  try {
    const report = await ipcRenderer.invoke('get-page-health');
    const s = report?.summary || {};
    const broken = s.broken || 0;
    const warn = s.warn || 0;
    if (broken > 0) {
      dot.style.color = '#f87171';
      label.textContent = `${broken} broken`;
    } else if (warn > 0) {
      dot.style.color = '#fbbf24';
      label.textContent = `${warn} need setup`;
    } else {
      dot.style.color = '#10b981';
      label.textContent = `${s.ok || 0} pages ready`;
    }
  } catch (e) {
    dot.style.color = '#94a3b8';
    label.textContent = 'Live';
  }
}

async function initSidebarCampaignSwitcher(onChange) {
  if (typeof document === 'undefined') return;
  const sel = document.getElementById('sidebarCampaignSwitcher');
  if (!sel) return;

  let ipcRenderer;
  try {
    ({ ipcRenderer } = require('electron'));
  } catch (e) {
    return;
  }

  try {
    const camps = await ipcRenderer.invoke('get-settings') || [];
    sel.innerHTML = '';
    if (!camps.length) {
      const o = document.createElement('option');
      o.value = '';
      o.textContent = 'No campaigns — Setup Wizard';
      sel.appendChild(o);
    } else {
      camps.forEach((c) => {
        const o = document.createElement('option');
        o.value = c.id;
        o.textContent = c.brandName || c.id;
        sel.appendChild(o);
      });
    }
    const active = await ipcRenderer.invoke('get-active-campaign').catch(() => null);
    if (active?.id) sel.value = active.id;
  } catch (e) {
    console.warn('Campaign switcher load failed:', e.message);
  }

  if (sel.dataset.bound !== '1') {
    sel.onchange = async () => {
      try {
        if (sel.value) await ipcRenderer.invoke('set-active-campaign', sel.value);
        if (typeof onChange === 'function') onChange(sel.value);
      } catch (e) {
        console.warn('Campaign switch failed:', e.message);
      }
    };
    sel.dataset.bound = '1';
  }
}

function integratePageGrokAssist(activeId) {
  if (typeof document === 'undefined') return;
  const pageId = activeId || detectActivePageId();

  const run = () => {
    try {
      const { integrateGrokForPage } = require('./grok-integrate');
      integrateGrokForPage(pageId);
    } catch (e) {
      console.warn('Grok integrate:', e.message);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
  } else {
    requestAnimationFrame(run);
  }
}

function mountAppSidebar(activeId, onChange) {
  if (typeof document === 'undefined') return;

  try {
    const { getIpcRenderer } = require('./renderer-ipc');
    const ipc = getIpcRenderer();
    if (ipc && typeof window !== 'undefined') window.__siIpcRenderer = ipc;
  } catch (e) { /* optional */ }

  const resolvedActive = activeId || detectActivePageId();

  const boot = () => {
    document.body.classList.add('app-shell');
    if (!renderAppSidebar(resolvedActive)) return;
    try {
      const authSession = require('./js/auth-session');
      authSession.initAuthSession().then(() => authSession.bindLogoutButton());
    } catch (e) {
      console.warn('Auth guard:', e.message);
    }
    initSidebarCampaignSwitcher(onChange);
    initSidebarHealthBadge();
    integratePageGrokAssist(resolvedActive);
    updateSidebarActiveState(resolvedActive);
  };

  if (document.getElementById('app-sidebar')) {
    boot();
    return;
  }

  const onReady = () => boot();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady, { once: true });
  } else {
    onReady();
  }
}

module.exports = {
  NAV_ITEMS,
  NAV_SECTIONS,
  detectActivePageId,
  renderAppSidebar,
  updateSidebarActiveState,
  initSidebarCampaignSwitcher,
  mountAppSidebar,
  integratePageGrokAssist,
  bindSidebarNavLinks,
  openSaasModule,
};