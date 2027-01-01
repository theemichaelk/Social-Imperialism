'use client';

import React, { useEffect, useState } from 'react';
import { invoke } from '@/lib/api';

type Mode = 'seo' | 'viral';

interface GatewayStatus {
  configured: boolean;
  ownKeysFirst: boolean;
  routingPolicy: string;
  planTier: string;
  isAdmin?: boolean;
  unlimited?: boolean;
  usage: {
    callsThisMonth: number;
    creditsUsed?: number;
    savedCredits?: number;
    monthlyCredits?: number | null;
    remainingCredits?: number | null;
    spentUsd: number;
    monthlyBudgetUsd: number;
    maxPerCallUsd: number;
    remainingUsd: number;
  };
}

export function LiveDataGatewayWorkbench({ mode }: { mode: Mode }) {
  const [status, setStatus] = useState<GatewayStatus | null>(null);
  const [activeTab, setActiveTab] = useState<'seo' | 'enrich' | 'deep'>('seo');
  const [forceRefresh, setForceRefresh] = useState(false);

  // SEO Pulse state
  const [keyword, setKeyword] = useState('');
  const [domain, setDomain] = useState('');
  const [seoResult, setSeoResult] = useState<any>(null);

  // Deep Domain Authority Audit state (Enterprise / Admin)
  const [deepDomain, setDeepDomain] = useState('');
  const [deepResult, setDeepResult] = useState<any>(null);

  // Verified Lead Enrichment state
  const [leadName, setLeadName] = useState('');
  const [leadDomain, setLeadDomain] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [enrichResult, setEnrichResult] = useState<any>(null);

  // Viral & Ad Spy state
  const [viralQuery, setViralQuery] = useState('');
  const [viralPlatform, setViralPlatform] = useState<'all' | 'tiktok' | 'instagram' | 'youtube' | 'meta'>('all');
  const [viralResult, setViralResult] = useState<any>(null);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    invoke<GatewayStatus>('live-data-gateway-status')
      .then((res) => {
        if (res && typeof res === 'object') setStatus(res);
      })
      .catch(() => {});
  }, []);

  const refreshStatus = () => {
    invoke<GatewayStatus>('live-data-gateway-status')
      .then((res) => { if (res) setStatus(res); })
      .catch(() => {});
  };

  const runSeoPulse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyword.trim() && !domain.trim()) {
      setErr('Enter a target keyword or domain.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const res = await invoke<any>('live-data-seo-pulse', {
        keyword: keyword.trim(),
        domain: domain.trim(),
        limit: 10,
        ...(status?.isAdmin && forceRefresh ? { forceRefresh: true } : {}),
      });
      if (res?.success === false) setErr(res.error || 'Live SEO lookup failed.');
      else setSeoResult(res);
      refreshStatus();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runDeepAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deepDomain.trim()) {
      setErr('Enter a domain to run a Deep Authority & Traffic Audit.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const res = await invoke<any>('live-data-seo-pulse', {
        mode: 'deep_audit',
        domain: deepDomain.trim(),
        ...(status?.isAdmin && forceRefresh ? { forceRefresh: true } : {}),
      });
      if (res?.success === false) setErr(res.error || 'Deep SEO audit unavailable on your current plan.');
      else setDeepResult(res);
      refreshStatus();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runEnrich = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadDomain.trim() && !leadEmail.trim()) {
      setErr('Enter a company domain or email address to verify.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const res = await invoke<any>('live-data-enrich-lead', {
        fullName: leadName.trim() || undefined,
        domain: leadDomain.trim() || undefined,
        email: leadEmail.trim() || undefined,
        ...(status?.isAdmin && forceRefresh ? { forceRefresh: true } : {}),
      });
      if (res?.success === false) setErr(res.error || 'Verified enrichment failed.');
      else setEnrichResult(res);
      refreshStatus();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runViral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viralQuery.trim()) {
      setErr('Enter a topic, niche, or competitor brand.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const res = await invoke<any>('live-data-viral-ads', {
        query: viralQuery.trim(),
        platform: viralPlatform,
        limit: 8,
        ...(status?.isAdmin && forceRefresh ? { forceRefresh: true } : {}),
      });
      if (res?.success === false) setErr(res.error || 'Live viral & ad pull failed.');
      else setViralResult(res);
      refreshStatus();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="card"
      style={{
        marginTop: 16,
        marginBottom: 16,
        borderColor: 'rgba(56,189,248,0.3)',
        background: 'rgba(7,17,36,0.92)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: '#38bdf8',
            }}
          >
            Social Imperialism Live Intelligence · Smart Cache (0 cr) → Own Keys (0 cr) → Live Pool
          </span>
          <h3 style={{ margin: '4px 0 0', fontSize: 17 }}>
            {mode === 'seo'
              ? 'Live SERP Telemetry, Deep Authority Audit & Verified Lead Enrichment'
              : 'Live Viral Outlier & Competitor Ad Library Feed'}
          </h3>
        </div>
        {status && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12, alignItems: 'center' }}>
            <span className="badge status-ok">
              {status.configured ? 'Live Intelligence: Ready' : 'Local Fallback'}
            </span>
            {status.isAdmin || status.unlimited ? (
              <span
                className="badge"
                style={{
                  background: 'rgba(16,185,129,0.18)',
                  color: '#34d399',
                  borderColor: 'rgba(16,185,129,0.4)',
                }}
              >
                Admin: Unlimited Credits
              </span>
            ) : (
              <span className="badge" style={{ fontVariantNumeric: 'tabular-nums' }}>
                Allowance: {(status.usage.remainingCredits ?? 0).toLocaleString()} / {(status.usage.monthlyCredits ?? 300).toLocaleString()} cr left
              </span>
            )}
          </div>
        )}
      </div>

      {status?.isAdmin && (
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12,
            color: '#94a3b8',
            marginBottom: 10,
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={forceRefresh}
            onChange={(e) => setForceRefresh(e.target.checked)}
          />
          Force Fresh Live Scan (Admin-only cache bypass)
        </label>
      )}

      {mode === 'seo' && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${activeTab === 'seo' ? 'primary' : ''}`}
            style={{ minHeight: 44 }}
            onClick={() => { setActiveTab('seo'); setErr(''); }}
          >
            Live SERP &amp; Rank Telemetry
          </button>
          <button
            type="button"
            className={`btn ${activeTab === 'enrich' ? 'primary' : ''}`}
            style={{ minHeight: 44 }}
            onClick={() => { setActiveTab('enrich'); setErr(''); }}
          >
            Private Verified Lead Enrichment
          </button>
          <button
            type="button"
            className={`btn ${activeTab === 'deep' ? 'primary' : ''}`}
            style={{ minHeight: 44 }}
            onClick={() => { setActiveTab('deep'); setErr(''); }}
          >
            Deep Domain Authority Audit
          </button>
        </div>
      )}

      {err && (
        <div
          role="alert"
          style={{
            padding: '8px 12px',
            marginBottom: 12,
            borderRadius: 8,
            border: '1px solid rgba(245,158,11,0.45)',
            background: 'rgba(245,158,11,0.12)',
            color: '#fde68a',
            fontSize: 13,
          }}
        >
          {err}
        </div>
      )}

      {mode === 'seo' && activeTab === 'seo' && (
        <form onSubmit={runSeoPulse} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <input
              className="input"
              placeholder="Target keyword (e.g. ai social media automation)"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            <input
              className="input"
              placeholder="Track domain rank (optional, e.g. socialimperialism.com)"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
            />
          </div>
          <div>
            <button type="submit" className="btn primary" disabled={busy} style={{ minHeight: 44 }}>
              {busy ? 'Fetching Live SERP…' : 'Run Live SERP Telemetry'}
            </button>
          </div>

          {seoResult && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                <span className="badge status-ok">Route: {seoResult.routingTier}</span>
                <span className="badge">
                  {seoResult.routingTier === 'CACHE_HIT'
                    ? `0 cr (Smart Cache · saved ${seoResult.savedCredits || 10} cr)`
                    : `${seoResult.creditsUsed ?? 0} cr`}
                </span>
                {seoResult.domain && (
                  <span className="badge">
                    {seoResult.domain} Rank: {seoResult.domainRank ? `#${seoResult.domainRank}` : 'Outside Top 10'}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(seoResult.organicResults || []).map((r: any) => (
                  <div
                    key={`${r.position}-${r.url}`}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: '1px solid rgba(148,163,184,0.18)',
                      background: 'rgba(4,9,20,0.72)',
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>
                      #{r.position} · {r.title}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#38bdf8', marginTop: 2 }}>{r.url}</div>
                    {r.snippet && (
                      <p style={{ fontSize: 12, color: '#94a3b8', margin: '4px 0 0' }}>{r.snippet}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      )}

      {mode === 'seo' && activeTab === 'enrich' && (
        <form onSubmit={runEnrich} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            <input
              className="input"
              placeholder="Contact full name (optional)"
              value={leadName}
              onChange={(e) => setLeadName(e.target.value)}
            />
            <input
              className="input"
              placeholder="Company domain (e.g. acmeagency.com)"
              value={leadDomain}
              onChange={(e) => setLeadDomain(e.target.value)}
            />
            <input
              className="input"
              placeholder="Or verify existing email"
              value={leadEmail}
              onChange={(e) => setLeadEmail(e.target.value)}
            />
          </div>
          <div>
            <button type="submit" className="btn primary" disabled={busy} style={{ minHeight: 44 }}>
              {busy ? 'Enriching & Verifying…' : 'Find & Live-Verify Work Email'}
            </button>
          </div>

          {enrichResult?.contact && (
            <div
              style={{
                marginTop: 8,
                padding: 12,
                borderRadius: 10,
                border: '1px solid rgba(16,185,129,0.35)',
                background: 'rgba(16,185,129,0.08)',
              }}
            >
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                <span className="badge status-ok">
                  Status: {enrichResult.contact.emailStatus || 'checked'}
                </span>
                <span className="badge">
                  {enrichResult.routingTier === 'CACHE_HIT'
                    ? '0 cr (Org-Private Cache)'
                    : `${enrichResult.creditsUsed ?? 0} cr`}
                </span>
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc' }}>
                {enrichResult.contact.email || 'No verified email found for this target'}
              </div>
              {(enrichResult.contact.fullName || enrichResult.contact.role || enrichResult.contact.company) && (
                <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 4 }}>
                  {[enrichResult.contact.fullName, enrichResult.contact.role, enrichResult.contact.company]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
            </div>
          )}
        </form>
      )}

      {mode === 'seo' && activeTab === 'deep' && (
        <form onSubmit={runDeepAudit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10 }}>
            <input
              className="input"
              placeholder="Competitor or brand domain (e.g. hubspot.com) — Enterprise / Admin"
              value={deepDomain}
              onChange={(e) => setDeepDomain(e.target.value)}
            />
            <button type="submit" className="btn primary" disabled={busy} style={{ minHeight: 44 }}>
              {busy ? 'Running Deep Audit…' : 'Run Deep Authority Audit'}
            </button>
          </div>
          {deepResult?.audit && (
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                border: '1px solid rgba(56,189,248,0.28)',
                background: 'rgba(4,9,20,0.8)',
                fontSize: 12.5,
                color: '#cbd5e1',
              }}
            >
              <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <span className="badge status-ok">Route: {deepResult.routingTier}</span>
                <span className="badge">
                  {deepResult.routingTier === 'CACHE_HIT' ? '0 cr (14-Day Smart Cache)' : `${deepResult.creditsUsed ?? 150} cr`}
                </span>
              </div>
              <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 12, color: '#e2e8f0' }}>
                {JSON.stringify(deepResult.audit, null, 2).slice(0, 1400)}
              </pre>
            </div>
          )}
        </form>
      )}

      {mode === 'viral' && (
        <form onSubmit={runViral} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
            <input
              className="input"
              placeholder="Topic, hook niche, or competitor brand (e.g. SaaS video hooks)"
              value={viralQuery}
              onChange={(e) => setViralQuery(e.target.value)}
            />
            <select
              className="input"
              aria-label="Target platform"
              value={viralPlatform}
              onChange={(e) => setViralPlatform(e.target.value as any)}
            >
              <option value="all">All Platforms (TikTok / IG / YT / Ads)</option>
              <option value="tiktok">TikTok Outliers</option>
              <option value="instagram">Instagram Reels</option>
              <option value="youtube">YouTube &amp; Shorts</option>
              <option value="meta">Meta Ad Library Spy</option>
            </select>
          </div>
          <div>
            <button type="submit" className="btn primary" disabled={busy} style={{ minHeight: 44 }}>
              {busy ? 'Pulling Live Signals…' : 'Pull Live Viral & Ad Intelligence'}
            </button>
          </div>

          {viralResult && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                <span className="badge status-ok">Route: {viralResult.routingTier}</span>
                <span className="badge">{viralResult.count ?? 0} live signals</span>
                <span className="badge">
                  {viralResult.routingTier === 'CACHE_HIT'
                    ? `0 cr (Smart Cache · saved ${viralResult.savedCredits || 10} cr)`
                    : `${viralResult.creditsUsed ?? 0} cr`}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
                {(viralResult.items || []).map((item: any) => (
                  <div
                    key={item.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      border: '1px solid rgba(148,163,184,0.2)',
                      background: 'rgba(4,9,20,0.78)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <span className="badge" style={{ alignSelf: 'flex-start' }}>{item.platform}</span>
                    <strong style={{ fontSize: 13, color: '#f8fafc' }}>{item.title}</strong>
                    {item.snippet && (
                      <p style={{ margin: 0, fontSize: 12, color: '#94a3b8' }}>{item.snippet}</p>
                    )}
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: 12, color: '#38bdf8', marginTop: 'auto' }}
                      >
                        Inspect Source →
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
