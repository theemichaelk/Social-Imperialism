'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

type Provider = { id: string; kind: string; label: string; env: string[]; cli: string | null; mcp: string | null; ready: boolean };
type Genre = { genreId: string; label: string; pipeline: string; status: 'ready' | 'fallback' | 'blocked'; message: string; mcpTools: string[] };
type Tab = { id: string; label: string; endpoint: string; summary: { total: number; ready: number; fallback: number; blocked: number }; genres: Genre[] };
type Report = { tabs: Tab[]; providers: Provider[]; missingEnv: string[] };

const COLOR: Record<string, string> = { ready: '#34d399', fallback: '#fcd34d', blocked: '#f87171' };

export default function AdminVideoGenresPanel() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      setReport((await apiFetch('/api/admin/video-genres')) as unknown as Report);
    } catch (e: any) {
      setError(e?.message || 'Could not load video genre readiness.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <section style={{ marginTop: 16, padding: 16, borderRadius: 14, border: '1px solid rgba(56,189,248,0.2)', background: 'rgba(2,6,23,0.55)', display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <strong style={{ color: '#f8fafc' }}>Video Genre Readiness (6 tabs)</strong>
        <button type="button" onClick={() => void load()} style={{ fontSize: 12 }}>Refresh</button>
      </div>
      {error && <div style={{ color: '#f87171', fontSize: 12 }}>{error}</div>}
      {report && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
            {report.providers.map((p) => (
              <div key={p.id} style={{ padding: 8, borderRadius: 8, background: 'rgba(15,23,42,0.7)', fontSize: 11.5 }}>
                <div style={{ color: p.ready ? COLOR.ready : COLOR.fallback, fontWeight: 600 }}>{p.ready ? '● ' : '○ '}{p.label}</div>
                <div style={{ color: '#94a3b8' }}>{p.kind.toUpperCase()}{p.cli ? ' · ' + p.cli : ''}{p.mcp ? ' · ' + p.mcp : ''}</div>
                <code style={{ color: '#cbd5e1', fontSize: 10.5, wordBreak: 'break-all' }}>{p.env.join(' / ')}</code>
              </div>
            ))}
          </div>
          {report.missingEnv.length > 0 && (
            <div style={{ fontSize: 12, color: '#fcd34d' }}>Not configured: {report.missingEnv.join(', ')}</div>
          )}
          {report.tabs.map((t) => (
            <div key={t.id} style={{ borderTop: '1px solid rgba(148,163,184,0.15)', paddingTop: 8 }}>
              <button type="button" onClick={() => setOpen(open === t.id ? '' : t.id)} style={{ background: 'none', border: 0, color: '#e2e8f0', cursor: 'pointer', padding: 0, fontSize: 13 }}>
                {open === t.id ? '▾' : '▸'} {t.label} — {t.summary.ready} ready · {t.summary.fallback} fallback · {t.summary.blocked} blocked
              </button>
              {open === t.id && (
                <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
                  {t.genres.map((g) => (
                    <div key={g.genreId} style={{ fontSize: 12 }}>
                      <span style={{ color: COLOR[g.status], fontWeight: 600 }}>{g.label}</span>
                      <span style={{ color: '#94a3b8' }}> · {g.pipeline} · MCP: {g.mcpTools.join(', ')}</span>
                      <div style={{ color: '#cbd5e1' }}>{g.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
