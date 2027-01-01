'use client';
import { PageShell } from '@/components/PageShell';
import { AutomationCanvas } from '@/components/AutomationCanvas';
import { SectionLivePanel } from '@/components/SectionLivePanel';
import AutomationRecipesPanel from '@/components/suite/AutomationRecipesPanel';

export default function AutomationsPage() {
  return (
    <div>
      <PageShell title="Automations" />
      <SectionLivePanel section="automations" />
      <div style={{ margin: '18px 0' }}>
        <AutomationRecipesPanel />
      </div>
      <AutomationCanvas />
    </div>
  );
}