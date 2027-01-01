'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

type Lead = { id: string; platform: string; threadUrl: string | null; authorHandle: string; intentScore: number; excerpt: string; brandContext: string };

/** Hook 3: priority warm-lead list for the Unified Inbox. Never sends outreach automatically. */
export function CommandoWarmLeadsPanel() {
  const [leads, setLeads] = useState<Lead[]>([]);
  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/commando/modules/dashboard-users')
      .then((r) => {
        const data = (r as { data?: { leads?: { items?: Lead[] } } }).data;
        if (!cancelled) setLeads(data?.leads?.items || []);
      })
      .catch(() => { if (!cancelled) setLeads([]); });
    return () => { cancelled = true; };
  }, []);
  if (!leads.length) return null;
  return (
    <section data-testid="commando-warm-leads" style={{ margin: '10px 0', padding: 10, borderRadius: 10, border: '1px solid rgba(251,191,36,0.35)' }}>
      <strong>Warm leads from Engagement Commando</strong>
      {leads.slice(0, 5).map((l) => (
        <div key={l.id} style={{ fontSize: 13, padding: '4px 0' }}>
          <span style={{ padding: '1px 6px', borderRadius: 999, background: 'rgba(251,191,36,0.2)', marginRight: 6 }}>Warm lead</span>
          {l.platform} · {l.authorHandle || 'prospect'} · intent {Math.round((l.intentScore || 0) * 100)}%
          {l.threadUrl && <> · <a href={l.threadUrl} target="_blank" rel="noreferrer">thread</a></>}
          <div style={{ opacity: 0.8 }}>{l.excerpt}</div>
        </div>
      ))}
    </section>
  );
}

export default CommandoWarmLeadsPanel;
