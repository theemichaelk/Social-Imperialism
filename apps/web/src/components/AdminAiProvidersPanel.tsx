'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch, invoke } from '@/lib/api';
import AdminVideoGenresPanel from './AdminVideoGenresPanel';
import BrandLayoutStudioPanel from '@/components/studio/BrandLayoutStudioPanel';
import { Zap } from '@/components/ui/app-dashboard-shell-utils/icons';

interface ProviderInfo {
  configured: boolean;
  installed?: boolean;
  enabled?: boolean;
  version?: string | null;
  model?: string;
  effort?: string;
  masked: string;
  capabilities: string[];
}

interface AntigravityCliStatus {
  enabled: boolean;
  installed: boolean;
  version: string | null;
  model: string;
  effort: string;
  timeoutMs: number;
  maxConcurrency: number;
  circuitOpen: boolean;
  lastError?: string | null;
  availableModels?: Array<{ id: string; label: string }>;
}

interface ProviderStatusPayload {
  sharedWithClients: boolean;
  antigravityCli?: AntigravityCliStatus;
  videoMedia?: { maxClipsPerVideo: number; monthlyBudgetUsd: number; resolution: string; month?: { spentUsd: number; clips: number } } | null;
  providers: {
    antigravityCli?: ProviderInfo;
    gemini: ProviderInfo;
    openrouter: ProviderInfo;
    fal: ProviderInfo;
    xai?: ProviderInfo;
  };
}

