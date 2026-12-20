'use client';

import { useState } from 'react';
import Link from 'next/link';
import { invoke } from '@/lib/api';

type GrowthStory = {
  success?: boolean;
  brand?: string;
  headline?: string;
  narrative?: string;
  biggestWin?: string;
  biggestBottleneck?: string;
  weeklyMoves?: Array<{ title: string; detail: string; href: string }>;
  salesFollowUpTemplate?: string;
  followUpHumanScore?: number;
  error?: string;
};

export function WeeklyGrowthStoryPanel() {
  const [story, setStory] = useState<GrowthStory | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  async function generate() {
    setLoading(true);
    setStatus('Reading your live workspace numbers and writing your plain-English Weekly Growth Story…');
    try {
      const res = await invoke<GrowthStory>('generate-weekly-growth-story');
      if (!res?.success) throw new Error(res?.error || 'Could not generate growth story');
      setStory(res);
      setStatus('');
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card" style={{ marginBottom: '1rem', borderColor: 'rgba(16, 185, 129, 0.35)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#34d399', marginBottom: 4 }}>WEEKLY GROWTH STORY &amp; SALES FOLLOW-UP</span>
          <h3 style={{ margin: '4px 0 2px' }}>{story?.headline || 'Plain-English Weekly Executive Briefing'}</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Turns your live dashboard stats into a clear 2-minute action story plus a human-sounding lead follow-up message.
          </p>
        </div>
        <button type="button" className="btn primary" onClick={generate} disabled={loading}>
          {loading ? 'Writing Brief…' : story ? 'Refresh Weekly Story' : 'Generate Weekly Growth Story'}
        </button>
      </div>

      {status && <p className="settings-panel-desc" style={{ marginTop: 8, color: '#cbd5e1' }}>{status}</p>}

      {story && (
        <div style={{ marginTop: 12 }}>
          <div className="post-card" style={{ marginBottom: 10 }}>
            <p style={{ margin: 0, fontSize: '0.9rem', color: '#f8fafc', lineHeight: 1.55 }}>{story.narrative}</p>
          </div>

          <div className="grid grid-2" style={{ gap: 10, marginBottom: 10 }}>
            <div className="post-card" style={{ borderColor: 'rgba(16, 185, 129, 0.35)' }}>
              <div style={{ fontSize: '0.72rem', color: '#34d399', fontWeight: 700, marginBottom: 4 }}>BIGGEST WIN</div>
              <p style={{ margin: 0, fontSize: '0.84rem', color: '#e2e8f0' }}>{story.biggestWin}</p>
            </div>
            <div className="post-card" style={{ borderColor: 'rgba(251, 191, 36, 0.35)' }}>
              <div style={{ fontSize: '0.72rem', color: '#fbbf24', fontWeight: 700, marginBottom: 4 }}>WHAT TO FIX NEXT</div>
              <p style={{ margin: 0, fontSize: '0.84rem', color: '#e2e8f0' }}>{story.biggestBottleneck}</p>
            </div>
          </div>

          {Array.isArray(story.weeklyMoves) && story.weeklyMoves.length > 0 && (
            <div className="grid grid-3" style={{ gap: 10, marginBottom: 10 }}>
              {story.weeklyMoves.map((m, idx) => (
                <div key={idx} className="post-card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: '0.72rem', color: '#38bdf8', fontWeight: 700 }}>MOVE #{idx + 1}</div>
                  <strong style={{ fontSize: '0.86rem' }}>{m.title}</strong>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#94a3b8', flex: 1 }}>{m.detail}</p>
                  <Link href={m.href || '/dashboard'} className="btn" style={{ fontSize: '0.76rem', padding: '5px 10px', textAlign: 'center' }}>
                    Open Tool →
                  </Link>
                </div>
              ))}
            </div>
          )}

          {story.salesFollowUpTemplate && (
            <div className="post-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                <strong style={{ fontSize: '0.86rem' }}>Ready-to-Send Warm Lead Follow-Up</strong>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {typeof story.followUpHumanScore === 'number' && (
                    <span className="badge" style={{ color: '#34d399' }}>Human Voice: {story.followUpHumanScore}/100</span>
                  )}
                  <button
                    type="button"
                    className="btn"
                    style={{ fontSize: '0.76rem', padding: '4px 10px' }}
                    onClick={() => {
                      navigator.clipboard?.writeText(story.salesFollowUpTemplate || '').catch(() => {});
                      setStatus('Follow-up message copied to clipboard.');
                    }}
                  >
                    Copy Message
                  </button>
                </div>
              </div>
              <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '0.83rem', color: '#e2e8f0', margin: 0, lineHeight: 1.5 }}>
                {story.salesFollowUpTemplate}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
