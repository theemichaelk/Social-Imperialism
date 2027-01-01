'use client';

import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@/lib/api';
import { DataPanel, SparkRow } from '@/components/DashboardViz';

type PineconeStatus = {
  configured?: boolean;
  indexName?: string;
  assistantName?: string;
  namespace?: string;
  indexReady?: boolean;
  indexState?: string;
  assistantReady?: boolean;
  assistantState?: string;
  totalRecords?: number;
  brandRecords?: number;
  assistantFileCount?: number;
  message?: string;
  indexError?: string;
};

type MemoryHit = {
  id: string;
  score: number;
  text: string;
  category: string;
  title?: string;
  sourceId?: string;
  platform?: string;
};

type Props = {
  compact?: boolean;
  category?: string;
  title?: string;
};

export function PineconeMemoryPanel({ compact = false, category = 'all', title }: Props) {
  const [status, setStatus] = useState<PineconeStatus>({});
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<MemoryHit[]>([]);
  const [brainQ, setBrainQ] = useState('');
  const [brainAnswer, setBrainAnswer] = useState('');
  const [brainCitations, setBrainCitations] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const refresh = useCallback(async () => {
    try {
      const s = await invoke<PineconeStatus>('get-pinecone-status');
      setStatus(s || {});
    } catch (e) {
      setMsg((e as Error).message);
    }
  }, []);

  useEffect(() => { refresh().catch(console.error); }, [refresh]);

  async function syncBrandMemory() {
    setBusy(true);
    setMsg('Syncing brand memory to Imperial Smart Memory…');
    try {
      const res = await invoke<{ success?: boolean; upserted?: number; message?: string; error?: string }>('sync-pinecone-brand-memory');
      if (res?.success === false) throw new Error(res.error || 'Sync failed');
      setMsg(res?.message || `Synced ${res?.upserted ?? 0} brand memory record(s) to Imperial Smart Memory.`);
      await refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runSearch() {
    if (!query.trim()) return;
    setBusy(true);
    setMsg('');
    try {
      const res = await invoke<{ success?: boolean; hits?: MemoryHit[]; error?: string }>('search-pinecone-memory', {
        query: query.trim(),
        category,
        topN: 6,
      });
      if (res?.success === false) throw new Error(res.error || 'Search failed');
      setHits(res?.hits || []);
      if (!res?.hits?.length) setMsg('No matching memories yet — click "Sync Brand Memory" first to index your content.');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function askBrain() {
    if (!brainQ.trim()) return;
    setBusy(true);
    setMsg('');
    try {
      const res = await invoke<{ success?: boolean; answer?: string; citations?: string[]; error?: string }>('ask-pinecone-brain', {
        question: brainQ.trim(),
      });
      if (!res?.success) throw new Error(res?.error || 'Assistant unavailable');
      setBrainAnswer(res.answer || '');
      setBrainCitations(res.citations || []);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <DataPanel title={title || (compact ? 'Imperial Smart Memory Search' : 'Social Imperialism Smart Memory & Blueprint Brain')} live>
      <p className="settings-panel-desc">
        {compact
          ? 'Search your brand library and saved content by meaning — automatically powers on-brand AI replies.'
          : 'Private per-brand semantic memory for AI replies, Content Library, Prompt Vault, duplicate checks, and Blueprint Q&A.'}
      </p>

      <SparkRow items={[
        { label: 'Smart Memory', value: status.indexReady ? 'Connected' : (status.configured ? (status.indexState || 'Initializing') : 'Not configured'), status: status.indexReady ? 'ok' : 'warn' },
        { label: 'Brand Memories', value: status.brandRecords ?? 0 },
        { label: 'Blueprint Guides', value: status.assistantFileCount ?? 0, status: status.assistantReady ? 'ok' : 'warn' },
      ]} />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 220 }}
          placeholder={category === 'library' ? 'Search library by idea (e.g. "customer testimonials", "pricing objections")…' : 'Search your brand memory by meaning…'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && runSearch()}
        />
        <button type="button" className="btn primary" onClick={runSearch} disabled={busy || !query.trim()}>
          {busy ? 'Working…' : 'Search by Meaning'}
        </button>
        <button type="button" className="btn" onClick={syncBrandMemory} disabled={busy}>
          Sync Brand Memory
        </button>
        {!compact && (
          <button type="button" className="btn" onClick={refresh} disabled={busy}>
            Refresh
          </button>
        )}
      </div>

      {hits.length > 0 && (
        <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
          {hits.map((h) => (
            <div key={h.id} className="post-card" style={{ fontSize: '0.84rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                <strong>{h.title || h.category}</strong>
                <span style={{ color: '#38bdf8', fontSize: '0.78rem' }}>{h.category} · {Math.round(h.score * 100)}% match</span>
              </div>
              <p style={{ margin: 0, color: '#cbd5e1' }}>{h.text.slice(0, 260)}{h.text.length > 260 ? '…' : ''}</p>
            </div>
          ))}
        </div>
      )}

      {!compact && (
        <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid rgba(148,163,184,0.16)' }}>
          <p style={{ margin: '0 0 8px', fontSize: '0.85rem', color: '#94a3b8' }}>
            Ask the <strong>Social Imperialism Blueprint Brain</strong> (trained on your {status.assistantFileCount || 46} guidebook files):
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 220 }}
              placeholder="Ask anything about Social Imperialism features, rules, or workflows…"
              value={brainQ}
              onChange={(e) => setBrainQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && askBrain()}
            />
            <button type="button" className="btn" onClick={askBrain} disabled={busy || !brainQ.trim()}>
              Ask Blueprint Brain
            </button>
          </div>
          {brainAnswer && (
            <div className="post-card" style={{ marginTop: 10, fontSize: '0.85rem', whiteSpace: 'pre-wrap' }}>
              <div>{brainAnswer}</div>
              {brainCitations.length > 0 && (
                <div style={{ marginTop: 8, fontSize: '0.76rem', color: '#38bdf8' }}>
                  Sources: {brainCitations.join(' · ')}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {msg && <p style={{ marginTop: 10, color: '#94a3b8', fontSize: '0.84rem' }}>{msg}</p>}
    </DataPanel>
  );
}
