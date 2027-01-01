'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { auth, billingApi, invoke, clearSession, type BillingMeResponse } from '@/lib/api';
import { MetricTile } from '@/components/DashboardViz';
import { getPublicDiscoveryStats, getSiteBaseUrl } from '@/lib/publicSiteFeed';

type MeUser = { id?: string; email?: string; name?: string; isAdmin?: boolean };
type Org = { id?: string; name?: string; slug?: string; plan?: string; role?: string; isActive?: boolean };
type Project = { id: string; name?: string; brandName?: string; domain?: string; isActive?: boolean };

function statusBadgeStyle(status?: string) {
  if (status === 'active') return { bg: 'rgba(34,197,94,0.16)', color: '#4ade80', border: '1px solid rgba(34,197,94,0.35)' };
  if (status === 'trialing') return { bg: 'rgba(56,189,248,0.16)', color: '#38bdf8', border: '1px solid rgba(56,189,248,0.35)' };
  if (status === 'past_due') return { bg: 'rgba(245,158,11,0.16)', color: '#fbbf24', border: '1px solid rgba(245,158,11,0.35)' };
  if (status === 'suspended' || status === 'canceled') return { bg: 'rgba(239,68,68,0.16)', color: '#f87171', border: '1px solid rgba(239,68,68,0.35)' };
  return { bg: 'rgba(148,163,184,0.14)', color: '#cbd5e1', border: '1px solid rgba(148,163,184,0.25)' };
}

