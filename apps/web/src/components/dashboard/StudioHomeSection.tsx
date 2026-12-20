'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  FileText,
  Mic,
  PenLine,
  Sparkles,
  Video,
  X,
  Zap,
} from '@/components/ui/app-dashboard-shell-utils/icons';
import { studioFetch } from '@/lib/studioApi';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';
import './studio-home.css';

type HeroTabId = 'script' | 'animated-doc' | 'auto-edit' | 'clip' | 'audio' | 'explainer';

type FormatTemplate = {
  name: string;
  tag: string;
  desc: string;
  gradient: string;
  templateId: string;
};

type StudioVideoProject = {
  id: string;
  title: string;
  status?: string;
  formatTemplate?: string;
  aspectRatio?: string;
  updatedAt?: string;
  createdAt?: string;
};

const FORMAT_TEMPLATES: FormatTemplate[] = [
  {
    name: 'Tier List',
    tag: 'Ranking',
    desc: 'Ranks what you talk about into S to D tiers, or your own verdicts, as you speak.',
    gradient: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
    templateId: 'viral_hooks__paper_tear_reveal',
  },
  {
    name: 'Grid & Cut out',
    tag: 'Visual',
    desc: 'Layers multi-shot visual grids and sharp cutouts dynamically behind your talking head.',
    gradient: 'linear-gradient(135deg, #0284c7, #2563eb)',
    templateId: 'glitch_distortion_fx__cyberpunk_glitch_grid',
  },
  {
    name: 'B-roll Grid',
    tag: 'Popular',
    desc: 'High-retention talking-head layout with topic-exact B-roll, stat pills, and kinetic captions.',
    gradient: 'linear-gradient(135deg, #d97706, #ea580c)',
    templateId: '3d_videos__3d_animated_explainer',
  },
  {
    name: 'Green screen',
    tag: 'Explainer',
    desc: 'Places your presenter cleanly in PiP over full-screen articles, charts, and web visuals.',
    gradient: 'linear-gradient(135deg, #059669, #0d9488)',
    templateId: '3d_videos__3d_animated_explainer',
  },
  {
    name: "Do & Don't",
    tag: 'Hook',
    desc: 'Contrasts common mistakes vs. winning tactics with bold side-by-side visual callouts.',
    gradient: 'linear-gradient(135deg, #e11d48, #db2777)',
    templateId: 'viral_hooks__paper_tear_reveal',
  },
  {
    name: '2 Column',
    tag: 'Compare',
    desc: 'Compares two options, tools, or strategies head-to-head with clear visual scorecards.',
    gradient: 'linear-gradient(135deg, #4f46e5, #7e22ce)',
    templateId: '3d_videos__3d_product_showcase',
  },
  {
    name: '3 Column',
    tag: 'Breakdown',
    desc: 'Breaks complex ideas into 3 structured visual pillars as you speak.',
    gradient: 'linear-gradient(135deg, #0891b2, #2563eb)',
    templateId: '3d_videos__3d_animated_explainer',
  },
  {
    name: 'Logo List',
    tag: 'Tools',
    desc: 'Showcases top tools, apps, or brands with clean animated callout cards.',
    gradient: 'linear-gradient(135deg, #334155, #0f172a)',
    templateId: 'logo_reveal__magnet_pull_logo_formation',
  },
  {
    name: 'This or That',
    tag: 'Debate',
    desc: 'Fast-paced binary debate format engineered for high comments and rewatches.',
    gradient: 'linear-gradient(135deg, #c026d3, #7e22ce)',
    templateId: 'funny_clips__gravity_error',
  },
  {
    name: 'Pop-out Card',
    tag: 'Callout',
    desc: 'Highlights key stats, proof points, and quotes with animated pop-out cards.',
    gradient: 'linear-gradient(135deg, #ea580c, #dc2626)',
    templateId: '3d_videos__3d_product_showcase',
  },
  {
    name: 'Split screen',
    tag: 'Reaction',
    desc: '50/50 vertical split with moving topic footage on top and your face-centered presenter below.',
    gradient: 'linear-gradient(135deg, #0d9488, #059669)',
    templateId: 'cinematic_videos__character_portrait_shot',
  },
  {
    name: 'Long List',
    tag: 'Listicle',
    desc: 'Rapid numbered listicle format with persistent step momentum and visual interrupts.',
    gradient: 'linear-gradient(135deg, #2563eb, #4338ca)',
    templateId: 'text_quote_animations__bold_kinetic_typography',
  },
  {
    name: 'Animated Documentary',
    tag: '3D Doc',
    desc: 'Stylized 3D animated historical documentary with character sheets, 6-shot/30s storyboards & narrator.',
    gradient: 'linear-gradient(135deg, #b45309, #292524)',
    templateId: 'documentary_studio__dossier_archival_desk_documentary',
  },
  {
    name: 'Painterly Historical Doc',
    tag: 'Art-House',
    desc: 'European painterly art-house 3D animation with character look cards, 12-shot variety & full video SEO.',
    gradient: 'linear-gradient(135deg, #c2410c, #0f172a)',
    templateId: '3d_videos__3d_animated_explainer',
  },
];

