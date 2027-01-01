/**
 * Public-site blueprint — single source for marketing pages, nav, footer, and stats.
 * Synced with brain/FEATURES.md, brain/features/*.md, PRD.md, and apps/web/src/lib/nav.ts.
 * When modules, platforms, or features change, update nav.ts / brain docs — this file recomputes.
 */
import { NAV_SECTIONS } from '@/lib/nav';
import { ALL_PLATFORMS, platformDisplayName } from '@/lib/platforms';

/** Brain / blueprint sources this module mirrors */
export const BLUEPRINT_SOURCES = [
  'brain/FEATURES.md',
  'brain/features/AUDIT_ACCURACY_RULE.md',
  'brain/features/*.md',
  'PRD.md',
  'apps/web/src/lib/nav.ts',
  'apps/web/src/lib/siteBlueprint.ts',
] as const;

/** Year the platform launched — copyright displays © 2026, then © 2026–2027, © 2026–2028, etc. */
export const SITE_FOUNDING_YEAR = 2026;

export const SITE_BRAND = {
  name: 'Social Imperialism',
  tagline: 'AI Social Growth Platform',
  foundingYear: SITE_FOUNDING_YEAR,
} as const;

/** © 2026 when current year is 2026; © 2026–2027 in 2027; auto-extends each new year. */
export function formatCopyrightYears(now = new Date()): string {
  const end = now.getFullYear();
  const start = SITE_FOUNDING_YEAR;
  return start >= end ? `© ${end}` : `© ${start}–${end}`;
}

export const SITE_FOOTER = {
  copyright: (now = new Date()) =>
    `${formatCopyrightYears(now)} ${SITE_BRAND.name}. All rights reserved.`,
  creditOrg: 'The Stone Builders Rejected',
  creditUrl: 'https://tsbrenterprises.com',
  creditPerson: 'Michael K',
} as const;

/** Verified marketing constants — align with brain/FEATURES.md */
export const BLUEPRINT_METRICS = {
  ipcChannels: '488',
  platformLabel: '23',
  aiModels: '100+',
  apiIntegrations: '50+',
} as const;

export function getModuleCount(): number {
  return NAV_SECTIONS.reduce((n, s) => n + s.items.length, 0);
}

export function getAllModuleFeatures() {
  return NAV_SECTIONS.flatMap((s) =>
    s.items.map((item) => ({ ...item, section: s.label })),
  );
}

/** Anchor links on the home page (Demo → Pricing) */
export const PUBLIC_NAV_ANCHORS = [
  { id: 'demo', label: 'Demo', href: '#showcase' },
  { id: 'features', label: 'Features', href: '#features' },
  { id: 'platforms', label: 'Platforms', href: '#platforms' },
  { id: 'how-it-works', label: 'How It Works', href: '#how-it-works' },
  { id: 'pricing', label: 'Pricing', href: '#pricing' },
] as const;

export const PUBLIC_NAV_ROUTES = [
  { id: 'blog', label: 'Blog', href: '/blog' },
  { id: 'videos', label: 'Videos', href: '/videos' },
  { id: 'download', label: 'Download', href: '/download' },
  { id: 'founder', label: 'Founder', href: '/founder' },
] as const;

export type PublicNavAction = {
  id: string;
  label: string;
  href: string;
  variant: 'glass' | 'primary';
};

export function getPublicNavActions(loggedIn = false): PublicNavAction[] {
  if (loggedIn) {
    return [
      { id: 'dashboard', label: 'Open Dashboard', href: '/dashboard', variant: 'primary' },
    ];
  }
  return [
    { id: 'sign-in', label: 'Sign In', href: '/login', variant: 'glass' },
    { id: 'subscribe', label: 'Get Started', href: '/subscribe', variant: 'primary' },
  ];
}

/** Default footer links — Sign In, Dashboard, Integrations, Settings, Founder */
export const FOOTER_LEGAL_LINKS = [
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/account-deletion', label: 'Delete Account' },
] as const;

export const FOOTER_LINKS = [
  { href: '/subscribe', label: 'Get Started' },
  { href: '/blog', label: 'Blog' },
  { href: '/videos', label: 'Videos' },
  { href: '/login', label: 'Sign In' },
  { href: '/download', label: 'Download Desktop' },
  { href: '/founder', label: 'Founder' },
  { href: '/author/michael-k', label: 'Author' },
  { href: '/llms.txt', label: 'llms.txt' },
  { href: '/llms-full.txt', label: 'llms-full.txt' },
  { href: '/sitemap.html', label: 'HTML Sitemap' },
  { href: '/sitemap.xml', label: 'XML Sitemap' },
  { href: '/feed.xml', label: 'RSS Feed' },
  ...FOOTER_LEGAL_LINKS,
] as const;

export function getSiteCapabilities() {
  const modules = getModuleCount();
  return [
    { label: 'IPC Channels', value: BLUEPRINT_METRICS.ipcChannels, sub: 'full desktop parity' },
    { label: 'Platforms', value: BLUEPRINT_METRICS.platformLabel, sub: 'OAuth & live APIs' },
    { label: 'AI Models', value: BLUEPRINT_METRICS.aiModels, sub: 'Gemini & OpenRouter' },
    { label: 'App Modules', value: String(modules), sub: '20 embedded AI skills' },
  ] as const;
}

/** Display chips for the Platforms section — canonical list + data APIs */
export function getMarketingPlatforms(): string[] {
  const social = ALL_PLATFORMS.map((p) => platformDisplayName(p));
  return [...social, 'NewsAPI', 'SerpAPI'];
}

