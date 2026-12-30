'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { invoke } from '@/lib/api';

type LocalLead = {
  placeId: string;
  title: string;
  category?: string;
  address?: string;
  phone?: string;
  website?: string;
  emails?: string[];
  rating?: number | null;
  reviewCount?: number | null;
  openHours?: string;
  mapsUrl?: string;
  seoGapScore: number;
  seoGaps?: string[];
  opportunityTier?: string;
  sourceMode?: string;
};

type LocalAiAnalysis = {
  marketSummary?: string;
  topPainPoints?: string[];
  authoritySocialPost?: string;
  infographicBrief?: { title?: string; bullets?: string[] };
  coldOutreachLines?: Array<{ business: string; gap: string; firstLine: string }>;
  generatedAt?: string;
};

type LocalMapsJob = {
  id: string;
  query: string;
  location: string;
  coverage: string;
  status: 'queued' | 'running' | 'completed' | 'cancelled' | 'partial' | 'failed';
  partial?: boolean;
  phase?: string;
  progress?: number;
  resultCount?: number;
  extractEmails?: boolean;
  leads?: LocalLead[];
  summary?: {
    totalLeads: number;
    withWebsite: number;
    missingWebsite: number;
    withPhone: number;
    withEmail: number;
    highOpportunityCount: number;
    avgSeoGapScore: number;
  } | null;
  aiAnalysis?: LocalAiAnalysis;
  error?: string;
  createdAt?: string;
};

type ConfigResponse = {
  success?: boolean;
  plan?: string;
  limits?: {
    monthlyLeads: number;
    maxLimitPerJob: number;
    maxGridCells: number;
    allowGeoGrid: boolean;
    allowEmailEnrichment: boolean;
    allowReviewMining: boolean;
  };
  usage?: { month: string; leadsUsed: number; jobsRun: number };
  remainingLeads?: number;
  serpMapsConnected?: boolean;
  proxyPool?: { total: number; active: number };
};

