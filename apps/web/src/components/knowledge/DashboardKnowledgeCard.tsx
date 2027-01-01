'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';

type Summary = { version: string; counts: { packs: number; genres: number; platforms: number; techniques: number; shotSheets: number } };

/** Dashboard card: video engineering knowledge status and quick links. */
export function DashboardKnowledgeCard() {
  const [summary, setSummary] = useState<Summary | null>(null);
  useEffect(() => {
    apiFetch('/api/knowledge/summary').then((d) => setSummary(d as unknown as Summary)).catch(() => setSummary(null));
  }, []);
  if (!summary) return null;
  return (
    <section className="card" data-testid="dashboard-knowledge-card" style={{ padding: 16, margin: '16px 0' }}>
      <h3 style={{ marginTop: 0 }}>Video Engineering Knowledge</h3>
      <p style={{ margin: '4px 0' }}>{summary.counts.genres} genres · {summary.counts.platforms} platform rule sets · {summary.counts.techniques} production techniques · {summary.counts.shotSheets} shot sheets · version {summary.version}</p>
      <p style={{ margin: '4px 0', opacity: 0.8 }}>Score videos before rendering, triage retention drops, and keep every draft in the Approval Queue.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Link className="btn" href="/video-studio?tab=director">Open pacing & triage</Link>
        <Link className="btn" href="/support">Ask Imperialism Brain</Link>
      </div>
    </section>
  );
}

export default DashboardKnowledgeCard;
