'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { studioFetch } from '@/lib/studioApi';
import { BarChart3, Mic, Palette, Sparkles } from '@/components/ui/app-dashboard-shell-utils/icons';

type ArsenalMode = 'infographic' | 'visual' | 'audio';

interface VisualResult {
  plan: {
    selectedLayoutName: string;
    layoutRationale: string;
    eyebrow: string;
    headline: string;
    subheadline: string;
    bullets: string[];
    cta: string;
    socialCaption: string;
    hashtags: string[];
    model: string;
  };
  image: {
    url: string;
    model: string;
    provider?: string;
  };
}

interface InfographicResult {
  plan: {
    eyebrow: string;
    title: string;
    subtitle: string;
    selectedLayoutName: string;
    layoutRationale: string;
    stats: Array<{ value: string; label: string }>;
    sections: Array<{ heading: string; detail: string }>;
    keyTakeaway: string;
    socialCaption: string;
    hashtags: string[];
  };
  svgUrl: string;
  aiPosterUrl: string | null;
  aiPosterModel: string | null;
  researchModel: string;
}

interface AudioResult {
  episodeTitle: string;
  summary: string;
  takeaways: string[];
  chapters: Array<{ time: string; title: string }>;
  dialogue: string;
  socialPromoCaption: string;
  url: string;
  durationSec: number;
  scriptModel: string;
  ttsModel: string;
}

