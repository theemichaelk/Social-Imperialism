'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { commandoApi, type CommandoModuleContext } from '@/lib/commandoApi';
import { getCommandoModuleDescriptor, resolveCommandoModuleId } from '@/lib/commandoModuleRegistry';

type Props = { moduleId?: string };

function summarize(data: Record<string, unknown> | undefined): string[] {
  if (!data) return [];
  const out: string[] = [];
  const d = data as Record<string, Record<string, unknown>>;
  if (d.watchlists && typeof d.watchlists.count === 'number') out.push(`${d.watchlists.enabled}/${d.watchlists.count} watchlists active`);
  if (d.queue && typeof d.queue.pending === 'number') out.push(`${d.queue.pending} drafts pending`);
  if (d.ideas && typeof d.ideas.count === 'number') out.push(`${d.ideas.count} ideas captured`);
  if (d.leads && typeof d.leads.count === 'number') out.push(`${d.leads.count} warm leads`);
  if (d.blockers && typeof d.blockers.count === 'number') out.push(`${d.blockers.count} blockers`);
  if (d.publishWatch && typeof d.publishWatch.active === 'number') out.push(`${d.publishWatch.active} posts in early-comment watch`);
  if (d.analytics && typeof d.analytics.commentsPosted === 'number') out.push(`${d.analytics.commentsPosted} comments (7d)`);
  if (d.onboarding && typeof d.onboarding.open === 'number' && d.onboarding.open > 0) out.push(`${d.onboarding.open} onboarding session(s) open`);
  if (d.viralKits && typeof d.viralKits.count === 'number') out.push(String(d.viralKits.count) + ' viral format kit(s)');
  return out;
}

/** Compact, collapsible, module-aware Commando strip rendered by PageShell on all 32 module pages. */
export function CommandoModuleStrip({ moduleId }: Props) {
  const pathname = usePathname();
  const resolved = moduleId || resolveCommandoModuleId(pathname);
  const [ctx, setCtx] = useState<CommandoModuleContext | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCtx(null);
    if (!resolved) return undefined;
    commandoApi.moduleContext(resolved)
      .then((c) => { if (!cancelled) setCtx(c); })
      .catch(() => { if (!cancelled) setCtx(null); });
    return () => { cancelled = true; };
  }, [resolved]);

  if (!resolved) return null;
  const descriptor = getCommandoModuleDescriptor(resolved);
  if (!descriptor) return null;
  if (ctx && ctx.enabled === false) return null;

  const title = ctx?.whiteLabel || 'Engagement Commando — First-Comment Radar';
  const chips = summarize(ctx?.data);

  return (
    <section
      data-testid="commando-module-strip"
      data-module-id={resolved}
      style={{ margin: '8px 0 14px', padding: '8px 12px', borderRadius: 10, border: '1px solid rgba(148,163,184,0.28)', background: 'rgba(15,23,42,0.35)', fontSize: 13 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <strong>{title}</strong>
        <span style={{ opacity: 0.8 }}>{descriptor.label}</span>
        {chips.map((c) => (
          <span key={c} style={{ padding: '1px 8px', borderRadius: 999, background: 'rgba(56,189,248,0.14)' }}>{c}</span>
        ))}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button type="button" className="btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? 'Hide' : 'Details'}
          </button>
          <Link href="/engagement" className="btn" style={{ textDecoration: 'none' }}>Command Center</Link>
        </span>
      </div>
      {open && (
        <p style={{ margin: '8px 0 0', opacity: 0.9 }}>{ctx?.capability || descriptor.capability}</p>
      )}
    </section>
  );
}

export default CommandoModuleStrip;
