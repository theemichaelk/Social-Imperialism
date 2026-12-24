'use client';

import { useCallback, useEffect, useState } from 'react';
import { OAuthConsoleWizardModal } from '@/components/OAuthConsoleWizardModal';
import {
  fetchOauthVault,
  runOauthDiscovery,
  runOauthPreflight,
  runOauthRefresh,
  runOauthSmokeTest,
  OauthApprovalRequired,
  type OauthDiscoveryResult,
  type OauthPreflightReport,
  type OauthSmokeResult,
  type OauthVaultEntry,
} from '@/lib/oauthIntelligenceApi';
import {
  buildOauthInterventions,
  completeTrace,
  dispatchIntervention,
  failTrace,
  isInterventionDismissed,
  pushTrace,
  saveCheckpoint,
} from '@/lib/theeMichaelOverlord';

const STATUS_COLOR: Record<string, string> = { healthy: '#34d399', warning: '#fbbf24', degraded: '#f87171' };

/**
 * Account Hub — OAuth Intelligence panel.
 * Campaign-scoped BYO vault indicator, console wizard, 6-point preflight,
 * Deep Discovery Brand Group diff preview (non-destructive) and smoke-test badges.
 */
export function OAuthIntelligencePanel({ campaignId, pathname = '/account-hub' }: { campaignId?: string; pathname?: string }) {
  const [report, setReport] = useState<OauthPreflightReport | null>(null);
  const [vault, setVault] = useState<OauthVaultEntry[]>([]);
  const [discovery, setDiscovery] = useState<OauthDiscoveryResult | null>(null);
  const [smoke, setSmoke] = useState<OauthSmokeResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  const loadVault = useCallback(async () => {
    try {
      const v = await fetchOauthVault(campaignId);
      setVault(Array.isArray(v.vault) ? v.vault : []);
    } catch {
      setVault([]);
    }
  }, [campaignId]);

  useEffect(() => {
    loadVault();
  }, [loadVault]);

  async function guarded<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
    setBusy(label);
    setError(null);
    const trace = pushTrace('OAuth Intelligence · ' + label);
    try {
      const out = await fn();
      completeTrace(trace);
      return out;
    } catch (e) {
      const msg = e instanceof Error ? e.message : label + ' failed';
      failTrace(trace, msg);
      if (e instanceof OauthApprovalRequired) {
        setError(msg + ' — approve the Decision Card in the Chief of Staff command prompt (Ctrl/Cmd+K).');
      } else {
        setError(msg);
      }
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function preflight() {
    const r = await guarded('6-point preflight', () => runOauthPreflight(campaignId));
    if (!r) return;
    setReport(r.report);
    setVault(Array.isArray(r.vault) ? r.vault : []);
    const redirect = r.report.points.find((p) => p.id === 'redirect_uri_parity');
    const links = r.report.points.find((p) => p.id === 'sub_account_links');
    const tokens = r.report.points.find((p) => p.id === 'token_freshness');
    const ints = buildOauthInterventions({
      pathname,
      redirectMismatch: Boolean(redirect && redirect.status !== 'healthy'),
      igPageUnlinked: Boolean(links && links.issues.some((i) => i.code === 'IG_PAGE_UNLINKED')),
      tokenExpiring: Boolean(tokens && tokens.status !== 'healthy'),
    });
    const next = ints.find((i) => !isInterventionDismissed(i.dismissKey || i.id));
    if (next) dispatchIntervention(next);
  }

  async function previewDiscovery() {
    const r = await guarded('Deep Discovery preview', () => runOauthDiscovery(campaignId, false));
    if (r) setDiscovery(r);
  }

  async function applyDiscovery() {
    saveCheckpoint('Before Brand Group reconciliation', { brandGroups: discovery?.brandGroups || [] });
    const r = await guarded('Deep Discovery apply', () => runOauthDiscovery(campaignId, true));
    if (r) setDiscovery(r);
  }

  async function smokeRead() {
    const r = await guarded('Read smoke test', () => runOauthSmokeTest(campaignId, 'read'));
    if (r) setSmoke(r);
  }

  async function refresh() {
    const r = await guarded('Token refresh wave', () => runOauthRefresh(campaignId));
    if (r) await preflight();
  }

  const configured = vault.filter((v) => v.configured);
  const smokeByAccount = new Map((smoke?.results || []).map((r) => [r.accountId, r]));

  return (
    <div className="card" style={{ marginTop: '1rem' }} data-testid="oauth-intelligence-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ margin: 0 }}>OAuth Intelligence</h3>
        <span style={{ fontSize: '0.78rem', color: configured.length ? '#34d399' : '#94a3b8' }}>
          {configured.length
            ? configured.length + ' platform(s) with campaign BYO keys (encrypted at rest)'
            : 'No campaign BYO keys saved — using shared org keys'}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <button type="button" className="btn primary" disabled={!!busy} onClick={preflight}>{busy === '6-point preflight' ? 'Running…' : 'Run 6-point OAuth preflight'}</button>
        <button type="button" className="btn" disabled={!!busy} onClick={() => setWizardOpen(true)}>Console Setup Wizard</button>
        <button type="button" className="btn" disabled={!!busy} onClick={previewDiscovery}>Preview Deep Discovery</button>
        <button type="button" className="btn" disabled={!!busy} onClick={smokeRead}>Run read smoke test</button>
        <button type="button" className="btn" disabled={!!busy} onClick={refresh}>Refresh expiring tokens</button>
      </div>
      {error && <p role="alert" style={{ color: '#fbbf24', fontSize: '0.85rem' }}>{error}</p>}

      {report && (
        <div style={{ marginTop: 10 }}>
          <strong style={{ color: STATUS_COLOR[report.overallStatus] }}>
            Preflight {report.overallStatus} · {report.score}/100 · {report.accountsChecked} account(s)
          </strong>
          <ul style={{ fontSize: '0.82rem', marginTop: 6 }}>
            {report.points.map((p) => (
              <li key={p.id}><span style={{ color: STATUS_COLOR[p.status] }}>●</span> {p.label}: {p.details}</li>
            ))}
          </ul>
          {report.decisionCards.length > 0 && (
            <div style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
              Suggested fixes:{' '}
              {report.decisionCards.map((c) => c.title + ' (' + c.riskTier + (c.requiresApproval ? ', approval required' : '') + ')').join(' · ')}
            </div>
          )}
        </div>
      )}

      {discovery && (
        <div style={{ marginTop: 10, fontSize: '0.82rem' }}>
          <strong>Discovery {discovery.mode}:</strong> {discovery.accountsTotal} account(s), {discovery.accountsAdded} new, {discovery.tokensPreserved} token(s) preserved.
          <div>
            Brand Groups — added {discovery.brandGroupDiff.added.length}, changed {discovery.brandGroupDiff.changed.length}, manual preserved {discovery.brandGroupDiff.preservedManual.length}
          </div>
          {discovery.linkDiagnostics.map((d, i) => (
            <div key={i} style={{ color: '#fbbf24' }}>{d.code}: {d.message}</div>
          ))}
          {discovery.mode === 'preview' && (
            <button type="button" className="btn" style={{ marginTop: 6 }} disabled={!!busy} onClick={applyDiscovery}>
              Save discovered accounts (keeps manual Brand Groups)
            </button>
          )}
        </div>
      )}

      {smoke && (
        <div style={{ marginTop: 10, fontSize: '0.82rem' }}>
          <strong>Smoke test ({smoke.mode}): {smoke.score}/100</strong>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
            {smoke.results.map((r) => (
              <span key={r.accountId} title={smokeByAccount.get(r.accountId)?.handle} style={{ padding: '2px 8px', borderRadius: 999, border: '1px solid ' + (r.ok ? '#34d399' : '#f87171'), color: r.ok ? '#34d399' : '#f87171' }}>
                {r.platform} {r.handle} · {r.ok ? 'pass' : 'fail'}
              </span>
            ))}
          </div>
        </div>
      )}

      <OAuthConsoleWizardModal open={wizardOpen} onClose={() => setWizardOpen(false)} campaignId={campaignId} />
    </div>
  );
}
