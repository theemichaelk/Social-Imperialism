'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { apiFetch, getToken } from '@/lib/api';

type ModuleHint = { id: string; label: string; route: string; hint: string };

/**
 * Compact, collapsed-by-default knowledge hint shown on every module page through PageShell.
 * Reads the unified video engineering knowledge layer (GET /api/knowledge/modules).
 */
export function ModuleKnowledgeStrip() {
  const pathname = usePathname() || '';
  const [hint, setHint] = useState<ModuleHint | null>(null);
  const [version, setVersion] = useState<string>('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setHint(null);
    if (!getToken()) return;
    apiFetch('/api/knowledge/modules/resolve?route=' + encodeURIComponent(pathname))
      .then((data) => {
        if (cancelled) return;
        const m = (data as { module?: ModuleHint | null }).module;
        setHint(m && m.hint ? m : null);
      })
      .catch(() => { if (!cancelled) setHint(null); });
    return () => { cancelled = true; };
  }, [pathname]);

  useEffect(() => {
    if (!open || version || !getToken()) return;
    apiFetch('/api/knowledge/summary')
      .then((d) => setVersion(String((d as { version?: string }).version || '')))
      .catch(() => undefined);
  }, [open, version]);

  if (!hint) return null;
  const showBadges = hint.id === 'calendar' || hint.id === 'scheduler';

  return (
    <details
      className="module-knowledge-strip"
      data-module={hint.id}
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      style={{ margin: '0 0 12px', padding: '6px 12px', borderRadius: 10, border: '1px solid rgba(148,163,184,0.25)', fontSize: 13 }}
    >
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Video engineering knowledge for {hint.label}</summary>
      <p style={{ margin: '6px 0 0' }}>{hint.hint}</p>
      {showBadges && (
        <p style={{ margin: '6px 0 0', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <span className="badge" data-testid="compliance-badge">Compliance badge on scheduled videos</span>
          <span className="badge" data-testid="ai-disclosure-badge">AI-disclosure flag</span>
          <span className="badge" data-testid="approval-default-badge">Approval Queue stays the default</span>
          {hint.id === 'scheduler' && <span className="badge">Videos that fail the hard gate are flagged before scheduling</span>}
        </p>
      )}
      {version && <p style={{ margin: '6px 0 0', opacity: 0.7 }}>Knowledge version {version}</p>}
    </details>
  );
}

export default ModuleKnowledgeStrip;
