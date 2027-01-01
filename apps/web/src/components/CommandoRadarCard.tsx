'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { commandoApi } from '@/lib/commandoApi';

/** Compact Commando Radar status card + Hook 4 attribution metrics (Mission Control / Dashboard). */
export function CommandoRadarCard() {
  const [m, setM] = useState<Record<string, number | null> | null>(null);
  useEffect(() => {
    let cancelled = false;
    commandoApi.analytics({ range: '7d' }).then((r) => { if (!cancelled) setM(r.metrics || {}); }).catch(() => { if (!cancelled) setM(null); });
    return () => { cancelled = true; };
  }, []);
  if (!m) return null;
  const pct = (v: number | null | undefined) => Math.round(Number(v ?? 0) * 100) + '%';
  return (
    <section data-testid="commando-radar-card" style={{ margin: '10px 0', padding: 12, borderRadius: 10, border: '1px solid rgba(56,189,248,0.3)' }}>
      <strong>Engagement Commando Radar (7d)</strong>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, marginTop: 6 }}>
        <span>Comments posted: {m.commentsPosted ?? 0}</span>
        <span>First-comment win rate: {pct(m.firstCommentWinRate)}</span>
        <span>Reply-back rate: {pct(m.replyBackRate)}</span>
        <span>Warm leads: {m.warmLeadsCaptured ?? 0}</span>
        <span>Studio ideas: {m.studioIdeasGenerated ?? 0}</span>
        <span>Pending drafts: {m.pendingDrafts ?? 0}</span>
        <span>Publish-to-Watch active: {m.publishWatchActive ?? 0}</span>
      </div>
      <Link href="/engagement" style={{ fontSize: 12 }}>Open Command Center</Link>
    </section>
  );
}

export default CommandoRadarCard;
