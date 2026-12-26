'use client';

import { useMemo, useState } from 'react';
import { invoke, getToken } from '@/lib/api';

type Catalog = {
  formats?: string[];
  genres?: Array<{ id: string; aspectRatio: string; noMusic?: boolean }>;
  ffmpeg?: boolean;
};

const FORMAT_LABELS: Record<string, string> = {
  tier_list: 'Tier List',
  grid_cutout: 'Grid and Cutout',
  broll_grid: 'B-roll Grid',
  green_screen: 'Green Screen',
  do_dont: "Do and Don't",
  two_column: 'Two Column',
  three_column: 'Three Column',
  logo_list: 'Logo List',
  this_or_that: 'This or That',
  popout_card: 'Pop-out Card',
  split_screen: 'Split Screen',
  long_list: 'Long List',
};

export function VideoCreatorPanel({ catalog, onRendered }: { catalog: Catalog | null; onRendered?: () => void }) {
  const formats = catalog?.formats || Object.keys(FORMAT_LABELS);
  const genres = catalog?.genres || [];
  const [topic, setTopic] = useState('How a neighborhood bakery doubled weekend orders');
  const [script, setScript] = useState('Fresh bread at 6am. A simple preorder link. Weekend pickup that feels personal.');
  const [format, setFormat] = useState('popout_card');
  const [genreId, setGenreId] = useState('explainer');
  const [gender, setGender] = useState('female');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [plan, setPlan] = useState<{ formatPlan?: { title?: string; passages?: string[] }; templates?: Array<{ name: string }>; compliance?: { gatePassed?: boolean; universalScore?: number } } | null>(null);
  const [videoUrl, setVideoUrl] = useState('');

  const genreOptions = useMemo(() => [{ id: 'explainer', aspectRatio: '9:16' }, ...genres], [genres]);

  async function previewPlan() {
    setBusy(true);
    setStatus('Planning with production skills…');
    try {
      const result = await invoke<typeof plan>('plan-video-production', { topic, script, format, genreId, presenterGender: gender });
      setPlan(result);
      setStatus('Plan ready. Review the passages, then render.');
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function renderVideo() {
    setBusy(true);
    setStatus('Rendering a real mixed-media video…');
    try {
      const started = await invoke<{ success?: boolean; jobId?: string; error?: string; status?: string }>('render-video-production', {
        topic, script, format, genreId, presenterGender: gender, preview: true,
      });
      if (!started.success || !started.jobId) throw new Error(started.error || 'Render failed');
      let result: { success?: boolean; jobId?: string; error?: string; plan?: typeof plan; status?: string } | null = null;
      for (let i = 0; i < 40; i += 1) {
        await new Promise((r) => setTimeout(r, 1500));
        try {
          result = await invoke('get-video-production-job', { jobId: started.jobId });
        } catch {
          continue;
        }
        if (result?.status === 'complete' || result?.status === 'error' || result?.success === false) break;
        setStatus(`Rendering… ${Math.min(95, 10 + i * 2)}%`);
      }
      if (!result || result.status === 'error' || result.success === false) throw new Error(result?.error || 'Render failed');
      setPlan(result.plan || plan);
      const token = getToken();
      const res = await fetch(`/api/video-production/media/${started.jobId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const blob = await res.blob();
        setVideoUrl(URL.createObjectURL(blob));
      }
      setStatus('Video ready. Open Editor to trim, caption, and export again.');
      onRendered?.();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="video-creator card">
      <h2>Video Creator</h2>
      <p className="muted">Pick a filled format and genre. The studio reads the skill rulebooks, fills every card with your topic, and renders a real video.</p>
      {!catalog?.ffmpeg && <p className="error">The video renderer is not installed on this machine yet. Planning still works.</p>}

      <label className="ac-label" htmlFor="vc-topic">Topic</label>
      <input id="vc-topic" className="input" value={topic} onChange={(e) => setTopic(e.target.value)} />

      <label className="ac-label" htmlFor="vc-script">Script</label>
      <textarea id="vc-script" className="input" rows={4} value={script} onChange={(e) => setScript(e.target.value)} />

      <div className="video-creator-picks">
        <div>
          <span className="ac-label">Format</span>
          <div className="video-chip-grid">
            {formats.map((id) => (
              <button key={id} type="button" className={`btn ${format === id ? 'primary' : ''}`} onClick={() => setFormat(id)}>
                {FORMAT_LABELS[id] || id}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="ac-label" htmlFor="vc-genre">Genre studio</label>
          <select id="vc-genre" className="input" value={genreId} onChange={(e) => setGenreId(e.target.value)}>
            {genreOptions.map((g) => (
              <option key={g.id} value={g.id}>{g.id.replace(/_/g, ' ')} · {g.aspectRatio}{g.noMusic ? ' · no music' : ''}</option>
            ))}
          </select>
          <label className="ac-label" htmlFor="vc-gender">Presenter voice</label>
          <select id="vc-gender" className="input" value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="female">Female presenter</option>
            <option value="male">Male presenter</option>
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <button type="button" className="btn" disabled={busy} onClick={previewPlan}>Plan video</button>
        <button type="button" className="btn primary" disabled={busy} onClick={renderVideo}>{busy ? 'Working…' : 'Render video'}</button>
      </div>
      {status && <p className="muted" style={{ marginTop: 8 }}>{status}</p>}

      {plan?.formatPlan && (
        <div className="video-plan-preview">
          <h3>{plan.formatPlan.title}</h3>
          <ul>{(plan.formatPlan.passages || []).map((p) => <li key={p}>{p}</li>)}</ul>
          <p className="muted">Templates: {(plan.templates || []).map((t) => t.name).join(' · ')}</p>
          {plan.compliance && <p>Platform score {plan.compliance.universalScore} · {plan.compliance.gatePassed ? 'Ready' : 'Review'}</p>}
        </div>
      )}

      {videoUrl && (
        <video className="video-preview-player" src={videoUrl} controls playsInline />
      )}
    </div>
  );
}
