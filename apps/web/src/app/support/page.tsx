'use client';

import { LiveSupportPanel } from '@/components/LiveSupportPanel';
import { ChiefOfStaffMissionControl } from '@/components/ChiefOfStaffMissionControl';
import { PageShell } from '@/components/PageShell';
import { ModuleVectorIcon } from '@/components/ModuleVectorIcon';
import { NAV_SECTIONS } from '@/lib/nav';
import { executeLiveSupportAction, resolveNavigationIntent } from '@/lib/liveSupportActions';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { OnboardingPipelinePanel } from '@/components/OnboardingPipelinePanel';
import { FeatureHowToPlaybookHub } from '@/components/knowledge/FeatureHowToPlaybookHub';

const HELP_TOPICS = [
  { title: '6-Mode Video Studio', desc: '6 tabs, 26 genres, 14 formats, Sovereign Voice & -14 LUFS', href: '/dashboard', iconId: 'video-studio' },
  { title: 'Setup Wizard & 30-Day Flow', desc: 'Domain DNA, 3-pillar keywords & 32-tool sync', href: '/onboarding', iconId: 'onboarding' },
  { title: 'Live Data & Credits', desc: '251k credit pool, smart cache & client caps', href: '/dashboard/admin', iconId: 'seo-tools' },
  { title: 'Viral Deconstructor', desc: '30 viral templates, Character Vault & remix kits', href: '/video-studio', iconId: 'design-studio' },
  { title: 'Commando & AI Replies', desc: 'Inbound engagement, RSS sourcing & 23 platforms', href: '/engagement', iconId: 'history' },
  { title: 'Knowledge & Sheet Import', desc: '7/7 pass rules, retention triage & .xlsx/.docx import', href: '/sheet-automation', iconId: 'sheet-automation' },
  { title: 'Connect platforms', desc: 'OAuth preflight, Brand Groups & expired tokens', href: '/account-hub', iconId: 'integrations' },
  { title: 'Schedule & Calendar', desc: 'Calendar, AI disclosure gate & client review links', href: '/calendar', iconId: 'calendar' },
  { title: 'Storage & Sandbox', desc: 'Cloud S3 persistent renders & offline local sandbox', href: '/settings', iconId: 'settings' },
  { title: 'Admin approvals', desc: 'Sensitive changes require THEE_MICHAEL sign-off', href: '/settings?tab=guardian-api', iconId: 'dashboard-admin' },
];

export default function SupportPage() {
  const [search, setSearch] = useState('');
  const navAction = useMemo(() => resolveNavigationIntent(search, { preferExecute: true }), [search]);

  const moduleResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return NAV_SECTIONS.flatMap((s) => s.items)
      .filter((i) => i.label.toLowerCase().includes(q) || q.includes('thee_michael') || q.includes('admin'))
      .slice(0, 6);
  }, [search]);

  return (
    <div className="page support-page">
      <PageShell
        title="Imperialism Brain"
        subtitle="Setup, troubleshooting, SEO intelligence, and growth guidance"
      />

      <div className="support-layout">
        <div className="support-sidebar-col">
          <div className="card support-search-card">
            <label className="support-search-label" htmlFor="support-search">Search help</label>
            <input
              id="support-search"
              type="search"
              className="support-search-input"
              placeholder="Connect platform, brand research, fix reply, schedule posts…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {navAction && (
              <button
                type="button"
                className="support-route-pill"
                onClick={() => executeLiveSupportAction(navAction)}
              >
                {navAction.label} → take me there
              </button>
            )}
            {moduleResults.length > 0 && (
              <ul className="support-module-list">
                {moduleResults.map((m) => (
                  <li key={m.id}>
                    <Link href={m.href} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <ModuleVectorIcon id={m.id} size={14} /> {m.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="support-topics-grid">
            {HELP_TOPICS.map((t) => (
              <Link key={t.title} href={t.href} className="support-topic-card neo-card">
                <span className="support-topic-icon"><ModuleVectorIcon id={t.iconId} size={18} /></span>
                <h4>{t.title}</h4>
                <p>{t.desc}</p>
              </Link>
            ))}
          </div>
        </div>

        <div className="support-chat-col">
          <LiveSupportPanel embedded initContext="support" />
          <OnboardingPipelinePanel source="imperialism_brain" />
        </div>
      </div>
      <FeatureHowToPlaybookHub />
      <ChiefOfStaffMissionControl />
    </div>
  );
}