export function LocalMapsIntelligencePanel() {
  const [config, setConfig] = useState<ConfigResponse | null>(null);
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState('');
  const [coverage, setCoverage] = useState<'quick' | 'standard' | 'grid'>('standard');
  const [limit, setLimit] = useState(20);
  const [radiusKm, setRadiusKm] = useState(5);
  const [cellKm, setCellKm] = useState(1);
  const [extractEmails, setExtractEmails] = useState(false);
  const [extractReviews, setExtractReviews] = useState(false);

  const [jobs, setJobs] = useState<LocalMapsJob[]>([]);
  const [activeJob, setActiveJob] = useState<LocalMapsJob | null>(null);
  const [filter, setFilter] = useState<'all' | 'high' | 'no-web' | 'has-email'>('all');
  const [sortBy, setSortBy] = useState<'gap' | 'name' | 'rating'>('gap');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  const [starting, setStarting] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [isError, setIsError] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadConfigAndJobs = useCallback(async () => {
    try {
      const [cfgRes, jobsRes] = await Promise.all([
        invoke<ConfigResponse>('get-local-maps-config'),
        invoke<{ success?: boolean; jobs?: LocalMapsJob[] }>('list-local-maps-jobs'),
      ]);
      if (cfgRes?.success) setConfig(cfgRes);
      if (Array.isArray(jobsRes?.jobs)) {
        setJobs(jobsRes.jobs);
      }
    } catch { /* non-fatal */ }
  }, []);

  useEffect(() => {
    loadConfigAndJobs();
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [loadConfigAndJobs]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const fetchJobDetail = useCallback(async (jobId: string) => {
    try {
      const res = await invoke<{ success?: boolean; job?: LocalMapsJob; error?: string }>('get-local-maps-job', { jobId });
      if (res?.job) {
        setActiveJob(res.job);
        if (['completed', 'cancelled', 'partial', 'failed'].includes(res.job.status)) {
          stopPolling();
          loadConfigAndJobs();
        }
      }
    } catch { /* ignore transient poll failure */ }
  }, [loadConfigAndJobs, stopPolling]);

  const startPolling = useCallback((jobId: string) => {
    stopPolling();
    pollRef.current = setInterval(() => {
      fetchJobDetail(jobId);
    }, 1800);
  }, [fetchJobDetail, stopPolling]);

  async function handleStartJob(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim() || !location.trim()) {
      setIsError(true);
      setStatusMsg('Enter both a business niche (e.g., "med spas") and a city or region (e.g., "Austin, TX").');
      return;
    }
    setStarting(true);
    setIsError(false);
    setStatusMsg('Launching Local Lead & Maps Intelligence sweep…');
    try {
      const res = await invoke<{ success?: boolean; job?: LocalMapsJob; error?: string }>('start-local-maps-job', {
        query: query.trim(),
        location: location.trim(),
        coverage,
        limit,
        radiusKm,
        cellKm,
        extractEmails,
        extractReviews,
      });
      if (!res?.success || !res.job) {
        throw new Error(res?.error || 'Could not start local maps discovery job');
      }
      setActiveJob(res.job);
      setStatusMsg(`Job started — discovering ${res.job.query} in ${res.job.location}…`);
      startPolling(res.job.id);
      loadConfigAndJobs();
    } catch (err) {
      setIsError(true);
      setStatusMsg((err as Error).message);
    } finally {
      setStarting(false);
    }
  }

  async function handleCancelJob() {
    if (!activeJob) return;
    try {
      const res = await invoke<{ success?: boolean; job?: LocalMapsJob }>('cancel-local-maps-job', { jobId: activeJob.id });
      if (res?.job) setActiveJob(res.job);
      stopPolling();
      setIsError(false);
      setStatusMsg('Job cancelled — all collected leads have been preserved for export.');
      loadConfigAndJobs();
    } catch (err) {
      setIsError(true);
      setStatusMsg((err as Error).message);
    }
  }

  async function handleExport(format: 'csv' | 'json') {
    if (!activeJob) return;
    try {
      const res = await invoke<{ success?: boolean; filename?: string; content?: string; rowCount?: number; partial?: boolean; error?: string }>('export-local-maps-job', {
        jobId: activeJob.id,
        format,
      });
      if (!res?.success || !res.content) throw new Error(res?.error || 'Export failed');
      const mime = format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';
      const blob = new Blob([res.content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || `imperial-local-leads.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      setIsError(false);
      setStatusMsg(`Exported ${res.rowCount ?? 0} ${res.partial ? 'partial ' : ''}leads as ${format.toUpperCase()}.`);
    } catch (err) {
      setIsError(true);
      setStatusMsg((err as Error).message);
    }
  }

  async function handleAnalyzeLeads() {
    if (!activeJob) return;
    setAnalyzing(true);
    setIsError(false);
    setStatusMsg('Synthesizing local SEO gaps, pain points, authority post & outreach lines with Imperial AI…');
    try {
      const res = await invoke<{ success?: boolean; analysis?: LocalAiAnalysis; error?: string }>('analyze-local-maps-leads', {
        jobId: activeJob.id,
      });
      if (!res?.success || !res.analysis) throw new Error(res?.error || 'Analysis failed');
      setActiveJob((prev) => (prev ? { ...prev, aiAnalysis: res.analysis } : prev));
      setStatusMsg('Local Market Intelligence synthesis complete — ready for 1-click activation!');
    } catch (err) {
      setIsError(true);
      setStatusMsg((err as Error).message);
    } finally {
      setAnalyzing(false);
    }
  }

  function sendPostToComposer(text: string) {
    try {
      sessionStorage.setItem('si_omni_handoff', JSON.stringify({ type: 'compose', draft: text, source: 'local-maps-intelligence' }));
    } catch { /* ignore */ }
    window.location.assign('/content-hub');
  }

  function sendBriefToInfographic(title: string, bullets: string[]) {
    try {
      sessionStorage.setItem('si_omni_handoff', JSON.stringify({
        type: 'infographic',
        topic: title,
        notes: bullets.join('\n'),
        source: 'local-maps-intelligence',
      }));
    } catch { /* ignore */ }
    window.location.assign('/design-studio');
  }

  async function saveOutreachToVault(lines: Array<{ business: string; gap: string; firstLine: string }>) {
    if (!lines.length || !activeJob) return;
    try {
      const formatted = lines.map((l) => `• ${l.business} [${l.gap}]\n  "${l.firstLine}"`).join('\n\n');
      await invoke('save-prompt-vault-item', {
        title: `Local Outreach: ${activeJob.query} (${activeJob.location})`,
        feature: 'seo-tools',
        prompt: formatted,
        tags: ['local-maps-intelligence', 'cold-outreach'],
      });
      setIsError(false);
      setStatusMsg('Saved personalized outreach first lines to your Prompt Vault!');
    } catch (err) {
      setIsError(true);
      setStatusMsg((err as Error).message);
    }
  }

  const toggleSort = (col: 'gap' | 'name' | 'rating') => {
    if (sortBy === col) setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    else {
      setSortBy(col);
      setSortDir(col === 'name' ? 'asc' : 'desc');
    }
  };

  const filteredLeads = useMemo(() => {
    const raw = activeJob?.leads || [];
    const filtered = raw.filter((l) => {
      if (filter === 'high') return (l.seoGapScore || 0) >= 55;
      if (filter === 'no-web') return !l.website;
      if (filter === 'has-email') return Array.isArray(l.emails) && l.emails.length > 0;
      return true;
    });
    return [...filtered].sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortBy === 'name') return a.title.localeCompare(b.title) * dir;
      if (sortBy === 'rating') return ((a.rating ?? -1) - (b.rating ?? -1)) * dir;
      return ((a.seoGapScore || 0) - (b.seoGapScore || 0)) * dir;
    });
  }, [activeJob?.leads, filter, sortBy, sortDir]);

  const limits = config?.limits;
  const isRunning = activeJob?.status === 'queued' || activeJob?.status === 'running';

  return (
    <section
      id="local-maps-intelligence"
      aria-label="Imperial Local Lead & Maps Intelligence"
      className="card"
      style={{ marginTop: '1.25rem', borderColor: 'rgba(16, 185, 129, 0.35)' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#34d399', marginBottom: 6 }}>
            IMPERIAL LOCAL LEAD &amp; MAPS INTELLIGENCE
          </span>
          <h3 style={{ margin: '4px 0' }}>Local Business Prospector, Safe Email Enrichment &amp; SEO Gap Auditor</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Discover real local businesses by niche and city or Geo-Grid, score Google Business &amp; website SEO gaps (0–100), enrich public emails safely, and synthesize ready-to-publish authority posts &amp; outreach lines.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="badge" style={{ color: '#7dd3fc', fontVariantNumeric: 'tabular-nums' }}>
            Plan: {(config?.plan || 'starter').toUpperCase()}
          </span>
          <span className="badge" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {config?.limits && config.limits.monthlyLeads >= 999999
              ? `Usage: ${config.usage?.leadsUsed ?? 0} leads (Unlimited)`
              : `Remaining: ${config?.remainingLeads ?? 100} / ${config?.limits?.monthlyLeads ?? 100} leads`}
          </span>
        </div>
      </div>

      {/* Search Form */}
      <form onSubmit={handleStartJob} style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', color: '#cbd5e1' }}>
            Business Type / Niche
            <input
              type="text"
              className="input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. med spas, dentists, coffee shops"
              required
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', color: '#cbd5e1' }}>
            Target City, Region or Postal Area
            <input
              type="text"
              className="input"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Austin, TX"
              required
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', color: '#cbd5e1' }}>
            Coverage Mode
            <select
              className="input"
              value={coverage}
              onChange={(e) => setCoverage(e.target.value as 'quick' | 'standard' | 'grid')}
            >
              <option value="quick">Quick Sample (Fast)</option>
              <option value="standard">Standard City Search</option>
              <option value="grid" disabled={limits ? !limits.allowGeoGrid : false}>
                City Geo-Grid Sweep {limits && !limits.allowGeoGrid ? '(Growth+)' : ''}
              </option>
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', color: '#cbd5e1' }}>
            Max Leads ({limits?.maxLimitPerJob ?? 25} max)
            <input
              type="number"
              className="input"
              min={5}
              max={limits?.maxLimitPerJob ?? 25}
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value) || 20)}
            />
          </label>
        </div>

        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: '#cbd5e1' }}>
            Radius (km)
            <input
              type="number"
              className="input"
              style={{ width: 76, padding: '6px 8px' }}
              min={1}
              max={25}
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value) || 5)}
            />
          </label>
          {coverage === 'grid' && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: '#cbd5e1' }}>
              Grid Cell
              <select
                className="input"
                style={{ width: 120, padding: '6px 8px' }}
                value={cellKm}
                onChange={(e) => setCellKm(Number(e.target.value))}
              >
                <option value={0.5}>0.5 km (Dense)</option>
                <option value={1}>1.0 km (City)</option>
                <option value={2}>2.0 km (Suburban)</option>
              </select>
            </label>
          )}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', color: limits && !limits.allowEmailEnrichment ? '#64748b' : '#e2e8f0' }}>
            <input
              type="checkbox"
              checked={extractEmails}
              disabled={limits ? !limits.allowEmailEnrichment : false}
              onChange={(e) => setExtractEmails(e.target.checked)}
            />
            Safe Website Email Enrichment (SSRF-protected) {limits && !limits.allowEmailEnrichment ? '· Growth+' : ''}
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', color: limits && !limits.allowReviewMining ? '#64748b' : '#e2e8f0' }}>
            <input
              type="checkbox"
              checked={extractReviews}
              disabled={limits ? !limits.allowReviewMining : false}
              onChange={(e) => setExtractReviews(e.target.checked)}
            />
            Mine Customer Reviews {limits && !limits.allowReviewMining ? '· Growth+' : ''}
          </label>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="submit" className="btn primary" disabled={starting || isRunning}>
            {starting ? 'Starting…' : isRunning ? 'Discovering Leads…' : 'Start Local Lead Sweep'}
          </button>
          {isRunning && (
            <button type="button" className="btn" onClick={handleCancelJob}>
              Cancel &amp; Keep Partial Leads
            </button>
          )}
          {activeJob && (activeJob.leads?.length ?? 0) > 0 && (
            <>
              <button type="button" className="btn" onClick={() => handleExport('csv')}>
                Export CSV{activeJob.partial ? ' (Partial)' : ''}
              </button>
              <button type="button" className="btn" onClick={() => handleExport('json')}>
                Export JSON
              </button>
              <button type="button" className="btn primary" onClick={handleAnalyzeLeads} disabled={analyzing}>
                {analyzing ? 'Synthesizing with Imperial AI…' : 'AI Pain-Point & Outreach Synthesis'}
              </button>
            </>
          )}
          {limits && !limits.allowGeoGrid && (
            <Link href="/subscribe" className="btn" style={{ marginLeft: 'auto', fontSize: '0.8rem' }}>
              Upgrade for Geo-Grid &amp; Email Enrichment →
            </Link>
          )}
        </div>
      </form>

      {statusMsg && (
        <div
          role={isError ? 'alert' : 'status'}
          aria-live="polite"
          className="post-card"
          style={{
            marginTop: 12,
            borderColor: isError ? '#f59e0b' : 'rgba(16, 185, 129, 0.45)',
            color: isError ? '#fde68a' : '#a7f3d0',
            fontSize: '0.85rem',
          }}
        >
          {statusMsg}
        </div>
      )}

      {/* Active Job Progress & KPIs */}
      {activeJob && (
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="post-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <strong>{activeJob.query}</strong> in <strong>{activeJob.location}</strong>
                <span className="badge" style={{ marginLeft: 8 }}>{activeJob.status.toUpperCase()}</span>
                {activeJob.partial && <span className="badge" style={{ marginLeft: 6, color: '#fbbf24' }}>PARTIAL</span>}
              </div>
              <span style={{ fontSize: '0.8rem', color: '#94a3b8', fontVariantNumeric: 'tabular-nums' }}>
                {activeJob.phase || 'Ready'} ({activeJob.progress ?? 0}%)
              </span>
            </div>
            <div style={{ height: 6, borderRadius: 999, background: 'rgba(148,163,184,0.18)', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, Math.max(4, activeJob.progress ?? 0))}%`,
                  background: activeJob.status === 'failed' ? '#f87171' : 'linear-gradient(90deg, #0ea5e9, #10b981)',
                  transition: 'width 240ms ease',
                }}
              />
            </div>

            {activeJob.summary && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, marginTop: 4 }}>
                <div className="post-card" style={{ margin: 0, padding: '8px 10px' }}>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Total Leads</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{activeJob.summary.totalLeads}</div>
                </div>
                <div className="post-card" style={{ margin: 0, padding: '8px 10px' }}>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>High Opportunity</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#34d399', fontVariantNumeric: 'tabular-nums' }}>{activeJob.summary.highOpportunityCount}</div>
                </div>
                <div className="post-card" style={{ margin: 0, padding: '8px 10px' }}>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Missing Website</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#fbbf24', fontVariantNumeric: 'tabular-nums' }}>{activeJob.summary.missingWebsite}</div>
                </div>
                <div className="post-card" style={{ margin: 0, padding: '8px 10px' }}>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Public Emails</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#38bdf8', fontVariantNumeric: 'tabular-nums' }}>{activeJob.summary.withEmail}</div>
                </div>
                <div className="post-card" style={{ margin: 0, padding: '8px 10px' }}>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Avg SEO Gap</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{activeJob.summary.avgSeoGapScore}/100</div>
                </div>
              </div>
            )}
          </div>

          {/* Gemini AI Synthesis Card */}
          {activeJob.aiAnalysis && (
            <div className="post-card" style={{ borderColor: 'rgba(56, 189, 248, 0.45)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span className="badge" style={{ color: '#38bdf8' }}>IMPERIAL AI LOCAL MARKET SYNTHESIS</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {activeJob.aiAnalysis.authoritySocialPost && (
                    <button type="button" className="btn primary" style={{ fontSize: '0.78rem' }} onClick={() => sendPostToComposer(activeJob.aiAnalysis!.authoritySocialPost!)}>
                      Send Authority Post to Composer →
                    </button>
                  )}
                  {activeJob.aiAnalysis.infographicBrief?.title && (
                    <button
                      type="button"
                      className="btn"
                      style={{ fontSize: '0.78rem' }}
                      onClick={() => sendBriefToInfographic(
                        activeJob.aiAnalysis!.infographicBrief!.title!,
                        activeJob.aiAnalysis!.infographicBrief!.bullets || [],
                      )}
                    >
                      Open in Infographic Maker →
                    </button>
                  )}
                  {!!activeJob.aiAnalysis.coldOutreachLines?.length && (
                    <button
                      type="button"
                      className="btn"
                      style={{ fontSize: '0.78rem' }}
                      onClick={() => saveOutreachToVault(activeJob.aiAnalysis!.coldOutreachLines!)}
                    >
                      Save Outreach Lines to Prompt Vault
                    </button>
                  )}
                </div>
              </div>
              {activeJob.aiAnalysis.marketSummary && (
                <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.55 }}>{activeJob.aiAnalysis.marketSummary}</p>
              )}
              {!!activeJob.aiAnalysis.topPainPoints?.length && (
                <div>
                  <strong style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Top Local Market Gaps &amp; Pain Points</strong>
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: '0.84rem', lineHeight: 1.5 }}>
                    {activeJob.aiAnalysis.topPainPoints.map((pt, i) => <li key={i}>{pt}</li>)}
                  </ul>
                </div>
              )}
              {!!activeJob.aiAnalysis.coldOutreachLines?.length && (
                <div>
                  <strong style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Personalized First-Line Outreach Angles</strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                    {activeJob.aiAnalysis.coldOutreachLines.slice(0, 5).map((line, i) => (
                      <div key={i} style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(15,23,42,0.72)', border: '1px solid rgba(148,163,184,0.18)', fontSize: '0.82rem' }}>
                        <strong>{line.business}</strong> <span className="badge" style={{ marginLeft: 6 }}>{line.gap}</span>
                        <div style={{ marginTop: 4, color: '#cbd5e1' }}>&ldquo;{line.firstLine}&rdquo;</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Filter Bar + Sortable Leads Table */}
          {(activeJob.leads?.length ?? 0) > 0 && (
            <div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                {([
                  ['all', `All (${activeJob.leads?.length ?? 0})`],
                  ['high', 'High Opportunity (55+)'],
                  ['no-web', 'Missing Website'],
                  ['has-email', 'With Public Email'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`btn ${filter === key ? 'primary' : ''}`}
                    style={{ fontSize: '0.78rem', padding: '5px 10px' }}
                    onClick={() => setFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(148,163,184,0.22)', textAlign: 'left', color: '#94a3b8' }}>
                      <th aria-sort={sortBy === 'name' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} style={{ padding: '8px 6px' }}>
                        <button type="button" className="btn" style={{ padding: '3px 7px', fontSize: '0.75rem' }} onClick={() => toggleSort('name')}>
                          Business
                        </button>
                      </th>
                      <th style={{ padding: '8px 6px' }}>Contact &amp; Links</th>
                      <th aria-sort={sortBy === 'rating' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} style={{ padding: '8px 6px' }}>
                        <button type="button" className="btn" style={{ padding: '3px 7px', fontSize: '0.75rem' }} onClick={() => toggleSort('rating')}>
                          Rating
                        </button>
                      </th>
                      <th aria-sort={sortBy === 'gap' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} style={{ padding: '8px 6px' }}>
                        <button type="button" className="btn" style={{ padding: '3px 7px', fontSize: '0.75rem' }} onClick={() => toggleSort('gap')}>
                          SEO Gap
                        </button>
                      </th>
                      <th style={{ padding: '8px 6px' }}>Actionable Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLeads.slice(0, 25).map((lead) => (
                      <tr key={lead.placeId} style={{ borderBottom: '1px solid rgba(148,163,184,0.12)' }}>
                        <td style={{ padding: '9px 6px', verticalAlign: 'top' }}>
                          <div style={{ fontWeight: 600, color: '#f8fafc' }}>{lead.title}</div>
                          <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                            {lead.category}{lead.address ? ` · ${lead.address}` : ''}
                          </div>
                        </td>
                        <td style={{ padding: '9px 6px', verticalAlign: 'top' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                            {lead.phone && <span>{lead.phone}</span>}
                            {lead.website ? (
                              <a href={/^https?:\/\//i.test(lead.website) ? lead.website : `https://${lead.website}`} target="_blank" rel="noreferrer" style={{ color: '#38bdf8' }}>
                                Website →
                              </a>
                            ) : (
                              <span style={{ color: '#fbbf24' }}>No website</span>
                            )}
                            {!!lead.emails?.length && (
                              <span style={{ color: '#34d399', wordBreak: 'break-all' }}>{lead.emails.join(', ')}</span>
                            )}
                            {lead.mapsUrl && (
                              <a href={lead.mapsUrl} target="_blank" rel="noreferrer" style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                                Open on Maps
                              </a>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '9px 6px', verticalAlign: 'top', fontVariantNumeric: 'tabular-nums' }}>
                          {typeof lead.rating === 'number' ? `${lead.rating.toFixed(1)} (${lead.reviewCount ?? 0})` : 'Unlisted'}
                        </td>
                        <td style={{ padding: '9px 6px', verticalAlign: 'top', fontVariantNumeric: 'tabular-nums' }}>
                          <span
                            className="badge"
                            style={{
                              color: lead.seoGapScore >= 55 ? '#34d399' : lead.seoGapScore >= 30 ? '#fbbf24' : '#94a3b8',
                              fontWeight: 700,
                            }}
                          >
                            {lead.seoGapScore}/100
                          </span>
                        </td>
                        <td style={{ padding: '9px 6px', verticalAlign: 'top' }}>
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {(lead.seoGaps || []).slice(0, 3).map((g, idx) => (
                              <span key={idx} className="badge" style={{ fontSize: '0.7rem' }}>{g}</span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredLeads.length > 25 && (
                  <p className="settings-panel-desc" style={{ marginTop: 8 }}>
                    Showing top 25 of {filteredLeads.length} filtered leads. Use Export CSV or JSON for the complete dataset.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Recent Workspace Sweeps */}
      {jobs.length > 0 && (
        <div style={{ marginTop: 14, borderTop: '1px solid rgba(148,163,184,0.16)', paddingTop: 10 }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
            Recent Local Lead Sweeps
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {jobs.slice(0, 6).map((j) => (
              <button
                key={j.id}
                type="button"
                className={`btn ${activeJob?.id === j.id ? 'primary' : ''}`}
                style={{ fontSize: '0.76rem', padding: '5px 10px' }}
                onClick={() => fetchJobDetail(j.id)}
              >
                {j.query} · {j.location} ({j.resultCount ?? 0})
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
