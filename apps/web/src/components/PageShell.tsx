'use client';

import type { ReactNode } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { CommandoModuleStrip } from '@/components/CommandoModuleStrip';
import { ModuleKnowledgeStrip } from '@/components/knowledge/ModuleKnowledgeStrip';
import type { FocusAction } from '@/lib/pageFocus';

type Props = {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: ReactNode;
  useFocusSubtitle?: boolean;
  focusStats?: Record<string, string | number>;
  onFocusAction?: (action: FocusAction) => void;
  onFocusTab?: (tab: string) => void;
  children?: ReactNode;
};

/** Compact page header + module strips — navigation lives in the sidebar and page tabs, not a second focus rail */
export function PageShell({
  title,
  subtitle,
  eyebrow,
  actions,
  useFocusSubtitle = false,
  children,
}: Props) {
  return (
    <>
      <PageHeader
        title={title}
        subtitle={subtitle}
        eyebrow={eyebrow}
        actions={actions}
        useFocusSubtitle={useFocusSubtitle}
      />
      <CommandoModuleStrip />
      <ModuleKnowledgeStrip />
      {children}
    </>
  );
}