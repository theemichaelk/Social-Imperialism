'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import ImperialPlannerSuite from '@/components/suite/ImperialPlannerSuite';
import ApprovalWorkflowPanel from '@/components/suite/ApprovalWorkflowPanel';
import CalendarStudioFlowPanel from '@/components/suite/CalendarStudioFlowPanel';

export default function CalendarPage() {
  const [tab, setTab] = useState<'planner' | 'approvals'>('planner');

  return (
    <div className="space-y-4">
      <PageShell
        title="Imperial Content Planner"
        subtitle="Interactive Drag-and-Drop Calendar, List, Feed, Instagram Grid, Evergreen Categories, and No-Login Client Approvals."
        eyebrow="Create & Publish"
        actions={
          <div className="flex gap-2">
            <Link href="/scheduler" className="btn">Scheduler</Link>
            <Link href="/content-hub" className="btn primary">+ Compose Post</Link>
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('planner')}
          className={`px-4 py-2 rounded-xl text-xs font-bold border ${
            tab === 'planner' ? 'bg-sky-500 text-slate-950 border-sky-400' : 'bg-[#071124]/95 text-slate-300 border-slate-800'
          }`}
        >
          Multi-View Planner &amp; Categories
        </button>
        <button
          type="button"
          onClick={() => setTab('approvals')}
          className={`px-4 py-2 rounded-xl text-xs font-bold border ${
            tab === 'approvals' ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-[#071124]/95 text-slate-300 border-slate-800'
          }`}
        >
          Pending Approvals &amp; Client Portal
        </button>
      </div>

      {tab === 'planner' ? (
        <>
          <ImperialPlannerSuite />
          <CalendarStudioFlowPanel />
        </>
      ) : <ApprovalWorkflowPanel />}
    </div>
  );
}
