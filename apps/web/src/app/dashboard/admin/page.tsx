'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PageShell } from '@/components/PageShell';
import { AdminExecutiveShell } from '@/components/AdminExecutiveShell';
import { checkPlatformAdminDetailed, type AdminCheckStatus } from '@/lib/adminAccess';

export default function DashboardAdminPage() {
  const router = useRouter();
  const [status, setStatus] = useState<'loading' | AdminCheckStatus>('loading');
  const [errorMsg, setErrorMsg] = useState('');

  const verify = useCallback(async () => {
    setStatus('loading');
    setErrorMsg('');
    const res = await checkPlatformAdminDetailed();
    if (res.status === 'unauthenticated') {
      router.replace('/login?returnTo=%2Fdashboard%2Fadmin');
      return;
    }
    if (res.status === 'forbidden') {
      router.replace('/dashboard/users');
      return;
    }
    if (res.status === 'error') {
      setErrorMsg(res.message || 'Could not verify administrator access right now.');
    }
    setStatus(res.status);
  }, [router]);

  useEffect(() => {
    verify().catch(() => {
      setStatus('error');
      setErrorMsg('Could not verify administrator access right now.');
    });
  }, [verify]);

  if (status === 'loading') {
    return (
      <div className="dash-loading" style={{ minHeight: '40vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: '#94a3b8', fontSize: '0.9rem' }}>Verifying administrator access…</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div style={{ minHeight: '40vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 }}>
        <p style={{ color: '#fca5a5', fontSize: '0.95rem', margin: 0 }}>{errorMsg}</p>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => verify()}>
          Retry Admin Access Check
        </button>
      </div>
    );
  }

  if (status !== 'authorized') {
    return null;
  }

  return (
    <>
      <PageShell
        title="Admin Directory"
        subtitle="Executive command shell — live MRR, subscriptions, traffic (GSC + GA4), users, and campaigns"
        eyebrow="Dashboard / Admin"
      />
      <AdminExecutiveShell />
    </>
  );
}
