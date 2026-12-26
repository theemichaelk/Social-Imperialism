'use client';

import { PageShell } from '@/components/PageShell';
import { SectionLivePanel } from '@/components/SectionLivePanel';
import { UserAccountPanel } from '@/components/UserAccountPanel';

export default function DashboardUsersPage() {
  return (
    <>
      <PageShell title="My Account" />
      <SectionLivePanel section="dashboard-users" />
      <UserAccountPanel />
    </>
  );
}