export const BILLING_PLANS = [
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'Solo founders & creators automating daily growth',
    price: '$49',
    period: '/mo',
    highlight: false,
    features: [
      '3 Social Accounts (23 Networks)',
      '500 AI Generations & Replies/mo',
      'Imperial Document & Vision OCR (PDFs, Menus, Flyers & Tables)',
      'Local Lead & Maps Intelligence (100 leads/mo + SEO Gap Score)',
      'Imperial Smart Memory (Brand Voice Sync)',
      'Human Voice Guard & 1-Click Humanize',
      'Content Hub, Calendar & Freshness Guard',
      'Keyword Tracking & Setup Wizard',
      'Web + Windows Desktop App Access',
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    tagline: 'Teams & agencies scaling organic leads across every channel',
    price: '$149',
    period: '/mo',
    highlight: true,
    features: [
      '15 Social Accounts & Isolated Multi-Account Partitions',
      '5,000 AI Generations & Replies/mo',
      'Imperial Document & Vision OCR + Competitor Ad & Thumbnail Audits',
      'Code-Motion Explainer Studio (24 Pure-Code Styles) & Viral Video Director',
      'Local Lead & Maps Intelligence (1,500 leads/mo, Geo-Grid & Email Enrich)',
      '10-Specialist SEO War Room & SERP Tools',
      'Group Rooms (@mention Relay) & Account-Badged Approval Cards',
      'Reddit Growth Lab, Quora Ops & Cited Evidence Research',
      'Visual Layout Picker, Notebook Infographics & Audio Overviews',
      'Visual Automations, Auto-Rules & Encrypted WebDAV Sync',
      'Weekly Growth Story & Warm Lead Follow-Up',
      'Verified Nodes 23-Platform Proof Tree',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    tagline: 'High-volume agencies & multi-team organizations',
    price: 'Custom',
    period: '',
    highlight: false,
    features: [
      'Unlimited Social Accounts, 36-Account Bulk Audit & DeepSleep RAM',
      'Unlimited AI Generations, Smart Memory & Desktop Offline OCR Bridge',
      'Unlimited Local Lead & Maps Intelligence + Geo-Grid Proxy Pool & High-Scale Sidecar',
      'Per-Account Multi-Protocol Proxy Nodes + Active IP-Leak Guard',
      'THEE_MICHAEL Security Control, Kinetic 2FA & Signed Audit Trails',
      '24/7 Guardian Gatekeeper & Self-Heal Monitoring',
      '30-Command CLI, Antigravity Headless Engine & Custom Webhooks',
      'Dedicated Account Manager & Priority SLA',
    ],
  },
] as const;

export function getOnboardingSteps() {
  return [
    {
      n: 1,
      title: 'Brand DNA & OCR',
      desc: 'Scan your website or drop PDFs, menus, and flyers — Document OCR feeds your Brand Brain & Smart Memory instantly.',
    },
    {
      n: 2,
      title: 'Isolated Profiles & Networks',
      desc: `Connect up to ${BLUEPRINT_METRICS.platformLabel} networks in strict per-account partitions with proxy leak protection.`,
    },
    {
      n: 3,
      title: 'Create, Video & Originality Gate',
      desc: 'Generate posts, infographics, and 60fps Code-Motion explainers verified against our 7-platform originality rules.',
    },
    {
      n: 4,
      title: 'Autonomous Mission Control',
      desc: 'Group Rooms, Auto-Rules, and Account-Badged Approval Cards keep growth compounding 24/7 across Web & Desktop.',
    },
  ] as const;
}

/** Intelligence checklist — one bullet per nav section group */
export function getIntelligenceHighlights(): string[] {
  return NAV_SECTIONS.map((s) => {
    const names = s.items.map((i) => i.label).slice(0, 2).join(', ');
    return `${s.label}: ${names}${s.items.length > 2 ? ', …' : ''}`;
  });
}

/** Ticker items derived from live module labels + blueprint metrics */
export function getTickerItems(): string[] {
  const modules = getAllModuleFeatures().map((f) => f.label);
  const head = [
    `${BLUEPRINT_METRICS.ipcChannels} IPC Channels`,
    `${BLUEPRINT_METRICS.platformLabel} Social Platforms`,
    `${getModuleCount()} App Modules`,
    'Imperial Document & Vision OCR',
    '24-Style Code-Motion Explainers',
    '36-Account Isolation & DeepSleep',
    'Group Room @mention Relay',
    '7-Platform Originality Gate',
    'Local Maps & Lead Intelligence',
    'Live Data Gateway & COGS Guard',
    '34-Command CLI & Smart Memory',
  ];
  const tail = modules.filter(
    (m) => !head.some((h) => h.toLowerCase().includes(m.toLowerCase())),
  );
  return [...head, ...tail.slice(0, 6)];
}

export function getFeaturesSectionCopy() {
  const n = getModuleCount();
  return {
    eyebrow: 'Platform',
    title: 'Everything your team needs',
    subtitle: `${n} modules — from discovery to publish to growth automation.`,
  };
}

export function getFounderHighlights() {
  return [
    { label: 'Platforms Built', value: String(getModuleCount()), sub: 'end-to-end modules' },
    { label: 'API Integrations', value: BLUEPRINT_METRICS.apiIntegrations, sub: 'live connections' },
    { label: 'IPC Channels', value: BLUEPRINT_METRICS.ipcChannels, sub: 'desktop parity' },
    { label: 'Vision', value: '1', sub: 'dominate your niche' },
  ] as const;
}

export function getFounderBioIntro(): string {
  const n = getModuleCount();
  return `Michael K is the founder and architect behind Social Imperialism — a full-stack social automation platform that connects ${BLUEPRINT_METRICS.platformLabel} networks, ${BLUEPRINT_METRICS.ipcChannels} IPC channels, and ${BLUEPRINT_METRICS.aiModels} AI models into one mission-control dashboard.`;
}