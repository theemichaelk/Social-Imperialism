'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { DataPanel, MetricTile } from '@/components/DashboardViz';
import { getToken } from '@/lib/api';
import {
  fetchDesktopDownloadInfo,
  fetchDesktopDownloadUrl,
  getDesktopDownloadMeta,
  type DesktopDownloadMeta,
} from '@/lib/desktopDownload';
import { BLUEPRINT_METRICS } from '@/lib/siteBlueprint';

const DESKTOP_FEATURES = [
  `Full offline-capable Electron desktop suite with ${BLUEPRINT_METRICS.ipcChannels} IPC channels`,
  'Direct live authentication against https://socialimperialism.com with automatic failover',
  'Native OAuth flows, browser-assisted account linking, and 17+ platform publishing',
  '5-Agent Viral Video Director, 7-Platform Originality Gate & Autonomous Media Director',
  'Offline 1080p Code-Motion Explainer Batch Renderer (24 Styles · -14 LUFS FFmpeg Mastering · $0 AI Video Cost)',
  'Isolated Multi-Account Electron Partitions, 36-Account Bulk Audit, DeepSleep RAM Saver, Per-Account Proxy Leak Guard & AES-256 WebDAV Sync',
  'Local Maps Lead Intelligence, AI Replies, and background automation worker',
  'Same workspace & subscription sync as your web dashboard',
];

export default function DownloadPage() {
  const [info, setInfo] = useState<DesktopDownloadMeta>(() => getDesktopDownloadMeta());
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [isErr, setIsErr] = useState(false);

  useEffect(() => {
    setSignedIn(Boolean(getToken()));
    fetchDesktopDownloadInfo().then(setInfo).catch(() => {});
  }, []);

  const startDownload = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setIsErr(true);
      setMsg('Please sign in first to generate your secure installer download link.');
      window.location.assign('/login?returnTo=/download');
      return;
    }
    setLoading(true);
    setIsErr(false);
    setMsg('Generating secure download link…');
    try {
      const release = await fetchDesktopDownloadUrl();
      setMsg(`Starting download of ${release.filename}…`);
      const href = release.localFallback && release.streamUrl ? release.streamUrl : release.url;
      const a = document.createElement('a');
      a.href = href;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setMsg(
        `Your browser is saving ${release.filename}. Windows may say this file is not commonly downloaded. The installer on this machine is not signed with a public code-signing certificate, so that sentence stays until one is added. The file is the Social Imperialism setup from this account.`,
      );
    } catch (e) {
      setIsErr(true);
      setMsg((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const meta = info;

  return (
    <div style={{ maxWidth: 960, margin: '0 auto', padding: '2rem 1.25rem 4rem' }}>
      <span className="home-section-eyebrow">Desktop App · Windows</span>
      <h1 style={{ margin: '0.5rem 0 0.75rem' }}>Download Social Imperialism Desktop</h1>
      <p style={{ color: '#94a3b8', marginBottom: '1.5rem', maxWidth: 680 }}>
        Windows installer (v{meta.version}) — full Social Imperialism automation engine on your desktop,
        pre-configured to connect directly to <strong>https://socialimperialism.com</strong>.
      </p>

      <div className="dash-hero" style={{ marginBottom: '1.25rem' }}>
        <div className="dash-hero-grid">
          <MetricTile label="Version" value={`v${meta.version}`} accent="#38bdf8" />
          <MetricTile label="Platform" value="Windows" sub="64-bit NSIS installer" />
          <MetricTile label="IPC Channels" value={BLUEPRINT_METRICS.ipcChannels} sub="full parity" />
          <MetricTile label="Size" value={meta.sizeHint || '~105 MB'} sub="installer package" />
        </div>
      </div>

      <DataPanel title="Get Social Imperialism for Windows" live>
        <p className="settings-panel-desc" style={{ marginBottom: 16 }}>
          Runs the full automation engine locally — native OAuth, isolated multi-account partitions, Imperial Document &amp; Vision OCR (with local offline worker support), Viral Video Director,
          AI replies, and encrypted WebDAV sync connected directly to your cloud account.
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          {signedIn ? (
            <button
              type="button"
              className="btn primary"
              style={{ fontSize: '1rem', padding: '12px 24px', minHeight: 44 }}
              onClick={startDownload}
              disabled={loading}
            >
              {loading ? 'Preparing Download…' : `Download ${meta.filename}`}
            </button>
          ) : (
            <Link
              href="/login?returnTo=/download"
              className="btn primary"
              style={{ fontSize: '1rem', padding: '12px 24px', textDecoration: 'none' }}
            >
              Sign In to Download v{meta.version} →
            </Link>
          )}
          <Link href="/dashboard" className="btn">Open Dashboard</Link>
          <Link href="/support" className="btn">Install help</Link>
        </div>
        <p className="post-meta" style={{ marginTop: 12, color: '#94a3b8' }}>
          The download link is tied to your sign-in. A local installer link works once and expires after 2 minutes. A cloud link expires after 1 hour. Connects directly to{' '}
          <code>https://socialimperialism.com</code>.
        </p>
      </DataPanel>

      {msg && (
        <div className="card" style={{ marginTop: 12, borderColor: isErr ? '#f59e0b' : '#10b981' }}>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>{msg}</p>
        </div>
      )}

      <div className="grid grid-2" style={{ marginTop: 16, gap: 16 }}>
        <DataPanel title={`What's included in v${meta.version}`}>
          <ul style={{ margin: 0, paddingLeft: '1.25rem', lineHeight: 1.7 }}>
            {DESKTOP_FEATURES.map((f) => (
              <li key={f} style={{ marginBottom: 6 }}>{f}</li>
            ))}
          </ul>
        </DataPanel>
        <DataPanel title="Install steps">
          <ol style={{ margin: 0, paddingLeft: '1.25rem', lineHeight: 1.7 }}>
            <li>Sign in and click <strong>Download {meta.filename}</strong> above.</li>
            <li>Run <strong>{meta.filename}</strong> and follow the Windows setup wizard. Windows can say the file is not commonly downloaded. That notice is because this installer is not signed by a public certificate yet. It is still the setup file from this account.</li>
            <li>Launch <strong>Social Imperialism</strong> from your Start menu or Desktop shortcut.</li>
            <li>Sign in with your Social Imperialism email &amp; password (auto-connects to <code>socialimperialism.com</code>).</li>
          </ol>
        </DataPanel>
      </div>
    </div>
  );
}