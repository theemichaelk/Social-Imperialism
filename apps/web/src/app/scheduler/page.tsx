'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import ImperialComposerPanel from '@/components/suite/ImperialComposerPanel';
import AutomationRecipesPanel from '@/components/suite/AutomationRecipesPanel';
import { ContentSourcingPanel } from '@/components/ContentSourcingPanel';
import { MultiAccountOperationsPanel } from '@/components/MultiAccountOperationsPanel';

export default function SchedulerPage() {
  const [tab, setTab] = useState<'schedule' | 'recipes'>('schedule');

  return (
    <div className="space-y-4">
      <PageShell
        title="Imperial AI-Compliant Scheduler"
        subtitle="Schedule video & multi-channel posts with mandatory Meta, YouTube, LinkedIn & TikTok AI Video Disclosure, Bulk CSV, and Automated Queues."
        eyebrow="Create & Publish"
        actions={
          <div className="flex gap-2">
            <Link href="/calendar" className="btn">Open Calendar</Link>
            <Link href="/video-studio" className="btn primary">Create AI Video</Link>
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('schedule')}
          className={`px-4 py-2 rounded-xl text-xs font-bold border ${
            tab === 'schedule' ? 'bg-sky-500 text-slate-950 border-sky-400' : 'bg-[#071124]/95 text-slate-300 border-slate-800'
          }`}
        >
          Video &amp; Post Scheduler (AI Disclosure Gate) + Bulk CSV
        </button>
        <button
          type="button"
          onClick={() => setTab('recipes')}
          className={`px-4 py-2 rounded-xl text-xs font-bold border ${
            tab === 'recipes' ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-[#071124]/95 text-slate-300 border-slate-800'
          }`}
        >
          Evergreen Recycling &amp; RSS Auto-Post Queues
        </button>
      </div>

      {tab === 'schedule' ? <ImperialComposerPanel /> : <AutomationRecipesPanel />}

      <ContentSourcingPanel surface="scheduler" />
      <MultiAccountOperationsPanel surface="scheduler" />
    </div>
  );
}
