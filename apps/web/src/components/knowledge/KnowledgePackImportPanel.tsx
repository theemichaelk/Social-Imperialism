'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

type DiffItem = { pack: string; key: string; field: string; current: unknown; proposed: unknown; resolution: string };
type Proposal = {
  id: string; filename: string; status: string; createdAt: string;
  sheets: Array<{ name: string; rows: number }>;
  diff: { summary: { changes: number; matches: number; notes: number }; changes: DiffItem[]; notes: string[] };
};

const ACCEPT = '.xlsx,.docx,.csv';
const MAX_BYTES = 5 * 1024 * 1024;

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(new Error('Could not read the file'));
    reader.readAsDataURL(file);
  });
}

/** Sheet Automation: Knowledge Pack Import (.xlsx/.docx/.csv) with dry-run diff and admin approval. */
export function KnowledgePackImportPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const d = await apiFetch('/api/knowledge/import/proposals');
      setProposals(((d as { proposals?: Proposal[] }).proposals) || []);
    } catch { /* list is optional */ }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const upload = async () => {
    setError(''); setMessage('');
    if (!file) { setError('Choose a .xlsx, .docx or .csv file first.'); return; }
    if (!/\.(xlsx|docx|csv)$/i.test(file.name)) { setError('Only .xlsx, .docx and .csv files are accepted.'); return; }
    if (file.size > MAX_BYTES) { setError('Knowledge files are limited to 5 MB.'); return; }
    setBusy(true);
    try {
      const base64 = await toBase64(file);
      const d = await apiFetch('/api/knowledge/import', { method: 'POST', body: JSON.stringify({ filename: file.name, base64 }) });
      setMessage(String((d as { message?: string }).message || 'Dry-run diff prepared.'));
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const decide = async (id: string, action: 'approve' | 'reject') => {
    setError(''); setMessage('');
    try {
      await apiFetch('/api/knowledge/import/' + encodeURIComponent(id) + '/' + action, { method: 'POST', body: JSON.stringify(action === 'approve' ? { approved: true } : {}) });
      setMessage(action === 'approve' ? 'Proposal approved and recorded.' : 'Proposal rejected.');
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section className="card" aria-labelledby="knowledge-import-title" data-testid="knowledge-pack-import" style={{ padding: 18, margin: '16px 0' }}>
      <h2 id="knowledge-import-title" style={{ marginTop: 0 }}>Knowledge Pack Import</h2>
      <p style={{ marginTop: 0, opacity: 0.8 }}>Upload a pacing, originality or platform-rules sheet or document. The import always runs as a dry-run diff against the canonical knowledge packs; nothing changes until an organization admin approves it. Macros are rejected.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input type="file" accept={ACCEPT} aria-label="Knowledge file" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        <button type="button" className="btn primary" onClick={upload} disabled={busy}>{busy ? 'Reading…' : 'Preview dry-run diff'}</button>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert" style={{ color: '#f87171' }}>{error}</p>}
      {proposals.length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {proposals.map((p) => (
            <li key={p.id} className="card" style={{ padding: 12 }}>
              <strong>{p.filename}</strong> · {p.status} · {p.diff.summary.changes} differences · {p.diff.summary.matches} matches
              {p.diff.changes.length > 0 && (
                <ul>
                  {p.diff.changes.slice(0, 8).map((c, i) => (
                    <li key={i}>{c.pack}/{c.key} {c.field}: current {JSON.stringify(c.current)} → proposed {JSON.stringify(c.proposed)} ({c.resolution.replace(/_/g, ' ')})</li>
                  ))}
                </ul>
              )}
              {p.diff.notes.map((n) => <p key={n} style={{ margin: '2px 0', opacity: 0.8 }}>{n}</p>)}
              {p.status === 'pending_approval' && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn" onClick={() => decide(p.id, 'approve')}>Approve (admin)</button>
                  <button type="button" className="btn" onClick={() => decide(p.id, 'reject')}>Reject</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default KnowledgePackImportPanel;
