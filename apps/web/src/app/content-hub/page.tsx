'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import ImperialComposerPanel from '@/components/suite/ImperialComposerPanel';
import PostDraftTools from '@/components/suite/PostDraftTools';
import WebsiteCampaignWizardPanel from '@/components/studio/WebsiteCampaignWizardPanel';
import { DocumentVisionOcrPanel } from '@/components/DocumentVisionOcrPanel';
import { suiteFetch } from '@/lib/suiteApi';
import { FileSpreadsheet, FileText, PenLine, Rocket } from '@/components/ui/app-dashboard-shell-utils/icons';

export default function ContentHubPage() {
  const [modeTab, setModeTab] = useState<'compose' | 'ocr' | 'campaign' | 'bulk_csv'>('compose');
  const [csvText, setCsvText] = useState(
    'scheduledFor,platforms,content,mediaUrl,category,firstComment\n' +
      '2026-12-18T14:00:00Z,facebook|instagram|linkedin,"3 growth systems every brand needs in 2026.",,Educational,"Bookmark for Q1!"'
  );
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const runBulkCsv = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await suiteFetch<{ scheduledCount: number }>('/composer/bulk-csv/schedule', {
        method: 'POST',
        body: JSON.stringify({ csv: csvText }),
      });
      setMsg(`Bulk scheduled ${res.scheduledCount} post(s) onto your Imperial Calendar!`);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageShell
        title="Imperial Post Composer"
        subtitle="3-Column Social Composer with Gemini AI (Write, Generate Image, Generate Video), Drag/Drop File Uploader, Per-Platform Settings (Facebook, Instagram, TikTok, YouTube), AI Video Disclosure & Full Posting Schedule."
        eyebrow="Create & Publish"
        actions={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <Link href="/calendar" className="btn">Open Planner</Link>
            <Link href="/video-studio" className="btn primary">AI Video Studio</Link>
          </div>
        }
      />

      <div role="tablist" aria-label="Composer modes" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {[
          { id: 'compose' as const, label: 'Social Post Composer (3-Column)', Icon: PenLine },
          { id: 'ocr' as const, label: 'Document & Screenshot OCR', Icon: FileText },
          { id: 'campaign' as const, label: '30-Day Website Auto-Campaign', Icon: Rocket },
          { id: 'bulk_csv' as const, label: 'Bulk Schedule via CSV (500)', Icon: FileSpreadsheet },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={modeTab === id}
            onClick={() => setModeTab(id)}
            className={`btn btn-sm ${modeTab === id ? 'primary' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Icon size={14} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {msg && <div role="status" aria-live="polite" className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2 text-xs text-emerald-200">{msg}</div>}

      {modeTab === 'compose' && (
        <>
          <ImperialComposerPanel />
          <PostDraftTools />
        </>
      )}
      {modeTab === 'ocr' && <DocumentVisionOcrPanel defaultMode="competitor_teardown" />}
      {modeTab === 'campaign' && <WebsiteCampaignWizardPanel />}
      {modeTab === 'bulk_csv' && (
        <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-3">
          <h2 className="text-base font-bold text-white">Bulk Schedule via CSV (Up to 500 Posts)</h2>
          <textarea rows={6} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-700 p-3 font-mono text-xs text-slate-200" />
          <button type="button" disabled={busy} onClick={runBulkCsv} className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs">
            {busy ? 'Scheduling…' : 'Schedule All CSV Rows'}
          </button>
        </section>
      )}
    </div>
  );
}
