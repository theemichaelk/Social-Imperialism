'use client';

import { useState } from 'react';
import { invoke } from '@/lib/api';
import { DataPanel } from '@/components/DashboardViz';

type DiagnosisPhase = {
  phase: number;
  title: string;
  summary?: string;
  recentErrorsCount?: number;
  rootCause?: string;
  pastSimilarFixes?: Array<{ text: string; score?: number }>;
  steps?: string[];
  preventionRule?: string;
  savedToPinecone?: boolean;
};

type DiagnosisResult = {
  success?: boolean;
  module?: string;
  symptom?: string;
  phases?: DiagnosisPhase[];
  diagnosedAt?: string;
  error?: string;
};

const MODULES = [
  'Platform',
  'AI & Content',
  'Publishing & Accounts',
  'Keyword Discovery',
  'Calendar & Automation',
  'Imperial Smart Memory',
  'Billing & Login',
];

export function FourPhaseDiagnosisPanel({ onCompleted }: { onCompleted?: () => void }) {
  const [moduleName, setModuleName] = useState('Platform');
  const [symptom, setSymptom] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DiagnosisResult | null>(null);
  const [error, setError] = useState('');

  async function runDiagnosis() {
    if (!symptom.trim()) {
      setError('Describe what happened or which area feels stuck first.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await invoke<DiagnosisResult>('run-four-phase-diagnosis', {
        module: moduleName,
        symptom: symptom.trim(),
      });
      if (!res?.success || !Array.isArray(res.phases)) {
        throw new Error(res?.error || 'Could not complete diagnosis');
      }
      setResult(res);
      if (onCompleted) onCompleted();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <DataPanel title="4-Phase Root-Cause Diagnosis (THEE_MICHAEL Self-Heal)" live>
      <p className="settings-panel-desc" style={{ marginTop: 0 }}>
        Instead of guessing fixes, trace any issue through 4 verified steps: Reproduce, Root-Cause Trace (checking past fixes stored in Imperial Smart Memory), Verified Fix Plan, and Prevention Rule.
      </p>

      <div className="grid grid-3" style={{ gap: 10, marginBottom: 12 }}>
        <div>
          <label className="ac-label">Area / Feature</label>
          <select className="input" value={moduleName} onChange={(e) => setModuleName(e.target.value)}>
            {MODULES.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>
        <div style={{ gridColumn: 'span 2' }}>
          <label className="ac-label">What went wrong?</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              value={symptom}
              onChange={(e) => setSymptom(e.target.value)}
              placeholder="e.g. Scheduled LinkedIn post stayed pending, or keyword search returned 0 results"
              onKeyDown={(e) => { if (e.key === 'Enter') runDiagnosis(); }}
            />
            <button type="button" className="btn primary" onClick={runDiagnosis} disabled={loading} style={{ whiteSpace: 'nowrap' }}>
              {loading ? 'Tracing…' : 'Run 4-Phase Diagnosis'}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="post-card" style={{ borderColor: '#f87171', marginBottom: 12 }}>
          <p style={{ margin: 0, color: '#fca5a5', fontSize: '0.86rem' }}>{error}</p>
        </div>
      )}

      {result?.phases && (
        <div className="grid grid-2" style={{ gap: 12, marginTop: 8 }}>
          {result.phases.map((p) => (
            <div key={p.phase} className="post-card" style={{ borderColor: 'rgba(56, 189, 248, 0.3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <strong style={{ fontSize: '0.9rem', color: '#38bdf8' }}>
                  Phase {p.phase}: {p.title}
                </strong>
                {p.phase === 4 && (
                  <span className="badge" style={{ color: p.savedToPinecone ? '#34d399' : '#94a3b8' }}>
                    {p.savedToPinecone ? 'Saved to Self-Heal Memory' : 'Saved Locally'}
                  </span>
                )}
              </div>

              {p.summary && (
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#e2e8f0', lineHeight: 1.45 }}>{p.summary}</p>
              )}

              {p.rootCause && (
                <>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: '#e2e8f0', lineHeight: 1.45 }}>{p.rootCause}</p>
                  {p.pastSimilarFixes && p.pastSimilarFixes.length > 0 && (
                    <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(148,163,184,0.2)' }}>
                      <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginBottom: 4 }}>
                        Similar past fixes recalled from Self-Heal Memory:
                      </div>
                      {p.pastSimilarFixes.map((m, idx) => (
                        <div key={idx} style={{ fontSize: '0.78rem', color: '#cbd5e1', marginBottom: 4 }}>
                          • {m.text.slice(0, 160)}{m.text.length > 160 ? '…' : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {Array.isArray(p.steps) && p.steps.length > 0 && (
                <ol style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.84rem', color: '#e2e8f0', lineHeight: 1.5 }}>
                  {p.steps.map((s, idx) => (
                    <li key={idx} style={{ marginBottom: 4 }}>{s}</li>
                  ))}
                </ol>
              )}

              {p.preventionRule && (
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#a7f3d0', lineHeight: 1.45 }}>
                  {p.preventionRule}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </DataPanel>
  );
}
