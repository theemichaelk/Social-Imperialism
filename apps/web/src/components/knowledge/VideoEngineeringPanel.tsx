'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

type Genre = { id: string; name: string; midAsl: number; target3sHoldPct: number };
type Pacing = {
  genre: string; durationSec: number; estTotalCuts: number; aRollSec: number; bRollSec: number;
  targetAslSec: number; genreHookWindowSec: number; target3sHoldPct: number; expectedCompletionPct: number; hookArchetype: string;
};
type Beat = { index: number; startSec: number; endSec: number; phase: string; visual: string; audio: string };
type ShotSheet = { title: string; durationSec: number; aspectRatio: string; beats: Beat[] };
type Score = { verdict?: string; originalityScore?: number; universalScore?: number; platformsPassed?: number; totalPlatforms?: number; failingPlatforms?: Array<{ platform: string; requiredFixes: string[] }>; engineVerdict?: string };
type Triage = { healthy: boolean; diagnostics: Array<{ anomaly: string; severity: string; fix: string }>; recommendedAction?: string; completionTargetPct?: number };
type Technique = { id: string; domain: string; technique: string; specification: string };

const card: React.CSSProperties = { padding: 16, display: 'flex', flexDirection: 'column', gap: 10 };

/** Video Studio: pacing simulator, originality score, pass-everywhere, retention triage, shot sheets and technique picker. */
export function VideoEngineeringPanel() {
  const [genres, setGenres] = useState<Genre[]>([]);
  const [genre, setGenre] = useState('educational_explainer');
  const [duration, setDuration] = useState(60);
  const [platform, setPlatform] = useState('');
  const [pacing, setPacing] = useState<Pacing | null>(null);
  const [score, setScore] = useState<Score | null>(null);
  const [template, setTemplate] = useState('affiliate-45');
  const [topic, setTopic] = useState('');
  const [sheet, setSheet] = useState<ShotSheet | null>(null);
  const [hold3s, setHold3s] = useState(75);
  const [drop15, setDrop15] = useState(20);
  const [finalDrop, setFinalDrop] = useState(10);
  const [sawtooth, setSawtooth] = useState(false);
  const [paid, setPaid] = useState(false);
  const [triage, setTriage] = useState<Triage | null>(null);
  const [techniques, setTechniques] = useState<Technique[]>([]);
  const [domain, setDomain] = useState('all');
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/api/knowledge/packs/genres')
      .then((d) => {
        const items = ((d as { pack?: { items?: Genre[] } }).pack?.items) || [];
        setGenres(items);
      })
      .catch((e) => setError((e as Error).message));
    apiFetch('/api/knowledge/packs/components')
      .then((d) => setTechniques(((d as { pack?: { taxonomy?: Technique[] } }).pack?.taxonomy) || []))
      .catch(() => undefined);
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setError('');
    try { await fn(); } catch (e) { setError((e as Error).message); }
  };

  const planPacing = () => run(async () => {
    const d = await apiFetch('/api/knowledge/pacing', { method: 'POST', body: JSON.stringify({ genre, durationSec: duration, platform: platform || undefined }) });
    setPacing((d as { pacing: Pacing }).pacing);
  });

  const scoreVideo = () => run(async () => {
    const d = await apiFetch('/api/knowledge/pass-everywhere', { method: 'POST', body: JSON.stringify({ genre, durationSec: duration, completionPlatform: platform || undefined }) });
    setScore((d as { result: Score }).result);
  });

  const loadSheet = () => run(async () => {
    const d = await apiFetch('/api/knowledge/shot-sheet', { method: 'POST', body: JSON.stringify({ template, topic }) });
    setSheet((d as { shotSheet: ShotSheet }).shotSheet);
  });

  const runTriage = () => run(async () => {
    const d = await apiFetch('/api/knowledge/triage', { method: 'POST', body: JSON.stringify({ hold3sPct: hold3s, drop0to15sPct: drop15, final10sDropPct: finalDrop, sawtoothMidRoll: sawtooth, isPaidAd: paid, platform: paid ? 'meta' : platform || undefined, durationSec: duration }) });
    setTriage((d as { triage: Triage }).triage);
  });

  const domains = ['all', ...Array.from(new Set(techniques.map((t) => t.domain)))];
  const visibleTechniques = domain === 'all' ? techniques : techniques.filter((t) => t.domain === domain);

  return (
    <section className="card" aria-labelledby="video-engineering-title" data-testid="video-engineering-panel" style={{ padding: 18, marginTop: 16 }}>
      <h2 id="video-engineering-title" style={{ marginTop: 0 }}>Video Engineering: Pacing, Score, Triage & Shot Sheets</h2>
      <p style={{ marginTop: 0, opacity: 0.8 }}>Canonical 10-genre pacing, strictest-overlap platform checks and retention triage. Every output is a draft for the Approval Queue.</p>
      {error && <p role="alert" style={{ color: '#f87171' }}>{error}</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
        <div className="card" style={card}>
          <h3 style={{ margin: 0 }}>Pacing simulator</h3>
          <label>Genre
            <select value={genre} onChange={(e) => setGenre(e.target.value)} aria-label="Genre">
              {genres.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          <label>Duration (seconds)
            <input type="number" min={5} max={43200} value={duration} onChange={(e) => setDuration(Number(e.target.value) || 0)} aria-label="Duration in seconds" />
          </label>
          <label>Platform
            <select value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label="Platform">
              <option value="">Any</option>
              <option value="youtube_shorts">YouTube Shorts</option>
              <option value="tiktok">TikTok</option>
              <option value="instagram_reels">Instagram Reels</option>
              <option value="facebook_reels">Facebook Reels</option>
              <option value="meta paid ads">Meta Paid Ads</option>
            </select>
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn primary" onClick={planPacing}>Plan pacing</button>
            <button type="button" className="btn" onClick={scoreVideo}>Score & pass-everywhere</button>
          </div>
          {pacing && (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>{pacing.genre}: about {pacing.estTotalCuts} cuts at {pacing.targetAslSec}s ASL</li>
              <li>A-roll {pacing.aRollSec}s / B-roll {pacing.bRollSec}s</li>
              <li>Hook window {pacing.genreHookWindowSec}s · 3s hold target {pacing.target3sHoldPct}%</li>
              <li>Completion target {pacing.expectedCompletionPct}%</li>
              <li>Hook archetype: {pacing.hookArchetype}</li>
            </ul>
          )}
          {score && (
            <div>
              <strong>{score.verdict}</strong>
              <p style={{ margin: '4px 0' }}>Originality {score.originalityScore} · Universal {score.universalScore} · Platforms {score.platformsPassed}/{score.totalPlatforms}</p>
              {(score.failingPlatforms || []).map((f) => (
                <p key={f.platform} style={{ margin: '2px 0' }}>{f.platform}: {f.requiredFixes.join(' ')}</p>
              ))}
            </div>
          )}
        </div>

        <div className="card" style={card}>
          <h3 style={{ margin: 0 }}>Retention triage</h3>
          <label>3s hold %<input type="number" value={hold3s} onChange={(e) => setHold3s(Number(e.target.value))} /></label>
          <label>Drop by 15s %<input type="number" value={drop15} onChange={(e) => setDrop15(Number(e.target.value))} /></label>
          <label>Final 10% drop %<input type="number" value={finalDrop} onChange={(e) => setFinalDrop(Number(e.target.value))} /></label>
          <label><input type="checkbox" checked={sawtooth} onChange={(e) => setSawtooth(e.target.checked)} /> Sawtooth mid-roll</label>
          <label><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> Paid social (Meta)</label>
          <button type="button" className="btn primary" onClick={runTriage}>Diagnose retention</button>
          {triage && (
            <div>
              {triage.diagnostics.length === 0 && <p>No anomaly detected.</p>}
              {triage.diagnostics.map((d) => <p key={d.anomaly} style={{ margin: '2px 0' }}><strong>{d.anomaly}</strong> ({d.severity}): {d.fix}</p>)}
              {triage.completionTargetPct != null && <p>Completion target: {triage.completionTargetPct}%</p>}
              {triage.recommendedAction && <p>{triage.recommendedAction}</p>}
            </div>
          )}
        </div>

        <div className="card" style={card}>
          <h3 style={{ margin: 0 }}>Shot sheet templates</h3>
          <label>Template
            <select value={template} onChange={(e) => setTemplate(e.target.value)} aria-label="Shot sheet template">
              <option value="affiliate-45">Blueprint A: 45s affiliate (9:16)</option>
              <option value="howto-90">Blueprint B: 90s dual-angle how-to</option>
            </select>
          </label>
          <label>Topic (optional)<input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={160} /></label>
          <button type="button" className="btn primary" onClick={loadSheet}>Build shot sheet</button>
          {sheet && (
            <div>
              <strong>{sheet.title}</strong>
              <ol style={{ paddingLeft: 18 }}>
                {sheet.beats.map((b) => <li key={b.index}>{b.startSec}-{b.endSec}s · {b.phase}: {b.visual}</li>)}
              </ol>
            </div>
          )}
        </div>

        <div className="card" style={card}>
          <h3 style={{ margin: 0 }}>Technique picker ({techniques.length})</h3>
          <label>Domain
            <select value={domain} onChange={(e) => setDomain(e.target.value)} aria-label="Technique domain">
              {domains.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <ul style={{ margin: 0, paddingLeft: 18, maxHeight: 260, overflow: 'auto' }}>
            {visibleTechniques.map((t) => <li key={t.id}><strong>{t.technique}</strong>: {t.specification}</li>)}
          </ul>
        </div>
      </div>
    </section>
  );
}

export default VideoEngineeringPanel;
