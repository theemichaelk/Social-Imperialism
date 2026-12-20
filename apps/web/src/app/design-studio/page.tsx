'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import { BarChart3, Mic, Rocket, Video, PenLine } from '@/components/ui/app-dashboard-shell-utils/icons';

function PanelSlot({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" style={{ minHeight: 180, display: 'grid', placeItems: 'center' }}>
      <p style={{ margin: 0 }}>{label}</p>
    </div>
  );
}

const ImperialCreativeArsenalPanel = dynamic(
  () => import('@/components/studio/ImperialCreativeArsenalPanel'),
  { ssr: false, loading: () => <PanelSlot label="Opening the design tools…" /> },
);
const ImperialVideoLabPanel = dynamic(
  () => import('@/components/studio/ImperialVideoLabPanel'),
  { ssr: false, loading: () => <PanelSlot label="Opening the video lab…" /> },
);
const WebsiteCampaignWizardPanel = dynamic(
  () => import('@/components/studio/WebsiteCampaignWizardPanel'),
  { ssr: false, loading: () => <PanelSlot label="Opening the campaign wizard…" /> },
);
const FreeformCanvasPanel = dynamic(
  () => import('@/components/studio/FreeformCanvasPanel'),
  { ssr: false, loading: () => <PanelSlot label="Opening the freeform canvas…" /> },
);

export default function DesignStudioPage() {
  const [tab, setTab] = useState<'infographic' | 'audio' | 'video' | 'website' | 'freeform'>('infographic');

  const tabs = [
    { id: 'infographic' as const, label: 'AI Visuals & Infographic Maker', Icon: BarChart3 },
    { id: 'audio' as const, label: 'Notebook Audio Overview', Icon: Mic },
    { id: 'video' as const, label: 'AI Video & Avatar Lab', Icon: Video },
    { id: 'website' as const, label: 'Website → 30-Day Branded Posts', Icon: Rocket },
    { id: 'freeform' as const, label: 'Freeform Canvas', Icon: PenLine },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <PageShell
        title="Imperial Design Studio"
        subtitle="AI Brand Social Visuals, Notebook Infographic Maker, 2-Host Notebook Audio Overview Studio, AI Video Lab, and 30-Day Branded Campaigns — powered automatically by your hidden 27 Brand-Token Layout Rules."
        eyebrow="Create & Publish"
        actions={
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Link href="/content-library" className="btn">Library</Link>
            <Link href="/content-hub" className="btn primary">Open Composer →</Link>
          </div>
        }
      />

      <div role="tablist" aria-label="Design Studio workspaces" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`btn btn-sm ${tab === id ? 'primary' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44 }}
          >
            <Icon size={14} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'infographic' && <ImperialCreativeArsenalPanel initialMode="infographic" />}
      {tab === 'audio' && <ImperialCreativeArsenalPanel initialMode="audio" />}
      {tab === 'video' && <ImperialVideoLabPanel />}
      {tab === 'website' && <WebsiteCampaignWizardPanel />}
      {tab === 'freeform' && <FreeformCanvasPanel />}
    </div>
  );
}