export function UserAccountPanel({ compact = false }: { compact?: boolean }) {
  const [user, setUser] = useState<MeUser | null>(null);
  const [org, setOrg] = useState<Org | null>(null);
  const [organizations, setOrganizations] = useState<Org[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [allProjects, setAllProjects] = useState<Project[]>([]);
  const [liveBilling, setLiveBilling] = useState<BillingMeResponse | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalMsg, setPortalMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  async function deleteAccount() {
    const confirmed = window.confirm(
      'Delete your account permanently? This cannot be undone. Your login, sessions, campaigns, and stored workspace data will be removed. Limited billing records required by law may be kept.',
    );
    if (!confirmed) return;
    setDeleteBusy(true);
    setError('');
    try {
      await auth.deleteAccount();
      clearSession();
      window.location.replace('/login');
    } catch (e) {
      setError((e as Error).message || 'Could not delete account. Please try again or email support.');
    } finally {
      setDeleteBusy(false);
    }
  }

  const base = getSiteBaseUrl();
  const discovery = getPublicDiscoveryStats();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [me, billMe] = await Promise.all([
        auth.me(),
        billingApi.getMe().catch(() => null),
      ]);
      setUser(me.user || null);
      const orgs = (me as { organizations?: Org[] }).organizations
        || ((me as { organization?: Org }).organization ? [(me as { organization: Org }).organization] : []);
      setOrganizations(orgs);
      setOrg(orgs.find((o) => o.isActive) || orgs[0] || (me as { organization?: Org }).organization || null);
      setProjects(me.projects || []);
      setAllProjects((me as { allProjects?: Project[] }).allProjects || me.projects || []);
      setLiveBilling(billMe);
      await invoke('cache-user-account-summary', {
        organizations: orgs.length,
        campaigns: (me as { allProjects?: Project[] }).allProjects?.length || (me.projects || []).length,
      }).catch(() => {});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load().catch(console.error);
  }, [load]);

  async function openBillingPortal() {
    setPortalBusy(true);
    setPortalMsg('');
    try {
      const res = await billingApi.openPortal();
      if (res.portalUrl) {
        window.location.href = res.portalUrl;
      } else {
        setPortalMsg('Could not open billing portal.');
      }
    } catch (e) {
      setPortalMsg((e as Error).message);
    } finally {
      setPortalBusy(false);
    }
  }

  if (loading) {
    return <p style={{ color: '#94a3b8', fontSize: '0.9rem' }}>Loading your account &amp; live subscription…</p>;
  }

  if (error) {
    return (
      <div className="card" style={{ borderColor: '#ef4444' }}>
        <p style={{ margin: 0 }}>{error}</p>
        <button type="button" className="btn" onClick={() => load()} style={{ marginTop: 8 }}>Retry</button>
      </div>
    );
  }

  const activeProject = projects.find((p) => p.isActive) || projects[0];
  const billing = liveBilling?.billing;
  const usage = liveBilling?.usage;
  const accountLimit = billing?.limits?.accounts ?? 3;
  const isUnlimitedAccounts = accountLimit >= 999;
  const accountUsed = usage?.socialAccounts ?? 0;
  const accountPct = isUnlimitedAccounts ? 12 : Math.min(100, Math.round((accountUsed / Math.max(1, accountLimit)) * 100));
  const aiLimit = billing?.limits?.aiGenerations ?? 500;
  const badge = statusBadgeStyle(billing?.status);

  return (
    <div>
      <div className="grid grid-4" style={{ marginBottom: '1rem' }}>
        <MetricTile label="Profile" value={user?.name || user?.email?.split('@')[0] || '—'} sub={user?.email || ''} />
        <MetricTile
          label="Live Plan"
          value={billing?.planName || org?.plan || '—'}
          sub={`${billing?.priceLabel || ''} · ${billing?.status || 'active'}`}
        />
        <MetricTile
          label="Social Accounts"
          value={isUnlimitedAccounts ? `${accountUsed} / ∞` : `${accountUsed} / ${accountLimit}`}
          sub="connected across workspaces"
        />
        <MetricTile
          label="Campaigns"
          value={allProjects.length || projects.length}
          sub={activeProject?.brandName || activeProject?.name || 'none active'}
        />
      </div>

      {/* Live Subscription & Billing Control Card */}
      {billing && (
        <div className="card" style={{ marginBottom: '1rem', borderColor: 'rgba(56, 189, 248, 0.35)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0 }}>Live Subscription — {billing.planName}</h3>
                <span style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: badge.bg,
                  color: badge.color,
                  border: badge.border,
                }}>
                  {billing.status}
                </span>
                <span style={{ color: '#38bdf8', fontWeight: 700, fontSize: '1rem' }}>{billing.priceLabel}</span>
              </div>
              {billing.tagline && (
                <p style={{ color: '#94a3b8', fontSize: '0.86rem', margin: '0.35rem 0 0' }}>{billing.tagline}</p>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn primary"
                disabled={portalBusy}
                onClick={openBillingPortal}
              >
                {portalBusy ? 'Opening Portal…' : 'Manage Billing & Cards'}
              </button>
              {billing.plan === 'starter' && (
                <Link href="/subscribe?plan=growth" className="btn">Upgrade to Growth ($149/mo)</Link>
              )}
              {billing.plan !== 'enterprise' && (
                <Link href="/contact?plan=enterprise" className="btn">Enterprise Sales</Link>
              )}
              {user?.isAdmin && (
                <Link href="/dashboard/admin" className="btn">Manage Client Subscriptions</Link>
              )}
            </div>
          </div>

          {portalMsg && (
            <p style={{ color: '#fbbf24', fontSize: '0.84rem', marginTop: 10, marginBottom: 0 }}>{portalMsg}</p>
          )}

          {/* Usage & Billing Metadata */}
          <div className="grid grid-3" style={{ marginTop: '1rem', gap: 12 }}>
            <div style={{ padding: '0.75rem', borderRadius: 10, background: 'rgba(15, 23, 42, 0.55)', border: '1px solid rgba(148, 163, 184, 0.16)' }}>
              <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>Connected Social Accounts</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                {accountUsed} <span style={{ color: '#64748b', fontWeight: 400 }}>/ {isUnlimitedAccounts ? 'Unlimited' : accountLimit}</span>
              </div>
              <div style={{ height: 6, borderRadius: 999, background: '#1e293b', marginTop: 8, overflow: 'hidden' }}>
                <div style={{ width: `${accountPct}%`, height: '100%', background: accountPct > 85 ? '#f59e0b' : '#38bdf8' }} />
              </div>
            </div>

            <div style={{ padding: '0.75rem', borderRadius: 10, background: 'rgba(15, 23, 42, 0.55)', border: '1px solid rgba(148, 163, 184, 0.16)' }}>
              <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>Monthly AI Generations</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                {aiLimit >= 999999 ? 'Unlimited' : `${aiLimit.toLocaleString()} / mo`}
              </div>
              <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginTop: 6 }}>
                24/7 Crisis Monitoring: <strong style={{ color: billing.limits?.crisisMonitoring ? '#4ade80' : '#94a3b8' }}>
                  {billing.limits?.crisisMonitoring ? 'Included' : 'Enterprise tier'}
                </strong>
              </div>
            </div>

            <div style={{ padding: '0.75rem', borderRadius: 10, background: 'rgba(15, 23, 42, 0.55)', border: '1px solid rgba(148, 163, 184, 0.16)' }}>
              <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>Billing Details</div>
              <div style={{ fontSize: '0.84rem', color: '#e2e8f0' }}>
                Email: <strong>{billing.billingEmail || user?.email}</strong>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: 3 }}>
                Provider: <strong style={{ textTransform: 'capitalize' }}>{billing.paymentProvider}</strong>
                {billing.nextBillingDate && (
                  <> · Renews {new Date(billing.nextBillingDate).toLocaleDateString()}</>
                )}
              </div>
            </div>
          </div>

          {/* Included Plan Features */}
          {billing.features && billing.features.length > 0 && (
            <div style={{ marginTop: '1rem' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#cbd5e1', marginBottom: 8 }}>
                Active Plan Capabilities ({billing.features.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {billing.features.map((f) => (
                  <span
                    key={f}
                    style={{
                      fontSize: '0.76rem',
                      padding: '4px 10px',
                      borderRadius: 999,
                      background: 'rgba(30, 41, 59, 0.8)',
                      border: '1px solid rgba(148, 163, 184, 0.2)',
                      color: '#e2e8f0',
                    }}
                  >
                    <span style={{ color: '#22c55e' }}>✓</span> {f}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Billing Activity History */}
          {billing.history && billing.history.length > 0 && (
            <div style={{ marginTop: '1rem' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Subscription Activity
              </div>
              <div className="table-scroll-wrap">
                <table style={{ width: '100%', fontSize: '0.78rem', borderCollapse: 'collapse', minWidth: 420 }}>
                  <thead>
                    <tr style={{ textAlign: 'left', borderBottom: '1px solid #334155', color: '#94a3b8' }}>
                      <th style={{ padding: '6px 6px 6px 0' }}>Date</th>
                      <th style={{ padding: '6px' }}>Plan</th>
                      <th style={{ padding: '6px' }}>Event</th>
                      <th style={{ padding: '6px' }}>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {billing.history.slice(0, 6).map((h) => (
                      <tr key={h.id} style={{ borderBottom: '1px solid #1e293b' }}>
                        <td style={{ padding: '6px 6px 6px 0', color: '#94a3b8', whiteSpace: 'nowrap' }}>
                          {h.date ? new Date(h.date).toLocaleDateString() : '—'}
                        </td>
                        <td style={{ padding: '6px' }}>{h.planName || h.plan || '—'}</td>
                        <td style={{ padding: '6px', color: '#38bdf8' }}>{h.action}</td>
                        <td style={{ padding: '6px', color: '#cbd5e1' }}>{h.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <div className={compact ? 'grid grid-1' : 'grid grid-2'}>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Your profile</h3>
          <div className="table-scroll-wrap">
            <table style={{ width: '100%', fontSize: '0.85rem', borderCollapse: 'collapse', minWidth: 280 }}>
              <tbody>
                <tr><td style={{ color: '#94a3b8', padding: '4px 8px 4px 0' }}>User ID</td><td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', wordBreak: 'break-all' }}>{user?.id}</td></tr>
                <tr><td style={{ color: '#94a3b8', padding: '4px 8px 4px 0' }}>Name</td><td>{user?.name || '—'}</td></tr>
                <tr><td style={{ color: '#94a3b8', padding: '4px 8px 4px 0' }}>Email</td><td>{user?.email}</td></tr>
                <tr><td style={{ color: '#94a3b8', padding: '4px 8px 4px 0' }}>Role</td><td>{user?.isAdmin ? 'Platform Admin' : 'Subscriber'}</td></tr>
                <tr><td style={{ color: '#94a3b8', padding: '4px 8px 4px 0' }}>Org slug</td><td>{org?.slug || '—'}</td></tr>
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link href="/settings" className="btn">Settings</Link>
            <Link href="/account-hub" className="btn">Account Hub</Link>
            <Link href="/subscribe" className="btn">Compare Plans</Link>
            {user?.isAdmin && <Link href="/dashboard/admin" className="btn primary">Admin Directory</Link>}
            <button type="button" className="btn" onClick={() => deleteAccount()} disabled={deleteBusy} style={{ color: '#f87171' }}>
              {deleteBusy ? 'Deleting…' : 'Delete Account'}
            </button>
          </div>
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Your organizations</h3>
          {organizations.length === 0 ? (
            <p style={{ color: '#94a3b8', fontSize: '0.9rem' }}>No organization membership found.</p>
          ) : (
            <ul style={{ margin: '0 0 12px', paddingLeft: '1.1rem', fontSize: '0.88rem' }}>
              {organizations.map((o) => (
                <li key={o.id} style={{ marginBottom: 6 }}>
                  <strong>{o.name}</strong>
                  {o.isActive && <span style={{ color: '#10b981', marginLeft: 6 }}>active session</span>}
                  <span style={{ color: '#64748b', marginLeft: 6 }}>{o.plan || 'starter'}{o.role ? ` · ${o.role}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
          <h4 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>Campaigns {org?.name ? `— ${org.name}` : ''}</h4>
          {projects.length === 0 ? (
            <p style={{ color: '#94a3b8', fontSize: '0.9rem' }}>No campaigns in this org — run the Setup Wizard.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.88rem' }}>
              {projects.map((p) => (
                <li key={p.id} style={{ marginBottom: 6 }}>
                  <strong>{p.brandName || p.name}</strong>
                  {p.isActive && <span style={{ color: '#10b981', marginLeft: 6 }}>active</span>}
                  {p.domain && <span style={{ color: '#64748b', marginLeft: 6 }}>{p.domain}</span>}
                </li>
              ))}
            </ul>
          )}
          {allProjects.length > projects.length && (
            <p className="settings-panel-desc" style={{ marginTop: 10 }}>
              {allProjects.length} campaign(s) total across {organizations.length} organization(s).
            </p>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: '1rem' }}>
        <h3 style={{ marginTop: 0 }}>Site discovery — sitemap &amp; feed</h3>
        <p style={{ color: '#94a3b8', fontSize: '0.88rem', marginTop: 0 }}>
          Public SEO discovery only (marketing + blog). Sitemap lists {discovery.sitemapTotal} crawlable URLs;
          RSS lists {discovery.feedTotal} published articles. Private app modules are excluded from the public sitemap.
        </p>
        <div className="grid grid-2" style={{ marginBottom: 12 }}>
          <MetricTile label="Sitemap URLs" value={discovery.sitemapTotal} sub="/sitemap.html · /sitemap.xml" />
          <MetricTile label="RSS articles" value={discovery.feedTotal} sub="/feed.xml" />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <a href="/sitemap.html" target="_blank" rel="noopener noreferrer" className="btn primary">Open sitemap.html</a>
          <a href="/feed.xml" target="_blank" rel="noopener noreferrer" className="btn">Open feed.xml</a>
          <a href={`${base}/sitemap.html`} target="_blank" rel="noopener noreferrer" className="btn">Full URL sitemap</a>
        </div>
      </div>
    </div>
  );
}
