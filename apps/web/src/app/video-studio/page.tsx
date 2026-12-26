'use client';

import { PageShell } from '@/components/PageShell';
import { VideoProductionHub } from '@/components/VideoProductionHub';

export default function VideoStudioPage() {
  return (
    <PageShell title="Video">
      <VideoProductionHub />
    </PageShell>
  );
}
