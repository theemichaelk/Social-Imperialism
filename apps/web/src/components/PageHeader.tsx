'use client';

import { useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { NAV_SECTIONS } from '@/lib/nav';
import { getPageFocus } from '@/lib/pageFocus';
import { LivePulse } from './DashboardViz';

function navEyebrow(pathname: string): string {
  for (const section of NAV_SECTIONS) {
    if (section.items.some((item) => item.href === pathname)) return section.label;
  }
  return 'Dashboard';
}

export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
  useFocusSubtitle = true,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  eyebrow?: string;
  /** When true and no subtitle passed, use pageFocus subtitle */
  useFocusSubtitle?: boolean;
}) {
  const pathname = usePathname();
  const focus = getPageFocus(pathname);
  const sectionLabel = eyebrow || navEyebrow(pathname);
  const resolvedSubtitle = subtitle ?? (useFocusSubtitle ? focus?.subtitle : undefined);
  const [showSubtitle, setShowSubtitle] = useState(false);

  return (
    <header className="page-header dash-page-header dash-page-header-compact">
      <div className="dash-page-header-inner">
        <span className="fi-corner tl" aria-hidden />
        <span className="fi-corner tr" aria-hidden />
        <span className="fi-corner bl" aria-hidden />
        <span className="fi-corner br" aria-hidden />
        <div className="dash-page-header-content">
          <div className="dash-page-header-row">
            <div className="dash-page-header-title-group">
              {sectionLabel.trim().toLowerCase() !== title.trim().toLowerCase() && (
                <span className="home-section-eyebrow dash-eyebrow-compact">{sectionLabel}</span>
              )}
              <h1 className="page-title dash-gradient-title dash-title-compact">{title}</h1>
              {resolvedSubtitle && (
                <button
                  type="button"
                  className={`dash-info-toggle ${showSubtitle ? 'is-open' : ''}`}
                  onClick={() => setShowSubtitle((v) => !v)}
                  aria-expanded={showSubtitle}
                  title={resolvedSubtitle}
                >
                  {showSubtitle ? 'Hide info' : 'Info'}
                </button>
              )}
            </div>
            <div className="dash-page-header-actions">
              {actions}
              <LivePulse label="ONLINE" />
            </div>
          </div>
          {resolvedSubtitle && showSubtitle && (
            <p className="page-sub dash-sub-expanded">{resolvedSubtitle}</p>
          )}
        </div>
      </div>
    </header>
  );
}
