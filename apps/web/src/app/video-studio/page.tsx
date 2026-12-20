'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import { LiveDataGatewayWorkbench } from '@/components/LiveDataGatewayWorkbench';

function PanelSlot({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" style={{ minHeight: 180, display: 'grid', placeItems: 'center' }}>
      <p style={{ margin: 0 }}>{label}</p>
    </div>
  );
}

const ViralVideoDirectorPanel = dynamic(
  () => import('@/components/studio/ViralVideoDirectorPanel').then((m) => m.ViralVideoDirectorPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening the viral director…" /> },
);
const CodeMotionExplainerPanel = dynamic(
  () => import('@/components/studio/CodeMotionExplainerPanel').then((m) => m.CodeMotionExplainerPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening the explainer…" /> },
);
const ImperialVideoLabPanel = dynamic(
  () => import('@/components/studio/ImperialVideoLabPanel'),
  { ssr: false, loading: () => <PanelSlot label="Opening the video lab…" /> },
);
const VideoAnalyticsPanel = dynamic(
  () => import('@/components/studio/VideoAnalyticsPanel'),
  { ssr: false, loading: () => <PanelSlot label="Opening video analytics…" /> },
);
const ImperialVideoStudioPanel = dynamic(
  () => import('@/components/ImperialVideoStudioPanel').then((m) => m.ImperialVideoStudioPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening production pipelines…" /> },
);

export default function VideoStudioPage() {
  const [tab, setTab] = useState<'director' | 'explainer' | 'lab' | 'viral-spy' | 'analytics' | 'pipelines'>('director');

  return (
    <div className="space-y-4">
      <PageShell
        title="Imperial Video Studio"
        subtitle="Talking-Head Auto B-Roll, Transcript Editing, AI Avatars, URL-to-Video Ads, Viral Outlier Formats, and Video Performance Analytics."
        eyebrow="Create & Publish"
        actions={
          <div className="flex gap-2">
            <Link href="/content-library" className="btn">Library</Link>
            <Link href="/scheduler" className="btn primary">Schedule AI Video →</Link>
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'director', label: '5-Agent Viral Director & Originality Gate (Manual / Auto)' },
          { id: 'explainer', label: 'Code-Motion Explainer Studio (24 Styles · $0 60fps)' },
          { id: 'lab', label: 'AI Video Lab (Talking-Head, Avatars, URL-to-Ad, Outliers)' },
          { id: 'viral-spy', label: 'Live Viral & Ad Spy Feed' },
          { id: 'analytics', label: 'Video Hook-Rate & Retention Analytics' },
          { id: 'pipelines', label: '12 AI Production Pipelines' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
              tab === t.id
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-[#071124]/95 text-slate-300 border-slate-800 hover:border-sky-400'
            }`}
            style={{ minHeight: 44 }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'director' && <ViralVideoDirectorPanel />}
      {tab === 'explainer' && <CodeMotionExplainerPanel />}
      {tab === 'lab' && <ImperialVideoLabPanel />}
      {tab === 'viral-spy' && <LiveDataGatewayWorkbench mode="viral" />}
      {tab === 'analytics' && <VideoAnalyticsPanel />}
      {tab === 'pipelines' && <ImperialVideoStudioPanel />}
    </div>
  );
}
