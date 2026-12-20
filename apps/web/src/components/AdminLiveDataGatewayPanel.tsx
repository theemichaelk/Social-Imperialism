'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { RefreshCw, Zap } from '@/components/ui/app-dashboard-shell-utils/icons';

type PlanTierKey = 'starter' | 'growth' | 'enterprise';

interface PlanCap {
  allowMetered: boolean;
  maxPerCallUsd: number;
  monthlyBudgetUsd: number;
}

interface TenantSpendRow {
  organizationId: string;
  organizationName: string;
  plan: string;
  monthlyRevenueUsd: number;
  spendUsd: number;
  monthlyCapUsd: number;
  capUtilizationPct: number;
  grossMarginPct: number;
  callsThisMonth: number;
  lastCallAt: string | null;
}

interface CallAuditRow {
  id: string;
  organizationName: string;
  planTier: string;
  capability: string;
  routingTier: string;
  costUsd: number;
  callId: string | null;
  status: string;
  querySummary: string | null;
  latencyMs: number;
  createdAt: string;
}

interface GatewayLedgerPayload {
  success?: boolean;
  monthKey: string;
  config: {
    serviceName: string;
    configured: boolean;
    tokenMasked: string;
    ownKeysFirst: boolean;
    routingPolicy: string;
    planCaps: Record<PlanTierKey, PlanCap>;
  };
  balance: {
    configured: boolean;
    connected?: boolean;
    balanceUsd: number | null;
    accountLabel?: string;
    status: string;
    checkedAt: string;
  };
  totals: {
    totalSpendUsd: number;
    totalCallsThisMonth: number;
    ownKeyFreeCalls: number;
    meteredCalls: number;
  };
  tenants: TenantSpendRow[];
  recentCalls: CallAuditRow[];
}

