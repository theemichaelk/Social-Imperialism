export type NavItem = {
  id: string;
  href: string;
  icon: string;
  label: string;
  /** Short module description for RSS / discovery feeds */
  hint?: string;
  /** Visible only to platform administrators (THEE_MICHAEL) */
  adminOnly?: boolean;
};

export type NavSection = {
  id: string;
  label: string;
  items: NavItem[];
};

export type NavActiveContext = {
  pathname: string;
  tab?: string | null;
};

/** Legacy paths that map to a canonical sidebar item id */
const NAV_PATH_ALIASES: Record<string, string> = {
  '/verified-nodes': 'campaign-manager',
};

const DASHBOARD_SILOED_TABS = new Set(['users', 'admin']);

export function isNavItemActive(item: NavItem, ctx: NavActiveContext): boolean {
  const { pathname, tab } = ctx;
  const aliasId = NAV_PATH_ALIASES[pathname];
  if (aliasId && item.id === aliasId) return true;

  if (item.id === 'dashboard-users' && pathname === '/dashboard/users') return true;
  if (item.id === 'dashboard-admin' && pathname === '/dashboard/admin') return true;
  if (item.id === 'dashboard-issues' && pathname === '/dashboard/issues') return true;

  if (item.href !== pathname) {
    // Highlight parent module for nested sub-routes (e.g. /account-hub/browser-connect -> account-hub)
    if (item.href !== '/dashboard' && item.href !== '/' && pathname.startsWith(`${item.href}/`)) {
      return true;
    }
    return false;
  }

  if (pathname === '/dashboard' && item.id === 'dashboard') {
    return !tab || !DASHBOARD_SILOED_TABS.has(tab);
  }

  return true;
}

export function findActiveNavSectionId(ctx: NavActiveContext): string | undefined {
  return NAV_SECTIONS.find((section) => section.items.some((item) => isNavItemActive(item, ctx)))?.id;
}

