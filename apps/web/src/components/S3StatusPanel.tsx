'use client';

import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@/lib/api';
import { DataPanel, SparkRow } from '@/components/DashboardViz';

type StorageProviderStatus = {
  configured?: boolean;
  bucket?: string;
  region?: string;
  accountId?: string;
  provider?: string;
};

type S3Status = {
  configured?: boolean;
  bucket?: string;
  region?: string;
  provider?: string;
  endpoint?: string | null;
  ok?: boolean;
  error?: string;
  r2?: StorageProviderStatus;
  storageProvider?: 'r2' | 's3' | 'floci' | 'none';
};

type S3Upload = { key?: string; url?: string; uploadedAt?: string; lastModified?: string };

function formatUploadDate(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString();
}

export function S3StatusPanel() {
  const [status, setStatus] = useState<S3Status>({ configured: false, storageProvider: 'none' });
  const [uploads, setUploads] = useState<S3Upload[]>([]);
  const [msg, setMsg] = useState('');

  const refresh = useCallback(async () => {
    const [s, list] = await Promise.all([
      invoke<S3Status>('get-s3-status').catch((err) => ({
        configured: false,
        storageProvider: 'none' as const,
        error: err instanceof Error ? err.message : 'S3 not configured',
      })),
      invoke<{ configured?: boolean; uploads?: S3Upload[]; items?: S3Upload[]; message?: string }>('list-s3-uploads').catch(() => ({
        configured: false,
        uploads: [],
        items: [],
        message: 'S3 not configured',
      })),
    ]);
    setStatus(s && typeof s === 'object' ? s : { configured: false, storageProvider: 'none' });
    const listObj = list && typeof list === 'object' ? list : {};
    const nextUploads = Array.isArray(listObj.uploads)
      ? listObj.uploads
      : Array.isArray(listObj.items)
        ? listObj.items
        : [];
    setUploads(nextUploads);
  }, []);

  useEffect(() => { refresh().catch(() => { /* handled gracefully */ }); }, [refresh]);

  const activeLabel = status.storageProvider === 'floci'
    ? 'Local Floci (Offline S3)'
    : status.storageProvider === 'r2'
      ? 'Cloudflare R2'
      : status.storageProvider === 's3'
        ? 'Amazon S3'
        : 'None';

  return (
    <DataPanel title="Cloud Storage (S3 / Floci / R2)" live>
      <p className="settings-panel-desc">Media uploads — uses your Amazon S3 bucket in cloud mode or local Floci for offline testing.</p>
      <SparkRow items={[
        { label: 'Active provider', value: activeLabel, status: status.storageProvider && status.storageProvider !== 'none' ? 'ok' : 'warn' },
        { label: 'R2 configured', value: status.r2?.configured ? 'Yes' : 'No', status: status.r2?.configured ? 'ok' : 'warn' },
        { label: 'S3 / Floci configured', value: status.configured ? 'Yes' : 'No', status: status.configured ? 'ok' : 'warn' },
      ]} />
      {status.r2?.configured && (
        <SparkRow items={[
          { label: 'R2 bucket', value: status.r2.bucket || '—' },
          { label: 'R2 account', value: status.r2.accountId ? `${status.r2.accountId.slice(0, 8)}…` : '—' },
        ]} />
      )}
      {status.configured && (
        <SparkRow items={[
          { label: 'Bucket', value: status.bucket || '—' },
          { label: 'Region', value: status.region || '—' },
          ...(status.endpoint ? [{ label: 'Endpoint', value: status.endpoint }] : []),
        ]} />
      )}
      <div className="post-card" style={{ marginTop: 12, fontSize: '0.85rem' }}>
        {status.storageProvider && status.storageProvider !== 'none'
          ? <span className="status-ok">{activeLabel} active</span>
          : <span className="status-partial">{status.error || 'No storage configured — connect S3 or local Floci'}</span>}
      </div>
      <button type="button" className="btn" style={{ marginTop: 12 }} onClick={async () => {
        await refresh();
        setMsg('S3 status refreshed');
      }}>Refresh Status</button>
      {uploads.length > 0 && (
        <ul style={{ marginTop: 12, fontSize: '0.8rem', color: '#94a3b8' }}>
          {uploads.slice(0, 8).map((u, i) => (
            <li key={u?.key || i}>{u?.key || 'upload'}{formatUploadDate(u?.uploadedAt || u?.lastModified) ? ` — ${formatUploadDate(u?.uploadedAt || u?.lastModified)}` : ''}</li>
          ))}
        </ul>
      )}
      {msg && <p style={{ marginTop: 8, color: '#94a3b8', fontSize: '0.85rem' }}>{msg}</p>}
    </DataPanel>
  );
}