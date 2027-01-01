'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { apiFetch, invoke } from '@/lib/api';
import { MetricTile } from '@/components/DashboardViz';

type AdminUser = {
  id: string;
  email: string;
  name?: string | null;
  createdAt: string;
  isAdmin?: boolean;
  organizations: Array<{
    id: string;
    name: string;
    slug: string;
    plan: string;
    role: string;
    projects: Array<{ id: string; name: string; brandName?: string; domain?: string; isActive?: boolean }>;
    billing?: { plan?: string; planName?: string; status?: string; priceLabel?: string; nextBillingDate?: string };
  }>;
};

type AdminOrg = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  memberCount: number;
  billing?: {
    plan?: string;
    planName?: string;
    priceLabel?: string;
    status?: string;
    billingEmail?: string;
    nextBillingDate?: string;
    paymentProvider?: string;
  };
  projects: Array<{ id: string; name: string }>;
};

type AdminDirectory = {
  summary?: { userCount?: number; orgCount?: number; projectCount?: number };
  users?: AdminUser[];
  organizations?: AdminOrg[];
};

function statusColor(status?: string) {
  if (status === 'active') return '#22c55e';
  if (status === 'trialing') return '#38bdf8';
  if (status === 'past_due') return '#f59e0b';
  if (status === 'suspended') return '#f97316';
  if (status === 'canceled') return '#ef4444';
  return '#64748b';
}

