'use client';

import { useState } from 'react';
import { invoke } from '@/lib/api';

type VoiceFlag = { tier: string; phrase: string; count: number; suggestion: string };
type VoiceAudit = {
  success?: boolean;
  score: number;
  grade: string;
  wordCount: number;
  sentenceCount: number;
  aiFlags: VoiceFlag[];
  clarityEdits: VoiceFlag[];
  uniformRhythm: boolean;
  rhythmNote: string;
  error?: string;
};

type HumanizeResult = {
  success?: boolean;
  rewritten: string;
  summary: string;
  beforeScore: number;
  afterScore: number;
  improvedBy: number;
  afterAudit?: VoiceAudit;
  error?: string;
};

type Props = {
  text: string;
  context?: 'linkedin' | 'casual' | 'blog' | 'email' | 'quora';
  compact?: boolean;
  onApplyRewrite?: (rewritten: string) => void;
};

function scoreColor(score: number) {
  if (score >= 85) return '#34d399';
  if (score >= 65) return '#fbbf24';
  return '#f87171';
}

export function HumanVoiceGuardPanel({ text, context = 'linkedin', compact = false, onApplyRewrite }: Props) {
  const [profile, setProfile] = useState(context);
  const [audit, setAudit] = useState<VoiceAudit | null>(null);
  const [rewrite, setRewrite] = useState<HumanizeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  async function runAudit() {
    if (!text.trim()) {
      setStatus('Write or paste some text above first.');
      return;
    }
    setLoading(true);
    setStatus('');
    try {
      const res = await invoke<VoiceAudit>('audit-human-voice', { text, context: profile });
      if (!res?.success) throw new Error(res?.error || 'Could not audit voice');
      setAudit(res);
      setRewrite(null);
      setStatus(`Human Voice Score: ${res.score}/100 — ${res.grade}`);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function runHumanize() {
    if (!text.trim()) {
      setStatus('Write or paste some text above first.');
      return;
    }
    setLoading(true);
    setStatus('Removing robotic AI patterns while keeping your brand voice…');
    try {
      const res = await invoke<HumanizeResult>('humanize-copy', { text, context: profile });
      if (!res?.success || !res.rewritten) throw new Error(res?.error || 'Could not humanize copy');
      setRewrite(res);
      if (res.afterAudit) setAudit(res.afterAudit);
      setStatus(`Humanized! Voice score: ${res.beforeScore} → ${res.afterScore}/100.`);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="post-card"
      style={{
        marginTop: 10,
        marginBottom: 10,
        borderColor: 'rgba(16, 185, 129, 0.35)',
        padding: compact ? '10px 12px' : '14px 16px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#34d399', marginRight: 6 }}>HUMAN VOICE GUARD</span>
          <strong style={{ fontSize: '0.88rem' }}>Remove Robotic AI Tells</strong>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="input"
            value={profile}
            onChange={(e) => setProfile(e.target.value as typeof profile)}
            style={{ width: 'auto', padding: '4px 8px', fontSize: '0.78rem' }}
          >
            <option value="linkedin">LinkedIn</option>
            <option value="casual">X / Reddit (Casual)</option>
            <option value="quora">Quora Answer</option>
            <option value="email">Email / DM</option>
            <option value="blog">Blog / Article</option>
          </select>
          <button type="button" className="btn" style={{ fontSize: '0.78rem', padding: '5px 10px' }} onClick={runAudit} disabled={loading}>
            Check Voice Score
          </button>
          <button type="button" className="btn primary" style={{ fontSize: '0.78rem', padding: '5px 10px' }} onClick={runHumanize} disabled={loading}>
            {loading ? 'Polishing…' : '1-Click Humanize'}
          </button>
        </div>
      </div>

      {status && (
        <p style={{ margin: '8px 0 0', fontSize: '0.82rem', color: '#cbd5e1' }}>{status}</p>
      )}

      {audit && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(148,163,184,0.2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '1.1rem', fontWeight: 800, color: scoreColor(audit.score) }}>
              {audit.score}/100
            </span>
            <span className="badge" style={{ color: scoreColor(audit.score) }}>{audit.grade}</span>
            <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>{audit.rhythmNote}</span>
          </div>

          {(audit.aiFlags.length > 0 || audit.clarityEdits.length > 0) && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              {audit.aiFlags.slice(0, 8).map((f, i) => (
                <span key={`ai_${i}`} className="badge" style={{ color: '#fca5a5', borderColor: 'rgba(248,113,113,0.4)' }}>
                  &ldquo;{f.phrase}&rdquo; → {f.suggestion}
                </span>
              ))}
              {audit.clarityEdits.slice(0, 4).map((f, i) => (
                <span key={`cl_${i}`} className="badge" style={{ color: '#fcd34d', borderColor: 'rgba(251,191,36,0.4)' }}>
                  Clarity: &ldquo;{f.phrase}&rdquo; → {f.suggestion}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {rewrite && (
        <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 8, background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
            <strong style={{ fontSize: '0.84rem', color: '#34d399' }}>
              Humanized Version ({rewrite.beforeScore} → {rewrite.afterScore}/100)
            </strong>
            <div style={{ display: 'flex', gap: 6 }}>
              {onApplyRewrite && (
                <button
                  type="button"
                  className="btn primary"
                  style={{ fontSize: '0.76rem', padding: '4px 10px' }}
                  onClick={() => {
                    onApplyRewrite(rewrite.rewritten);
                    setStatus('Applied humanized copy to your draft!');
                  }}
                >
                  Apply to Draft
                </button>
              )}
              <button
                type="button"
                className="btn"
                style={{ fontSize: '0.76rem', padding: '4px 10px' }}
                onClick={() => {
                  navigator.clipboard?.writeText(rewrite.rewritten).catch(() => {});
                  setStatus('Copied humanized copy.');
                }}
              >
                Copy
              </button>
            </div>
          </div>
          <p style={{ margin: '0 0 6px', fontSize: '0.78rem', color: '#94a3b8' }}>{rewrite.summary}</p>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '0.84rem', color: '#f8fafc', margin: 0, lineHeight: 1.45 }}>
            {rewrite.rewritten}
          </pre>
        </div>
      )}
    </div>
  );
}
