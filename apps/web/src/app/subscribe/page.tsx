'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { NavAnchor } from '@/components/NavAnchor';
import { Logo } from '@/components/Logo';
import { FooterCredit } from '@/components/FooterCredit';
import { BILLING_PLANS } from '@/lib/siteBlueprint';
import { billingApi, getApiBase, type BillingPlanCatalogItem } from '@/lib/api';

type ProviderStatus = {
  stripe: boolean;
  paypal: boolean;
  defaultProvider: string;
  mode: string;
  ready: boolean;
};

const FALLBACK_PLANS: BillingPlanCatalogItem[] = BILLING_PLANS.map((p) => ({
  id: p.id,
  name: p.name,
  tagline: p.tagline,
  price: p.id === 'starter' ? 49 : p.id === 'growth' ? 149 : null,
  priceLabel: `${p.price}${p.period}`,
  accounts: p.id === 'starter' ? 3 : p.id === 'growth' ? 15 : 999,
  aiGenerations: p.id === 'starter' ? 500 : p.id === 'growth' ? 5000 : 999999,
  crisisMonitoring: p.id === 'enterprise',
  popular: Boolean(p.highlight),
  features: [...p.features],
}));

function SubscribeForm() {
  const params = useSearchParams();
  const [plans, setPlans] = useState<BillingPlanCatalogItem[]>(FALLBACK_PLANS);
  const [providers, setProviders] = useState<ProviderStatus>({
    stripe: true,
    paypal: false,
    defaultProvider: 'stripe',
    mode: 'live',
    ready: true,
  });
  const [planId, setPlanId] = useState('growth');
  const [provider, setProvider] = useState<'stripe' | 'paypal'>('stripe');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = (params.get('plan') || '').toLowerCase();
    if (q && ['starter', 'growth', 'enterprise'].includes(q)) {
      setPlanId(q);
    }
  }, [params]);

  useEffect(() => {
    billingApi.getPlans()
      .then((res) => {
        if (Array.isArray(res.plans) && res.plans.length) setPlans(res.plans);
        if (res.providers) {
          setProviders(res.providers);
          if (!res.providers.stripe && res.providers.paypal) {
            setProvider('paypal');
          }
        }
      })
      .catch(() => { /* keep fallback catalog */ });
  }, []);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === planId) || plans[1] || plans[0],
    [plans, planId],
  );
  const isEnterprise = selectedPlan?.id === 'enterprise';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (isEnterprise) {
      window.location.href = '/contact?plan=enterprise';
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${getApiBase()}/api/billing/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId,
          provider,
          billingEmail: email.trim().toLowerCase(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Checkout failed');
      if (json.checkoutUrl) window.location.href = json.checkoutUrl;
      else throw new Error('No checkout URL returned');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-card" style={{ maxWidth: 880, width: '100%' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.25rem' }}>
        <NavAnchor href="/"><Logo size="lg" showText /></NavAnchor>
        <h1 style={{ margin: '0.9rem 0 0.25rem', fontSize: '1.6rem' }}>Choose Your Plan</h1>
        <p style={{ color: '#94a3b8', textAlign: 'center', margin: 0, fontSize: '0.92rem', maxWidth: 560 }}>
          Start small, grow into agency-scale automation. Your subscription activates instantly and unlocks web + desktop access.
        </p>
      </div>

      {/* Interactive Plan Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12, marginBottom: '1.25rem' }}>
        {plans.map((p) => {
          const active = p.id === planId;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => { setPlanId(p.id); setError(''); }}
              style={{
                textAlign: 'left',
                padding: '1rem',
                borderRadius: 12,
                cursor: 'pointer',
                background: active ? 'rgba(56, 189, 248, 0.12)' : 'rgba(15, 23, 42, 0.72)',
                border: active ? '1.5px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.22)',
                color: '#f8fafc',
                transition: 'border-color 0.2s, background 0.2s',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ fontSize: '1.05rem' }}>{p.name}</strong>
                {p.popular && (
                  <span style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: 'rgba(168, 85, 247, 0.22)',
                    color: '#d8b4fe',
                    border: '1px solid rgba(168, 85, 247, 0.45)',
                  }}>
                    Most Popular
                  </span>
                )}
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 700, margin: '0.45rem 0 0.25rem', color: '#38bdf8' }}>
                {p.priceLabel}
              </div>
              {p.tagline && (
                <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginBottom: '0.6rem', lineHeight: 1.4 }}>
                  {p.tagline}
                </div>
              )}
              <ul style={{ margin: 0, paddingLeft: '1rem', fontSize: '0.78rem', color: '#cbd5e1', lineHeight: 1.55 }}>
                {p.features.slice(0, 6).map((f) => (
                  <li key={f}>{f}</li>
                ))}
                {p.features.length > 6 && (
                  <li style={{ color: '#38bdf8', listStyle: 'none', marginLeft: '-1rem', marginTop: 2 }}>
                    + {p.features.length - 6} more capabilities included
                  </li>
                )}
              </ul>
            </button>
          );
        })}
      </div>

      {/* Selected Plan Full Feature Summary */}
      {selectedPlan && (
        <div style={{
          padding: '0.9rem 1rem',
          borderRadius: 10,
          background: 'rgba(15, 23, 42, 0.55)',
          border: '1px solid rgba(148, 163, 184, 0.18)',
          marginBottom: '1.15rem',
        }}>
          <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#e2e8f0', marginBottom: 6 }}>
            Everything included in {selectedPlan.name} ({selectedPlan.priceLabel}):
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', fontSize: '0.78rem', color: '#cbd5e1' }}>
            {selectedPlan.features.map((f) => (
              <span key={f}><span style={{ color: '#22c55e' }}>✓</span> {f}</span>
            ))}
          </div>
        </div>
      )}

      {isEnterprise ? (
        <div style={{ textAlign: 'center', padding: '0.75rem 0' }}>
          <p style={{ color: '#cbd5e1', fontSize: '0.92rem', marginBottom: '1rem' }}>
            Enterprise workspaces include unlimited social accounts, 24/7 crisis monitoring, custom routing, a dedicated manager, and SLA priority support.
          </p>
          <NavAnchor href="/contact?plan=enterprise" className="btn primary" style={{ minWidth: 240 }}>
            Contact Enterprise Sales →
          </NavAnchor>
        </div>
      ) : (
        <form onSubmit={submit}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <div className="form-group">
              <label>Billing email</label>
              <input
                className="input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
              />
            </div>

            <div className="form-group">
              <label>Payment method</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setProvider('stripe')}
                  className={provider === 'stripe' ? 'btn primary' : 'btn'}
                  style={{ flex: 1 }}
                >
                  Card / Stripe {providers.stripe ? '' : '(setup)'}
                </button>
                <button
                  type="button"
                  onClick={() => setProvider('paypal')}
                  className={provider === 'paypal' ? 'btn primary' : 'btn'}
                  style={{ flex: 1 }}
                >
                  PayPal {providers.paypal ? '' : '(setup)'}
                </button>
              </div>
            </div>
          </div>

          {!providers.ready && (
            <div style={{
              marginBottom: '0.85rem',
              padding: '0.7rem 0.9rem',
              borderRadius: 8,
              background: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              color: '#fde68a',
              fontSize: '0.82rem',
            }}>
              Live payment processor keys are not active yet. Platform Admins can add live Stripe or PayPal keys in{' '}
              <NavAnchor href="/login?returnTo=/settings" style={{ color: '#38bdf8', textDecoration: 'underline' }}>Settings</NavAnchor>{' '}
              or provision client subscriptions directly in{' '}
              <NavAnchor href="/login?returnTo=/dashboard/admin" style={{ color: '#38bdf8', textDecoration: 'underline' }}>Admin Control</NavAnchor>.
            </div>
          )}

          {error && <div className="error" style={{ marginBottom: '0.75rem' }}>{error}</div>}

          <button className="btn primary" type="submit" style={{ width: '100%' }} disabled={loading}>
            {loading
              ? 'Redirecting to secure checkout…'
              : `Continue to ${provider === 'paypal' ? 'PayPal' : 'Stripe'} checkout — ${selectedPlan?.name} (${selectedPlan?.priceLabel})`}
          </button>
        </form>
      )}

      <p style={{ textAlign: 'center', marginTop: '1.1rem', fontSize: '0.88rem', color: '#94a3b8' }}>
        Already subscribed? <NavAnchor href="/login" style={{ color: '#38bdf8' }}>Sign in</NavAnchor>
        {' · '}
        <NavAnchor href="/setup-account" style={{ color: '#a855f7' }}>Set up password</NavAnchor>
        {' · '}
        <NavAnchor href="/forgot-password" style={{ color: '#94a3b8' }}>Forgot password?</NavAnchor>
        {' · '}
        <NavAnchor href="/" style={{ color: '#94a3b8' }}>Back to home</NavAnchor>
      </p>
      <FooterCredit className="login-footer-credit" />
    </div>
  );
}

export default function SubscribePage() {
  return (
    <div className="login-page" style={{ padding: '2rem 1rem' }}>
      <div className="login-bg-grid" aria-hidden />
      <Suspense fallback={<div className="login-card"><p>Loading plans…</p></div>}>
        <SubscribeForm />
      </Suspense>
    </div>
  );
}
