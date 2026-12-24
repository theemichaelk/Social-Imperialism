/** Client mirror of packages/core/src/commando/sidebarModuleBridge.js (32 modules + campaign switcher). */

export interface CommandoModuleDescriptor {
  id: string;
  group: string;
  label: string;
  capability: string;
}

export const COMMANDO_MODULE_REGISTRY: CommandoModuleDescriptor[] = [
  { id: 'campaign-switcher', group: 'Campaign', label: 'Campaign switcher', capability: 'Campaign-scoped watchlist switcher, per-campaign mode chip, instant campaign-voice binding' },
  { id: 'dashboard', group: 'Dashboard', label: 'Dashboard', capability: 'Live Commando Radar KPI strip: first-comment win rate, active sweeps, pending drafts, warm leads, shared rate-budget utilization' },
  { id: 'onboarding', group: 'Create & Publish', label: 'Setup Wizard', capability: 'One-step Commando watchlist with the default @every 30m schedule, or resume an open onboarding session' },
  { id: 'content-hub', group: 'Create & Publish', label: 'Create', capability: 'Turn a hot thread or Commando idea into a post; attach first-comment hook and puzzle-tease notes' },
  { id: 'browse-posts', group: 'Create & Publish', label: 'Browse Posts', capability: 'Commando attribution per post; pick posts as targets' },
  { id: 'content-library', group: 'Create & Publish', label: 'Library', capability: 'Save reusable high-converting reply templates and assets' },
  { id: 'design-studio', group: 'Create & Publish', label: 'Design Studio', capability: 'Turn a Commando idea into a visual; puzzle and visual hook notes' },
  { id: 'video-studio', group: 'Create & Publish', label: 'Video Studio', capability: 'Turn a Commando idea into a video; early-comment watch on published videos' },
  { id: 'brand', group: 'Create & Publish', label: 'Brand', capability: 'Sync brand voice, forbidden phrases, CTA guardrails and persona into the reply composer' },
  { id: 'calendar', group: 'Create & Publish', label: 'Calendar', capability: 'Publish-to-Watch enrollment badges and shared rate-budget view per day' },
  { id: 'scheduler', group: 'Create & Publish', label: 'Scheduler', capability: 'Publish-to-Watch hook and shared budget so scheduled posts and sweeps never collide' },
  { id: 'prompt-vault', group: 'Discovery & Replies', label: 'Prompt Vault', capability: 'Versioned 23-platform first-comment and puzzle-tease prompt packs per campaign' },
  { id: 'engagement', group: 'Discovery & Replies', label: 'Engagement', capability: 'Primary Commando Command Center: 23-platform matrix, watchlist builder, draft queue, dedup ledger and hooks 1-4' },
  { id: 'history', group: 'Discovery & Replies', label: 'AI Replies', capability: 'Reply logs with 23-platform tone, puzzle-tease, trigram anti-spam and dedup checks' },
  { id: 'keywords', group: 'Discovery & Replies', label: 'Keywords', capability: 'Two-way sync between tracked keywords/hashtags and watchlist keywords, hashtags, niches and brands' },
  { id: 'seo-tools', group: 'Discovery & Replies', label: 'SEO Tools', capability: 'Feed trending search questions into discovery keywords; surface brand-mention opportunities' },
  { id: 'reddit-ai', group: 'Growth Labs', label: 'Growth Lab', capability: 'A/B test first-comment hooks, timing windows and reply styles with reply-back attribution' },
  { id: 'quora-traffic', group: 'Growth Labs', label: 'Quora Ops', capability: 'Quora structured mini-answer composer, question freshness scoring, dedup ledger' },
  { id: 'automations', group: 'Automation', label: 'Automations', capability: 'Three Commando routine templates under automation freeze' },
  { id: 'sheet-automation', group: 'Automation', label: 'Sheet Automation', capability: 'Bulk import/export watchlists; export reply and lead ledgers' },
  { id: 'podcast-studio', group: 'Automation', label: 'AI Podcast Studio', capability: 'Extract hot questions and debates from sweeps as episode topics' },
  { id: 'brand-brain', group: 'Automation', label: 'Brand Brain', capability: 'Live source of truth for brand context; high-performing replies feed back into Brand Brain' },
  { id: 'rules', group: 'Automation', label: 'Auto-Rules', capability: 'Event rules for warm leads, rate limits and published posts' },
  { id: 'account-hub', group: 'Accounts', label: 'Accounts', capability: '23-platform transport readiness, token and scope health, shared rate-budget gauge' },
  { id: 'account-creator', group: 'Accounts', label: 'Acct Creator', capability: 'Register new brand accounts into the campaign platform pool with warm-up pacing' },
  { id: 'dashboard-users', group: 'System', label: 'My Account', capability: 'Notification preferences: warm leads, draft-approval digests, pause alerts' },
  { id: 'dashboard-admin', group: 'System', label: 'Admin', capability: 'Commando telemetry, global automation freeze kill-switch, per-plan quotas' },
  { id: 'dashboard-issues', group: 'System', label: 'Issue Control', capability: 'Auto-log blockers with one-click remediation' },
  { id: 'campaign-manager', group: 'System', label: 'Campaign Manager', capability: 'Multi-campaign matrix: toggle watchlists, compare reply-back rates, clone configs' },
  { id: 'support', group: 'System', label: 'Imperialism Brain', capability: 'Natural-language orchestration across all 32 modules, including onboarding' },
  { id: 'dns', group: 'System', label: 'DNS', capability: 'Verify branded domains allowed in campaign CTAs and tracking links in replies' },
  { id: 'integrations', group: 'System', label: 'Integrations', capability: 'Manage Tier 2 bot/webhook connectors and outbound warm-lead alerts' },
  { id: 'settings', group: 'System', label: 'Settings', capability: 'White-label labels, pacing, similarity threshold, default mode, retention, Publish-to-Watch window' },
];

