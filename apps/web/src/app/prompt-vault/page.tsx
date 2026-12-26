'use client';

import { PageShell } from '@/components/PageShell';
import { SectionLivePanel } from '@/components/SectionLivePanel';
import { PromptVaultPanel } from '@/components/PromptVaultPanel';

export default function PromptVaultPage() {
  return (
    <div>
      <PageShell title="Prompt Vault" />
      <SectionLivePanel section="prompt-vault" showAccounts={false} />
      <PromptVaultPanel />
    </div>
  );
}