export function AdminAiProvidersPanel() {
  const [status, setStatus] = useState<ProviderStatusPayload | null>(null);
  const [geminiKey, setGeminiKey] = useState('');
  const [openrouterKey, setOpenrouterKey] = useState('');
  const [falKey, setFalKey] = useState('');
  const [xaiKey, setXaiKey] = useState('');
  const [maxClips, setMaxClips] = useState(6);
  const [monthlyBudget, setMonthlyBudget] = useState(50);
  const [sharedWithClients, setSharedWithClients] = useState(true);
  const [agyEnabled, setAgyEnabled] = useState(true);
  const [agyModel, setAgyModel] = useState('auto');
  const [agyEffort, setAgyEffort] = useState('low');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; model?: string; ms?: number; error?: string }> | null>(null);
  const [msg, setMsg] = useState('');
  const [mapsConcurrency, setMapsConcurrency] = useState(2);
  const [mapsEmailTimeout, setMapsEmailTimeout] = useState(10000);
  const [mapsUseProxyPool, setMapsUseProxyPool] = useState(false);
  const [mapsUseSidecar, setMapsUseSidecar] = useState(false);
  const [mapsSidecarUrl, setMapsSidecarUrl] = useState('');
  const [mapsProxyActive, setMapsProxyActive] = useState(0);
  const [mapsSaving, setMapsSaving] = useState(false);
  const [mapsMsg, setMapsMsg] = useState('');
  const [mediaProviders, setMediaProviders] = useState<Record<string, { tier: string; configured: boolean; masked: string; role: string; backupConfigured?: boolean }> | null>(null);
  const [mediaTesting, setMediaTesting] = useState(false);
  const [mediaTestResults, setMediaTestResults] = useState<Record<string, { ok: boolean; ms?: number; error?: string; account?: string }> | null>(null);
  const [ocrTelemetry, setOcrTelemetry] = useState<{
    activeTier?: string;
    cloudVisionReady?: boolean;
    desktopLocalBridgeReady?: boolean;
    ramFootprintProfile?: string;
    maxPayloadMb?: number;
    stats?: { totalScans: number; totalTablesExtracted: number; totalBrandIngests: number; totalRepurposed: number; localOfflineScans: number; cloudVisionScans: number };
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = (await apiFetch('/api/admin/ai-providers')) as unknown as ProviderStatusPayload;
      setStatus(res);
      setSharedWithClients(res.sharedWithClients !== false);
      if (res.videoMedia) {
        setMaxClips(res.videoMedia.maxClipsPerVideo);
        setMonthlyBudget(res.videoMedia.monthlyBudgetUsd);
      }
      if (res.antigravityCli) {
        setAgyEnabled(res.antigravityCli.enabled !== false);
        if (res.antigravityCli.model) setAgyModel(res.antigravityCli.model);
        if (res.antigravityCli.effort) setAgyEffort(res.antigravityCli.effort);
      }
    } catch (e) {
      setMsg((e as Error).message);
    }
    try {
      const mRes = await invoke<{
        success?: boolean;
        proxyPool?: { active?: number };
        adminConfig?: { concurrency?: number; emailTimeoutMs?: number; useProxyPool?: boolean; useSidecar?: boolean; sidecarConfigured?: boolean };
      }>('get-local-maps-config');
      if (mRes?.adminConfig) {
        setMapsConcurrency(mRes.adminConfig.concurrency ?? 2);
        setMapsEmailTimeout(mRes.adminConfig.emailTimeoutMs ?? 10000);
        setMapsUseProxyPool(Boolean(mRes.adminConfig.useProxyPool));
        setMapsUseSidecar(Boolean(mRes.adminConfig.useSidecar));
      }
      setMapsProxyActive(mRes?.proxyPool?.active ?? 0);
    } catch { /* non-fatal */ }
    try {
      const mpRes = (await apiFetch('/api/admin/media-providers')) as unknown as {
        providers?: Record<string, { tier: string; configured: boolean; masked: string; role: string; backupConfigured?: boolean }>;
      };
      if (mpRes?.providers) setMediaProviders(mpRes.providers);
    } catch { /* non-fatal */ }
    try {
      const oRes = await invoke<any>('ocr-engine-status');
      if (oRes?.success) setOcrTelemetry(oRes);
    } catch { /* non-fatal */ }
  }, []);

  const runMediaProviderTests = async () => {
    setMediaTesting(true);
    try {
      const res = (await apiFetch('/api/admin/media-providers/test', { method: 'POST' })) as unknown as {
        results?: Record<string, { ok: boolean; ms?: number; error?: string; account?: string }>;
      };
      setMediaTestResults(res?.results || {});
    } catch { /* ignore */ } finally {
      setMediaTesting(false);
    }
  };

  const saveMapsGovernance = async (e: React.FormEvent) => {
    e.preventDefault();
    setMapsSaving(true);
    setMapsMsg('');
    try {
      const res = await invoke<{ success?: boolean; error?: string }>('save-local-maps-admin-settings', {
        concurrency: mapsConcurrency,
        emailTimeoutMs: mapsEmailTimeout,
        useProxyPool: mapsUseProxyPool,
        useSidecar: mapsUseSidecar,
        sidecarUrl: mapsSidecarUrl.trim() || undefined,
      });
      if (res?.success === false) throw new Error(res.error || 'Could not save Local Maps governance');
      setMapsSidecarUrl('');
      setMapsMsg('Local Lead & Maps Intelligence governance settings saved.');
    } catch (err) {
      setMapsMsg((err as Error).message);
    } finally {
      setMapsSaving(false);
    }
  };

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const saveKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      const res = (await apiFetch('/api/admin/ai-providers', {
        method: 'PUT',
        body: JSON.stringify({
          gemini: geminiKey.trim() || undefined,
          openrouter: openrouterKey.trim() || undefined,
          fal: falKey.trim() || undefined,
          xai: xaiKey.trim() || undefined,
          videoMedia: status?.videoMedia ? {
            ...(maxClips !== status.videoMedia.maxClipsPerVideo ? { maxClipsPerVideo: maxClips } : {}),
            ...(monthlyBudget !== status.videoMedia.monthlyBudgetUsd ? { monthlyBudgetUsd: monthlyBudget } : {}),
          } : undefined,
          sharedWithClients,
          antigravityCli: {
            enabled: agyEnabled,
            model: agyModel,
            effort: agyEffort,
          },
        }),
      })) as unknown as ProviderStatusPayload;
      setStatus(res);
      setGeminiKey('');
      setOpenrouterKey('');
      setFalKey('');
      setXaiKey('');
      setMsg('Platform AI Provider keys updated and synced live for Admin & Client workspaces.');
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const runLiveTests = async () => {
    setTesting(true);
    setMsg('');
    try {
      const res = (await apiFetch('/api/admin/ai-providers/test', { method: 'POST' })) as unknown as {
        results: Record<string, { ok: boolean; model?: string; ms?: number; error?: string }>;
      };
      setTestResults(res.results || {});
      setMsg('Live provider connectivity test completed.');
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    borderRadius: 8,
    border: '1px solid rgba(148,163,184,0.28)',
    background: 'rgba(4,9,20,0.88)',
    color: '#f8fafc',
    padding: '8px 10px',
    fontSize: 12.5,
  };

  const cards = [
    { key: 'antigravityCli', title: 'Antigravity CLI (Primary Text)', sub: 'Official local headless `agy --print --output-format json` — auto-falls back for image/TTS/vision/cloud', info: status?.providers?.antigravityCli },
    { key: 'gemini', title: 'Google Gemini API Arsenal', sub: 'REST Text Fallback, Nano Banana Image, Notebook Audio TTS & Infographic Research', info: status?.providers?.gemini },
    { key: 'openrouter', title: 'OpenRouter Failover', sub: 'Multi-model reasoning & copywriting automatic fallback', info: status?.providers?.openrouter },
    { key: 'fal', title: 'Fal AI Visual & Video Engine', sub: 'Flux Schnell / Pro studio visuals, infographic posters & video frames', info: status?.providers?.fal },
    { key: 'xai', title: 'xAI Grok Imagine Video', sub: 'Backup A-roll video generation after Gemini video', info: status?.providers?.xai },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Connected AI Provider Vault */}
      <section style={{ borderRadius: 14, border: '1px solid rgba(56,189,248,0.25)', background: 'rgba(7,17,36,0.92)', padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#38bdf8' }}>
              Platform AI Vault · Antigravity CLI Primary + Cloud Failover
            </span>
            <h3 style={{ margin: '4px 0 0', fontSize: 17, fontWeight: 700, color: '#f8fafc' }}>
              Connected AI Engines (Antigravity CLI · Gemini API · OpenRouter · Fal AI)
            </h3>
          </div>
          <button type="button" className="btn btn-sm primary" onClick={runLiveTests} disabled={testing} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Zap size={14} aria-hidden="true" />
            {testing ? 'Testing All 4 Engines Live…' : 'Test Antigravity CLI + All Providers'}
          </button>
        </div>

        {msg && (
          <div role="status" aria-live="polite" style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.32)', color: '#a7f3d0', fontSize: 12.5 }}>
            {msg}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
          {cards.map((c) => {
            const tr = testResults?.[c.key];
            return (
              <div key={c.key} style={{ borderRadius: 12, border: '1px solid rgba(148,163,184,0.2)', background: 'rgba(4,9,20,0.78)', padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 13.5, color: '#f8fafc' }}>{c.title}</strong>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: !status ? 'rgba(56,189,248,0.16)' : c.info?.configured ? 'rgba(16,185,129,0.18)' : 'rgba(248,113,113,0.18)', color: !status ? '#7dd3fc' : c.info?.configured ? '#34d399' : '#fca5a5' }}>
                    {!status ? 'Checking…' : c.info?.configured ? 'Connected' : 'Missing'}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 11.5, color: '#94a3b8' }}>{c.sub}</p>
                {c.info?.masked && (
                  <code style={{ fontSize: 11, color: '#7dd3fc' }}>Active key: {c.info.masked}</code>
                )}
                {tr && (
                  <div style={{ fontSize: 11.5, color: tr.ok ? '#34d399' : '#fca5a5', fontWeight: 600 }}>
                    {tr.ok ? `✓ Live OK (${tr.model} · ${tr.ms}ms)` : `✗ ${tr.error}`}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <form onSubmit={saveKeys} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, alignItems: 'end', borderTop: '1px solid rgba(148,163,184,0.14)', paddingTop: 12 }}>
          <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            Antigravity CLI Primary Model
            <select style={{ ...inputStyle, marginTop: 4 }} value={agyModel} onChange={(e) => setAgyModel(e.target.value)}>
              {(status?.antigravityCli?.availableModels || [
                { id: 'auto', label: 'Auto (Recommended · Best Available Quota)' },
                { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)' },
                { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)' },
                { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)' },
                { id: 'claude-sonnet-5-5-low', label: 'Claude Sonnet 5.5 (Low)' },
              ]).map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </label>
          <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            Antigravity CLI Effort
            <select style={{ ...inputStyle, marginTop: 4 }} value={agyEffort} onChange={(e) => setAgyEffort(e.target.value)}>
              <option value="low">Low (Fastest SaaS Turns)</option>
              <option value="medium">Medium (Balanced)</option>
              <option value="high">High (Deep Strategy)</option>
            </select>
          </label>
          <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            Update Gemini API Key
            <input type="password" style={{ ...inputStyle, marginTop: 4 }} value={geminiKey} onChange={(e) => setGeminiKey(e.target.value)} placeholder="Leave blank to keep connected key" />
          </label>
          <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            Update OpenRouter API Key
            <input type="password" style={{ ...inputStyle, marginTop: 4 }} value={openrouterKey} onChange={(e) => setOpenrouterKey(e.target.value)} placeholder="Leave blank to keep connected key" />
          </label>
          <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            Update Fal AI Key
            <input type="password" style={{ ...inputStyle, marginTop: 4 }} value={falKey} onChange={(e) => setFalKey(e.target.value)} placeholder="Leave blank to keep connected key" />
          </label>
          <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            Update xAI API Key
            <input type="password" style={{ ...inputStyle, marginTop: 4 }} value={xaiKey} onChange={(e) => setXaiKey(e.target.value)} placeholder="Leave blank to keep connected key" />
          </label>
          <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            Max AI video clips per video
            <input type="number" min={0} max={30} style={{ ...inputStyle, marginTop: 4 }} value={maxClips} onChange={(e) => setMaxClips(Math.max(0, Number(e.target.value) || 0))} />
          </label>
          <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            Monthly AI video budget (USD){status?.videoMedia?.month ? ' · $' + status.videoMedia.month.spentUsd.toFixed(2) + ' used' : ''}
            <input type="number" min={0} step={5} style={{ ...inputStyle, marginTop: 4 }} value={monthlyBudget} onChange={(e) => setMonthlyBudget(Math.max(0, Number(e.target.value) || 0))} />
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#cbd5e1' }}>
              <input type="checkbox" checked={agyEnabled} onChange={(e) => setAgyEnabled(e.target.checked)} />
              Use Antigravity CLI as primary text engine
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#cbd5e1' }}>
              <input type="checkbox" checked={sharedWithClients} onChange={(e) => setSharedWithClients(e.target.checked)} />
              Share cloud keys with all client workspaces
            </label>
            <button type="submit" className="btn primary btn-sm" disabled={saving}>
              {saving ? 'Saving…' : 'Save AI Engine Settings'}
            </button>
          </div>
        </form>
      </section>

      {/* Zero-Cost-First Non-A-Roll Media Routing Vault (Pexels, Pixabay, Unsplash, Flickr, Kie AI) */}
      <section style={{ borderRadius: 14, border: '1px solid rgba(192,132,252,0.28)', background: 'rgba(7,17,36,0.92)', padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#c084fc' }}>
              Autonomous Media Director · Zero-Cost-First Routing Vault
            </span>
            <h3 style={{ margin: '4px 0 0', fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>
              Tier-1 Free Stock · Tier-1.5 $0 Code-Motion · Tier-2 Gated Kie AI
            </h3>
          </div>
          <button type="button" className="btn btn-sm primary" onClick={runMediaProviderTests} disabled={mediaTesting}>
            {mediaTesting ? 'Testing All 5 Media Providers…' : 'Test All 5 Media Providers Live'}
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
          {Object.entries(mediaProviders || {}).map(([key, info]) => {
            const tr = mediaTestResults?.[key];
            return (
              <div key={key} style={{ borderRadius: 10, border: '1px solid rgba(148,163,184,0.2)', background: 'rgba(4,9,20,0.78)', padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: 13, color: '#f8fafc', textTransform: 'capitalize' }}>
                    {key === 'kieAi' ? 'Kie AI (Tier-2 Gated)' : key === 'codeMotion' ? 'Code-Motion (Tier-1.5 · $0)' : key}
                  </strong>
                  <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: info.configured ? 'rgba(16,185,129,0.18)' : 'rgba(248,113,113,0.18)', color: info.configured ? '#34d399' : '#fca5a5' }}>
                    {info.configured ? (info.backupConfigured ? 'Primary + Backup' : 'Connected') : 'Missing'}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{info.role}</div>
                {info.masked && <code style={{ fontSize: 10.5, color: '#7dd3fc' }}>Key: {info.masked}</code>}
                {tr && (
                  <div style={{ fontSize: 11, fontWeight: 600, color: tr.ok ? '#34d399' : '#fca5a5' }}>
                    {tr.ok ? `✓ Live OK (${tr.ms}ms${tr.account ? ` · ${tr.account}` : ''})` : `✗ ${tr.error}`}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Local Lead & Maps Intelligence Governance */}
      <section style={{ borderRadius: 14, border: '1px solid rgba(16,185,129,0.28)', background: 'rgba(7,17,36,0.92)', padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#34d399' }}>
              Local Lead &amp; Maps Intelligence · Admin Governance
            </span>
            <h3 style={{ margin: '4px 0 0', fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>
              Geo-Grid Concurrency, Proxy Pool &amp; Enterprise Sidecar
            </h3>
          </div>
          <span style={{ fontSize: 11.5, fontWeight: 600, padding: '4px 10px', borderRadius: 999, background: 'rgba(56,189,248,0.14)', color: '#7dd3fc' }}>
            Active Proxy Pool: {mapsProxyActive} {mapsProxyActive === 1 ? 'proxy' : 'proxies'}
          </span>
        </div>
        {mapsMsg && (
          <div role="status" aria-live="polite" style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.32)', color: '#a7f3d0', fontSize: 12.5 }}>
            {mapsMsg}
          </div>
        )}
        <form onSubmit={saveMapsGovernance} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, alignItems: 'end' }}>
          <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            Worker Concurrency (1–8)
            <input type="number" min={1} max={8} style={{ ...inputStyle, marginTop: 4 }} value={mapsConcurrency} onChange={(e) => setMapsConcurrency(Number(e.target.value) || 2)} />
          </label>
          <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            Safe Email Timeout (ms)
            <input type="number" min={3000} max={20000} step={500} style={{ ...inputStyle, marginTop: 4 }} value={mapsEmailTimeout} onChange={(e) => setMapsEmailTimeout(Number(e.target.value) || 10000)} />
          </label>
          <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            Optional Enterprise Sidecar URL
            <input type="url" style={{ ...inputStyle, marginTop: 4 }} value={mapsSidecarUrl} onChange={(e) => setMapsSidecarUrl(e.target.value)} placeholder="http://127.0.0.1:8080 (optional)" />
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#cbd5e1' }}>
              <input type="checkbox" checked={mapsUseProxyPool} onChange={(e) => setMapsUseProxyPool(e.target.checked)} />
              Route crawls through Proxy Pool
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#cbd5e1' }}>
              <input type="checkbox" checked={mapsUseSidecar} onChange={(e) => setMapsUseSidecar(e.target.checked)} />
              Enable Enterprise High-Scale Sidecar
            </label>
            <button type="submit" className="btn primary btn-sm" disabled={mapsSaving}>
              {mapsSaving ? 'Saving…' : 'Save Maps Governance'}
            </button>
          </div>
        </form>
      </section>

      {/* Imperial Document & Vision OCR Telemetry (Admin Diagnostics) */}
      <section style={{ borderRadius: 14, border: '1px solid rgba(56,189,248,0.28)', background: 'rgba(7,17,36,0.92)', padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#38bdf8' }}>
              Imperial Document &amp; Vision OCR · Hybrid Telemetry
            </span>
            <h3 style={{ margin: '4px 0 0', fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>
              4-Stage Layout, Table &amp; Screenshot Intelligence
            </h3>
          </div>
          <span style={{ fontSize: 11.5, fontWeight: 600, padding: '4px 10px', borderRadius: 999, background: 'rgba(16,185,129,0.14)', color: '#34d399' }}>
            {ocrTelemetry?.activeTier === 'desktop_local_hybrid' ? 'Desktop Local + Cloud Hybrid' : ocrTelemetry?.cloudVisionReady ? 'Cloud Vision Active ($0 Extra AWS)' : 'Deterministic Ready'}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          <div style={{ padding: 10, borderRadius: 10, background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(56,189,248,0.2)' }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Total Scans</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#f8fafc', fontVariantNumeric: 'tabular-nums' }}>{ocrTelemetry?.stats?.totalScans ?? 0}</div>
          </div>
          <div style={{ padding: 10, borderRadius: 10, background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(56,189,248,0.2)' }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Tables Parsed</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#7dd3fc', fontVariantNumeric: 'tabular-nums' }}>{ocrTelemetry?.stats?.totalTablesExtracted ?? 0}</div>
          </div>
          <div style={{ padding: 10, borderRadius: 10, background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(56,185,129,0.2)' }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Brand Brain Ingests</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#34d399', fontVariantNumeric: 'tabular-nums' }}>{ocrTelemetry?.stats?.totalBrandIngests ?? 0}</div>
          </div>
          <div style={{ padding: 10, borderRadius: 10, background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(168,85,247,0.2)' }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Content Repurposed</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#c084fc', fontVariantNumeric: 'tabular-nums' }}>{ocrTelemetry?.stats?.totalRepurposed ?? 0}</div>
          </div>
        </div>
        <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
          {ocrTelemetry?.ramFootprintProfile || 'Low-Memory Node Hybrid (~5 MB overhead — EC2 t3.micro safe)'} · Payload cap: {ocrTelemetry?.maxPayloadMb ?? 12} MB · Live on /brand, /content-hub, Desktop App, and CLI (`si ocr scan`).
        </div>
      </section>

      <AdminVideoGenresPanel />

      {/* Hidden System Creative Rules Engine (Admin-Only Management) */}
      <BrandLayoutStudioPanel />
    </div>
  );
}