export function AdminDirectoryPanel() {
  const [data, setData] = useState<AdminDirectory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [setupLink, setSetupLink] = useState('');
  const [busy, setBusy] = useState('');
  const [filter, setFilter] = useState('');

  // Provision client form state
  const [provEmail, setProvEmail] = useState('');
  const [provName, setProvName] = useState('');
  const [provPlan, setProvPlan] = useState<'starter' | 'growth' | 'enterprise'>('growth');
  const [provStatus, setProvStatus] = useState<'active' | 'trialing'>('active');
  const [provNote, setProvNote] = useState('');

  // Inline plan selection per org
  const [planDrafts, setPlanDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/admin/directory') as AdminDirectory;
      setData(res);
      const drafts: Record<string, string> = {};
      (res.organizations || []).forEach((o) => {
        drafts[o.id] = o.billing?.plan || o.plan || 'starter';
      });
      setPlanDrafts(drafts);
      if (res.summary) {
        await invoke('cache-admin-directory-summary', {
          userCount: res.summary.userCount,
          orgCount: res.summary.orgCount,
          projectCount: res.summary.projectCount,
        }).catch(() => {});
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load().catch(console.error);
  }, [load]);

  async function provisionClient(e: React.FormEvent) {
    e.preventDefault();
    if (!provEmail.trim()) return;
    setBusy('provision');
    setMsg('');
    setSetupLink('');
    try {
      const res = await apiFetch('/api/admin/subscriptions/provision', {
        method: 'POST',
        body: JSON.stringify({
          email: provEmail.trim().toLowerCase(),
          name: provName.trim() || undefined,
          planId: provPlan,
          status: provStatus,
          note: provNote.trim() || undefined,
        }),
      }) as { user?: { email?: string }; billing?: { planName?: string; status?: string }; setupUrl?: string };
      setMsg(`Provisioned ${res.user?.email} on ${res.billing?.planName || provPlan} (${res.billing?.status || provStatus}).`);
      if (res.setupUrl) {
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        setSetupLink(`${origin}${res.setupUrl}`);
      }
      setProvEmail('');
      setProvName('');
      setProvNote('');
      await load();
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function updateOrgPlan(orgId: string, orgName: string) {
    const nextPlan = planDrafts[orgId] || 'starter';
    setBusy(`plan-${orgId}`);
    setMsg('');
    try {
      const res = await apiFetch(`/api/admin/subscriptions/${orgId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          planId: nextPlan,
          reason: `Admin switched ${orgName} to ${nextPlan}`,
        }),
      }) as { billing?: { planName?: string; priceLabel?: string; status?: string } };
      setMsg(`Updated ${orgName} → ${res.billing?.planName || nextPlan} (${res.billing?.priceLabel || ''}, ${res.billing?.status || 'active'}).`);
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function extendOrgDays(orgId: string, orgName: string, days = 30) {
    setBusy(`extend-${orgId}`);
    setMsg('');
    try {
      const res = await apiFetch(`/api/admin/subscriptions/${orgId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          extendDays: days,
          status: 'active',
          reason: `Admin extended ${orgName} billing period by +${days} days`,
        }),
      }) as { billing?: { nextBillingDate?: string } };
      const nextDate = res.billing?.nextBillingDate
        ? new Date(res.billing.nextBillingDate).toLocaleDateString()
        : '';
      setMsg(`Extended ${orgName} by +${days} days${nextDate ? ` (renews ${nextDate})` : ''}.`);
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function subscriptionAction(orgId: string, action: 'activate' | 'suspend' | 'revoke', label: string) {
    if (!window.confirm(`${label} subscription for this organization?`)) return;
    setBusy(`${action}-${orgId}`);
    setMsg('');
    try {
      const res = await apiFetch(`/api/admin/subscriptions/${orgId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action, reason: `Admin directory — ${label}` }),
      }) as { status?: string; sessionsRevoked?: number };
      setMsg(`${label} OK — status ${res.status || action}${res.sessionsRevoked ? ` · ${res.sessionsRevoked} session(s) revoked` : ''}`);
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function revokeUserSessions(userId: string, email: string) {
    if (!window.confirm(`Revoke all sessions for ${email}?`)) return;
    setBusy(`sessions-${userId}`);
    setMsg('');
    try {
      const res = await apiFetch(`/api/admin/users/${userId}/revoke-sessions`, { method: 'POST' }) as { sessionsRevoked?: number };
      setMsg(`Signed out ${email} — ${res.sessionsRevoked ?? 0} session(s) revoked`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const filteredUsers = useMemo(() => {
    const users = data?.users || [];
    const q = filter.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q)
        || (u.name || '').toLowerCase().includes(q)
        || u.organizations.some((o) => o.name.toLowerCase().includes(q) || o.slug.toLowerCase().includes(q)),
    );
  }, [data?.users, filter]);

  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>();
    (data?.users || []).forEach((u) => {
      const key = (u.name || '').trim().toLowerCase();
      if (!key) return;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
  }, [data?.users]);

  function uniqueProjectCount(user: AdminUser) {
    const ids = new Set<string>();
    user.organizations.forEach((o) => o.projects.forEach((p) => ids.add(p.id)));
    return ids.size;
  }

  const activeSubCount = (data?.organizations || []).filter((o) => ['active', 'trialing'].includes(o.billing?.status || '')).length;

  if (loading) {
    return <p style={{ color: '#94a3b8', fontSize: '0.9rem' }}>Loading platform directory…</p>;
  }

  if (error) {
    return (
      <div className="card" style={{ borderColor: '#ef4444' }}>
        <p style={{ margin: 0 }}>{error}</p>
        <button type="button" className="btn" onClick={() => load()} style={{ marginTop: 8 }}>Retry</button>
      </div>
    );
  }

  const summary = data?.summary || {};

  return (
    <div>
      <div className="grid grid-4" style={{ marginBottom: '1rem' }}>
        <MetricTile label="Users" value={summary.userCount ?? 0} sub="all accounts" />
        <MetricTile label="Organizations" value={summary.orgCount ?? 0} sub="client workspaces" />
        <MetricTile label="Active Plans" value={activeSubCount} sub="live subscriptions" />
        <MetricTile label="Projects" value={summary.projectCount ?? 0} sub="campaigns" />
      </div>

      {msg && (
        <div className="card" style={{ marginBottom: '1rem', borderColor: /fail|error|invalid/i.test(msg) ? '#ef4444' : '#22c55e' }}>
          <p style={{ margin: 0, fontSize: '0.88rem' }}>{msg}</p>
          {setupLink && (
            <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: '0.8rem' }}>
              <span style={{ color: '#94a3b8' }}>Client password setup link:</span>
              <code style={{ background: '#0f172a', padding: '3px 8px', borderRadius: 6, color: '#38bdf8' }}>{setupLink}</code>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => navigator.clipboard?.writeText(setupLink)}
              >
                Copy link
              </button>
            </div>
          )}
        </div>
      )}

      {/* Admin: Provision New / Enterprise Client Subscription */}
      <div className="card" style={{ marginBottom: '1rem', borderColor: 'rgba(168, 85, 247, 0.35)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>Provision Client Subscription</h3>
            <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
              Instantly create or upgrade a client workspace on Starter, Growth, or Enterprise and generate their onboarding link.
            </p>
          </div>
          <Link href="/settings" className="btn btn-sm">Payment Keys (Stripe / PayPal)</Link>
        </div>
        <form onSubmit={provisionClient} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8, alignItems: 'end' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>Client email *</label>
            <input
              className="input"
              type="email"
              required
              placeholder="client@agency.com"
              value={provEmail}
              onChange={(e) => setProvEmail(e.target.value)}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>Client name</label>
            <input
              className="input"
              type="text"
              placeholder="Acme Agency"
              value={provName}
              onChange={(e) => setProvName(e.target.value)}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>Plan tier</label>
            <select className="input" value={provPlan} onChange={(e) => setProvPlan(e.target.value as 'starter' | 'growth' | 'enterprise')}>
              <option value="starter">Starter — $49/mo</option>
              <option value="growth">Growth — $149/mo</option>
              <option value="enterprise">Enterprise — Custom</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>Initial status</label>
            <select className="input" value={provStatus} onChange={(e) => setProvStatus(e.target.value as 'active' | 'trialing')}>
              <option value="active">Active</option>
              <option value="trialing">Trialing</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>Billing note</label>
            <input
              className="input"
              type="text"
              placeholder="Invoice #1042 / VIP"
              value={provNote}
              onChange={(e) => setProvNote(e.target.value)}
            />
          </div>
          <button type="submit" className="btn primary" disabled={busy === 'provision'}>
            {busy === 'provision' ? 'Provisioning…' : 'Provision Client'}
          </button>
        </form>
      </div>

      {/* All Organizations — Full Live Subscription Controls */}
      {(data?.organizations || []).length > 0 && (
        <div className="card" style={{ marginBottom: '1rem' }}>
          <h3 style={{ marginTop: 0 }}>Client Subscriptions &amp; Plan Control</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', fontSize: '0.82rem', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid #334155' }}>
                  <th style={{ padding: '8px 6px' }}>Organization</th>
                  <th style={{ padding: '8px 6px' }}>Billing Email &amp; Renewal</th>
                  <th style={{ padding: '8px 6px' }}>Plan Tier</th>
                  <th style={{ padding: '8px 6px' }}>Status</th>
                  <th style={{ padding: '8px 6px' }}>Members / Projects</th>
                  <th style={{ padding: '8px 6px' }}>Admin Controls</th>
                </tr>
              </thead>
              <tbody>
                {(data?.organizations || []).map((o) => {
                  const currentPlan = o.billing?.plan || o.plan || 'starter';
                  const draftPlan = planDrafts[o.id] || currentPlan;
                  const changed = draftPlan !== currentPlan;
                  return (
                    <tr key={o.id} style={{ borderBottom: '1px solid #1e293b' }}>
                      <td style={{ padding: '8px 6px' }}>
                        <div><strong>{o.name}</strong></div>
                        <div style={{ color: '#64748b', fontSize: '0.74rem' }}>{o.slug}</div>
                      </td>
                      <td style={{ padding: '8px 6px' }}>
                        <div>{o.billing?.billingEmail || '—'}</div>
                        <div style={{ color: '#64748b', fontSize: '0.74rem' }}>
                          {o.billing?.paymentProvider ? `${o.billing.paymentProvider} · ` : ''}
                          {o.billing?.nextBillingDate ? `Renews ${new Date(o.billing.nextBillingDate).toLocaleDateString()}` : 'No renewal date'}
                        </div>
                      </td>
                      <td style={{ padding: '8px 6px' }}>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <select
                            className="input"
                            style={{ padding: '4px 8px', fontSize: '0.78rem', minWidth: 130 }}
                            value={draftPlan}
                            onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [o.id]: e.target.value }))}
                          >
                            <option value="starter">Starter ($49/mo)</option>
                            <option value="growth">Growth ($149/mo)</option>
                            <option value="enterprise">Enterprise (Custom)</option>
                          </select>
                          <button
                            type="button"
                            className={changed ? 'btn btn-sm primary' : 'btn btn-sm'}
                            disabled={!!busy}
                            onClick={() => updateOrgPlan(o.id, o.name)}
                          >
                            Apply
                          </button>
                        </div>
                      </td>
                      <td style={{ padding: '8px 6px', fontWeight: 600, color: statusColor(o.billing?.status) }}>
                        {o.billing?.status || '—'}
                      </td>
                      <td style={{ padding: '8px 6px', color: '#cbd5e1' }}>
                        {o.memberCount} / {o.projects.length}
                      </td>
                      <td style={{ padding: '8px 6px' }}>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => extendOrgDays(o.id, o.name, 30)}>+30d</button>
                          <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => subscriptionAction(o.id, 'activate', 'Activate')}>Activate</button>
                          <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => subscriptionAction(o.id, 'suspend', 'Suspend')}>Suspend</button>
                          <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => subscriptionAction(o.id, 'revoke', 'Revoke')}>Revoke</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* All Users Directory */}
      <div className="card">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          <input
            className="input"
            placeholder="Filter users by email, name, or org…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{ flex: '1 1 200px', maxWidth: 360 }}
          />
          <button type="button" className="btn" onClick={() => load()}>Refresh</button>
          <Link href="/dashboard/users" className="btn">My Billing</Link>
          <Link href="/dashboard/issues" className="btn">Issue Control</Link>
          <a href="/sitemap.html" target="_blank" rel="noopener noreferrer" className="btn">sitemap.html</a>
          <a href="/feed.xml" target="_blank" rel="noopener noreferrer" className="btn">feed.xml</a>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', fontSize: '0.82rem', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid #334155' }}>
                <th style={{ padding: '8px 6px' }}>User</th>
                <th style={{ padding: '8px 6px' }}>Role</th>
                <th style={{ padding: '8px 6px' }}>Organizations</th>
                <th style={{ padding: '8px 6px' }}>Live Subscription</th>
                <th style={{ padding: '8px 6px' }}>Campaigns</th>
                <th style={{ padding: '8px 6px' }}>Joined</th>
                <th style={{ padding: '8px 6px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const projectCount = uniqueProjectCount(u);
                const nameKey = (u.name || '').trim().toLowerCase();
                const sharedName = nameKey && (duplicateNames.get(nameKey) || 0) > 1;
                return (
                  <tr key={u.id} style={{ borderBottom: '1px solid #1e293b' }}>
                    <td style={{ padding: '8px 6px' }}>
                      <div>{u.email}</div>
                      {u.name && (
                        <div style={{ color: '#64748b', fontSize: '0.75rem' }}>
                          {u.name}
                          {sharedName && <span style={{ color: '#f59e0b', marginLeft: 6 }}>shared name</span>}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '8px 6px' }}>
                      {u.isAdmin ? <span style={{ color: '#a855f7' }}>Admin</span> : 'User'}
                    </td>
                    <td style={{ padding: '8px 6px' }}>
                      {u.organizations.map((o) => (
                        <div key={o.id}>
                          {o.name} <span style={{ color: '#64748b' }}>({o.plan})</span>
                        </div>
                      ))}
                    </td>
                    <td style={{ padding: '8px 6px' }}>
                      {u.organizations.map((o) => (
                        <div key={o.id} style={{ color: statusColor(o.billing?.status), fontSize: '0.78rem' }}>
                          {o.billing?.status || '—'}
                          {o.billing?.planName ? ` · ${o.billing.planName}` : ''}
                          {o.billing?.priceLabel ? ` (${o.billing.priceLabel})` : ''}
                        </div>
                      ))}
                    </td>
                    <td style={{ padding: '8px 6px' }}>{projectCount}</td>
                    <td style={{ padding: '8px 6px', color: '#64748b', whiteSpace: 'nowrap' }}>
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '8px 6px', whiteSpace: 'nowrap' }}>
                      {!u.isAdmin && (
                        <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => revokeUserSessions(u.id, u.email)}>
                          Sign out
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filteredUsers.length === 0 && (
          <p style={{ color: '#94a3b8', marginTop: 12 }}>No users match your filter.</p>
        )}
      </div>
    </div>
  );
}