const HERO_TABS: Array<{ id: HeroTabId; label: string; sub: string }> = [
  { id: 'script', label: 'Imperial Video Studio ★', sub: 'Primary • 7/7 Pass' },
  { id: 'animated-doc', label: 'Animated Doc', sub: 'Stylized 3D' },
  { id: 'auto-edit', label: 'Auto-Edit Video', sub: 'Upload + Silence Cut' },
  { id: 'clip', label: 'Clip Viral Shorts', sub: 'AI Long-to-Short' },
  { id: 'audio', label: 'Audio to Video', sub: 'MP3/WAV → Studio' },
  { id: 'explainer', label: 'Motion Explainer', sub: '$0 Code + Foley' },
];

function HeroTabIcon({ id }: { id: HeroTabId }) {
  switch (id) {
    case 'script':
      return <Sparkles size={16} aria-hidden="true" />;
    case 'animated-doc':
      return <Video size={16} aria-hidden="true" />;
    case 'auto-edit':
      return <PenLine size={16} aria-hidden="true" />;
    case 'clip':
      return <Zap size={16} aria-hidden="true" />;
    case 'audio':
      return <Mic size={16} aria-hidden="true" />;
    case 'explainer':
      return <FileText size={16} aria-hidden="true" />;
  }
}

export function StudioHomeSection({ campaignName }: { campaignName?: string }) {
  const router = useRouter();
  const [heroTab, setHeroTab] = useState<HeroTabId>('script');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Script-to-video state
  const [scriptDuration, setScriptDuration] = useState(85);
  const [scriptGenreId, setScriptGenreId] = useState('');
  const [scriptFormatId, setScriptFormatId] = useState('');
  const [scriptTopic, setScriptTopic] = useState('');

  // Animated documentary state
  const [docTopic, setDocTopic] = useState('');
  const [docDuration, setDocDuration] = useState(90);
  const [docAspect, setDocAspect] = useState<'9:16' | '16:9'>('9:16');
  const [docStyleMode, setDocStyleMode] = useState<'stylized_3d' | 'painterly'>('stylized_3d');

  // Motion explainer state
  const [explainerTopic, setExplainerTopic] = useState('');
  const [explainerStyle, setExplainerStyle] = useState('kinetic-editorial');

  // Format modal state
  const [selectedFormat, setSelectedFormat] = useState<FormatTemplate | null>(null);
  const [formatTab, setFormatTab] = useState<'keywords' | 'url' | 'upload'>('keywords');
  const [formatKeywords, setFormatKeywords] = useState('');
  const [formatUrl, setFormatUrl] = useState('');
  const [formatError, setFormatError] = useState('');

  // Pre-edit video setup modal state
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingFormatName, setPendingFormatName] = useState('');
  const [setupAspect, setSetupAspect] = useState<'9:16' | '16:9' | '1:1'>('9:16');
  const [setupCaptionStyle, setSetupCaptionStyle] = useState('bold-kinetic');
  const [setupRemoveSilence, setSetupRemoveSilence] = useState(true);
  const [setupAutoBroll, setSetupAutoBroll] = useState(true);

  // Recent video projects
  const [recentVideos, setRecentVideos] = useState<StudioVideoProject[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);

  const loadRecentVideos = useCallback(async () => {
    setRecentLoading(true);
    try {
      const data = await studioFetch<{ projects?: StudioVideoProject[] }>('/video/projects');
      if (Array.isArray(data?.projects)) {
        setRecentVideos(data.projects.slice(0, 4));
      }
    } catch {
      // Offline or unauthenticated — keep empty state clean
      setRecentVideos([]);
    } finally {
      setRecentLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRecentVideos();
  }, [loadRecentVideos]);

  useEffect(() => {
    const onCampaignChange = () => {
      loadRecentVideos();
    };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onCampaignChange);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onCampaignChange);
  }, [loadRecentVideos]);

  useEffect(() => {
    if (!selectedFormat && !pendingFile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        setSelectedFormat(null);
        setPendingFile(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedFormat, pendingFile, busy]);
  const createProjectAndOpen = async (payload: {
    title: string;
    mode: string;
    formatTemplate?: string;
    sourceUrl?: string;
    aspectRatio?: string;
    scriptText?: string;
    templateId?: string;
  }) => {
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('Creating studio project and opening Video Studio…');
    try {
      const created = await studioFetch<{ project?: { id?: string } }>('/video/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: payload.title.trim() || 'Untitled Studio Video',
          mode: payload.mode,
          formatTemplate: payload.formatTemplate || 'B-roll Grid',
          sourceUrl: payload.sourceUrl || undefined,
          aspectRatio: payload.aspectRatio || '9:16',
          scriptText: payload.scriptText || '',
        }),
      });
      await loadRecentVideos();
      const qs = new URLSearchParams();
      if (created?.project?.id) qs.set('projectId', created.project.id);
      qs.set('mode', payload.mode);
      if (payload.templateId) { qs.set('templateId', payload.templateId); qs.set('tab', 'templates'); }
      router.push(`/video-studio?${qs.toString()}`);
    } catch {
      // Graceful fallback when backend studio API is offline: route directly to Video Studio with params
      const qs = new URLSearchParams();
      qs.set('mode', payload.mode);
      if (payload.title.trim()) qs.set('topic', payload.title.trim());
      if (payload.formatTemplate) qs.set('format', payload.formatTemplate);
      if (payload.templateId) { qs.set('templateId', payload.templateId); qs.set('tab', 'templates'); }
      router.push(`/video-studio?${qs.toString()}`);
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleScriptToVideo = async () => {
    if (!scriptTopic.trim()) {
      setErrorMsg('Enter a topic or hook first to generate your studio video.');
      return;
    }
    await createProjectAndOpen({
      title: scriptTopic.trim(),
      mode: 'script',
      formatTemplate: scriptFormatId || 'B-roll Grid',
      aspectRatio: '9:16',
      scriptText: [
        `Topic: ${scriptTopic.trim()}`,
        campaignName ? `Brand: ${campaignName}` : '',
        `Target duration: ${scriptDuration}s`,
        scriptGenreId ? `Genre: ${scriptGenreId}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    });
  };

  const handleAnimatedDoc = async () => {
    if (!docTopic.trim()) {
      setErrorMsg('Enter a documentary topic to start 3D storyboard production.');
      return;
    }
    await createProjectAndOpen({
      title: docTopic.trim(),
      mode: 'animated-doc',
      formatTemplate: docStyleMode === 'painterly' ? 'Painterly Historical Doc' : 'Animated Documentary',
      aspectRatio: docAspect,
      scriptText: `3D Documentary (${docDuration}s, ${docStyleMode}): ${docTopic.trim()}`,
    });
  };

  const handleMotionExplainer = async () => {
    if (!explainerTopic.trim()) {
      setErrorMsg('Enter a topic for your code-motion explainer.');
      return;
    }
    await createProjectAndOpen({
      title: explainerTopic.trim(),
      mode: 'explainer',
      formatTemplate: explainerStyle,
      aspectRatio: '9:16',
      scriptText: `Motion Explainer (${explainerStyle}): ${explainerTopic.trim()}`,
    });
  };

  const handleAudioSelected = async (file: File) => {
    await createProjectAndOpen({
      title: file.name.replace(/\.[^.]+$/, '') || 'Audiogram Studio Video',
      mode: 'audiogram',
      formatTemplate: 'B-roll Grid',
      aspectRatio: '9:16',
    });
  };

  const handleClipSelected = async (file: File) => {
    await createProjectAndOpen({
      title: `Viral Clips — ${file.name.replace(/\.[^.]+$/, '')}`,
      mode: 'clip-shorts',
      formatTemplate: 'Split screen',
      aspectRatio: '9:16',
    });
  };

  const handleConfirmUploadSetup = async () => {
    if (!pendingFile) return;
    const title = pendingFile.name.replace(/\.[^.]+$/, '') || 'Uploaded Studio Video';
    const format = pendingFormatName || 'B-roll Grid';
    setPendingFile(null);
    setPendingFormatName('');
    await createProjectAndOpen({
      title,
      mode: 'auto-edit',
      formatTemplate: format,
      aspectRatio: setupAspect,
      scriptText: `Caption style: ${setupCaptionStyle} | Silence cut: ${setupRemoveSilence ? 'on' : 'off'} | Auto B-roll: ${setupAutoBroll ? 'on' : 'off'}`,
    });
  };

  const handleFormatModalSubmit = async () => {
    if (!selectedFormat) return;
    setFormatError('');

    if (formatTab === 'keywords') {
      if (!formatKeywords.trim()) {
        setFormatError('Enter a topic or keywords to generate this format.');
        return;
      }
      const fmt = selectedFormat.name;
      const tplId = selectedFormat.templateId;
      const kw = formatKeywords.trim();
      setSelectedFormat(null);
      setFormatKeywords('');
      await createProjectAndOpen({
        title: kw,
        mode: 'format-keywords',
        formatTemplate: fmt,
        templateId: tplId,
        aspectRatio: '9:16',
      });
      return;
    }

    if (formatTab === 'url') {
      const cleaned = formatUrl.trim();
      let validUrl = false;
      try {
        const parsed = new URL(cleaned);
        validUrl = (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
      } catch {
        validUrl = false;
      }
      if (!validUrl) {
        setFormatError('Enter a valid http:// or https:// URL with a hostname.');
        return;
      }
      const fmt = selectedFormat.name;
      const tplId = selectedFormat.templateId;
      setSelectedFormat(null);
      setFormatUrl('');
      setBusy(true);
      setStatusMsg('Pulling URL content and building your video storyboard…');
      try {
        await studioFetch('/video/url-to-ad', {
          method: 'POST',
          body: JSON.stringify({ url: cleaned, formatTemplate: fmt }),
        });
        await loadRecentVideos();
        router.push('/video-studio?tab=templates&mode=url&format=' + encodeURIComponent(fmt) + '&templateId=' + encodeURIComponent(tplId));
      } catch {
        await createProjectAndOpen({
          title: `${fmt} from URL`,
          mode: 'url',
          formatTemplate: fmt,
          sourceUrl: cleaned,
          aspectRatio: '9:16',
        });
      } finally {
        setBusy(false);
        setStatusMsg('');
      }
    }
  };

  return (
    <section className="si-studio-home" aria-label="Studio Home">
      {/* Top release / capability pill */}
      <div className="si-sh-banner-wrap">
        <Link href="/video-studio" className="si-sh-banner">
          <Sparkles size={14} aria-hidden="true" />
          <span>
            Social Imperialism Studio: Imperial Video Engine + Sovereign Neural Voice + Visual B-Roll + Branded End-Cards + Motion Engine + 7/7 Pass
          </span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>

      {/* Hero: Edit Your Video */}
      <div className="si-sh-hero">
        <h2 className="si-sh-hero-title">Edit Your Video</h2>

        <div className="si-sh-tab-grid" role="tablist" aria-label="Video creation modes">
          {HERO_TABS.map((t) => {
            const active = heroTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setHeroTab(t.id);
                  setErrorMsg('');
                }}
                className={`si-sh-tab-btn ${active ? 'is-active' : ''}`}
              >
                <span className="si-sh-tab-icon">
                  <HeroTabIcon id={t.id} />
                </span>
                <span className="si-sh-tab-label">{t.label}</span>
                <span className="si-sh-tab-sub">{t.sub}</span>
              </button>
            );
          })}
        </div>

        <div className="si-sh-stage">
          {statusMsg && (
            <div className="si-sh-status-pill" role="status" aria-live="polite">
              <span>⏳</span>
              <span>{statusMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="si-sh-error-bar" role="alert">
              <span>{errorMsg}</span>
              <button
                type="button"
                className="si-sh-error-close"
                aria-label="Dismiss error"
                onClick={() => setErrorMsg('')}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}

          {heroTab === 'script' && (
            <div className="si-sh-form">
              <div className="si-sh-form-head">
                <span className="si-sh-badge">★ Primary Standard Active</span>
                <span className="si-sh-spec">
                  Imperial A-Roll • Sovereign Neural Voice • Zero-Repeat HD B-Roll • -14 LUFS
                </span>
              </div>

              <div className="si-sh-row">
                <span className="si-sh-field-label">Duration</span>
                <div className="si-sh-pill-group">
                  {[30, 60, 85, 120].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setScriptDuration(sec)}
                      className={`si-sh-pill ${scriptDuration === sec ? 'is-active' : ''}`}
                    >
                      {sec === 85 ? '75–85s (7/7 ★)' : sec < 60 ? `${sec} sec` : `${sec / 60} min`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="si-sh-grid-2">
                <select
                  aria-label="Video genre"
                  value={scriptGenreId}
                  onChange={(e) => setScriptGenreId(e.target.value)}
                  className="si-sh-select"
                >
                  <option value="">Genre: Auto-Detect Best (AI Smart)</option>
                  <optgroup label="★ Studio Formats & Multi-Template Genres">
                    <option value="cgi_medical_3d">Genre: Multi-Template Imperial 3D CGI Medical Explainer</option>
                    <option value="cgi_physics_3d">Genre: Multi-Template Imperial 3D CGI Physics Explainer</option>
                    <option value="motion_director">Genre: Motion Director Editorial Kinetic Collage (S1–S8)</option>
                    <option value="bible_story_3d">Genre: 3D Animated Bible Story</option>
                    <option value="car_edit_director">Genre: Car Edit Director (Speed-Ramp &amp; VFX)</option>
                    <option value="dossier_documentary">Genre: Dark Archival Dossier Documentary</option>
                    <option value="painterly_historical">Genre: European Painterly Historical Documentary</option>
                    <option value="stylized_3d_doc">Genre: Stylized 3D Animated Documentary</option>
                    <option value="nature_biology_cartoon">Genre: Nature &amp; Biology Cartoon Shorts</option>
                    <option value="ocean_documentary">Genre: Deep Ocean &amp; Prehistoric Mystery Doc</option>
                    <option value="cinematic_remix_v2v">Genre: Cinematic Video-to-Video Style Remix</option>
                    <option value="stickman_documentary">Genre: Stickman Educational Documentary</option>
                    <option value="clay_sculpting_asmr">Genre: Clay Sculpting A-to-Z ASMR (No Music)</option>
                    <option value="paper_cutout_fable">Genre: 3D Paper-Cutout Moral Fable</option>
                    <option value="vehicle_stunt_physics">Genre: 3D Vehicle Stunt Physics Sim</option>
                    <option value="felt_tales_plush">Genre: Felt Tales Needle-Felted Plush Shorts</option>
                  </optgroup>
                  <optgroup label="Core Creator & Business Genres">
                    <option value="reviews">Genre: Product Reviews (Verdict-First)</option>
                    <option value="documentary">Genre: Documentary / Essay (Dossier)</option>
                    <option value="educational">Genre: Educational / Explainer</option>
                    <option value="marketing">Genre: Marketing / Branded</option>
                    <option value="affiliate">Genre: Affiliate / Direct-Response</option>
                    <option value="howto">Genre: How-To / Tutorial</option>
                    <option value="news">Genre: Breaking News (0% Paid AI)</option>
                    <option value="cinema">Genre: Cinema / Narrative</option>
                    <option value="vlog">Genre: Vlog / Lifestyle</option>
                    <option value="advertising">Genre: Advertising / Paid Social</option>
                  </optgroup>
                </select>

                <select
                  aria-label="Video layout format"
                  value={scriptFormatId}
                  onChange={(e) => setScriptFormatId(e.target.value)}
                  className="si-sh-select"
                >
                  <option value="">Format: Auto-Detect Best Layout (AI Smart)</option>
                  <option value="review">Format: Review / Critique (Pop-out Card)</option>
                  <option value="remake">Format: Remake / Recreation (Full-Frame Grid)</option>
                  <option value="reaction">Format: Reaction / Commentary (50/50 Split Screen)</option>
                  <option value="howto">Format: How-To / Tutorial (Pop-out Card + Step 1/3 HUD)</option>
                  <option value="affiliate">Format: Affiliate / Product Demo (3s Proof Cycle)</option>
                  <option value="educational">Format: Educational / Faceless (15/85)</option>
                  <option value="brand_organic">Format: Brand Marketing / Organic</option>
                  <option value="paid_ad">Format: Paid Video Ad / UGC (+7% Safe)</option>
                </select>
              </div>

              <input
                type="text"
                value={scriptTopic}
                onChange={(e) => setScriptTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !busy) handleScriptToVideo();
                }}
                placeholder="Enter your topic (e.g. Brutal honest 2026 review of creator tools)..."
                className="si-sh-input"
              />

              <button
                type="button"
                disabled={busy || !scriptTopic.trim()}
                onClick={handleScriptToVideo}
                className="si-sh-cta-primary"
              >
                <Sparkles size={15} aria-hidden="true" />
                <span>Generate Video &amp; Open Studio</span>
              </button>
            </div>
          )}

          {heroTab === 'animated-doc' && (
            <div className="si-sh-form">
              <div className="si-sh-form-head">
                <span className="si-sh-badge amber">3D Documentary Pipeline</span>
                <span className="si-sh-spec">Character Sheets • Storyboard Shots • Sovereign Narrator Voice</span>
              </div>

              <div className="si-sh-grid-2">
                <select
                  aria-label="Documentary style mode"
                  value={docStyleMode}
                  onChange={(e) => setDocStyleMode(e.target.value as 'stylized_3d' | 'painterly')}
                  className="si-sh-select"
                >
                  <option value="stylized_3d">Style: Stylized 3D Animated Documentary</option>
                  <option value="painterly">Style: European Painterly Art-House 3D</option>
                </select>

                <select
                  aria-label="Documentary aspect ratio"
                  value={docAspect}
                  onChange={(e) => setDocAspect(e.target.value as '9:16' | '16:9')}
                  className="si-sh-select"
                >
                  <option value="9:16">Aspect: 9:16 Vertical Shorts</option>
                  <option value="16:9">Aspect: 16:9 Widescreen Cinema</option>
                </select>
              </div>

              <div className="si-sh-row">
                <span className="si-sh-field-label">Target Length</span>
                <div className="si-sh-pill-group">
                  {[60, 90, 120, 180].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setDocDuration(sec)}
                      className={`si-sh-pill ${docDuration === sec ? 'is-active' : ''}`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                value={docTopic}
                onChange={(e) => setDocTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !busy) handleAnimatedDoc();
                }}
                placeholder="Enter documentary topic (e.g. How ancient engineers built subterranean aqueducts)..."
                className="si-sh-input"
              />

              <button
                type="button"
                disabled={busy || !docTopic.trim()}
                onClick={handleAnimatedDoc}
                className="si-sh-cta-primary si-sh-cta-amber"
              >
                <Sparkles size={15} aria-hidden="true" />
                <span>Produce 3D Documentary &amp; Open Studio</span>
              </button>
            </div>
          )}

          {(heroTab === 'auto-edit' || heroTab === 'clip') && (
            <div className="si-sh-upload-box">
              <div className="si-sh-upload-icon">
                <Video size={22} aria-hidden="true" />
              </div>
              <h3 className="si-sh-upload-title">
                {heroTab === 'clip'
                  ? 'Upload long-form video to clip viral shorts'
                  : 'Upload talking-head video'}
              </h3>
              <p className="si-sh-upload-desc">
                Automatically transcribes speech, removes silences, injects relevant B-roll, and exports MP4.
              </p>
              <div className="si-sh-actions-center">
                <label className="si-sh-cta-primary">
                  <span>Choose Video File</span>
                  <input
                    type="file"
                    accept="video/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        if (heroTab === 'clip') handleClipSelected(f);
                        else setPendingFile(f);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSelectedFormat(FORMAT_TEMPLATES[2]);
                    setFormatTab('keywords');
                    setFormatError('');
                  }}
                  className="si-sh-cta-secondary"
                >
                  Generate AI Spoken Video
                </button>
              </div>
            </div>
          )}

          {heroTab === 'audio' && (
            <div className="si-sh-upload-box">
              <div className="si-sh-upload-icon">
                <Mic size={22} aria-hidden="true" />
              </div>
              <h3 className="si-sh-upload-title">Upload audio (MP3, WAV, M4A)</h3>
              <p className="si-sh-upload-desc">
                Generates a tailored studio backdrop, muxes into a 9:16 video, and auto-syncs kinetic captions.
              </p>
              <div className="si-sh-actions-center">
                <label className="si-sh-cta-primary">
                  <span>Choose Audio File</span>
                  <input
                    type="file"
                    accept="audio/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleAudioSelected(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {heroTab === 'explainer' && (
            <div className="si-sh-form">
              <div className="si-sh-form-head">
                <span className="si-sh-badge">$0 Code-Motion Engine</span>
                <span className="si-sh-spec">60fps Programmatic Scenes • Procedural Foley • Brand Tokens</span>
              </div>

              <select
                aria-label="Motion explainer visual style"
                value={explainerStyle}
                onChange={(e) => setExplainerStyle(e.target.value)}
                className="si-sh-select"
              >
                <option value="kinetic-editorial">Style: Kinetic Editorial Typography</option>
                <option value="clean-saas-diagram">Style: Clean SaaS Architecture Diagram</option>
                <option value="chalkboard-breakdown">Style: Chalkboard Concept Breakdown</option>
                <option value="data-chart-story">Style: Animated Data &amp; Chart Story</option>
              </select>

              <input
                type="text"
                value={explainerTopic}
                onChange={(e) => setExplainerTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !busy) handleMotionExplainer();
                }}
                placeholder="Enter explainer topic (e.g. Why 90% of landing pages leak conversions)..."
                className="si-sh-input"
              />

              <button
                type="button"
                disabled={busy || !explainerTopic.trim()}
                onClick={handleMotionExplainer}
                className="si-sh-cta-primary"
              >
                <FileText size={15} aria-hidden="true" />
                <span>Launch Motion Explainer</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Start from a format */}
      <div className="si-sh-section">
        <div className="si-sh-section-head">
          <h3 className="si-sh-section-title">Start from a format</h3>
          <span className="si-sh-section-sub">
            Pick a format to auto-create from Keywords, URL, or Video Upload
          </span>
        </div>
        <div className="si-sh-format-strip">
          {FORMAT_TEMPLATES.map((fmt) => (
            <button
              key={fmt.name}
              type="button"
              disabled={busy}
              onClick={() => {
                setSelectedFormat(fmt);
                setFormatTab('keywords');
                setFormatError('');
              }}
              className="si-sh-format-card"
              title={fmt.desc}
            >
              <div className="si-sh-format-tile" style={{ background: fmt.gradient }}>
                <span className="si-sh-format-tag">{fmt.tag}</span>
                <div className="si-sh-format-lines">
                  <div className="si-sh-format-bar-sm" />
                  <div className="si-sh-format-bar-lg" />
                  <div className="si-sh-format-name">{fmt.name}</div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Plan your next video */}
      <div className="si-sh-section">
        <div className="si-sh-section-head">
          <h3 className="si-sh-section-title">Plan your next video</h3>
          <Link href="/calendar" className="si-sh-section-link">
            Or plan my whole month →
          </Link>
        </div>
        <div className="si-sh-plan-grid">
          <Link href="/calendar" className="si-sh-plan-card">
            <span className="si-sh-plan-kicker">Visual Planner</span>
            <span className="si-sh-plan-title">Schedule &amp; Approve Calendar</span>
            <span className="si-sh-plan-desc">
              Map out your weekly publishing cadence, drag-and-drop slots, and approve client deliverables.
            </span>
          </Link>
          <Link href="/browse-posts" className="si-sh-plan-card">
            <span className="si-sh-plan-kicker">Viral Discovery</span>
            <span className="si-sh-plan-title">Browse Trending Posts</span>
            <span className="si-sh-plan-desc">
              Scan high-performing posts and trending articles to remix winning hooks for your campaign.
            </span>
          </Link>
          <Link href="/content-hub" className="si-sh-plan-card">
            <span className="si-sh-plan-kicker">Create &amp; Publish</span>
            <span className="si-sh-plan-title">Imperial AI Post Composer</span>
            <span className="si-sh-plan-desc">
              Turn any video or idea into multi-platform posts, carousels, and first-comment threads.
            </span>
          </Link>
        </div>
      </div>

      {/* Recent Videos */}
      <div className="si-sh-section">
        <div className="si-sh-section-head">
          <h3 className="si-sh-section-title">Recent Videos</h3>
          <Link href="/content-library" className="si-sh-section-link">
            View library →
          </Link>
        </div>

        {recentLoading ? (
          <div className="si-sh-empty-recent" role="status" aria-live="polite">
            <span>Loading recent studio videos…</span>
          </div>
        ) : recentVideos.length > 0 ? (
          <div className="si-sh-recent-grid">
            {recentVideos.map((v) => {
              const isReady = v.status === 'ready' || v.status === 'published' || v.status === 'rendered';
              return (
                <Link
                  key={v.id}
                  href={`/video-studio?projectId=${encodeURIComponent(v.id)}`}
                  className="si-sh-video-card"
                >
                  <div className="si-sh-video-thumb">
                    <Video size={26} aria-hidden="true" />
                    <span className={`si-sh-video-status ${isReady ? 'ready' : ''}`}>
                      {isReady ? 'Ready to Post' : 'Editing'}
                    </span>
                  </div>
                  <div className="si-sh-video-title">{v.title}</div>
                  <div className="si-sh-video-meta">
                    {v.formatTemplate || 'Studio Video'}
                    {v.updatedAt ? ` · ${new Date(v.updatedAt).toLocaleDateString()}` : ''}
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="si-sh-empty-recent">
            <span>No studio videos yet for this campaign — pick a format above or open Video Studio to start.</span>
            <Link href="/video-studio" className="si-sh-cta-secondary">
              Open Video Studio →
            </Link>
          </div>
        )}
      </div>

      {/* Start-From-Format Modal */}
      {selectedFormat && (
        <div
          className="si-sh-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Create ${selectedFormat.name} video`}
          onClick={() => !busy && setSelectedFormat(null)}
        >
          <div className="si-sh-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="si-sh-modal-close"
              aria-label="Close modal"
              disabled={busy}
              onClick={() => setSelectedFormat(null)}
            >
              <X size={16} aria-hidden="true" />
            </button>

            <div>
              <span className="si-sh-badge">{selectedFormat.tag}</span>
              <h3 style={{ margin: '8px 0 4px', fontSize: '1.15rem' }}>{selectedFormat.name}</h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#94a3b8' }}>{selectedFormat.desc}</p>
            </div>

            <div className="si-sh-modal-tabs">
              <button
                type="button"
                className={`si-sh-modal-tab ${formatTab === 'keywords' ? 'is-active' : ''}`}
                onClick={() => { setFormatTab('keywords'); setFormatError(''); }}
              >
                Keywords / Topic
              </button>
              <button
                type="button"
                className={`si-sh-modal-tab ${formatTab === 'url' ? 'is-active' : ''}`}
                onClick={() => { setFormatTab('url'); setFormatError(''); }}
              >
                URL Content Pull
              </button>
              <button
                type="button"
                className={`si-sh-modal-tab ${formatTab === 'upload' ? 'is-active' : ''}`}
                onClick={() => { setFormatTab('upload'); setFormatError(''); }}
              >
                Upload Video
              </button>
            </div>

            {formatTab === 'keywords' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input
                  type="text"
                  value={formatKeywords}
                  onChange={(e) => setFormatKeywords(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !busy) handleFormatModalSubmit(); }}
                  placeholder={`Topic for your ${selectedFormat.name} video...`}
                  className="si-sh-input"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleFormatModalSubmit}
                  className="si-sh-cta-primary"
                >
                  Generate {selectedFormat.name} Video
                </button>
              </div>
            )}

            {formatTab === 'url' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input
                  type="url"
                  value={formatUrl}
                  onChange={(e) => setFormatUrl(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !busy) handleFormatModalSubmit(); }}
                  placeholder="https://example.com/article-or-product"
                  className="si-sh-input"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleFormatModalSubmit}
                  className="si-sh-cta-primary"
                >
                  Pull URL &amp; Build {selectedFormat.name}
                </button>
              </div>
            )}

            {formatTab === 'upload' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <p style={{ margin: 0, fontSize: '0.78rem', color: '#94a3b8' }}>
                  Upload a raw clip and we will apply the {selectedFormat.name} layout, captions, and B-roll automatically.
                </p>
                <label className="si-sh-cta-primary">
                  <span>Upload Video for {selectedFormat.name}</span>
                  <input
                    type="file"
                    accept="video/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setPendingFormatName(selectedFormat.name);
                        setSelectedFormat(null);
                        setPendingFile(f);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            )}

            {formatError && <div className="si-sh-error-bar">{formatError}</div>}
          </div>
        </div>
      )}

      {/* Pre-Edit Video Setup Modal */}
      {pendingFile && (
        <div
          className="si-sh-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Set up your video"
          onClick={() => !busy && setPendingFile(null)}
        >
          <div className="si-sh-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="si-sh-modal-close"
              aria-label="Close setup modal"
              disabled={busy}
              onClick={() => setPendingFile(null)}
            >
              <X size={16} aria-hidden="true" />
            </button>

            <div>
              <span className="si-sh-badge">Pre-Edit Setup</span>
              <h3 style={{ margin: '8px 0 4px', fontSize: '1.1rem' }}>Set up your video</h3>
              <p style={{ margin: 0, fontSize: '0.78rem', color: '#94a3b8' }}>
                File: <strong>{pendingFile.name}</strong>
              </p>
            </div>

            <div className="si-sh-grid-2">
              <select
                aria-label="Output aspect ratio"
                value={setupAspect}
                onChange={(e) => setSetupAspect(e.target.value as '9:16' | '16:9' | '1:1')}
                className="si-sh-select"
              >
                <option value="9:16">9:16 Vertical (Reels / Shorts / TikTok)</option>
                <option value="16:9">16:9 Widescreen (YouTube / LinkedIn)</option>
                <option value="1:1">1:1 Square Feed</option>
              </select>

              <select
                aria-label="Caption style"
                value={setupCaptionStyle}
                onChange={(e) => setSetupCaptionStyle(e.target.value)}
                className="si-sh-select"
              >
                <option value="bold-kinetic">Captions: Bold Kinetic Highlight</option>
                <option value="clean-minimal">Captions: Clean Minimal Editorial</option>
                <option value="high-contrast">Captions: High-Contrast Creator</option>
              </select>
            </div>

            <label className="si-sh-checkbox-row">
              <input
                type="checkbox"
                checked={setupRemoveSilence}
                onChange={(e) => setSetupRemoveSilence(e.target.checked)}
              />
              <span>Automatically detect and cut dead-air silences</span>
            </label>

            <label className="si-sh-checkbox-row">
              <input
                type="checkbox"
                checked={setupAutoBroll}
                onChange={(e) => setSetupAutoBroll(e.target.checked)}
              />
              <span>Inject topic-matched HD B-roll cutouts</span>
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="si-sh-cta-secondary"
                disabled={busy}
                onClick={() => setPendingFile(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="si-sh-cta-primary"
                disabled={busy}
                onClick={handleConfirmUploadSetup}
              >
                Continue to Video Studio →
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
