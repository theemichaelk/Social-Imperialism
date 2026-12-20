'use client';

import React, { useEffect, useState } from 'react';
import { invoke } from '@/lib/api';

type GenreInfo = {
  id: string;
  name: string;
  minAsl: number;
  maxAsl: number;
  aRollRatio: number;
  bRollRatio: number;
  kieAiCapPct: number;
  hookArchetype: string;
  primarySignal: string;
  sample?: { topic?: string; hook?: string };
};

type ManifestSegment = {
  index: number;
  timing_or_slide: string;
  script_line: string;
  track_role: 'A_ROLL_AI_MANAGED' | 'B_ROLL' | 'TRANSITION' | 'OVERLAY_GRAPHIC' | 'CAROUSEL_FRAME';
  nle_tracks?: string;
  audio_cue?: string;
  rules_check: string;
  media_routing: {
    api: string;
    fallback_api: string;
    cost_tier: 'A_ROLL_EXTERNAL' | 'FREE_STOCK' | 'PAID_AI';
    query_or_prompt: string;
    media_type: string;
    transition_out: string;
    resolved_via?: string;
  };
  resolved_asset?: {
    provider?: string;
    url?: string;
    previewImage?: string;
    credit?: string;
    note?: string;
  };
};

type DirectorResult = {
  success?: boolean;
  title?: string;
  originalThesis?: string;
  hookVariants?: string[];
  compliance?: {
    verdict: string;
    originalityScore: number;
    universalScore: number;
    platformsPassed: number;
    totalPlatforms: number;
    platformChecks: Array<{
      platformId: string;
      platform: string;
      pass: boolean;
      requiredFixes: string[];
    }>;
  };
  manifest?: {
    prior_rules_respected: boolean;
    a_roll_policy: string;
    project_summary: {
      format: string;
      deliverable: string;
      aspect_ratio: string;
      applied_constraints: string[];
    };
    cost_telemetry: {
      total_segments: number;
      a_roll_protected_slots: number;
      non_a_roll_slots: number;
      free_stock_slots: number;
      paid_kie_ai_slots: number;
      genre_paid_ai_cap_pct: number;
      actual_paid_ai_pct: number;
      free_stock_savings_pct: number;
    };
    segments: ManifestSegment[];
  };
  error?: string;
};

