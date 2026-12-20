'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { NavAnchor } from '@/components/NavAnchor';
import { Logo } from '@/components/Logo';
import { getApiBase, getToken } from '@/lib/api';

function BillingSuccessContent() {
  const params = useSearchParams();
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [msg, setMsg] = useState('Verifying your subscription payment…');
  const [planName, setPlanName] = useState<string | null>(null);
  const [setupEmail, setSetupEmail] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    setSignedIn(Boolean(getToken()));
    const provider = (params.get('provider') || 'stripe').toLowerCase();
    const planId = (params.get('plan') || 'starter').toLowerCase();
    const sessionId = params.get('session_id') || undefined;
    const subscriptionId = params.get('subscription_id') || params.get('ba_token') || params.get('token') || undefined;
    const email = params.get('email') || undefined;

    if (provider === 'stripe' && !sessionId) {
      setStatus('error');
      setMsg('Missing Stripe checkout session ID. If you completed payment, sign in or set up your password using your checkout email.');
      return;
    }
    if (provider === 'paypal' && !subscriptionId) {
      setStatus('error');
      setMsg('Missing PayPal subscription ID. If you approved payment in PayPal, sign in or contact support to verify.');
      return;
    }

    fetch(`${getApiBase()}/api/billing/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, planId, sessionId, subscriptionId, email }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Verification failed');
        setStatus('success');
        setPlanName(data.billing?.planName || planId);
        if (data.needsPasswordSetup && data.email) {
          setSetupEmail(data.email);
          setMsg(`Payment confirmed — your ${data.billing?.planName || planId} subscription is now live. Create your password to enter your dashboard.`);
        } else {
          setMsg(`Payment confirmed — your ${data.billing?.planName || planId} subscription is now live and active.`);
        }
      })
      .catch((e) => {
        setStatus('error');
        setMsg((e as Error).message);
      });
  }, [params]);

  return (
    <div className="login-page">
      <div className="login-bg-grid" aria-hidden />
      <div className="login-card" style={{ textAlign: 'center', maxWidth: 480 }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem' }}>
          <NavAnchor href="/"><Logo size="md" showText /></NavAnchor>
        </div>
        <h2 style={{ margin: '0 0 0.75rem' }}>
          {status === 'verifying' ? 'Confirming Subscription…' : status === 'success' ? `${planName || 'Subscription'} Active` : 'Verification Notice'}
        </h2>
        <p style={{ color: status === 'error' ? '#fca5a5' : '#94a3b8', lineHeight: 1.55 }}>{msg}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: '1.25rem' }}>
          {setupEmail ? (
            <NavAnchor
              href={`/setup-account?email=${encodeURIComponent(setupEmail)}`}
              className="btn primary"
            >
              Set up your password →
            </NavAnchor>
          ) : signedIn ? (
            <NavAnchor href="/dashboard/users" className="btn primary">
              Open Billing &amp; Dashboard →
            </NavAnchor>
          ) : (
            <NavAnchor href="/login" className="btn primary">
              Sign in to Dashboard →
            </NavAnchor>
          )}
          {status === 'error' && (
            <NavAnchor href="/subscribe" className="btn">Back to Plans</NavAnchor>
          )}
        </div>
      </div>
    </div>
  );
}

export default function BillingSuccessPage() {
  return (
    <Suspense fallback={<div className="login-page"><div className="login-card"><p>Loading…</p></div></div>}>
      <BillingSuccessContent />
    </Suspense>
  );
}
