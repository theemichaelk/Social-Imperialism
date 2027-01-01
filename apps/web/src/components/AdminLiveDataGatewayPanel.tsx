'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { RefreshCw, Zap } from '@/components/ui/app-dashboard-shell-utils/icons';

type PlanTierKey = 'starter' | 'growth' | 'enterprise';

interface PlanCap {
  allowMetered: boolean;
  monthlyCredits: number;
  maxPerCallCredits: number;
  maxPerCallUsd: number;
  monthlyBudgetUsd: number;
}

interface TenantSpendRow {
  organizationId: string;
  organizationName: string;
  plan: string;
  monthlyRevenueUsd: number;
  spendUsd: number;
  creditsUsed: number;
  savedCredits: number;
  bonusCredits: number;
  monthlyCapCredits: number;
  baseCapCredits: number;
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
  creditsUsed: number;
  savedCredits: number;
  source: string;
  isAdminBypass: boolean;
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
    globalReserveCredits: number;
    monthlyRenewalCredits: number;
    backgroundCapRatio: number;
    routingPolicy: string;
    planCaps: Record<PlanTierKey, PlanCap>;
  };
  balance: {
    configured: boolean;
    connected?: boolean;
    creditBalance: number | null;
    balanceUsd: number | null;
    monthlyRenewalCredits?: number;
    planName?: string;
    accountLabel?: string;
    status: string;
    checkedAt: string;
  };
  renewalRunway?: {
    currentBalance: number | null;
    monthlyRenewalCredits: number;
    currentMonthBurn: number;
    adminMonthBurn: number;
    clientMonthBurn: number;
    netMonthlyDelta: number;
    sustainable: boolean;
    projectedRunwayMonths: number | null;
    globalReserveCredits: number;
    reserveActive: boolean;
  };
  cacheStats?: {
    l1Hits: number;
    l2Hits: number;
    coalescedHits: number;
    misses: number;
    hitRatePct: number;
    savedCredits: number;
    monthSavedCredits: number;
  };
  totals: {
    totalSpendUsd: number;
    totalCreditsBurn: number;
    totalCreditsSaved: number;
    totalCallsThisMonth: number;
    cacheHitCalls: number;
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
  const [busyOrgId, setBusyOrgId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const [tokenInput, setTokenInput] = useState('');
  const [ownKeysFirst, setOwnKeysFirst] = useState(true);
  const [globalReserveCredits, setGlobalReserveCredits] = useState(15000);
  const [monthlyRenewalCredits, setMonthlyRenewalCredits] = useState(50000);
  const [planCaps, setPlanCaps] = useState<Record<PlanTierKey, PlanCap>>({
    starter: { allowMetered: true, monthlyCredits: 300, maxPerCallCredits: 20, maxPerCallUsd: 0.05, monthlyBudgetUsd: 2 },
    growth: { allowMetered: true, monthlyCredits: 1500, maxPerCallCredits: 30, maxPerCallUsd: 0.15, monthlyBudgetUsd: 15 },
    enterprise: { allowMetered: true, monthlyCredits: 6000, maxPerCallCredits: 150, maxPerCallUsd: 0.5, monthlyBudgetUsd: 100 },
  });

  const hydrateFromResponse = (res: GatewayLedgerPayload) => {
    setData(res);
    if (res?.config) {
      setOwnKeysFirst(res.config.ownKeysFirst !== false);
      if (res.config.planCaps) setPlanCaps(res.config.planCaps);
      if (typeof res.config.globalReserveCredits === 'number') {
        setGlobalReserveCredits(res.config.globalReserveCredits);
      }
      if (typeof res.config.monthlyRenewalCredits === 'number') {
        setMonthlyRenewalCredits(res.config.monthlyRenewalCredits);
      }
    }
  };

  const load = useCallback(async (force = false) => {
    setLoading(true);
    setErrMsg('');
    try {
      const res = (await apiFetch(
        `/api/admin/live-data-gateway${force ? '?forceRefresh=1' : ''}`,
      )) as unknown as GatewayLedgerPayload;
      hydrateFromResponse(res);
    } catch (e) {
      setErrMsg((e as Error).message || 'Could not load Live Intelligence credit ledger.');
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
          globalReserveCredits,
          monthlyRenewalCredits,
          planCaps,
        }),
      })) as unknown as GatewayLedgerPayload;
      hydrateFromResponse(res);
      setTokenInput('');
      setMsg('Live Intelligence credit caps, safety reserve, renewal settings, and policy saved.');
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
        balance?: { creditBalance?: number | null; status?: string; accountLabel?: string };
      };
      if (res?.success) {
        const bal =
          typeof res.balance?.creditBalance === 'number'
            ? `${res.balance.creditBalance.toLocaleString()} credits`
            : 'Ready';
        setMsg(
          `Live Intelligence connected (${res.ms ?? 0}ms · 0 cr check) · Account: ${res.balance?.accountLabel || 'Platform'} · Pool Balance: ${bal}`,
        );
        await load(true);
      } else {
        setErrMsg('Live Intelligence API key is not configured yet.');
      }
    } catch (e) {
      setErrMsg((e as Error).message || 'Connectivity check failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleClientBonus = async (organizationId: string, bonusCredits = 100) => {
    setBusyOrgId(organizationId);
    setMsg('');
    setErrMsg('');
    try {
      const res = (await apiFetch('/api/admin/live-data-gateway/client-bonus', {
        method: 'POST',
        body: JSON.stringify({ organizationId, bonusCredits }),
      })) as unknown as GatewayLedgerPayload;
      hydrateFromResponse(res);
      setMsg(`Granted +${bonusCredits} bonus scraping credits.`);
    } catch (e) {
      setErrMsg((e as Error).message || 'Could not grant bonus credits.');
    } finally {
      setBusyOrgId(null);
    }
  };

  const handleClientReset = async (organizationId: string) => {
    setBusyOrgId(organizationId);
    setMsg('');
    setErrMsg('');
    try {
      const res = (await apiFetch('/api/admin/live-data-gateway/client-reset', {
        method: 'POST',
        body: JSON.stringify({ organizationId }),
      })) as unknown as GatewayLedgerPayload;
      hydrateFromResponse(res);
      setMsg('Client monthly scraping counter reset to 0.');
    } catch (e) {
      setErrMsg((e as Error).message || 'Could not reset monthly usage.');
    } finally {
      setBusyOrgId(null);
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

  const creditBal = data?.balance?.creditBalance;
  const runway = data?.renewalRunway;
  const cacheStats = data?.cacheStats;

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
              Social Imperialism Live Intelligence · Smart Cache &amp; Credit Pool Control
            </span>
            <h3 style={{ margin: '4px 0 0', fontSize: 17, fontWeight: 700, color: '#f8fafc' }}>
              Platform Credit Pool, +50k/mo Renewal Runway &amp; Client Allowance Guard
            </h3>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span
              style={{
                padding: '6px 12px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                background: 'rgba(16,185,129,0.16)',
                border: '1px solid rgba(16,185,129,0.4)',
                color: '#34d399',
              }}
            >
              Platform Admin: Unlimited
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => load(true)}
              disabled={loading}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40 }}
            >
              <RefreshCw size={13} aria-hidden="true" />
              {loading ? 'Refreshing…' : 'Refresh Pool'}
            </button>
            <button
              type="button"
              className="btn btn-sm primary"
              onClick={handleTest}
              disabled={testing}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40 }}
            >
              <Zap size={13} aria-hidden="true" />
              {testing ? 'Testing Pool…' : 'Test Live Pool (0 cr)'}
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
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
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
            <div style={{ fontSize: 11.5, color: '#94a3b8' }}>Live Credit Pool Balance</div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 800,
                color: data?.config?.configured ? '#34d399' : '#fbbf24',
                marginTop: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {typeof creditBal === 'number'
                ? `${creditBal.toLocaleString()} cr`
                : data?.config?.configured
                  ? 'Connected'
                  : 'Unconfigured'}
            </div>
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
              Reserve Floor: {(runway?.globalReserveCredits ?? globalReserveCredits).toLocaleString()} cr · Key: {data?.config?.tokenMasked || 'Checking…'}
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
              Renewal Runway ({data?.monthKey || 'Current Month'})
            </div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 800,
                color: runway?.sustainable !== false ? '#34d399' : '#fbbf24',
                marginTop: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {(runway?.currentMonthBurn ?? 0).toLocaleString()} / +{(runway?.monthlyRenewalCredits ?? monthlyRenewalCredits).toLocaleString()} cr
            </div>
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
              {runway?.sustainable !== false
                ? `Sustainable (+${(runway?.netMonthlyDelta ?? monthlyRenewalCredits).toLocaleString()} cr net/mo)`
                : `Drawing bank · ~${runway?.projectedRunwayMonths ?? '—'} mo runway`}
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
            <div style={{ fontSize: 11.5, color: '#94a3b8' }}>Smart Cache Savings</div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 800,
                color: '#38bdf8',
                marginTop: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {(cacheStats?.monthSavedCredits ?? data?.totals?.totalCreditsSaved ?? 0).toLocaleString()} cr saved
            </div>
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
              Hit Rate: {(cacheStats?.hitRatePct ?? 0).toFixed(1)}% · Free/Cached: {(data?.totals?.cacheHitCalls ?? 0) + (data?.totals?.ownKeyFreeCalls ?? 0)} calls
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
            <div style={{ fontSize: 11.5, color: '#94a3b8' }}>Admin vs Client Burn</div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 800,
                color: '#f8fafc',
                marginTop: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {(runway?.adminMonthBurn ?? 0).toLocaleString()} / {(runway?.clientMonthBurn ?? 0).toLocaleString()} cr
            </div>
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
              {data?.totals?.totalCallsThisMonth ?? 0} total lookups · 40% automation cap active
            </div>
          </div>
        </div>
      </section>

      {/* Credit Allowances, Reserve & Renewal Policy Form */}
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
              Client Monthly Scraping Allowances, Reserve Floor &amp; Renewal Policy
            </h4>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: '#94a3b8' }}>
              Separate from AI video/post credits (no double-charging). Platform Admin always bypasses all caps.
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
            Smart Cache &amp; Own Keys First (0 cr priority)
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
                  Live Pool ON
                </label>
              </div>
              <label style={{ fontSize: 11.5, color: '#94a3b8' }}>
                Monthly Scraping Allowance (Credits)
                <input
                  type="number"
                  step="50"
                  min="0"
                  max="500000"
                  style={{ ...inputStyle, marginTop: 4 }}
                  value={planCaps[tier].monthlyCredits}
                  onChange={(e) => updateTier(tier, 'monthlyCredits', Number(e.target.value))}
                />
              </label>
              <label style={{ fontSize: 11.5, color: '#94a3b8' }}>
                Max Credits / Scan (Blocks Heavy Scans)
                <input
                  type="number"
                  step="10"
                  min="0"
                  max="10000"
                  style={{ ...inputStyle, marginTop: 4 }}
                  value={planCaps[tier].maxPerCallCredits}
                  onChange={(e) => updateTier(tier, 'maxPerCallCredits', Number(e.target.value))}
                />
              </label>
            </div>
          ))}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 12,
          }}
        >
          <label style={{ fontSize: 12, color: '#94a3b8' }}>
            Global Safety Reserve Floor (Credits — pauses client paid calls below this)
            <input
              type="number"
              step="1000"
              min="0"
              max="500000"
              value={globalReserveCredits}
              onChange={(e) => setGlobalReserveCredits(Number(e.target.value))}
              style={{ ...inputStyle, marginTop: 4 }}
            />
          </label>
          <label style={{ fontSize: 12, color: '#94a3b8' }}>
            Monthly Pool Renewal Amount (Credits / Month)
            <input
              type="number"
              step="1000"
              min="0"
              max="1000000"
              value={monthlyRenewalCredits}
              onChange={(e) => setMonthlyRenewalCredits(Number(e.target.value))}
              style={{ ...inputStyle, marginTop: 4 }}
            />
          </label>
          <label style={{ fontSize: 12, color: '#94a3b8' }}>
            Rotate Live Intelligence API Key (leave blank to keep current)
            <input
              type="password"
              placeholder="Paste updated API key…"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              style={{ ...inputStyle, marginTop: 4 }}
              autoComplete="off"
            />
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="submit"
            className="btn primary"
            disabled={saving}
            style={{ minHeight: 42, padding: '0 22px' }}
          >
            {saving ? 'Saving Policy…' : 'Save Credit Allowances & Reserve'}
          </button>
        </div>
      </form>

      {/* Per-Tenant Scraping Allowance & Quick Admin Actions */}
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
          Client Scraping Allowances &amp; Manual Overrides ({data?.monthKey || 'Current Month'})
        </h4>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#94a3b8', borderBottom: '1px solid rgba(148,163,184,0.2)' }}>
              <th style={{ padding: '8px 10px' }}>Workspace</th>
              <th style={{ padding: '8px 10px' }}>Plan</th>
              <th style={{ padding: '8px 10px' }}>Credits Used</th>
              <th style={{ padding: '8px 10px' }}>Cache Saved</th>
              <th style={{ padding: '8px 10px' }}>Allowance Used</th>
              <th style={{ padding: '8px 10px' }}>Calls</th>
              <th style={{ padding: '8px 10px' }}>Admin Controls</th>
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
                <td style={{ padding: '9px 10px', fontVariantNumeric: 'tabular-nums', color: '#7dd3fc' }}>
                  {(row.creditsUsed ?? 0).toLocaleString()} cr
                </td>
                <td style={{ padding: '9px 10px', fontVariantNumeric: 'tabular-nums', color: '#34d399' }}>
                  +{(row.savedCredits ?? 0).toLocaleString()} cr
                </td>
                <td style={{ padding: '9px 10px', fontVariantNumeric: 'tabular-nums' }}>
                  {row.capUtilizationPct}% ({(row.monthlyCapCredits ?? 0).toLocaleString()} cr
                  {row.bonusCredits > 0 ? ` incl. +${row.bonusCredits} bonus` : ''})
                </td>
                <td style={{ padding: '9px 10px', fontVariantNumeric: 'tabular-nums' }}>
                  {row.callsThisMonth}
                </td>
                <td style={{ padding: '9px 10px', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyOrgId === row.organizationId}
                    onClick={() => handleClientBonus(row.organizationId, 100)}
                    style={{ minHeight: 32, padding: '0 10px', fontSize: 11.5 }}
                  >
                    +100 Bonus
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyOrgId === row.organizationId}
                    onClick={() => handleClientReset(row.organizationId)}
                    style={{ minHeight: 32, padding: '0 10px', fontSize: 11.5 }}
                  >
                    Reset Month
                  </button>
                </td>
              </tr>
            ))}
            {(!data?.tenants || data.tenants.length === 0) && (
              <tr>
                <td colSpan={7} style={{ padding: 14, color: '#94a3b8' }}>
                  No tenant scraping usage recorded yet for this month.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {/* Recent Live Intelligence Audit Log */}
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
          Recent Live Intelligence Audit Ledger
        </h4>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#94a3b8', borderBottom: '1px solid rgba(148,163,184,0.2)' }}>
              <th style={{ padding: '8px 10px' }}>Time</th>
              <th style={{ padding: '8px 10px' }}>Workspace</th>
              <th style={{ padding: '8px 10px' }}>Module</th>
              <th style={{ padding: '8px 10px' }}>Route</th>
              <th style={{ padding: '8px 10px' }}>Query</th>
              <th style={{ padding: '8px 10px' }}>Credits</th>
              <th style={{ padding: '8px 10px' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {(data?.recentCalls || []).slice(0, 25).map((c) => (
              <tr
                key={c.id}
                style={{ borderBottom: '1px solid rgba(148,163,184,0.1)', color: '#cbd5e1' }}
              >
                <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                  {new Date(c.createdAt).toLocaleString()}
                </td>
                <td style={{ padding: '8px 10px' }}>
                  {c.organizationName}
                  {c.isAdminBypass ? ' ★' : ''}
                </td>
                <td style={{ padding: '8px 10px' }}>{c.capability}</td>
                <td style={{ padding: '8px 10px' }}>
                  <span
                    style={{
                      padding: '2px 7px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 700,
                      background:
                        c.routingTier === 'CACHE_HIT' || c.routingTier === 'OWN_KEY_FREE'
                          ? 'rgba(16,185,129,0.18)'
                          : 'rgba(56,189,248,0.18)',
                      color:
                        c.routingTier === 'CACHE_HIT' || c.routingTier === 'OWN_KEY_FREE'
                          ? '#34d399'
                          : '#7dd3fc',
                    }}
                  >
                    {c.routingTier}
                  </span>
                </td>
                <td style={{ padding: '8px 10px', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {c.querySummary || '—'}
                </td>
                <td style={{ padding: '8px 10px', fontVariantNumeric: 'tabular-nums' }}>
                  {c.routingTier === 'CACHE_HIT'
                    ? `0 cr (saved ${c.savedCredits || 0})`
                    : `${c.creditsUsed ?? 0} cr`}
                </td>
                <td style={{ padding: '8px 10px' }}>{c.status}</td>
              </tr>
            ))}
            {(!data?.recentCalls || data.recentCalls.length === 0) && (
              <tr>
                <td colSpan={7} style={{ padding: 14, color: '#94a3b8' }}>
                  Run any Live SEO, Quora, Reddit, Local Maps, or Viral Video lookup to populate the ledger.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
