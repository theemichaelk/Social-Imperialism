'use client';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import { AutomationCanvas } from '@/components/AutomationCanvas';
import { SectionLivePanel } from '@/components/SectionLivePanel';
import AutomationRecipesPanel from '@/components/suite/AutomationRecipesPanel';

export default function AutomationsPage() {
  return (
    <div>
      <PageShell
        title="Visual Automation Builder"
        actions={
          <>
            <Link href="/rules" className="btn">Auto-Rules</Link>
            <Link href="/account-hub" className="btn">Accounts</Link>
          </>
        }
      />
      <SectionLivePanel section="automations" />
      <div style={{ margin: '18px 0' }}>
        <AutomationRecipesPanel />
      </div>
      <AutomationCanvas />
    </div>
  );
}