export const NAV_SECTIONS: NavSection[] = [
  { id: 'mission', label: 'Dashboard', items: [
    { id: 'dashboard', href: '/dashboard', icon: '🏠', label: 'Dashboard', hint: 'Overview, KPIs, live analytics, recent activity' },
  ]},
  { id: 'create', label: 'Create & Publish', items: [
    { id: 'onboarding', href: '/onboarding', icon: '🚀', label: 'Setup Wizard', hint: 'Website-to-Brand DNA onboarding, 30-day campaign generator' },
    { id: 'content-hub', href: '/content-hub', icon: '✏️', label: 'Create', hint: 'Post Composer, Imperial AI writer, image/video upload, first comment, platform settings' },
    { id: 'browse-posts', href: '/browse-posts', icon: '🧭', label: 'Browse Posts', hint: 'Discovery feeds, trending articles, viral post inspiration' },
    { id: 'content-library', href: '/content-library', icon: '📁', label: 'Library', hint: 'Media Library, folders, stock search, uploaded videos and images' },
    { id: 'design-studio', href: '/design-studio', icon: '🎨', label: 'Design Studio', hint: 'Brand-token templates, carousels, visual layouts, ad creatives' },
    { id: 'video-studio', href: '/video-studio', icon: '🎬', label: 'Video Studio', hint: 'AI video generator, talking-head captions, B-roll, avatars, URL-to-video, viral remix' },
    { id: 'brand', href: '/brand', icon: '🎯', label: 'Brand', hint: 'Brand DNA, Link-in-Bio microsites, short links, UTM tracking, white-label reports' },
    { id: 'calendar', href: '/calendar', icon: '📅', label: 'Calendar', hint: 'Visual social planner, client approval portal, scheduled posts' },
    { id: 'scheduler', href: '/scheduler', icon: '⏱️', label: 'Scheduler', hint: 'Publishing queue, AI best times, CSV bulk upload, evergreen repeat slots' },
  ]},
  { id: 'discovery', label: 'Discovery & Replies', items: [
    { id: 'prompt-vault', href: '/prompt-vault', icon: '🗄️', label: 'Prompt Vault', hint: 'Saved AI prompts, hooks, scripts, reusable templates' },
    { id: 'engagement', href: '/engagement', icon: '👥', label: 'Engagement', hint: 'Unified Social Inbox, DMs, comments, saved replies' },
    { id: 'history', href: '/history', icon: '📜', label: 'AI Replies', hint: 'Automated reply logs, comment history, outreach audit' },
    { id: 'keywords', href: '/keywords', icon: '🏷️', label: 'Keywords', hint: 'Hashtag monitoring, brand mentions, competitor tracking' },
    { id: 'seo-tools', href: '/seo-tools', icon: '🔍', label: 'SEO Tools', hint: 'Search optimization, metadata, content scoring' },
  ]},
  { id: 'labs', label: 'Growth Labs', items: [
    { id: 'reddit-ai', href: '/reddit-ai', icon: '🧠', label: 'Growth Lab', hint: 'Community growth, viral experiments, audience intelligence' },
    { id: 'quora-traffic', href: '/quora-traffic', icon: '❓', label: 'Quora Ops', hint: 'Q&A authority traffic and answer workflows' },
  ]},
  { id: 'automation', label: 'Automation', items: [
    { id: 'automations', href: '/automations', icon: '🔀', label: 'Automations', hint: 'RSS-to-Social, evergreen recycling, webhook pipelines' },
    { id: 'sheet-automation', href: '/sheet-automation', icon: '📊', label: 'Sheet Automation', hint: 'Google Sheets & Excel link research, video rendering, and scheduled posting' },
    { id: 'podcast-studio', href: '/podcast-studio', icon: '🎙️', label: 'AI Podcast Studio', hint: 'RSS-to-content, video, deep-dive audio overviews, and multi-platform podcast distribution' },
    { id: 'brand-brain', href: '/brand-brain', icon: '🧬', label: 'Brand Brain', hint: 'Brand Brains, always-on content listeners, automation recipes, and the signed publish bridge' },
    { id: 'rules', href: '/rules', icon: '⚙️', label: 'Auto-Rules', hint: 'Trigger rules, auto-moderation, scheduling rules' },
  ]},
  { id: 'accounts', label: 'Accounts', items: [
    { id: 'account-hub', href: '/account-hub', icon: '🔗', label: 'Accounts', hint: 'Connect Facebook, Instagram, TikTok, YouTube, LinkedIn, X, Threads, Pinterest' },
    { id: 'account-creator', href: '/account-creator', icon: '➕', label: 'Acct Creator', hint: 'Provision and organize social profiles and workspaces' },
  ]},
  { id: 'system', label: 'System', items: [
    { id: 'dashboard-users', href: '/dashboard/users', icon: '👤', label: 'My Account', hint: 'Profile, billing, subscription, team access' },
    { id: 'dashboard-admin', href: '/dashboard/admin', icon: '🛡️', label: 'Admin', hint: 'Platform administration and governance', adminOnly: true },
    { id: 'dashboard-issues', href: '/dashboard/issues', icon: '🛠️', label: 'Issue Control', hint: 'Diagnostics, incident control, self-healing', adminOnly: true },
    { id: 'campaign-manager', href: '/campaign-manager', icon: '📋', label: 'Campaign Manager', hint: 'Multi-channel campaigns, tracking, verified nodes' },
    { id: 'support', href: '/support', icon: '💬', label: 'Imperialism Brain', hint: 'AI copilot, live support, natural language navigation' },
    { id: 'dns', href: '/dns', icon: '🌐', label: 'DNS', hint: 'Custom domains for short links and bio pages' },
    { id: 'integrations', href: '/integrations', icon: '🔌', label: 'Integrations', hint: 'API keys, webhooks, Sovereign CLI, OpenAPI' },
    { id: 'settings', href: '/settings', icon: '🎛️', label: 'Settings', hint: 'Workspace preferences, AI models, notifications' },
  ]},
];