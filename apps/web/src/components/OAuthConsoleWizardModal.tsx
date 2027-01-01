'use client';

import { useEffect, useRef, useState } from 'react';
import {
  fetchConsoleBlueprint,
  fetchOauthRegistry,
  runOauthPreflight,
  type OauthConsoleBlueprint,
  type OauthPreflightReport,
  type OauthRegistryPlatform,
} from '@/lib/oauthIntelligenceApi';

/**
 * Interactive per-platform developer console walkthrough.
 * Shows copyable verified redirect URIs, scopes, env key NAMES and a live preflight.
 * Never displays raw secrets.
 */
export function OAuthConsoleWizardModal({
  open,
  onClose,
  initialPlatform,
  campaignId,
}: {
  open: boolean;
  onClose: () => void;
  initialPlatform?: string;
  campaignId?: string;
}) {
  const [platforms, setPlatforms] = useState<OauthRegistryPlatform[]>([]);
  const [platform, setPlatform] = useState(initialPlatform || 'meta');
  const [blueprint, setBlueprint] = useState<OauthConsoleBlueprint | null>(null);
  const [preflight, setPreflight] = useState<OauthPreflightReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Keyboard accessibility: Escape closes the wizard; focus moves into the dialog on open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => dialogRef.current?.focus(), 0);
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
    };
  }, [open]);

  // Reset transient state each time the wizard opens, and honour a changed initial platform.
  useEffect(() => {
    if (!open) return;
    setError(null);
    setPreflight(null);
    if (initialPlatform) setPlatform(initialPlatform);
  }, [open, initialPlatform]);

  // Ignore stale blueprint responses when the platform changes quickly.
  useEffect(() => {
    if (!open || !platform) return;
    let cancelled = false;
    setBlueprint(null);
    fetchConsoleBlueprint(platform)
      .then((r) => { if (!cancelled) setBlueprint(r.blueprint); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load console blueprint'); });
    return () => { cancelled = true; };
  }, [open, platform]);

  useEffect(() => {
    if (!open) return;
    fetchOauthRegistry()
      .then((r) => setPlatforms(Array.isArray(r.platforms) ? r.platforms : []))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load platform registry'));
  }, [open]);


  if (!open) return null;

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied(null);
    }
  }

  async function check() {
    setBusy(true);
    setError(null);
    try {
      const r = await runOauthPreflight(campaignId);
      setPreflight(r.report);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preflight failed');
    } finally {
      setBusy(false);
    }
  }

  const row = (label: string, values: string[]) => (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>{label}</div>
      {values.length === 0 && <span style={{ color: '#64748b', fontSize: '0.8rem' }}>None</span>}
      {values.map((v) => (
        <div key={v} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
          <code style={{ color: '#fbbf24', fontSize: '0.8rem' }}>{v}</code>
          <button type="button" className="btn" style={{ padding: '2px 8px', fontSize: '0.72rem' }} onClick={() => copy(v)}>
            {copied === v ? 'Copied' : 'Copy'}
          </button>
        </div>
      ))}
    </div>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label="Developer console setup wizard" ref={dialogRef} tabIndex={-1} style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.7)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="card" style={{ maxWidth: 720, width: '100%', maxHeight: '88vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>Developer Console Setup Wizard</h3>
          <button type="button" className="btn" onClick={onClose} aria-label="Close setup wizard">Close</button>
        </div>
        <p className="settings-panel-desc">
          Step-by-step console configuration from the canonical platform registry. Credentials stay in the encrypted campaign vault — never paste secrets into chat.
        </p>
        <label style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
          Platform{' '}
          <select className="input" style={{ width: 'auto' }} value={platform} onChange={(e) => setPlatform(e.target.value)}>
            {(platforms.length ? platforms : [{ id: platform, name: platform } as OauthRegistryPlatform]).map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        {error && <p role="alert" style={{ color: '#fbbf24', fontSize: '0.85rem' }}>{error}</p>}
        {blueprint && (
          <div style={{ marginTop: 12 }}>
            <p style={{ fontSize: '0.85rem' }}>
              Console: <a href={blueprint.consoleUrl} target="_blank" rel="noreferrer">{blueprint.consoleUrl}</a> · App type: {blueprint.appType}
            </p>
            {row('Redirect URIs (register exactly)', blueprint.allRedirectUris)}
            {row('Required scopes', blueprint.requiredScopes)}
            {row('Environment key names (values never shown)', blueprint.envKeys)}
            {row('Review gates', blueprint.reviewGates)}
            <ol style={{ fontSize: '0.85rem', lineHeight: 1.5 }}>
              {blueprint.steps.map((s, i) => <li key={i}>{s}</li>)}
            </ol>
            <p style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Token lifetime: {blueprint.tokenLifetime}</p>
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button type="button" className="btn primary" onClick={check} disabled={busy}>{busy ? 'Checking…' : 'Run live preflight'}</button>
        </div>
        {preflight && (
          <div style={{ marginTop: 10 }}>
            <strong>Preflight: {preflight.overallStatus} ({preflight.score}/100)</strong>
            <ul style={{ fontSize: '0.82rem' }}>
              {preflight.points.map((p) => (
                <li key={p.id} style={{ color: p.status === 'healthy' ? '#34d399' : p.status === 'warning' ? '#fbbf24' : '#f87171' }}>
                  {p.label}: {p.details}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