export function ViralVideoDirectorPanel() {
  const [mode, setMode] = useState<'manual' | 'autonomous' | 'diagnostics'>('manual');
  const [genres, setGenres] = useState<GenreInfo[]>([]);
  const [topic, setTopic] = useState('');
  const [script, setScript] = useState('');
  const [genre, setGenre] = useState('educational_explainer');
  const [deliverable, setDeliverable] = useState('Short-Form Reel/TikTok (9:16)');
  const [targetPlatform, setTargetPlatform] = useState('tiktok');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '4:5' | '1:1'>('9:16');
  const [durationSec, setDurationSec] = useState(65);
  const [autoQueue, setAutoQueue] = useState(false);

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [isErr, setIsErr] = useState(false);
  const [result, setResult] = useState<DirectorResult | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  // Retention diagnostics state
  const [hold3s, setHold3s] = useState(58);
  const [drop15s, setDrop15s] = useState(32);
  const [finalDrop, setFinalDrop] = useState(24);
  const [sawtooth, setSawtooth] = useState(false);
  const [isPaidAd, setIsPaidAd] = useState(false);
  const [diagOut, setDiagOut] = useState<Array<{ anomaly: string; severity: string; cause: string; fix: string; targetLift: string }>>([]);

  useEffect(() => {
    invoke<{ success?: boolean; genres?: GenreInfo[] }>('get-video-director-catalog')
      .then((res) => {
        if (Array.isArray(res?.genres) && res.genres.length) setGenres(res.genres);
      })
      .catch(() => {});
  }, []);

  const activeGenre = genres.find((g) => g.id === genre);

  async function runDirector(e: React.FormEvent) {
    e.preventDefault();
    if (mode === 'manual' && !topic.trim() && !script.trim()) {
      setIsErr(true);
      setStatus('Enter a video topic, title, or script first.');
      return;
    }
    setBusy(true);
    setIsErr(false);
    setStatus(
      mode === 'autonomous'
        ? 'Running 5-Agent Autonomous Video Crew (Angle -> 7-Platform Gate -> NLE Pacing -> Zero-Cost Media Director -> Queue)…'
        : 'Running 5-Agent Viral Video Director & resolving Tier-1 Free Stock (Pexels -> Pixabay -> Unsplash -> Flickr)…',
    );
    try {
      if (mode === 'autonomous') {
        const res = await invoke<{ success?: boolean; blueprint?: DirectorResult; queuedPost?: { title?: string; status?: string; scheduleTime?: string | null }; error?: string }>(
          'run-autonomous-video-crew',
          {
            topic: topic.trim() || undefined,
            script: script.trim() || undefined,
            genre,
            deliverable,
            targetPlatform,
            aspectRatio,
            durationSec,
            autoQueue,
          },
        );
        if (!res?.success || !res.blueprint) throw new Error(res?.error || 'Autonomous crew failed');
        setResult(res.blueprint);
        const when = res.queuedPost?.scheduleTime
          ? ` for ${new Date(res.queuedPost.scheduleTime).toLocaleString()}`
          : '';
        setStatus(
          `Autonomous Crew complete! Queued "${res.queuedPost?.title || res.blueprint.title}" as ${res.queuedPost?.status || 'draft'}${when} with AI Disclosure ON.`,
        );
      } else {
        const res = await invoke<DirectorResult>('generate-viral-video-blueprint', {
          topic: topic.trim(),
          script: script.trim(),
          genre,
          deliverable,
          targetPlatform,
          aspectRatio,
          durationSec,
          resolveLiveMedia: true,
        });
        if (!res?.success) throw new Error(res?.error || 'Blueprint generation failed');
        setResult(res);
        setStatus(
          `Manifest ready — Originality ${res.compliance?.originalityScore ?? 0}/100, Universal ${res.compliance?.universalScore ?? 0}/100 (${res.compliance?.platformsPassed ?? 0}/7 platforms pass), ${res.manifest?.cost_telemetry?.free_stock_savings_pct ?? 100}% free stock routed.`,
        );
      }
    } catch (err) {
      setIsErr(true);
      setStatus((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runDiagnostics(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setIsErr(false);
    try {
      const res = await invoke<{ ok?: boolean; diagnostics?: typeof diagOut }>('diagnose-video-retention', {
        hold3sPct: hold3s,
        drop0to15sPct: drop15s,
        final10sDropPct: finalDrop,
        sawtoothMidRoll: sawtooth,
        isPaidAd,
        platform: targetPlatform,
      });
      setDiagOut(res?.diagnostics || []);
      setStatus(res?.diagnostics?.length ? `Found ${res.diagnostics.length} retention fix protocol(s).` : 'Retention curve looks healthy across all checkpoints.');
    } catch (err) {
      setIsErr(true);
      setStatus((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function copyStrictJson() {
    if (!result?.manifest) return;
    navigator.clipboard?.writeText(JSON.stringify(result.manifest, null, 2)).catch(() => {});
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  }

  function sendScriptToComposer() {
    if (!result?.manifest) return;
    const body = [
      result.hookVariants?.[0] || result.title || '',
      '',
      result.originalThesis || '',
      '',
      ...result.manifest.segments.map((s) => `[${s.timing_or_slide} | ${s.track_role}] ${s.script_line}`),
    ].join('\n');
    try {
      sessionStorage.setItem('si_omni_handoff', JSON.stringify({ type: 'compose', draft: body, source: 'viral-video-director' }));
    } catch { /* ignore */ }
    window.location.assign('/content-hub');
  }

  return (
    <section
      aria-label="5-Agent Viral Video Engineering and Autonomous Media Director"
      className="card"
      style={{ borderColor: 'rgba(56, 189, 248, 0.35)', display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#38bdf8', marginBottom: 6 }}>
            5-AGENT VIRAL VIDEO CREW · 7-PLATFORM ORIGINALITY GATE · ZERO-COST MEDIA DIRECTOR
          </span>
          <h3 style={{ margin: '4px 0' }}>Manual &amp; Automatic Video Engineering Studio</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Enforces 2026 7-platform originality (OS &ge; 80, Universal &ge; 85, Safe Zone x:120–885 / y:288–1248, -14 LUFS), protects <strong>A_ROLL_AI_MANAGED</strong> segments strictly, and routes Non-A-Roll B-roll through Free Stock (Pexels → Pixabay → Unsplash → Flickr) before genre-capped Kie AI.
          </p>
        </div>
        <div role="tablist" aria-label="Director mode" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {([
            ['manual', 'Manual Blueprint & Router'],
            ['autonomous', 'Automatic 5-Agent Crew'],
            ['diagnostics', 'Retention Curve Triage'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              className={`btn ${mode === id ? 'primary' : ''}`}
              style={{ fontSize: '0.78rem' }}
              onClick={() => { setMode(id); setStatus(''); }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode !== 'diagnostics' ? (
        <form onSubmit={runDirector} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', color: '#cbd5e1' }}>
              10-Genre Format Profile
              <select className="input" value={genre} onChange={(e) => setGenre(e.target.value)}>
                {(genres.length ? genres : [
                  { id: 'cinema_narrative', name: 'Cinema / Narrative', kieAiCapPct: 0.2 },
                  { id: 'documentary_essay', name: 'Documentary / Essay', kieAiCapPct: 0.15 },
                  { id: 'breaking_news', name: 'Breaking News', kieAiCapPct: 0 },
                  { id: 'product_reviews', name: 'Product Reviews', kieAiCapPct: 0.1 },
                  { id: 'educational_explainer', name: 'Educational / Explainer', kieAiCapPct: 0.1 },
                  { id: 'vlog_lifestyle', name: 'Vlog / Lifestyle', kieAiCapPct: 0 },
                  { id: 'how_to_tutorial', name: 'How-To / Tutorial', kieAiCapPct: 0 },
                  { id: 'affiliate_direct_response', name: 'Affiliate / Direct-Response', kieAiCapPct: 0.25 },
                  { id: 'marketing_branded', name: 'Marketing / Branded', kieAiCapPct: 0.2 },
                  { id: 'advertising_paid_social', name: 'Advertising / Paid Social', kieAiCapPct: 0.3 },
                ]).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} (Kie AI cap {Math.round(g.kieAiCapPct * 100)}%)
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', color: '#cbd5e1' }}>
              Deliverable
              <select className="input" value={deliverable} onChange={(e) => setDeliverable(e.target.value)}>
                <option value="Short-Form Reel/TikTok (9:16)">Short-Form Reel / TikTok / Shorts (9:16)</option>
                <option value="Long-Form Video">Long-Form Video (16:9)</option>
                <option value="Image Carousel">Image Carousel</option>
                <option value="Static Ad">Static Ad</option>
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', color: '#cbd5e1' }}>
              Primary Target Platform
              <select className="input" value={targetPlatform} onChange={(e) => setTargetPlatform(e.target.value)}>
                <option value="tiktok">TikTok Creator Rewards (&ge;60s)</option>
                <option value="youtube_shorts">YouTube Shorts</option>
                <option value="instagram_reels">Instagram Reels</option>
                <option value="facebook_reels">Facebook Reels</option>
                <option value="youtube_long">YouTube Long-Form</option>
                <option value="x">X Original Content Rewards</option>
                <option value="snapchat_spotlight">Snapchat Spotlight (&ge;30s)</option>
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', color: '#cbd5e1' }}>
              Duration (Sec) &amp; Ratio
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="number"
                  className="input"
                  min={15}
                  max={600}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value) || 65)}
                  style={{ width: 90 }}
                />
                <select className="input" value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as '9:16' | '16:9' | '4:5' | '1:1')}>
                  <option value="9:16">9:16</option>
                  <option value="16:9">16:9</option>
                  <option value="4:5">4:5</option>
                  <option value="1:1">1:1</option>
                </select>
              </div>
            </label>
          </div>

          {activeGenre && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: '0.74rem' }}>
              <span className="badge">ASL: {activeGenre.minAsl}–{activeGenre.maxAsl}s</span>
              <span className="badge">A/B Split: {Math.round(activeGenre.aRollRatio * 100)}% A / {Math.round(activeGenre.bRollRatio * 100)}% B</span>
              <span className="badge" style={{ color: '#34d399' }}>Kie AI Cap: &le;{Math.round(activeGenre.kieAiCapPct * 100)}% Non-A-Roll</span>
              <span className="badge">Hook: {activeGenre.hookArchetype}</span>
            </div>
          )}

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', color: '#cbd5e1' }}>
            {mode === 'autonomous' ? 'Campaign Topic / Goal (Optional — blank auto-pulls active Brand DNA)' : 'Video Topic, Title, or Keywords'}
            <input
              type="text"
              className="input"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={genres.find((g) => g.id === genre)?.sample?.topic || 'One brief. Every network.'}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', color: '#cbd5e1' }}>
            Optional Existing Script / Article / Key Points
            <textarea
              className="input"
              rows={3}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Paste a script or rough bullet points — or leave blank to let the 5-Agent Crew write an original thesis, 3 hook variants, and timecoded NLE cue sheet automatically."
            />
          </label>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="submit" className="btn primary" disabled={busy}>
              {busy
                ? 'Running 5-Agent Director…'
                : mode === 'autonomous'
                  ? 'Run Autonomous 5-Agent Video Crew'
                  : 'Generate Originality Blueprint & Non-A-Roll Manifest'}
            </button>
            {mode === 'autonomous' && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: '#cbd5e1', minHeight: 44 }}>
                <input type="checkbox" checked={autoQueue} onChange={(e) => setAutoQueue(e.target.checked)} />
                Auto-queue to Scheduled Posts for tomorrow (AI disclosure on)
              </label>
            )}
            {result?.manifest && (
              <>
                <button type="button" className="btn" onClick={copyStrictJson}>
                  {copiedJson ? 'Copied Strict JSON' : 'Copy Strict JSON Manifest'}
                </button>
                <button type="button" className="btn" onClick={sendScriptToComposer}>
                  Send Script to Post Composer →
                </button>
              </>
            )}
          </div>
        </form>
      ) : (
        <form onSubmit={runDiagnostics} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <label style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
              3-Second Hold Rate (%)
              <input type="number" className="input" value={hold3s} onChange={(e) => setHold3s(Number(e.target.value))} />
            </label>
            <label style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
              0:03–0:15 Early Drop (%)
              <input type="number" className="input" value={drop15s} onChange={(e) => setDrop15s(Number(e.target.value))} />
            </label>
            <label style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
              Final 10% Drop (%)
              <input type="number" className="input" value={finalDrop} onChange={(e) => setFinalDrop(Number(e.target.value))} />
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, justifyContent: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: '#cbd5e1' }}>
                <input type="checkbox" checked={sawtooth} onChange={(e) => setSawtooth(e.target.checked)} />
                Mid-roll sawtooth bleed
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: '#cbd5e1' }}>
                <input type="checkbox" checked={isPaidAd} onChange={(e) => setIsPaidAd(e.target.checked)} />
                Paid Meta Ad creative
              </label>
            </div>
          </div>
          <div>
            <button type="submit" className="btn primary" disabled={busy}>Run Retention Curve Diagnostics</button>
          </div>
          {diagOut.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {diagOut.map((d, i) => (
                <div key={i} className="post-card" style={{ margin: 0 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <strong>{d.anomaly}</strong>
                    <span className="badge" style={{ color: d.severity === 'Critical' ? '#f87171' : d.severity === 'Positive Signal' ? '#34d399' : '#fbbf24' }}>{d.severity}</span>
                    <span className="badge" style={{ color: '#38bdf8' }}>{d.targetLift}</span>
                  </div>
                  <p style={{ margin: '6px 0 4px', fontSize: '0.82rem', color: '#94a3b8' }}>Cause: {d.cause}</p>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: '#e2e8f0' }}>Fix: {d.fix}</p>
                </div>
              ))}
            </div>
          )}
        </form>
      )}

      {status && (
        <div
          role={isErr ? 'alert' : 'status'}
          aria-live="polite"
          className="post-card"
          style={{ margin: 0, borderColor: isErr ? '#f59e0b' : 'rgba(16,185,129,0.45)', color: isErr ? '#fde68a' : '#a7f3d0', fontSize: '0.84rem' }}
        >
          {status}
        </div>
      )}

      {/* Results: 7-Platform Scorecard + Cost Telemetry + Strict Non-A-Roll Manifest */}
      {result?.compliance && result?.manifest && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
            <div className="post-card" style={{ margin: 0 }}>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Originality Score</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 700, color: result.compliance.originalityScore >= 80 ? '#34d399' : '#fbbf24', fontVariantNumeric: 'tabular-nums' }}>
                {result.compliance.originalityScore}/100
              </div>
            </div>
            <div className="post-card" style={{ margin: 0 }}>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Universal 7-Platform</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#38bdf8', fontVariantNumeric: 'tabular-nums' }}>
                {result.compliance.universalScore}/100 ({result.compliance.platformsPassed}/7)
              </div>
            </div>
            <div className="post-card" style={{ margin: 0 }}>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>A-Roll Protected</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#c084fc', fontVariantNumeric: 'tabular-nums' }}>
                {result.manifest.cost_telemetry.a_roll_protected_slots} slots
              </div>
            </div>
            <div className="post-card" style={{ margin: 0 }}>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Free Stock Routed</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#34d399', fontVariantNumeric: 'tabular-nums' }}>
                {result.manifest.cost_telemetry.free_stock_savings_pct}%
              </div>
            </div>
            <div className="post-card" style={{ margin: 0 }}>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Paid Kie AI Used</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {result.manifest.cost_telemetry.actual_paid_ai_pct}% / {result.manifest.cost_telemetry.genre_paid_ai_cap_pct}% cap
              </div>
            </div>
          </div>

          {/* 7-Platform Pass/Fail Badges */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {result.compliance.platformChecks.map((pc) => (
              <span
                key={pc.platformId}
                className="badge"
                title={pc.requiredFixes.join(' ')}
                style={{ color: pc.pass ? '#34d399' : '#fca5a5', borderColor: pc.pass ? 'rgba(52,211,153,0.4)' : 'rgba(248,113,113,0.4)' }}
              >
                {pc.pass ? 'PASS' : 'FIX'}: {pc.platform}
              </span>
            ))}
          </div>

          {/* Segment-by-Segment Non-A-Roll Visual & Element Injection Manifest */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {result.manifest.segments.map((seg) => {
              const isARoll = seg.track_role === 'A_ROLL_AI_MANAGED';
              return (
                <div
                  key={seg.index}
                  className="post-card"
                  style={{
                    margin: 0,
                    borderColor: isARoll ? 'rgba(192,132,252,0.4)' : seg.media_routing.cost_tier === 'PAID_AI' ? 'rgba(251,191,36,0.4)' : 'rgba(52,211,153,0.3)',
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr) auto',
                    gap: 12,
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}>
                      <span className="badge" style={{ fontVariantNumeric: 'tabular-nums' }}>#{seg.index} · {seg.timing_or_slide}</span>
                      <span
                        className="badge"
                        style={{
                          color: isARoll ? '#d8b4fe' : seg.media_routing.cost_tier === 'PAID_AI' ? '#fde68a' : '#34d399',
                          fontWeight: 700,
                        }}
                      >
                        {seg.track_role}
                      </span>
                      <span className="badge">{seg.media_routing.resolved_via || seg.media_routing.api} ({seg.media_routing.cost_tier})</span>
                      {seg.nle_tracks && <span className="badge">{seg.nle_tracks}</span>}
                    </div>
                    <div style={{ fontSize: '0.86rem', color: '#f8fafc', marginBottom: 4 }}>{seg.script_line}</div>
                    <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      {isARoll
                        ? 'A-Roll excluded from stock routing (AI presenter / avatar / dialogue protected).'
                        : `Query: "${seg.media_routing.query_or_prompt}" · Fallback: ${seg.media_routing.fallback_api} · Out: ${seg.media_routing.transition_out}`}
                    </div>
                  </div>
                  {seg.resolved_asset?.previewImage && (
                    <a href={seg.resolved_asset.url || seg.resolved_asset.previewImage} target="_blank" rel="noreferrer" style={{ display: 'block', width: 72, height: 72, borderRadius: 8, overflow: 'hidden', border: '1px solid rgba(148,163,184,0.25)' }}>
                      <img src={seg.resolved_asset.previewImage} alt={seg.media_routing.query_or_prompt} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
