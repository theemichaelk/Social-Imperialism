'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getPageFocus, GLOBAL_FOCUS_PATH, type FocusAction, type PageFocusConfig } from '@/lib/pageFocus';

const EXPAND_KEY = 'si_focus_rail_expanded';

type Props = {
  pageId?: string;
  config?: Partial<PageFocusConfig>;
  onAction?: (action: FocusAction) => void;
  onTabAction?: (tab: string) => void;
  stats?: Record<string, string | number>;
  className?: string;
};

export function PageFocusRail({
  pageId,
  config: override,
  onAction,
  onTabAction,
  stats,
  className = '',
}: Props) {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    try {
      setExpanded(localStorage.getItem(EXPAND_KEY) === '1');
    } catch {
      /* ignore */
    }
  }, []);

  const toggleExpanded = () => {
    setExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(EXPAND_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const base = getPageFocus(pageId || pathname);
  if (!base && !override) return null;

  const cfg: PageFocusConfig = {
    id: base?.id || 'page',
    title: base?.title || 'Page',
    outcome: override?.outcome || base?.outcome || '',
    subtitle: override?.subtitle || base?.subtitle || '',
    flow: override?.flow || base?.flow || [],
    focusTabIds: override?.focusTabIds || base?.focusTabIds,
    collapseGroups: override?.collapseGroups || base?.collapseGroups,
    actions: override?.actions || base?.actions || [],
    related: override?.related || base?.related || [],
  };

  const pathStep = GLOBAL_FOCUS_PATH.findIndex((p) => pathname === p.href || pathname.startsWith(p.href.split('?')[0]));
  const onPath = pathStep >= 0;

  const renderAction = (action: FocusAction) => {
    if (action.tab && onTabAction) {
      return (
        <button
          key={action.label}
          type="button"
          className={`pfr-action ${action.primary ? 'primary' : ''}`}
          onClick={() => onTabAction(action.tab!)}
        >
          {action.label}
        </button>
      );
    }
    if (action.href) {
      return (
        <Link key={action.label} href={action.href} className={`pfr-action ${action.primary ? 'primary' : ''}`}>
          {action.label}
        </Link>
      );
    }
    return (
      <button
        key={action.label}
        type="button"
        className={`pfr-action ${action.primary ? 'primary' : ''}`}
        onClick={() => onAction?.(action)}
      >
        {action.label}
      </button>
    );
  };

  return (
    <section
      className={`page-focus-rail ${expanded ? 'is-expanded' : 'is-compact'} ${className}`.trim()}
      aria-label="Page focus"
    >
      {/* Always-visible slim single-row bar */}
      <div className="pfr-compact-bar">
        <div className="pfr-compact-left">
          <span className="pfr-compact-dot" aria-hidden />
          <span className="pfr-compact-outcome" title={cfg.outcome}>
            {cfg.outcome}
          </span>
          {stats && Object.keys(stats).length > 0 && (
            <div className="pfr-stats pfr-stats-inline">
              {Object.entries(stats).map(([k, v]) => (
                <span key={k} className="pfr-stat" title={typeof v === 'string' && v.length > 14 ? String(v) : undefined}>
                  <strong>{v}</strong> {k}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="pfr-compact-right">
          {cfg.actions.length > 0 && (
            <div className="pfr-actions pfr-actions-inline">{cfg.actions.map(renderAction)}</div>
          )}
          {cfg.related.length > 0 && (
            <div className="pfr-related pfr-related-inline">
              {cfg.related.map((r) => (
                <Link key={r.href} href={r.href} className="pfr-related-link">
                  {r.label} →
                </Link>
              ))}
            </div>
          )}
          <button
            type="button"
            className="pfr-expand-btn"
            onClick={toggleExpanded}
            aria-expanded={expanded}
            title={expanded ? 'Minimize workflow bar' : 'Expand workflow & growth path'}
          >
            {expanded ? 'Minimize ▴' : 'Workflow ▾'}
          </button>
        </div>
      </div>

      {/* Expandable full workflow + Growth path drawer */}
      {expanded && (
        <div className="pfr-expanded-body">
          {cfg.flow.length > 0 && (
            <div className="pfr-flow" aria-label="Workflow steps">
              <span className="pfr-path-label">Steps</span>
              {cfg.flow.map((step, i) => (
                <span key={step} className="pfr-flow-step">
                  {i > 0 && <span className="pfr-flow-arrow">→</span>}
                  <span>{step}</span>
                </span>
              ))}
            </div>
          )}

          <div className="pfr-global-path" aria-label="Growth path">
            <span className="pfr-path-label">Growth path</span>
            {GLOBAL_FOCUS_PATH.map((step, i) => {
              const active = pathname === step.href || pathname.startsWith(step.href.split('?')[0]);
              return (
                <Link
                  key={step.href}
                  href={step.href}
                  className={`pfr-path-step ${active ? 'active' : ''} ${onPath && i === pathStep ? 'current' : ''}`}
                >
                  {step.label}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