/** Routes (href) for the 32 modules, used to resolve the active module from the pathname. */
export const COMMANDO_MODULE_ROUTES: Array<{ id: string; href: string }> = [
  { id: 'dashboard', href: '/dashboard' },
  { id: 'onboarding', href: '/onboarding' },
  { id: 'content-hub', href: '/content-hub' },
  { id: 'browse-posts', href: '/browse-posts' },
  { id: 'content-library', href: '/content-library' },
  { id: 'design-studio', href: '/design-studio' },
  { id: 'video-studio', href: '/video-studio' },
  { id: 'brand', href: '/brand' },
  { id: 'calendar', href: '/calendar' },
  { id: 'scheduler', href: '/scheduler' },
  { id: 'prompt-vault', href: '/prompt-vault' },
  { id: 'engagement', href: '/engagement' },
  { id: 'history', href: '/history' },
  { id: 'keywords', href: '/keywords' },
  { id: 'seo-tools', href: '/seo-tools' },
  { id: 'reddit-ai', href: '/reddit-ai' },
  { id: 'quora-traffic', href: '/quora-traffic' },
  { id: 'automations', href: '/automations' },
  { id: 'sheet-automation', href: '/sheet-automation' },
  { id: 'podcast-studio', href: '/podcast-studio' },
  { id: 'brand-brain', href: '/brand-brain' },
  { id: 'rules', href: '/rules' },
  { id: 'account-hub', href: '/account-hub' },
  { id: 'account-creator', href: '/account-creator' },
  { id: 'dashboard-users', href: '/dashboard/users' },
  { id: 'dashboard-admin', href: '/dashboard/admin' },
  { id: 'dashboard-issues', href: '/dashboard/issues' },
  { id: 'campaign-manager', href: '/campaign-manager' },
  { id: 'support', href: '/support' },
  { id: 'dns', href: '/dns' },
  { id: 'integrations', href: '/integrations' },
  { id: 'settings', href: '/settings' },
];

export function resolveCommandoModuleId(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const path = pathname.replace(/\/+$/, '') || '/';
  let best: { id: string; href: string } | null = null;
  for (const r of COMMANDO_MODULE_ROUTES) {
    if (path === r.href || path.startsWith(r.href + '/')) {
      if (!best || r.href.length > best.href.length) best = r;
    }
  }
  return best ? best.id : null;
}

export function getCommandoModuleDescriptor(id: string): CommandoModuleDescriptor | null {
  return COMMANDO_MODULE_REGISTRY.find((d) => d.id === id) || null;
}
