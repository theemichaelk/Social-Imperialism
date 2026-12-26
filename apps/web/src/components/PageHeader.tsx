'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { getPageFocus } from '@/lib/pageFocus';

export function PageHeader({
  title,
  subtitle,
  actions,
  useFocusSubtitle = false,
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
  const resolvedSubtitle = subtitle ?? (useFocusSubtitle ? focus?.subtitle : undefined);

  return (
    <header className="page-header dash-page-header">
      <div className="dash-page-header-row">
        <div>
          <h1 className="page-title">{title}</h1>
          {resolvedSubtitle && <p className="page-sub">{resolvedSubtitle}</p>}
        </div>
        {actions ? <div className="dash-page-header-actions">{actions}</div> : null}
      </div>
    </header>
  );
}
