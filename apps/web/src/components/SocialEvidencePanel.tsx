'use client';

import { useState } from 'react';
import { invoke } from '@/lib/api';

type EvidenceClaim = {
  claim: string;
  evidenceIds: string[];
  author?: string;
  url?: string;
  interpretation: string;
  limitation: string;
};

type EvidenceReport = {
  success?: boolean;
  topic?: string;
  counts?: {
    discovered: number;
    uniqueInspected: number;
    duplicatesGrouped: number;
    platforms: string[];
  };
  executiveSummary?: string;
  claims?: EvidenceClaim[];
  recommendedAngles?: string[];
  accessGaps?: string[];
  error?: string;
};

export function SocialEvidencePanel({ source = 'all', defaultTopic = '' }: { source?: 'all' | 'feed' | 'reddit' | 'quora'; defaultTopic?: string }) {
  const [topic, setTopic] = useState(defaultTopic);
  const [report, setReport] = useState<EvidenceReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  async function runReport() {
    setLoading(true);
    setStatus('Inspecting discovered conversations, grouping duplicates, and verifying citations…');
    try {
      const res = await invoke<EvidenceReport>('build-social-evidence-report', {
        topic: topic.trim() || undefined,
        source,
      });
      if (!res?.success) throw new Error(res?.error || 'Could not build research brief');
      setReport(res);
      setStatus(`Brief ready — inspected ${res.counts?.uniqueInspected ?? 0} unique source(s), grouped ${res.counts?.duplicatesGrouped ?? 0} duplicate(s).`);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card" style={{ marginBottom: '1rem', borderColor: 'rgba(251, 191, 36, 0.35)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#fbbf24', marginBottom: 6 }}>CITED SOCIAL EVIDENCE RESEARCH</span>
          <h3 style={{ margin: '4px 0' }}>Turn Real Posts Into a Verified Research Brief</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Deduplicates reposts, ties every takeaway to an observed post ID, and flags access gaps honestly so you never guess what your audience is saying.
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 220 }}
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Optional focus topic (e.g. pricing frustrations, onboarding, AI tools)"
          onKeyDown={(e) => { if (e.key === 'Enter') runReport(); }}
        />
        <button type="button" className="btn primary" onClick={runReport} disabled={loading}>
          {loading ? 'Analyzing Sources…' : 'Build Cited Research Brief'}
        </button>
      </div>

      {status && <p className="settings-panel-desc" style={{ marginTop: 8, color: '#cbd5e1' }}>{status}</p>}

      {report && (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <span className="badge">Discovered: {report.counts?.discovered ?? 0}</span>
            <span className="badge" style={{ color: '#34d399' }}>Unique Inspected: {report.counts?.uniqueInspected ?? 0}</span>
            <span className="badge" style={{ color: '#fbbf24' }}>Duplicates Grouped: {report.counts?.duplicatesGrouped ?? 0}</span>
            {report.counts?.platforms?.length ? (
              <span className="badge">Platforms: {report.counts.platforms.join(', ')}</span>
            ) : null}
          </div>

          <div className="post-card" style={{ marginBottom: 10 }}>
            <p style={{ margin: 0, fontSize: '0.88rem', color: '#f8fafc', lineHeight: 1.5 }}>{report.executiveSummary}</p>
          </div>

          {Array.isArray(report.claims) && report.claims.length > 0 && (
            <div className="grid grid-2" style={{ gap: 10, marginBottom: 10 }}>
              {report.claims.map((c, idx) => (
                <div key={idx} className="post-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <span className="badge" style={{ color: '#38bdf8' }}>{(c.evidenceIds || []).join(', ')}</span>
                    {c.url ? (
                      <a href={c.url} target="_blank" rel="noreferrer" style={{ fontSize: '0.76rem', color: '#38bdf8' }}>
                        Open Source →
                      </a>
                    ) : (
                      <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>{c.author || 'Captured text'}</span>
                    )}
                  </div>
                  <p style={{ margin: '0 0 6px', fontSize: '0.84rem', color: '#f8fafc', lineHeight: 1.45 }}>
                    <strong>What they said:</strong> {c.claim}
                  </p>
                  <p style={{ margin: '0 0 4px', fontSize: '0.8rem', color: '#cbd5e1' }}>
                    <strong>Brand takeaway:</strong> {c.interpretation}
                  </p>
                  <p style={{ margin: 0, fontSize: '0.74rem', color: '#94a3b8' }}>
                    Limit: {c.limitation}
                  </p>
                </div>
              ))}
            </div>
          )}

          {Array.isArray(report.recommendedAngles) && report.recommendedAngles.length > 0 && (
            <div className="post-card" style={{ marginBottom: 10 }}>
              <strong style={{ fontSize: '0.86rem', color: '#34d399' }}>Recommended Content &amp; Reply Angles</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: '1.1rem', fontSize: '0.83rem', color: '#e2e8f0', lineHeight: 1.5 }}>
                {report.recommendedAngles.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
          )}

          {Array.isArray(report.accessGaps) && report.accessGaps.length > 0 && (
            <div className="post-card" style={{ borderColor: 'rgba(148,163,184,0.3)' }}>
              <strong style={{ fontSize: '0.82rem', color: '#94a3b8' }}>Collection Notes &amp; Access Gaps</strong>
              <ul style={{ margin: '4px 0 0', paddingLeft: '1.1rem', fontSize: '0.78rem', color: '#94a3b8' }}>
                {report.accessGaps.map((g, i) => <li key={i}>{g}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