export function AdminLiveDataGatewayPanel() {
  const [data, setData] = useState<GatewayLedgerPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const [tokenInput, setTokenInput] = useState('');
  const [ownKeysFirst, setOwnKeysFirst] = useState(true);
  const [planCaps, setPlanCaps] = useState<Record<PlanTierKey, PlanCap>>({
    starter: { allowMetered: true, maxPerCallUsd: 0.05, monthlyBudgetUsd: 2 },
    growth: { allowMetered: true, maxPerCallUsd: 0.15, monthlyBudgetUsd: 15 },
    enterprise: { allowMetered: true, maxPerCallUsd: 0.5, monthlyBudgetUsd: 100 },
  });

  const load = useCallback(async (force = false) => {
    setLoading(true);
    setErrMsg('');
    try {
      const res = (await apiFetch(
        `/api/admin/live-data-gateway${force ? '?forceRefresh=1' : ''}`,
      )) as unknown as GatewayLedgerPayload;
      setData(res);
      if (res?.config) {
        setOwnKeysFirst(res.config.ownKeysFirst !== false);
        if (res.config.planCaps) setPlanCaps(res.config.planCaps);
      }
    } catch (e) {
      setErrMsg((e as Error).message || 'Could not load Live Data Gateway ledger.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(false).catch(() => {});
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErrMsg('');
    try {
      const res = (await apiFetch('/api/admin/live-data-gateway', {
        method: 'PUT',
        body: JSON.stringify({
          ...(tokenInput.trim() ? { token: tokenInput.trim() } : {}),
          ownKeysFirst,
          planCaps,
        }),
      })) as unknown as GatewayLedgerPayload;
      setData(res);
      setTokenInput('');
      setMsg('Live Data Gateway caps, routing policy, and credentials saved.');
    } catch (e) {
      setErrMsg((e as Error).message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setMsg('');
    setErrMsg('');
    try {
      const res = (await apiFetch('/api/admin/live-data-gateway/test', {
        method: 'POST',
      })) as unknown as {
        success?: boolean;
        ms?: number;
        balance?: { balanceUsd?: number | null; status?: string; accountLabel?: string };
      };
      if (res?.success) {
        const bal =
          typeof res.balance?.balanceUsd === 'number'
            ? `$${res.balance.balanceUsd.toFixed(2)}`
            : 'Ready';
        setMsg(
          `Gateway connected (${res.ms ?? 0}ms) · Account: ${res.balance?.accountLabel || 'Platform'} · Balance: ${bal}`,
        );
        await load(true);
      } else {
        setErrMsg('Gateway token is not configured yet.');
      }
    } catch (e) {
      setErrMsg((e as Error).message || 'Connectivity check failed.');
    } finally {
      setTesting(false);
    }
  };

  const updateTier = (tier: PlanTierKey, field: keyof PlanCap, value: number | boolean) => {
    setPlanCaps((prev) => ({
      ...prev,
      [tier]: { ...prev[tier], [field]: value },
    }));
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    borderRadius: 8,
    border: '1px solid rgba(148,163,184,0.28)',
    background: 'rgba(4,9,20,0.9)',
    color: '#f8fafc',
    padding: '8px 10px',
    fontSize: 13,
    fontVariantNumeric: 'tabular-nums',
  };

  const balUsd = data?.balance?.balanceUsd;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header & KPI Row */}
      <section
        style={{
          borderRadius: 14,
          border: '1px solid rgba(56,189,248,0.28)',
          background: 'rgba(7,17,36,0.94)',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                color: '#38bdf8',
              }}
            >
              Social Imperialism Live Data Gateway · Per-Tenant COGS &amp; Margin Guard
            </span>
            <h3 style={{ margin: '4px 0 0', fontSize: 17, fontWeight: 700, color: '#f8fafc' }}>
              Live Data Spend, Plan Cost Caps &amp; Own-Key Priority Routing
            </h3>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => load(true)}
              disabled={loading}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40 }}
            >
              <RefreshCw size={13} aria-hidden="true" />
              {loading ? 'Refreshing…' : 'Refresh Ledger'}
            </button>
            <button
              type="button"
              className="btn btn-sm primary"
              onClick={handleTest}
              disabled={testing}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40 }}
            >
              <Zap size={13} aria-hidden="true" />
              {testing ? 'Testing Gateway…' : 'Test Live Connection'}
            </button>
          </div>
        </div>

        {msg && (
          <div
            role="status"
            aria-live="polite"
            style={{
              padding: '9px 12px',
              borderRadius: 8,
              background: 'rgba(16,185,129,0.14)',
              border: '1px solid rgba(16,185,129,0.35)',
              color: '#a7f3d0',
              fontSize: 12.5,
            }}
          >
            {msg}
          </div>
        )}
        {errMsg && (
          <div
            role="alert"
            style={{
              padding: '9px 12px',
              borderRadius: 8,
              background: 'rgba(239,68,68,0.14)',
              border: '1px solid rgba(239,68,68,0.35)',
              color: '#fca5a5',
              fontSize: 12.5,
            }}
          >
            {errMsg}
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: 12,
          }}
        >
          <div
            style={{
              borderRadius: 12,
              border: '1px solid rgba(148,163,184,0.2)',
              background: 'rgba(4,9,20,0.82)',
              padding: 14,
            }}
          >
            <div style={{ fontSize: 11.5, color: '#94a3b8' }}>Gateway Status &amp; Balance</div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 800,
                color: data?.config?.configured ? '#34d399' : '#fbbf24',
                marginTop: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {typeof balUsd === 'number'
                ? `$${balUsd.toFixed(2)}`
                : data?.config?.configured
                  ? 'Connected'
                  : 'Unconfigured'}
            </div>
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
              Token: {data?.config?.tokenMasked || 'Checking…'}
            </div>
          </div>

          <div
            style={{
              borderRadius: 12,
              border: '1px solid rgba(148,163,184,0.2)',
              background: 'rgba(4,9,20,0.82)',
              padding: 14,
            }}
          >
            <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
              Platform COGS ({data?.monthKey || 'Current Month'})
            </div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 800,
                color: '#f8fafc',
                marginTop: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              ${(data?.totals?.totalSpendUsd ?? 0).toFixed(4)}
            </div>
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
              {data?.totals?.totalCallsThisMonth ?? 0} total data lookups
            </div>
          </div>

          <div
            style={{
              borderRadius: 12,
              border: '1px solid rgba(148,163,184,0.2)',
              background: 'rgba(4,9,20,0.82)',
              padding: 14,
            }}
          >
            <div style={{ fontSize: 11.5, color: '#94a3b8' }}>Own-Key ($0) vs Metered</div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 800,
                color: '#38bdf8',
                marginTop: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {data?.totals?.ownKeyFreeCalls ?? 0} / {data?.totals?.meteredCalls ?? 0}
            </div>
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
              {ownKeysFirst ? 'Own keys prioritized ($0 first)' : 'Direct metered mode'}
            </div>
          </div>
        </div>
      </section>

      {/* Routing Policy & Per-Plan Hard Caps Form */}
      <form
        onSubmit={handleSave}
        style={{
          borderRadius: 14,
          border: '1px solid rgba(148,163,184,0.22)',
          background: 'rgba(7,17,36,0.9)',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div>
            <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#f8fafc' }}>
              Per-Plan Hard Cost Ceilings &amp; Routing Policy
            </h4>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: '#94a3b8' }}>
              Requests automatically block metered spend when a tenant reaches its monthly budget and fall back to zero-cost local tools.
            </p>
          </div>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12.5,
              color: '#e2e8f0',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={ownKeysFirst}
              onChange={(e) => setOwnKeysFirst(e.target.checked)}
            />
            Own Keys &amp; Free Tier First ($0 priority)
          </label>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 12,
          }}
        >
          {(['starter', 'growth', 'enterprise'] as PlanTierKey[]).map((tier) => (
            <div
              key={tier}
              style={{
                borderRadius: 12,
                border: '1px solid rgba(56,189,248,0.2)',
                background: 'rgba(4,9,20,0.8)',
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13.5, color: '#f8fafc', textTransform: 'capitalize' }}>
                  {tier} Plan
                </strong>
                <label style={{ fontSize: 11.5, color: '#94a3b8', display: 'inline-flex', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={planCaps[tier].allowMetered}
                    onChange={(e) => updateTier(tier, 'allowMetered', e.target.checked)}
                  />
                  Metered ON
                </label>
              </div>
              <label style={{ fontSize: 11.5, color: '#94a3b8' }}>
                Max Cost / Call (USD)
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="10"
                  style={{ ...inputStyle, marginTop: 4 }}
                  value={planCaps[tier].maxPerCallUsd}
                  onChange={(e) => updateTier(tier, 'maxPerCallUsd', Number(e.target.value))}
                />
              </label>
              <label style={{ fontSize: 11.5, color: '#94a3b8' }}>
                Monthly Cap / Tenant (USD)
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="10000"
                  style={{ ...inputStyle, marginTop: 4 }}
                  value={planCaps[tier].monthlyBudgetUsd}
                  onChange={(e) => updateTier(tier, 'monthlyBudgetUsd', Number(e.target.value))}
                />
              </label>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={{ flex: '1 1 280px', fontSize: 12, color: '#94a3b8' }}>
            Rotate Live Data Gateway Token (leave blank to keep current)
            <input
              type="password"
              placeholder="Paste updated gateway token…"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              style={{ ...inputStyle, marginTop: 4 }}
              autoComplete="off"
            />
          </label>
          <button
            type="submit"
            className="btn primary"
            disabled={saving}
            style={{ minHeight: 42, padding: '0 20px' }}
          >
            {saving ? 'Saving Policy…' : 'Save Caps & Policy'}
          </button>
        </div>
      </form>

      {/* Per-Tenant COGS & Gross Margin Table */}
      <section
        style={{
          borderRadius: 14,
          border: '1px solid rgba(148,163,184,0.22)',
          background: 'rgba(7,17,36,0.9)',
          padding: 18,
          overflowX: 'auto',
        }}
      >
        <h4 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700, color: '#f8fafc' }}>
          Per-Tenant Spend &amp; Gross Margin ({data?.monthKey || 'Current Month'})
        </h4>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#94a3b8', borderBottom: '1px solid rgba(148,163,184,0.2)' }}>
              <th style={{ padding: '8px 10px' }}>Workspace</th>
              <th style={{ padding: '8px 10px' }}>Plan</th>
              <th style={{ padding: '8px 10px' }}>Monthly Plan</th>
              <th style={{ padding: '8px 10px' }}>Data COGS</th>
              <th style={{ padding: '8px 10px' }}>Cap Used</th>
              <th style={{ padding: '8px 10px' }}>Gross Margin</th>
              <th style={{ padding: '8px 10px' }}>Calls</th>
            </tr>
          </thead>
          <tbody>
            {(data?.tenants || []).map((row) => (
              <tr
                key={row.organizationId}
                style={{ borderBottom: '1px solid rgba(148,163,184,0.1)', color: '#e2e8f0' }}
              >
                <td style={{ padding: '9px 10px', fontWeight: 600 }}>{row.organizationName}</td>
                <td style={{ padding: '9px 10px', textTransform: 'capitalize' }}>{row.plan}</td>
                <td style={{ padding: '9px 10px', fontVariantNumeric: 'tabular-nums' }}>
                  ${row.monthlyRevenueUsd}/mo
                </td>
                <td style={{ padding: '9px 10px', fontVariantNumeric: 'tabular-nums', color: '#7dd3fc' }}>
                  ${row.spendUsd.toFixed(4)}
                </td>
                <td style={{ padding: '9px 10px', fontVariantNumeric: 'tabular-nums' }}>
                  {row.capUtilizationPct}% (${row.monthlyCapUsd.toFixed(2)})
                </td>
                <td
                  style={{
                    padding: '9px 10px',
                    fontVariantNumeric: 'tabular-nums',
                    fontWeight: 700,
                    color: row.grossMarginPct >= 90 ? '#34d399' : row.grossMarginPct >= 75 ? '#fbbf24' : '#f87171',
                  }}
                >
                  {row.grossMarginPct.toFixed(2)}%
                </td>
                <td style={{ padding: '9px 10px', fontVariantNumeric: 'tabular-nums' }}>
                  {row.callsThisMonth}
                </td>
              </tr>
            ))}
            {(!data?.tenants || data.tenants.length === 0) && (
              <tr>
                <td colSpan={7} style={{ padding: 14, color: '#94a3b8' }}>
                  No tenant spend recorded yet for this month.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {/* Recent Metered & Own-Key Audit Log */}
      <section
        style={{
          borderRadius: 14,
          border: '1px solid rgba(148,163,184,0.22)',
          background: 'rgba(7,17,36,0.9)',
          padding: 18,
          overflowX: 'auto',
        }}
      >
        <h4 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700, color: '#f8fafc' }}>
          Recent Live Data Audit Ledger
        </h4>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#94a3b8', borderBottom: '1px solid rgba(148,163,184,0.2)' }}>
              <th style={{ padding: '8px 10px' }}>Time</th>
              <th style={{ padding: '8px 10px' }}>Tenant</th>
              <th style={{ padding: '8px 10px' }}>Capability</th>
              <th style={{ padding: '8px 10px' }}>Routing Tier</th>
              <th style={{ padding: '8px 10px' }}>Query</th>
              <th style={{ padding: '8px 10px' }}>Cost</th>
              <th style={{ padding: '8px 10px' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {(data?.recentCalls || []).slice(0, 20).map((c) => (
              <tr
                key={c.id}
                style={{ borderBottom: '1px solid rgba(148,163,184,0.1)', color: '#cbd5e1' }}
              >
                <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                  {new Date(c.createdAt).toLocaleString()}
                </td>
                <td style={{ padding: '8px 10px' }}>{c.organizationName}</td>
                <td style={{ padding: '8px 10px' }}>{c.capability}</td>
                <td style={{ padding: '8px 10px' }}>
                  <span
                    style={{
                      padding: '2px 7px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 700,
                      background:
                        c.routingTier === 'OWN_KEY_FREE'
                          ? 'rgba(16,185,129,0.18)'
                          : 'rgba(56,189,248,0.18)',
                      color: c.routingTier === 'OWN_KEY_FREE' ? '#34d399' : '#7dd3fc',
                    }}
                  >
                    {c.routingTier}
                  </span>
                </td>
                <td style={{ padding: '8px 10px', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {c.querySummary || '—'}
                </td>
                <td style={{ padding: '8px 10px', fontVariantNumeric: 'tabular-nums' }}>
                  ${c.costUsd.toFixed(5)}
                </td>
                <td style={{ padding: '8px 10px' }}>{c.status}</td>
              </tr>
            ))}
            {(!data?.recentCalls || data.recentCalls.length === 0) && (
              <tr>
                <td colSpan={7} style={{ padding: 14, color: '#94a3b8' }}>
                  Run any Live SEO Telemetry, Verified Lead Enrichment, or Viral Ad Spy lookup to populate the audit ledger.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
