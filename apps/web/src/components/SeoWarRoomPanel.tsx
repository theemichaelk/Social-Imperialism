'use client';

import { useEffect, useState } from 'react';
import { invoke } from '@/lib/api';

type SeoSpecialist = {
  id: string;
  name: string;
  category: string;
  tagline: string;
  placeholder: string;
};

type SpecialistOutput = {
  success?: boolean;
  specialist?: { id: string; name: string; category: string };
  headline?: string;
  summary?: string;
  deliverables?: string[];
  readyToUseCopy?: string;
  nextActions?: string[];
  humanVoiceScore?: number;
  error?: string;
};

export function SeoWarRoomPanel() {
  const [specialists, setSpecialists] = useState<SeoSpecialist[]>([]);
  const [selectedId, setSelectedId] = useState('seo-snippet-hunter');
  const [input, setInput] = useState('');
  const [result, setResult] = useState<SpecialistOutput | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    invoke<{ success?: boolean; specialists?: SeoSpecialist[] }>('list-seo-specialists')
      .then((res) => {
        if (Array.isArray(res?.specialists) && res.specialists.length) {
          setSpecialists(res.specialists);
          setSelectedId((prev) => res.specialists!.some((s) => s.id === prev) ? prev : res.specialists![0].id);
        }
      })
      .catch(() => {});
  }, []);

  const current = specialists.find((s) => s.id === selectedId) || specialists[0];

  async function runSpecialist() {
    if (!input.trim()) {
      setStatus('Enter a topic, keyword, page URL, or draft text first.');
      return;
    }
    setLoading(true);
    setStatus(`Running ${current?.name || 'SEO Specialist'} using your brand voice & Imperial Smart Memory…`);
    try {
      const res = await invoke<SpecialistOutput>('run-seo-specialist', {
        specialistId: selectedId,
        input: input.trim(),
      });
      if (!res?.success) throw new Error(res?.error || 'Specialist run failed');
      setResult(res);
      setStatus(`${res.specialist?.name || 'Specialist'} complete — Human Voice Score: ${res.humanVoiceScore ?? 90}/100.`);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function saveToPromptVault() {
    if (!result?.readyToUseCopy) return;
    try {
      await invoke('save-prompt-vault-item', {
        title: `${result.specialist?.name || 'SEO'}: ${input.slice(0, 48)}`,
        feature: 'seo-tools',
        prompt: result.readyToUseCopy,
        tags: ['seo-war-room', result.specialist?.id || 'seo'],
      });
      setStatus('Saved specialist output to your Prompt Vault!');
    } catch (e) {
      setStatus((e as Error).message);
    }
  }

  return (
    <div className="card" style={{ marginTop: '1.25rem', borderColor: 'rgba(56, 189, 248, 0.35)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#38bdf8', marginBottom: 6 }}>10-SPECIALIST SEO WAR ROOM</span>
          <h3 style={{ margin: '4px 0' }}>AI SEO Specialists Powered by Brand Memory</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Pick a specialist below — from Featured Snippet Hunter to Cannibalization Detector and Content Refresher — and get ready-to-publish deliverables.
          </p>
        </div>
        <span className="badge" style={{ color: '#34d399' }}>{specialists.length || 10} Specialists Ready</span>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
        {specialists.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`btn ${selectedId === s.id ? 'primary' : ''}`}
            style={{ fontSize: '0.78rem', padding: '5px 10px' }}
            onClick={() => { setSelectedId(s.id); setStatus(''); }}
            title={s.tagline}
          >
            {s.name}
          </button>
        ))}
      </div>

      {current && (
        <div className="post-card" style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
            <strong>{current.name}</strong>
            <span className="badge">{current.category}</span>
          </div>
          <p className="settings-panel-desc" style={{ margin: '0 0 10px' }}>{current.tagline}</p>
          <textarea
            className="input"
            rows={3}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={current.placeholder}
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn primary" onClick={runSpecialist} disabled={loading}>
              {loading ? 'Running Specialist…' : `Run ${current.name}`}
            </button>
            {status && <span style={{ fontSize: '0.82rem', color: '#cbd5e1' }}>{status}</span>}
          </div>
        </div>
      )}

      {result && (
        <div className="post-card" style={{ marginTop: 12, borderColor: 'rgba(16, 185, 129, 0.35)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h4 style={{ margin: 0, fontSize: '1rem' }}>{result.headline}</h4>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              {typeof result.humanVoiceScore === 'number' && (
                <span className="badge" style={{ color: '#34d399' }}>Human Voice: {result.humanVoiceScore}/100</span>
              )}
              <button
                type="button"
                className="btn"
                style={{ fontSize: '0.76rem', padding: '4px 10px' }}
                onClick={() => {
                  navigator.clipboard?.writeText(result.readyToUseCopy || '').catch(() => {});
                  setStatus('Copied ready-to-use SEO block.');
                }}
              >
                Copy Copy Block
              </button>
              <button type="button" className="btn primary" style={{ fontSize: '0.76rem', padding: '4px 10px' }} onClick={saveToPromptVault}>
                Save to Prompt Vault
              </button>
            </div>
          </div>

          <p style={{ margin: '8px 0 12px', fontSize: '0.88rem', color: '#e2e8f0', lineHeight: 1.5 }}>
            {result.summary}
          </p>

          <div className="grid grid-2" style={{ gap: 12 }}>
            <div>
              <strong style={{ fontSize: '0.84rem', color: '#38bdf8' }}>Key Deliverables</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: '1.1rem', fontSize: '0.83rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                {(result.deliverables || []).map((d, i) => <li key={i} style={{ marginBottom: 4 }}>{d}</li>)}
              </ul>
            </div>
            <div>
              <strong style={{ fontSize: '0.84rem', color: '#34d399' }}>Next Moves</strong>
              <ol style={{ margin: '6px 0 0', paddingLeft: '1.1rem', fontSize: '0.83rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                {(result.nextActions || []).map((a, i) => <li key={i} style={{ marginBottom: 4 }}>{a}</li>)}
              </ol>
            </div>
          </div>

          {result.readyToUseCopy && (
            <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 8, background: 'rgba(15, 23, 42, 0.7)', border: '1px solid rgba(148,163,184,0.2)' }}>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginBottom: 6 }}>READY-TO-USE CONTENT BLOCK</div>
              <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '0.84rem', color: '#f8fafc', margin: 0, lineHeight: 1.5 }}>
                {result.readyToUseCopy}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