export default function ImperialCreativeArsenalPanel({ initialMode = 'infographic' }: { initialMode?: ArsenalMode }) {
  const [mode, setMode] = useState<ArsenalMode>(initialMode);
  const [arsenalStatus, setArsenalStatus] = useState<any>(null);

  // Visual studio state
  const [vPrompt, setVPrompt] = useState('');
  const [vPlatform, setVPlatform] = useState('instagram');
  const [vAspect, setVAspect] = useState('4:5');
  const [vQuality, setVQuality] = useState<'standard' | 'pro'>('standard');
  const [vBusy, setVBusy] = useState(false);
  const [vResult, setVResult] = useState<VisualResult | null>(null);

  // Notebook Infographic state
  const [iTopic, setITopic] = useState('');
  const [iSourceUrl, setISourceUrl] = useState('');
  const [iSourceText, setISourceText] = useState('');
  const [iStyle, setIStyle] = useState('executive-editorial');
  const [iIncludePoster, setIIncludePoster] = useState(true);
  const [iBusy, setIBusy] = useState(false);
  const [iResult, setIResult] = useState<InfographicResult | null>(null);
  const [iPreviewTab, setIPreviewTab] = useState<'svg' | 'poster'>('svg');

  // Notebook Audio Overview state
  const [aTitle, setATitle] = useState('');
  const [aSourceUrl, setASourceUrl] = useState('');
  const [aSourceText, setASourceText] = useState('');
  const [aTone, setATone] = useState('conversational, insightful, energetic');
  const [aBusy, setABusy] = useState(false);
  const [aResult, setAResult] = useState<AudioResult | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    studioFetch('/ai-arsenal')
      .then((res) => setArsenalStatus(res))
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('si_omni_handoff');
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.type === 'infographic') {
        setMode('infographic');
        if (parsed.topic) setITopic(String(parsed.topic));
        if (parsed.notes) setISourceText(String(parsed.notes));
        sessionStorage.removeItem('si_omni_handoff');
      }
    } catch { /* ignore */ }
  }, []);

  const copyText = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(label);
    setTimeout(() => setCopied(''), 2000);
  };

  const generateVisual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vPrompt.trim()) return;
    setVBusy(true);
    setError(null);
    try {
      const res = await studioFetch<VisualResult>('/creative/brainstorm-and-generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: vPrompt.trim(),
          platform: vPlatform,
          aspectRatio: vAspect,
          quality: vQuality,
        }),
      });
      setVResult(res);
    } catch (err: any) {
      setError(err.message || 'Visual generation failed');
    } finally {
      setVBusy(false);
    }
  };

  const generateInfographic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!iTopic.trim() && !iSourceText.trim() && !iSourceUrl.trim()) return;
    setIBusy(true);
    setError(null);
    try {
      const res = await studioFetch<InfographicResult>('/infographic/generate', {
        method: 'POST',
        body: JSON.stringify({
          topic: iTopic.trim(),
          sourceUrl: iSourceUrl.trim(),
          sourceText: iSourceText.trim(),
          style: iStyle,
          includeAiPoster: iIncludePoster,
        }),
      });
      setIResult(res);
      setIPreviewTab('svg');
    } catch (err: any) {
      setError(err.message || 'Infographic generation failed');
    } finally {
      setIBusy(false);
    }
  };

  const generateAudio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aTitle.trim() && !aSourceText.trim() && !aSourceUrl.trim()) return;
    setABusy(true);
    setError(null);
    try {
      const res = await studioFetch<AudioResult>('/notebook-audio/generate', {
        method: 'POST',
        body: JSON.stringify({
          title: aTitle.trim(),
          sourceUrl: aSourceUrl.trim(),
          sourceText: aSourceText.trim(),
          voiceTone: aTone,
        }),
      });
      setAResult(res);
    } catch (err: any) {
      setError(err.message || 'Notebook Audio generation failed');
    } finally {
      setABusy(false);
    }
  };

  const cardStyle: React.CSSProperties = {
    borderRadius: 16,
    border: '1px solid rgba(56, 189, 248, 0.24)',
    background: 'rgba(7, 17, 36, 0.94)',
    padding: 20,
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    borderRadius: 10,
    border: '1px solid rgba(148, 163, 184, 0.26)',
    background: 'rgba(5, 10, 22, 0.88)',
    color: '#f8fafc',
    padding: '10px 12px',
    fontSize: 13,
  };

  const providers = arsenalStatus?.providers || {};

  return (
    <section style={cardStyle}>
      {/* Clean top status strip */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottom: '1px solid rgba(56,189,248,0.14)', paddingBottom: 12 }}>
        <div>
          <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#38bdf8' }}>
            Gemini · Fal AI · OpenRouter Creative Arsenal
          </span>
          <h2 style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 700, color: '#f8fafc' }}>
            {mode === 'infographic'
              ? 'Notebook Infographic Maker'
              : mode === 'audio'
                ? 'Notebook Audio Overview Studio (2-Host Podcast)'
                : 'AI Brand Social Visual Studio'}
          </h2>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 11 }}>
          <span style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.35)', color: '#6ee7b7', fontWeight: 600 }}>
            ● Brand Rules Auto-Active
          </span>
          {providers.gemini?.configured && (
            <span style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(56,189,248,0.14)', border: '1px solid rgba(56,189,248,0.35)', color: '#7dd3fc', fontWeight: 600 }}>
              Gemini Live
            </span>
          )}
          {providers.fal?.configured && (
            <span style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(168,85,247,0.14)', border: '1px solid rgba(168,85,247,0.35)', color: '#d8b4fe', fontWeight: 600 }}>
              Fal AI Live
            </span>
          )}
          {providers.openrouter?.configured && (
            <span style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(245,158,11,0.14)', border: '1px solid rgba(245,158,11,0.35)', color: '#fcd34d', fontWeight: 600 }}>
              OpenRouter Failover
            </span>
          )}
        </div>
      </div>

      {/* Mode Switcher */}
      <div role="tablist" aria-label="Creative Arsenal modes" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {[
          { id: 'infographic' as const, label: 'Notebook Infographic Maker', Icon: BarChart3 },
          { id: 'visual' as const, label: 'AI Brand Social Visual', Icon: Palette },
          { id: 'audio' as const, label: 'Notebook Audio Overview (Podcast)', Icon: Mic },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            onClick={() => { setMode(id); setError(null); }}
            className={`btn btn-sm ${mode === id ? 'primary' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Icon size={14} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" aria-live="assertive" style={{ padding: '10px 14px', borderRadius: 10, border: '1px solid rgba(248,113,113,0.45)', background: 'rgba(127,29,29,0.28)', color: '#fecaca', fontSize: 12.5 }}>
          {error}
        </div>
      )}

      {/* MODE 1: NOTEBOOK INFOGRAPHIC MAKER */}
      {mode === 'infographic' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
          <form onSubmit={generateInfographic} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ margin: 0, fontSize: 12.5, color: '#94a3b8', lineHeight: 1.5 }}>
              Synthesizes your topic, source notes, or website URL Notebook-style through Gemini, automatically plans the optimal visual structure using your hidden Brand-Token Layout Rules, and renders both a razor-sharp Brand-Token SVG Infographic and an AI Illustrated Poster.
            </p>

            <label style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}>
              Infographic Topic or Headline
              <input
                style={{ ...inputStyle, marginTop: 4 }}
                value={iTopic}
                onChange={(e) => setITopic(e.target.value)}
                placeholder="e.g. 5 Proven Social Growth Loops for B2B Brands in 2026"
              />
            </label>

            <label style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}>
              Source Website / Article URL (optional — Notebook research pulls live copy)
              <input
                style={{ ...inputStyle, marginTop: 4 }}
                value={iSourceUrl}
                onChange={(e) => setISourceUrl(e.target.value)}
                placeholder="https://yourbrand.com/blog/guide"
              />
            </label>

            <label style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}>
              Source Notes, Data Points, or Brief (optional)
              <textarea
                rows={4}
                style={{ ...inputStyle, marginTop: 4, resize: 'vertical' }}
                value={iSourceText}
                onChange={(e) => setISourceText(e.target.value)}
                placeholder="Paste stats, bullet notes, product specs, or customer proof points..."
              />
            </label>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <select value={iStyle} onChange={(e) => setIStyle(e.target.value)} style={{ ...inputStyle, width: 'auto', flex: 1 }}>
                <option value="executive-editorial">Executive Editorial</option>
                <option value="data-dashboard">Data Dashboard</option>
                <option value="bold-roadmap">Bold Step-by-Step Roadmap</option>
                <option value="minimalist-breakdown">Minimalist Visual Breakdown</option>
              </select>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#cbd5e1' }}>
                <input type="checkbox" checked={iIncludePoster} onChange={(e) => setIIncludePoster(e.target.checked)} />
                Also render AI Poster
              </label>
            </div>

            <button type="submit" disabled={iBusy} className="btn primary" style={{ justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Sparkles size={15} aria-hidden="true" />
              {iBusy ? 'Researching & Designing Infographic…' : 'Generate Notebook Infographic'}
            </button>
          </form>

          <div style={{ borderRadius: 14, border: '1px solid rgba(56,189,248,0.2)', background: 'rgba(4,9,20,0.85)', padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {!iResult ? (
              <div style={{ minHeight: 320, display: 'grid', placeItems: 'center', textAlign: 'center', color: '#94aecf', fontSize: 13, padding: 24 }}>
                Your Brand-Token Infographic (1080×1350 vector SVG + AI Poster + ready-to-post caption) will appear here and save automatically to your Media Library.
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className={`btn btn-sm ${iPreviewTab === 'svg' ? 'primary' : ''}`} onClick={() => setIPreviewTab('svg')}>
                      Brand-Token SVG
                    </button>
                    {iResult.aiPosterUrl && (
                      <button type="button" className={`btn btn-sm ${iPreviewTab === 'poster' ? 'primary' : ''}`} onClick={() => setIPreviewTab('poster')}>
                        AI Poster
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <a href={iPreviewTab === 'poster' && iResult.aiPosterUrl ? iResult.aiPosterUrl : iResult.svgUrl} download className="btn btn-sm">
                      Download
                    </a>
                    <Link href="/content-hub" className="btn btn-sm primary">
                      Open Composer →
                    </Link>
                  </div>
                </div>

                <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid rgba(148,163,184,0.2)', background: '#030712' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={iPreviewTab === 'poster' && iResult.aiPosterUrl ? iResult.aiPosterUrl : iResult.svgUrl}
                    alt={iResult.plan.title}
                    style={{ width: '100%', maxHeight: 460, objectFit: 'contain', display: 'block' }}
                  />
                </div>

                <div style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div>
                    <strong style={{ color: '#38bdf8' }}>Auto-Planned Layout:</strong> {iResult.plan.selectedLayoutName} — <span style={{ color: '#94a3b8' }}>{iResult.plan.layoutRationale}</span>
                  </div>
                  <div style={{ padding: 10, borderRadius: 8, background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(148,163,184,0.16)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <strong style={{ color: '#f8fafc' }}>Ready-to-Post Social Caption</strong>
                      <button type="button" className="btn btn-sm" onClick={() => copyText('infographic', `${iResult.plan.socialCaption}\n\n${iResult.plan.hashtags.join(' ')}`)}>
                        {copied === 'infographic' ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                    <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>{iResult.plan.socialCaption}</p>
                    <p style={{ margin: '6px 0 0', color: '#7dd3fc', fontSize: 11.5 }}>{iResult.plan.hashtags.join(' ')}</p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: AI BRAND SOCIAL VISUAL STUDIO */}
      {mode === 'visual' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
          <form onSubmit={generateVisual} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ margin: 0, fontSize: 12.5, color: '#94a3b8', lineHeight: 1.5 }}>
              Describe your social media post or campaign idea. Behind the scenes, the system brainstorms and selects the best layout from your active 27 Brand-Token Layout Rules, applies your brand palette and writing rules, and renders a studio visual automatically.
            </p>

            <label style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}>
              What do you want to create for your brand?
              <textarea
                rows={4}
                style={{ ...inputStyle, marginTop: 4, resize: 'vertical' }}
                value={vPrompt}
                onChange={(e) => setVPrompt(e.target.value)}
                placeholder="e.g. Product launch announcement highlighting our 3x faster onboarding workflow with a bold modern studio look..."
              />
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <select value={vPlatform} onChange={(e) => setVPlatform(e.target.value)} style={inputStyle}>
                <option value="instagram">Instagram</option>
                <option value="linkedin">LinkedIn</option>
                <option value="facebook">Facebook</option>
                <option value="x">X / Twitter</option>
                <option value="tiktok">TikTok</option>
              </select>
              <select value={vAspect} onChange={(e) => setVAspect(e.target.value)} style={inputStyle}>
                <option value="4:5">4:5 Feed</option>
                <option value="1:1">1:1 Square</option>
                <option value="9:16">9:16 Vertical</option>
                <option value="16:9">16:9 Wide</option>
              </select>
              <select value={vQuality} onChange={(e) => setVQuality(e.target.value as 'standard' | 'pro')} style={inputStyle}>
                <option value="standard">Fast Studio</option>
                <option value="pro">Pro Ultra</option>
              </select>
            </div>

            <button type="submit" disabled={vBusy} className="btn primary" style={{ justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Palette size={15} aria-hidden="true" />
              {vBusy ? 'Brainstorming Rules & Generating Visual…' : 'Brainstorm & Generate Brand Visual'}
            </button>
          </form>

          <div style={{ borderRadius: 14, border: '1px solid rgba(56,189,248,0.2)', background: 'rgba(4,9,20,0.85)', padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {!vResult ? (
              <div style={{ minHeight: 300, display: 'grid', placeItems: 'center', textAlign: 'center', color: '#94aecf', fontSize: 13, padding: 24 }}>
                Your brainstormed brand layout plan, studio image, and ready-to-publish caption will appear here and save to your Library.
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11.5, color: '#7dd3fc', fontWeight: 600 }}>
                    Engine: {vResult.image.model}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <a href={vResult.image.url} download className="btn btn-sm">Download</a>
                    <Link href="/content-hub" className="btn btn-sm primary">Open Composer →</Link>
                  </div>
                </div>
                <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid rgba(148,163,184,0.2)', background: '#030712' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={vResult.image.url} alt={vResult.plan.headline} style={{ width: '100%', maxHeight: 380, objectFit: 'contain', display: 'block' }} />
                </div>
                <div style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div><strong style={{ color: '#38bdf8' }}>Selected Rule:</strong> {vResult.plan.selectedLayoutName} — <span style={{ color: '#94a3b8' }}>{vResult.plan.layoutRationale}</span></div>
                  <div style={{ padding: 10, borderRadius: 8, background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(148,163,184,0.16)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <strong style={{ color: '#f8fafc' }}>{vResult.plan.headline}</strong>
                      <button type="button" className="btn btn-sm" onClick={() => copyText('visual', `${vResult.plan.socialCaption}\n\n${vResult.plan.hashtags.join(' ')}`)}>
                        {copied === 'visual' ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                    <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>{vResult.plan.socialCaption}</p>
                    <p style={{ margin: '6px 0 0', color: '#7dd3fc', fontSize: 11.5 }}>{vResult.plan.hashtags.join(' ')}</p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODE 3: NOTEBOOK AUDIO OVERVIEW STUDIO */}
      {mode === 'audio' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
          <form onSubmit={generateAudio} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ margin: 0, fontSize: 12.5, color: '#94a3b8', lineHeight: 1.5 }}>
              Turn any brand URL, campaign brief, blog post, or notes into a Notebook-style <strong>2-Host Audio Overview podcast</strong> (Alex &amp; Maya) synthesized with real Imperial AI Multi-Speaker Audio TTS — complete with chapters, takeaways, and promo copy.
            </p>

            <label style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}>
              Episode Topic / Title
              <input
                style={{ ...inputStyle, marginTop: 4 }}
                value={aTitle}
                onChange={(e) => setATitle(e.target.value)}
                placeholder="e.g. Why Signal-Led Outbound Beats Cold Spray-and-Pray"
              />
            </label>

            <label style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}>
              Source Website / Blog URL (optional)
              <input
                style={{ ...inputStyle, marginTop: 4 }}
                value={aSourceUrl}
                onChange={(e) => setASourceUrl(e.target.value)}
                placeholder="https://yourbrand.com/article"
              />
            </label>

            <label style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}>
              Source Notes or Campaign Brief (optional)
              <textarea
                rows={4}
                style={{ ...inputStyle, marginTop: 4, resize: 'vertical' }}
                value={aSourceText}
                onChange={(e) => setASourceText(e.target.value)}
                placeholder="Paste your article, launch notes, research findings, or customer case study..."
              />
            </label>

            <label style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}>
              Host Conversation Tone
              <select value={aTone} onChange={(e) => setATone(e.target.value)} style={{ ...inputStyle, marginTop: 4 }}>
                <option value="conversational, insightful, energetic">Conversational &amp; Energetic Deep-Dive</option>
                <option value="executive, crisp, data-driven">Executive Boardroom Briefing</option>
                <option value="storytelling, warm, engaging">Warm Storytelling Podcast</option>
              </select>
            </label>

            <button type="submit" disabled={aBusy} className="btn primary" style={{ justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Mic size={15} aria-hidden="true" />
              {aBusy ? 'Synthesizing 2-Host Imperial AI Audio Overview…' : 'Generate Notebook Audio Overview'}
            </button>
          </form>

          <div style={{ borderRadius: 14, border: '1px solid rgba(56,189,248,0.2)', background: 'rgba(4,9,20,0.85)', padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {!aResult ? (
              <div style={{ minHeight: 300, display: 'grid', placeItems: 'center', textAlign: 'center', color: '#94aecf', fontSize: 13, padding: 24 }}>
                Your playable 2-host WAV Audio Overview, episode takeaways, chapters, and dialogue script will appear here and save to your Library.
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#f8fafc' }}>{aResult.episodeTitle}</h3>
                    <span style={{ fontSize: 11, color: '#94a3b8' }}>~{aResult.durationSec}s · {aResult.ttsModel}</span>
                  </div>
                  <a href={aResult.url} download className="btn btn-sm primary">Download WAV</a>
                </div>

                <audio controls src={aResult.url} style={{ width: '100%' }} />

                <p style={{ margin: 0, fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.5 }}>{aResult.summary}</p>

                {aResult.takeaways.length > 0 && (
                  <div style={{ padding: 10, borderRadius: 8, background: 'rgba(15,23,42,0.68)', border: '1px solid rgba(56,189,248,0.16)' }}>
                    <strong style={{ fontSize: 11.5, color: '#38bdf8', textTransform: 'uppercase' }}>Key Takeaways</strong>
                    <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12, color: '#e2e8f0', lineHeight: 1.55 }}>
                      {aResult.takeaways.map((t, idx) => <li key={idx}>{t}</li>)}
                    </ul>
                  </div>
                )}

                <details style={{ fontSize: 12, color: '#94a3b8' }}>
                  <summary style={{ cursor: 'pointer', color: '#7dd3fc', fontWeight: 600 }}>View 2-Host Transcript &amp; Promo Caption</summary>
                  <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', marginTop: 8, padding: 10, borderRadius: 8, background: 'rgba(2,6,23,0.75)', color: '#cbd5e1', lineHeight: 1.5 }}>
                    {aResult.dialogue}
                  </pre>
                  <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ color: '#e2e8f0' }}>{aResult.socialPromoCaption}</span>
                    <button type="button" className="btn btn-sm" onClick={() => copyText('audio', aResult.socialPromoCaption)}>
                      {copied === 'audio' ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                </details>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
