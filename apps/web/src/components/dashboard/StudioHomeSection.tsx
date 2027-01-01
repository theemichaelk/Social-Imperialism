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
import { buildLoginRedirectUrl, clearSession, getApiBase, isAuthError } from '@/lib/api';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';
import './studio-home.css';

function resolveStudioMediaUrl(url?: string | null): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (/^(https?:|blob:|data:)/i.test(raw)) return raw;
  const base = getApiBase();
  return raw.startsWith('/') ? `${base}${raw}` : `${base}/${raw}`;
}

type HeroTabId = 'script' | 'animated-doc' | 'auto-edit' | 'clip' | 'audio' | 'explainer';

type FormatTemplate = {
  name: string;
  tag: string;
  desc: string;
  gradient: string;
  previewImage: string;
  templateId: string;
};

type StudioVideoProject = {
  id: string;
  title: string;
  status?: string;
  outputUrl?: string | null;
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
    previewImage: '/formats/educational-carousel.jpg',
    templateId: 'viral_hooks__paper_tear_reveal',
  },
  {
    name: 'Grid & Cut out',
    tag: 'Visual',
    desc: 'Layers multi-shot visual grids and sharp cutouts dynamically behind your talking head.',
    gradient: 'linear-gradient(135deg, #0284c7, #2563eb)',
    previewImage: '/formats/photo-highlight.jpg',
    templateId: 'glitch_distortion_fx__cyberpunk_glitch_grid',
  },
  {
    name: 'B-roll Grid',
    tag: 'Popular',
    desc: 'High-retention talking-head layout with topic-exact B-roll, stat pills, and kinetic captions.',
    gradient: 'linear-gradient(135deg, #d97706, #ea580c)',
    previewImage: '/formats/promotional-video.jpg',
    templateId: '3d_videos__3d_animated_explainer',
  },
  {
    name: 'Green screen',
    tag: 'Explainer',
    desc: 'Places your presenter cleanly in PiP over full-screen articles, charts, and web visuals.',
    gradient: 'linear-gradient(135deg, #059669, #0d9488)',
    previewImage: '/formats/edu-carousel.jpg',
    templateId: '3d_videos__3d_animated_explainer',
  },
  {
    name: "Do & Don't",
    tag: 'Hook',
    desc: 'Contrasts common mistakes vs. winning tactics with bold side-by-side visual callouts.',
    gradient: 'linear-gradient(135deg, #e11d48, #db2777)',
    previewImage: '/formats/promo-bold.jpg',
    templateId: 'viral_hooks__paper_tear_reveal',
  },
  {
    name: '2 Column',
    tag: 'Compare',
    desc: 'Compares two options, tools, or strategies head-to-head with clear visual scorecards.',
    gradient: 'linear-gradient(135deg, #4f46e5, #7e22ce)',
    previewImage: '/formats/testimonial.jpg',
    templateId: '3d_videos__3d_product_showcase',
  },
  {
    name: '3 Column',
    tag: 'Breakdown',
    desc: 'Breaks complex ideas into 3 structured visual pillars as you speak.',
    gradient: 'linear-gradient(135deg, #0891b2, #2563eb)',
    previewImage: '/formats/educational-design.jpg',
    templateId: '3d_videos__3d_animated_explainer',
  },
  {
    name: 'Logo List',
    tag: 'Tools',
    desc: 'Showcases top tools, apps, or brands with clean animated callout cards.',
    gradient: 'linear-gradient(135deg, #334155, #0f172a)',
    previewImage: '/formats/custom-format.jpg',
    templateId: 'logo_reveal__magnet_pull_logo_formation',
  },
  {
    name: 'This or That',
    tag: 'Debate',
    desc: 'Fast-paced binary debate format engineered for high comments and rewatches.',
    gradient: 'linear-gradient(135deg, #c026d3, #7e22ce)',
    previewImage: '/formats/thought-leadership.jpg',
    templateId: 'funny_clips__gravity_error',
  },
  {
    name: 'Pop-out Card',
    tag: 'Callout',
    desc: 'Highlights key stats, proof points, and quotes with animated pop-out cards.',
    gradient: 'linear-gradient(135deg, #ea580c, #dc2626)',
    previewImage: '/formats/promotional-ai-image.jpg',
    templateId: '3d_videos__3d_product_showcase',
  },
  {
    name: 'Split screen',
    tag: 'Reaction',
    desc: '50/50 vertical split with moving topic footage on top and your face-centered presenter below.',
    gradient: 'linear-gradient(135deg, #0d9488, #059669)',
    previewImage: '/formats/national-day-carousel.jpg',
    templateId: 'cinematic_videos__character_portrait_shot',
  },
  {
    name: 'Long List',
    tag: 'Listicle',
    desc: 'Rapid numbered listicle format with persistent step momentum and visual interrupts.',
    gradient: 'linear-gradient(135deg, #2563eb, #4338ca)',
    previewImage: '/formats/thread.jpg',
    templateId: 'text_quote_animations__bold_kinetic_typography',
  },
  {
    name: 'Animated Documentary',
    tag: '3D Doc',
    desc: 'Stylized 3D animated historical documentary with character sheets, 6-shot/30s storyboards & narrator.',
    gradient: 'linear-gradient(135deg, #b45309, #292524)',
    previewImage: '/videos/posters/last-monkey-king.jpg',
    templateId: 'documentary_studio__dossier_archival_desk_documentary',
  },
  {
    name: 'Painterly Historical Doc',
    tag: 'Art-House',
    desc: 'European painterly art-house 3D animation with character look cards, 12-shot variety & full video SEO.',
    gradient: 'linear-gradient(135deg, #c2410c, #0f172a)',
    previewImage: '/formats/quote-card.jpg',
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
  const [authExpired, setAuthExpired] = useState(false);

  // Script-to-video state
  const [scriptDuration, setScriptDuration] = useState(85);
  const [scriptGenreId, setScriptGenreId] = useState('');
  const [scriptFormatId, setScriptFormatId] = useState('');
  const [scriptAspect, setScriptAspect] = useState<'9:16' | '16:9' | '1:1' | '4:5'>('9:16');
  const [scriptCaptionStyle, setScriptCaptionStyle] = useState('');
  const [scriptVoiceId, setScriptVoiceId] = useState('');
  const [scriptTopic, setScriptTopic] = useState('');

  // Animated documentary state
  const [docTopic, setDocTopic] = useState('');
  const [docDuration, setDocDuration] = useState(90);
  const [docAspect, setDocAspect] = useState<'9:16' | '16:9'>('9:16');
  const [docStyleMode, setDocStyleMode] = useState<'stylized_3d' | 'painterly'>('stylized_3d');

  // Motion explainer state
  const [explainerTopic, setExplainerTopic] = useState('');
  const [explainerStyle, setExplainerStyle] = useState('percussion-type-stomp');
  const [explainerAspect, setExplainerAspect] = useState<'9:16' | '16:9'>('9:16');
  const [explainerDuration, setExplainerDuration] = useState<number>(16);

  // Clip Viral Shorts & Audio-to-Video options
  const [clipCount, setClipCount] = useState<1 | 2 | 3>(3);
  const [clipAspect, setClipAspect] = useState<'9:16' | '16:9' | '1:1'>('9:16');
  const [clipTopic, setClipTopic] = useState('');
  const [audioTitle, setAudioTitle] = useState('');
  const [audioCaption, setAudioCaption] = useState('');
  const [audioAspect, setAudioAspect] = useState<'9:16' | '16:9'>('9:16');

  const formatNarratorLabel = (raw?: string | null) => {
    const v = String(raw || '').toLowerCase();
    if (!v || v === 'none') return 'Studio Audio';
    if (v.includes('foley') && (v.includes('neural') || v.includes('voice'))) return 'Imperial Neural Voice + 48kHz Foley';
    if (v.includes('foley')) return '48kHz Procedural Foley';
    if (v.includes('cli')) return 'Imperial Neural Voice CLI';
    if (v.includes('local') || v.includes('system')) return 'Imperial Local Voice';
    return 'Imperial Neural Voice';
  };

  // Inline preview for rendered video(s)
  const [producedResult, setProducedResult] = useState<{
    modeLabel: string;
    title: string;
    outputUrl: string | null;
    projectId?: string | null;
    durationSec?: number | null;
    sizeBytes?: number | null;
    note?: string | null;
    extraClips?: Array<{ id: string; title: string; outputUrl?: string | null; durationSec?: number }>;
  } | null>(null);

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

  const handleStudioError = useCallback((err: unknown, fallback: string) => {
    if (isAuthError(err)) {
      setAuthExpired(true);
      setErrorMsg('Your session expired or is no longer valid. Sign in again to continue producing videos.');
      return;
    }
    setAuthExpired(false);
    const msg = err instanceof Error ? err.message : '';
    setErrorMsg(msg || fallback);
  }, []);

  const handleSignInAgain = useCallback(() => {
    clearSession();
    if (typeof window !== 'undefined') {
      window.location.replace(buildLoginRedirectUrl('session_expired'));
    }
  }, []);

  const loadRecentVideos = useCallback(async () => {
    setRecentLoading(true);
    try {
      const data = await studioFetch<{ projects?: StudioVideoProject[] }>('/video/projects');
      setAuthExpired(false);
      if (Array.isArray(data?.projects)) {
        setRecentVideos(data.projects.slice(0, 8));
      }
    } catch (err) {
      if (isAuthError(err)) {
        setAuthExpired(true);
        setErrorMsg('Your session expired or is no longer valid. Sign in again to continue producing videos.');
      }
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
  const fileToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      if (file.size > 40 * 1024 * 1024) {
        reject(new Error('File is larger than 40 MB. Trim or compress it first before uploading.'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read the selected file.'));
      reader.readAsDataURL(file);
    });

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
    } catch (err: any) {
      handleStudioError(err, 'Could not create the video project. Please try again.');
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const produceVideoWithPolling = async <T extends { ok?: boolean; error?: string; async?: boolean; jobId?: string }>(
    payload: Record<string, unknown>,
    onStage?: (msg: string) => void,
  ): Promise<T> => {
    const start = await studioFetch<T & { stage?: string; progress?: number }>('/video/produce-mode', {
      method: 'POST',
      body: JSON.stringify({ ...payload, async: true }),
    });
    if (!start?.async || !start?.jobId) {
      return start;
    }
    if (start.stage && onStage) {
      onStage(start.stage + (typeof start.progress === 'number' ? ' (' + start.progress + '%)' : ''));
    }
    const jobId = start.jobId;
    const startedAt = Date.now();
    let consecutiveErrors = 0;
    const maxPolls = 300; // up to 10 minutes for long HD multi-clip FFmpeg renders
    for (let i = 0; i < maxPolls; i++) {
      // Adaptive polling: 1s for fast initial completion, tapering to 1.5s then 2s for long encodes
      const pollIntervalMs = i < 15 ? 1000 : i < 40 ? 1500 : 2000;
      await new Promise((r) => setTimeout(r, pollIntervalMs));
      let poll: {
        ok?: boolean;
        job?: {
          status?: string;
          progress?: number;
          stage?: string;
          elapsedSec?: number;
          stale?: boolean;
          error?: string | null;
          result?: T | null;
        };
      } | null = null;
      try {
        poll = await studioFetch<{
          ok?: boolean;
          job?: {
            status?: string;
            progress?: number;
            stage?: string;
            elapsedSec?: number;
            stale?: boolean;
            error?: string | null;
            result?: T | null;
          };
        }>('/video/produce-mode/jobs/' + encodeURIComponent(jobId), { cache: 'no-store' });
        consecutiveErrors = 0;
      } catch (err: any) {
        if (err?.status === 401 || err?.authExpired || err?.status === 404) throw err;
        consecutiveErrors += 1;
        if (consecutiveErrors >= 5) throw err;
        continue;
      }
      const job = poll?.job;
      if (!job) continue;
      const elapsed =
        typeof job.elapsedSec === 'number'
          ? job.elapsedSec
          : Math.max(0, Math.round((Date.now() - startedAt) / 1000));
      if (job.stage && onStage) {
        const pct = typeof job.progress === 'number' ? ` (${job.progress}%)` : '';
        const staleNote = job.stale ? ' — still encoding heavy video, hang tight' : '';
        onStage(`${job.stage}${pct} · ${elapsed}s${staleNote}`);
      }
      if (job.status === 'completed' && job.result) {
        return job.result;
      }
      if (job.status === 'failed') {
        throw new Error(job.error || job.result?.error || 'Video studio render failed.');
      }
    }
    void loadRecentVideos();
    throw new Error(`Video studio render is still running after 10 minutes (job ${jobId}). Check Recent Videos shortly — it will appear automatically once encoding finishes.`);
  };

  const handleScriptToVideo = async () => {
    const topic = scriptTopic.trim();
    if (!topic) {
      setAuthExpired(false);
      setErrorMsg('Enter a topic or hook first to generate your studio video.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setProducedResult(null);
    setStatusMsg('Generating script, voice narration, captions, and rendering MP4…');
    try {
      const res = await produceVideoWithPolling<{
        ok?: boolean;
        error?: string;
        outputUrl?: string | null;
        project?: { id?: string; title?: string; outputUrl?: string | null };
        rendered?: { durationSec?: number; sizeBytes?: number; audio?: string; voiceEngine?: string; footageProviders?: string[]; formatApplied?: string; genreApplied?: string };
        presetReport?: { aiScriptEngine?: string; voiceEngine?: string; genreLabel?: string; formatLabel?: string; originalityScore?: number; platformsPassed?: number; lufsTarget?: number };
      }>({
          mode: 'script',
          topic,
          durationSec: scriptDuration,
          genreId: scriptGenreId || undefined,
          formatId: scriptFormatId || undefined,
          aspectRatio: scriptAspect,
          captionStyle: scriptCaptionStyle || undefined,
          voiceId: scriptVoiceId || undefined,
        }, setStatusMsg);
      if (res?.ok === false) throw new Error(res.error || 'Imperial Video Studio render failed.');
      await loadRecentVideos();
      const pr = res?.presetReport;
      const specBits = [
        pr?.aiScriptEngine ? `Script: ${pr.aiScriptEngine}` : null,
        pr?.voiceEngine || res?.rendered?.voiceEngine ? `Voice: ${formatNarratorLabel(pr?.voiceEngine || res?.rendered?.voiceEngine)}` : null,
        pr?.genreLabel ? `Genre: ${pr.genreLabel}` : null,
        pr?.formatLabel ? `Format: ${pr.formatLabel}` : null,
        `Aspect: ${scriptAspect}`,
        pr?.platformsPassed ? `${pr.platformsPassed}/7 Pass` : null,
        `-14 LUFS`,
      ].filter(Boolean);
      setProducedResult({
        modeLabel: `Imperial Video Studio ★ · ${pr?.formatLabel || '7/7 Standard'}`,
        title: res?.project?.title || topic,
        outputUrl: res?.outputUrl || res?.project?.outputUrl || null,
        projectId: res?.project?.id || null,
        durationSec: res?.rendered?.durationSec ?? null,
        sizeBytes: res?.rendered?.sizeBytes ?? null,
        note: specBits.join(' • ') || `Rendered with Sovereign Neural Voice, zero-repeat HD B-roll, and -14 LUFS mastering.`,
      });
    } catch (err: any) {
      handleStudioError(err, 'Could not render Imperial Video Studio video.');
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleAnimatedDoc = async () => {
    const topic = docTopic.trim();
    if (!topic) {
      setAuthExpired(false);
      setErrorMsg('Enter a documentary topic to start 3D storyboard production.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setProducedResult(null);
    setStatusMsg('Building 4-scene documentary storyboard, narration, and rendering MP4…');
    try {
      const res = await produceVideoWithPolling<{
        ok?: boolean;
        error?: string;
        outputUrl?: string | null;
        project?: { id?: string; title?: string; outputUrl?: string | null };
        rendered?: { durationSec?: number; sizeBytes?: number; slides?: number; voiceEngine?: string };
        presetReport?: { aiScriptEngine?: string; voiceEngine?: string; styleLabel?: string };
      }>({
          mode: 'animated-doc',
          topic,
          styleMode: docStyleMode,
          aspectRatio: docAspect,
          durationSec: docDuration,
        }, setStatusMsg);
      if (res?.ok === false) throw new Error(res.error || 'Animated Doc render failed.');
      await loadRecentVideos();
      const pr = res?.presetReport;
      setProducedResult({
        modeLabel: docStyleMode === 'painterly' ? 'Animated Doc · Painterly 3D' : 'Animated Doc · Stylized 3D',
        title: res?.project?.title || topic,
        outputUrl: res?.outputUrl || res?.project?.outputUrl || null,
        projectId: res?.project?.id || null,
        durationSec: res?.rendered?.durationSec ?? null,
        sizeBytes: res?.rendered?.sizeBytes ?? null,
        note: [
          `${res?.rendered?.slides || 4} scenes (${docAspect})`,
          pr?.aiScriptEngine ? `Storyboard: ${pr.aiScriptEngine}` : null,
          pr?.voiceEngine || res?.rendered?.voiceEngine ? `Narrator: ${formatNarratorLabel(pr?.voiceEngine || res?.rendered?.voiceEngine)}` : null,
          '-14 LUFS',
        ].filter(Boolean).join(' • '),
      });
    } catch (err: any) {
      handleStudioError(err, 'Could not render Animated Doc video.');
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleMotionExplainer = async () => {
    const topic = explainerTopic.trim();
    if (!topic) {
      setAuthExpired(false);
      setErrorMsg('Enter a topic for your code-motion explainer.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setProducedResult(null);
    setStatusMsg('Rendering Code-Motion scenes + 48 kHz procedural Foley (-14 LUFS)…');
    try {
      const res = await produceVideoWithPolling<{
        ok?: boolean;
        error?: string;
        outputUrl?: string | null;
        project?: { id?: string; title?: string; outputUrl?: string | null };
        rendered?: { durationSec?: number; sizeBytes?: number; resolution?: string; note?: string };
      }>({
          mode: 'explainer',
          topic,
          styleId: explainerStyle,
          aspectRatio: explainerAspect,
          durationSec: explainerDuration,
        }, setStatusMsg);
      if (res?.ok === false) throw new Error(res.error || 'Motion Explainer render failed.');
      await loadRecentVideos();
      setProducedResult({
        modeLabel: 'Motion Explainer · $0 Code + Foley',
        title: res?.project?.title || topic,
        outputUrl: res?.outputUrl || res?.project?.outputUrl || null,
        projectId: res?.project?.id || null,
        durationSec: res?.rendered?.durationSec ?? null,
        sizeBytes: res?.rendered?.sizeBytes ?? null,
        note: res?.rendered?.note || `Rendered at ${res?.rendered?.resolution || '1080p'} mastered to -14 LUFS.`,
      });
    } catch (err: any) {
      handleStudioError(err, 'Could not render Motion Explainer video.');
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleAudioSelected = async (file: File) => {
    setBusy(true);
    setErrorMsg('');
    setProducedResult(null);
    setStatusMsg(`Converting "${file.name}" into a ${audioAspect} waveform studio video…`);
    try {
      const dataUrl = await fileToDataUrl(file);
      const cleanTitle = audioTitle.trim() || file.name.replace(/\.[^.]+$/, '') || 'Audio to Video';
      const res = await studioFetch<{
        ok?: boolean;
        error?: string;
        outputUrl?: string | null;
        asset?: { url?: string };
        project?: { id?: string; title?: string; outputUrl?: string | null };
        rendered?: { durationSec?: number; sizeBytes?: number };
      }>('/video/audiogram', {
        method: 'POST',
        body: JSON.stringify({
          dataUrl,
          title: cleanTitle,
          scriptText: audioCaption.trim(),
          aspectRatio: audioAspect,
        }),
      });
      if (res?.ok === false) throw new Error(res.error || 'Audio to Video export failed.');
      await loadRecentVideos();
      setProducedResult({
        modeLabel: 'Audio to Video · Studio Audiogram',
        title: res?.project?.title || cleanTitle,
        outputUrl: res?.outputUrl || res?.project?.outputUrl || res?.asset?.url || null,
        projectId: res?.project?.id || null,
        durationSec: res?.rendered?.durationSec ?? null,
        sizeBytes: res?.rendered?.sizeBytes ?? null,
        note: `Converted uploaded audio into a ${audioAspect} reactive waveform video with synced captions (-14 LUFS).`,
      });
    } catch (err: any) {
      handleStudioError(err, 'Could not convert audio to video.');
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleClipSelected = async (file: File) => {
    setBusy(true);
    setErrorMsg('');
    setProducedResult(null);
    setStatusMsg(`Slicing "${file.name}" into ${clipCount} viral short clip(s)…`);
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await studioFetch<{
        ok?: boolean;
        error?: string;
        clips?: Array<{
          ok?: boolean;
          error?: string;
          durationSec?: number;
          project?: { id?: string; title?: string; outputUrl?: string | null };
        }>;
      }>('/video/clip-shorts', {
        method: 'POST',
        body: JSON.stringify({
          dataUrl,
          autoDetect: true,
          clipCount,
          aspectRatio: clipAspect,
          topic: clipTopic.trim() || file.name.replace(/\.[^.]+$/, ''),
        }),
      });
      if (res?.ok === false) throw new Error(res.error || 'Viral clip slicing failed.');
      const okClips = (res?.clips || []).filter((c) => c.ok && c.project);
      if (!okClips.length) {
        throw new Error(res?.clips?.[0]?.error || 'No viral clips could be sliced from that file.');
      }
      await loadRecentVideos();
      const first = okClips[0];
      setProducedResult({
        modeLabel: `Clip Viral Shorts · ${okClips.length} Clip(s) Ready`,
        title: first.project?.title || `Viral Shorts — ${file.name}`,
        outputUrl: first.project?.outputUrl || null,
        projectId: first.project?.id || null,
        durationSec: first.durationSec ?? null,
        note: `Created ${okClips.length} ready viral short(s) while keeping your original long-form upload untouched.`,
        extraClips: okClips.map((c) => ({
          id: c.project!.id || '',
          title: c.project!.title || 'Viral Short',
          outputUrl: c.project!.outputUrl || null,
          durationSec: c.durationSec,
        })),
      });
    } catch (err: any) {
      handleStudioError(err, 'Could not clip viral shorts from that video.');
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleConfirmUploadSetup = async () => {
    if (!pendingFile) return;
    const file = pendingFile;
    const title = file.name.replace(/\.[^.]+$/, '') || 'Auto-Edited Studio Video';
    const format = pendingFormatName || 'B-roll Grid';
    setPendingFile(null);
    setPendingFormatName('');
    setBusy(true);
    setErrorMsg('');
    setProducedResult(null);
    setStatusMsg(setupRemoveSilence ? `Analyzing & cutting dead-air silence from "${file.name}"…` : `Preparing "${file.name}" for Video Studio…`);
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await studioFetch<{
        ok?: boolean;
        error?: string;
        outputUrl?: string | null;
        asset?: { url?: string; sizeBytes?: number };
        project?: { id?: string; title?: string; outputUrl?: string | null };
        cut?: { originalSec?: number; finalSec?: number; removedSec?: number; note?: string };
      }>('/video/silence', {
        method: 'POST',
        body: JSON.stringify({
          dataUrl,
          title,
          pace: setupRemoveSilence ? 'tight' : 'off',
          aspectRatio: setupAspect,
          captionStyle: setupCaptionStyle,
          autoBroll: setupAutoBroll,
          formatTemplate: format,
        }),
      });
      if (res?.ok === false) throw new Error(res.error || 'Auto-Edit silence cut failed.');
      await loadRecentVideos();
      const orig = res?.cut?.originalSec ?? 0;
      const fin = res?.cut?.finalSec ?? 0;
      const rem = res?.cut?.removedSec ?? 0;
      setProducedResult({
        modeLabel: 'Auto-Edit Video · Silence Cut Complete',
        title: res?.project?.title || title,
        outputUrl: res?.outputUrl || res?.project?.outputUrl || res?.asset?.url || null,
        projectId: res?.project?.id || null,
        durationSec: fin || null,
        sizeBytes: res?.asset?.sizeBytes ?? null,
        note: res?.cut?.note || (rem > 0 ? `Trimmed ${rem}s of dead-air silence (${orig}s → ${fin}s).` : `Ready at ${fin}s (no long pauses detected).`),
      });
    } catch (err: any) {
      handleStudioError(err, 'Could not auto-edit the uploaded video.');
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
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
      const isDocFormat = /documentary|doc/i.test(fmt);
      const docStyle = /painterly/i.test(fmt) ? 'painterly' : 'stylized_3d';
      setSelectedFormat(null);
      setFormatKeywords('');
      setBusy(true);
      setErrorMsg('');
      setProducedResult(null);
      setStatusMsg(`Rendering real HD footage video for "${kw}" (${fmt})…`);
      try {
        const res = await produceVideoWithPolling<{
          ok?: boolean;
          error?: string;
          outputUrl?: string | null;
          project?: { id?: string; title?: string; outputUrl?: string | null };
          rendered?: { durationSec?: number; sizeBytes?: number; footageClipsCount?: number; voiceEngine?: string };
          presetReport?: { aiScriptEngine?: string; voiceEngine?: string; formatLabel?: string; genreLabel?: string; platformsPassed?: number };
        }>(
            isDocFormat
              ? { mode: 'animated-doc', topic: kw, styleMode: docStyle, aspectRatio: '9:16', durationSec: 60, templateId: tplId, genreId: scriptGenreId || undefined }
              : { mode: 'script', topic: kw, formatId: fmt, templateId: tplId, genreId: scriptGenreId || undefined, durationSec: 60, aspectRatio: '9:16' }
          , setStatusMsg);
        if (res?.ok === false) throw new Error(res.error || `Could not render ${fmt} video.`);
        await loadRecentVideos();
        const pr = res?.presetReport;
        setProducedResult({
          modeLabel: `${pr?.formatLabel || fmt} · Real HD Footage`,
          title: res?.project?.title || kw,
          outputUrl: res?.outputUrl || res?.project?.outputUrl || null,
          projectId: res?.project?.id || null,
          durationSec: res?.rendered?.durationSec ?? null,
          sizeBytes: res?.rendered?.sizeBytes ?? null,
          note: [
            pr?.aiScriptEngine ? `Script: ${pr.aiScriptEngine}` : null,
            pr?.voiceEngine || res?.rendered?.voiceEngine ? `Voice: ${pr?.voiceEngine || res?.rendered?.voiceEngine}` : null,
            `Format: ${pr?.formatLabel || fmt}`,
            pr?.platformsPassed ? `${pr.platformsPassed}/7 Pass` : null,
            '-14 LUFS',
          ].filter(Boolean).join(' • '),
        });
      } catch (err: any) {
        handleStudioError(err, `Could not render ${fmt} video. Please try again.`);
      } finally {
        setBusy(false);
        setStatusMsg('');
      }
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
      } catch (err) {
        if (isAuthError(err)) {
          handleStudioError(err, 'Your session expired. Sign in again to continue.');
          return;
        }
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
                  if (!authExpired) setErrorMsg('');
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
              <div className="si-sh-error-actions">
                {authExpired && (
                  <button
                    type="button"
                    className="si-sh-error-signin"
                    onClick={handleSignInAgain}
                  >
                    Sign in again →
                  </button>
                )}
                <button
                  type="button"
                  className="si-sh-error-close"
                  aria-label="Dismiss error"
                  onClick={() => {
                    setErrorMsg('');
                    setAuthExpired(false);
                  }}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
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
                  <optgroup label="★ Visual Studio Formats">
                    <option value="broll_grid">Format: B-roll Grid (Kinetic Captions)</option>
                    <option value="tier_list">Format: Tier List (S/A/B/C Rank Ladder)</option>
                    <option value="do_dont">Format: Do &amp; Don&apos;t (Green vs Red Verdict)</option>
                    <option value="two_column">Format: 2 Column (Side-by-Side Scorecard)</option>
                    <option value="this_or_that">Format: This or That (Debate VS Split)</option>
                    <option value="three_column">Format: 3 Column (3-Pillar Step HUD)</option>
                    <option value="long_list">Format: Long List (Numbered Countdown)</option>
                    <option value="green_screen">Format: Green Screen (PiP Proof Frame)</option>
                    <option value="logo_list">Format: Logo List (Tool / Brand Cards)</option>
                  </optgroup>
                  <optgroup label="Core Creator &amp; Campaign Layouts">
                    <option value="review">Format: Review / Critique (Pop-out Card)</option>
                    <option value="remake">Format: Remake / Recreation (Grid &amp; Cut Out)</option>
                    <option value="reaction">Format: Reaction / Commentary (50/50 Split Screen)</option>
                    <option value="howto">Format: How-To / Tutorial (Step 1/3 HUD)</option>
                    <option value="affiliate">Format: Affiliate / Product Demo (3s Proof Cycle)</option>
                    <option value="educational">Format: Educational / Faceless (15/85)</option>
                    <option value="brand_organic">Format: Brand Marketing / Organic</option>
                    <option value="paid_ad">Format: Paid Video Ad / UGC (+7% Safe)</option>
                  </optgroup>
                </select>
              </div>

              <div className="si-sh-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                <span className="si-sh-field-label">Aspect Ratio</span>
                <div className="si-sh-pill-group">
                  {(['9:16', '16:9', '1:1', '4:5'] as const).map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      onClick={() => setScriptAspect(ar)}
                      className={`si-sh-pill ${scriptAspect === ar ? 'is-active' : ''}`}
                    >
                      {ar === '9:16' ? '9:16 Vertical' : ar === '16:9' ? '16:9 Widescreen' : ar === '1:1' ? '1:1 Square' : '4:5 Feed'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="si-sh-grid-2">
                <select
                  aria-label="Caption visual style"
                  value={scriptCaptionStyle}
                  onChange={(e) => setScriptCaptionStyle(e.target.value)}
                  className="si-sh-select"
                >
                  <option value="">Style: Auto (Match Genre)</option>
                  <option value="imperial_gold">Style: Imperial Gold (High Contrast)</option>
                  <option value="cyber_cyan">Style: Cyber Cyan (Tech / Explainer)</option>
                  <option value="clean_minimal">Style: Clean Minimal (Editorial Light)</option>
                  <option value="crimson_bold">Style: Crimson Bold (Debate / Hook)</option>
                  <option value="emerald_pop">Style: Emerald Pop (Growth / Finance)</option>
                </select>

                <select
                  aria-label="Narrator voice"
                  value={scriptVoiceId}
                  onChange={(e) => setScriptVoiceId(e.target.value)}
                  className="si-sh-select"
                >
                  <option value="">Voice: Auto (Match Genre)</option>
                  <option value="v_imperial_pro">Voice: Imperial Pro (Authoritative)</option>
                  <option value="v_creator_bright">Voice: Creator Bright (Energetic)</option>
                  <option value="v_consultant_clear">Voice: Consultant Clear (Analytical)</option>
                  <option value="v_narrator_doc">Voice: Documentary Narrator (Deep)</option>
                  <option value="v_spanish_host">Voice: Spanish Host (ES)</option>
                  <option value="v_french_host">Voice: French Host (FR)</option>
                </select>
              </div>

              {scriptGenreId && (
                <div
                  className="si-sh-row"
                  style={{
                    fontSize: '0.74rem',
                    color: '#7dd3fc',
                    background: 'rgba(14, 165, 233, 0.1)',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    borderRadius: 9,
                    padding: '6px 10px',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>
                    Active genre preset: <strong>{scriptGenreId.replace(/_/g, ' ')}</strong>
                    {scriptGenreId === 'clay_sculpting_asmr' ? ' • No Music (ASMR)' : ''}
                    {scriptGenreId === 'news' ? ' • 0% Paid AI' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setScriptGenreId('')}
                    style={{
                      background: 'transparent',
                      border: 0,
                      color: '#bae6fd',
                      cursor: 'pointer',
                      fontSize: '0.72rem',
                      textDecoration: 'underline',
                    }}
                  >
                    Reset to Auto
                  </button>
                </div>
              )}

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
                {heroTab === 'clip'
                  ? 'Automatically slices your long-form video into ready-to-post viral shorts while keeping your original file safe.'
                  : 'Automatically detects and cuts dead-air silences, configures captions & B-roll, and renders an edit-ready MP4.'}
              </p>
              {heroTab === 'clip' && (
                <>
                <div className="si-sh-row" style={{ justifyContent: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <span className="si-sh-field-label">Shorts to generate</span>
                  <div className="si-sh-pill-group">
                    {([1, 2, 3] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setClipCount(n)}
                        className={`si-sh-pill ${clipCount === n ? 'is-active' : ''}`}
                      >
                        {n} {n === 1 ? 'Short' : 'Shorts'}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Viral shorts aspect ratio"
                    value={clipAspect}
                    onChange={(e) => setClipAspect(e.target.value as '9:16' | '16:9' | '1:1')}
                    className="si-sh-select"
                    style={{ maxWidth: 190 }}
                  >
                    <option value="9:16">Aspect: 9:16 Vertical</option>
                    <option value="16:9">Aspect: 16:9 Widescreen</option>
                    <option value="1:1">Aspect: 1:1 Square</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={clipTopic}
                  onChange={(e) => setClipTopic(e.target.value)}
                  placeholder="Optional topic for AI hook titles (e.g. Founder pricing mistakes)..."
                  className="si-sh-input"
                  style={{ maxWidth: 520, margin: '8px auto 0' }}
                />
                </>
              )}
              <div className="si-sh-actions-center">
                <label className="si-sh-cta-primary" style={{ opacity: busy ? 0.6 : 1, pointerEvents: busy ? 'none' : 'auto' }}>
                  <span>{busy ? 'Processing Video…' : 'Choose Video File'}</span>
                  <input
                    type="file"
                    accept="video/*"
                    disabled={busy}
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        if (heroTab === 'clip') void handleClipSelected(f);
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
                Generates a tailored studio backdrop (9:16 or 16:9) with animated dual waveforms and kinetic captions.
              </p>
              <div className="si-sh-grid-2" style={{ width: '100%', maxWidth: 560 }}>
                <input
                  type="text"
                  value={audioTitle}
                  onChange={(e) => setAudioTitle(e.target.value)}
                  placeholder="Optional title (e.g. Founder Growth Episode #1)"
                  className="si-sh-input"
                />
                <input
                  type="text"
                  value={audioCaption}
                  onChange={(e) => setAudioCaption(e.target.value)}
                  placeholder="Optional on-screen caption hook"
                  className="si-sh-input"
                />
              </div>
              <div className="si-sh-row" style={{ justifyContent: 'center', marginTop: 8 }}>
                <span className="si-sh-field-label">Aspect Ratio</span>
                <div className="si-sh-pill-group">
                  {(['9:16', '16:9'] as const).map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      onClick={() => setAudioAspect(ar)}
                      className={`si-sh-pill ${audioAspect === ar ? 'is-active' : ''}`}
                    >
                      {ar === '9:16' ? '9:16 Vertical' : '16:9 Widescreen'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="si-sh-actions-center">
                <label className="si-sh-cta-primary" style={{ opacity: busy ? 0.6 : 1, pointerEvents: busy ? 'none' : 'auto' }}>
                  <span>{busy ? 'Rendering Audiogram…' : 'Choose Audio File'}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    disabled={busy}
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleAudioSelected(f);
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
                <span className="si-sh-spec">Programmatic Scenes • 48 kHz Procedural Foley • -14 LUFS</span>
              </div>

              <div className="si-sh-grid-2">
                <select
                  aria-label="Motion explainer visual style"
                  value={explainerStyle}
                  onChange={(e) => setExplainerStyle(e.target.value)}
                  className="si-sh-select"
                >
                  <option value="percussion-type-stomp">Style: Kinetic Editorial Typography</option>
                  <option value="spatial-glass-tour">Style: Spatial Glass SaaS Walkthrough</option>
                  <option value="quote-highlighter-reel">Style: Editorial Concept Breakdown</option>
                  <option value="stat-chart-race">Style: Animated Data &amp; Chart Story</option>
                  <option value="keynote-bento-grid">Style: Keynote Bento Grid</option>
                  <option value="before-after-split">Style: Before &amp; After Split Wipe</option>
                </select>

                <select
                  aria-label="Motion explainer aspect ratio"
                  value={explainerAspect}
                  onChange={(e) => setExplainerAspect(e.target.value as '9:16' | '16:9')}
                  className="si-sh-select"
                >
                  <option value="9:16">Aspect: 9:16 Vertical Shorts</option>
                  <option value="16:9">Aspect: 16:9 Widescreen HD</option>
                </select>
              </div>

              <div className="si-sh-row">
                <span className="si-sh-field-label">Target Length</span>
                <div className="si-sh-pill-group">
                  {[16, 24, 36, 45].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setExplainerDuration(sec)}
                      className={`si-sh-pill ${explainerDuration === sec ? 'is-active' : ''}`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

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
                <span>{busy ? 'Rendering Motion Explainer…' : 'Render Motion Explainer & Preview'}</span>
              </button>
            </div>
          )}

          {/* Inline Ready Video Preview (shown right after any of the 6 tabs renders a real MP4) */}
          {producedResult && (
            <div
              style={{
                marginTop: 18,
                padding: 16,
                borderRadius: 16,
                border: '1px solid rgba(16, 185, 129, 0.4)',
                background: 'rgba(5, 14, 30, 0.92)',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <span className="si-sh-badge" style={{ background: '#059669' }}>{producedResult.modeLabel}</span>
                  <div style={{ marginTop: 6, fontSize: 15, fontWeight: 700, color: '#ffffff' }}>
                    {producedResult.title}
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                    {producedResult.note || 'Video rendered and ready to edit or schedule.'}
                    {producedResult.durationSec ? ` · ${producedResult.durationSec}s` : ''}
                    {producedResult.sizeBytes ? ` · ${(producedResult.sizeBytes / 1024).toFixed(0)} KB` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setProducedResult(null)}
                  className="si-sh-error-close"
                  aria-label="Close video preview"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>

              {producedResult.outputUrl && (
                <video
                  key={producedResult.outputUrl}
                  src={resolveStudioMediaUrl(producedResult.outputUrl)}
                  controls
                  playsInline
                  style={{
                    width: '100%',
                    maxHeight: 360,
                    borderRadius: 12,
                    background: '#020617',
                    border: '1px solid rgba(56, 189, 248, 0.25)',
                  }}
                />
              )}

              {producedResult.extraClips && producedResult.extraClips.length > 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {producedResult.extraClips.map((clip, i) => (
                    <button
                      key={clip.id || i}
                      type="button"
                      onClick={() => setProducedResult((prev) => prev ? {
                        ...prev,
                        title: clip.title,
                        outputUrl: clip.outputUrl || prev.outputUrl,
                        projectId: clip.id || prev.projectId,
                        durationSec: clip.durationSec ?? prev.durationSec,
                      } : prev)}
                      className={`si-sh-pill ${producedResult.projectId === clip.id ? 'is-active' : ''}`}
                    >
                      {clip.title}{clip.durationSec ? ` (${clip.durationSec}s)` : ''}
                    </button>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {producedResult.projectId && (
                  <>
                    <Link
                      href={`/video-studio?tab=editor&projectId=${encodeURIComponent(producedResult.projectId)}`}
                      className="si-sh-cta-primary"
                    >
                      Open in Video Editor (Timeline) →
                    </Link>
                    <Link
                      href={`/video-studio?tab=lab&projectId=${encodeURIComponent(producedResult.projectId)}`}
                      className="si-sh-cta-secondary"
                    >
                      Open in AI Video Lab
                    </Link>
                  </>
                )}
                {producedResult.outputUrl && (
                  <a
                    href={resolveStudioMediaUrl(producedResult.outputUrl)}
                    download
                    className="si-sh-cta-secondary"
                  >
                    Download MP4
                  </a>
                )}
                <Link href="/content-hub?tab=compose" className="si-sh-cta-secondary">
                  Send to Create &amp; Schedule
                </Link>
              </div>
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
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={fmt.previewImage}
                  alt={`${fmt.name} video format preview`}
                  className="si-sh-format-img"
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
                <span className="si-sh-format-scrim" aria-hidden="true" />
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
            <div className="si-sh-plan-thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/videos/posters/operator-workflow.jpg" alt="Visual Planner preview" loading="lazy" decoding="async" />
            </div>
            <span className="si-sh-plan-kicker">Visual Planner</span>
            <span className="si-sh-plan-title">Schedule &amp; Approve Calendar</span>
            <span className="si-sh-plan-desc">
              Map out your weekly publishing cadence, drag-and-drop slots, and approve client deliverables.
            </span>
          </Link>
          <Link href="/browse-posts" className="si-sh-plan-card">
            <div className="si-sh-plan-thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/videos/posters/network-intelligence.jpg" alt="Viral Discovery preview" loading="lazy" decoding="async" />
            </div>
            <span className="si-sh-plan-kicker">Viral Discovery</span>
            <span className="si-sh-plan-title">Browse Trending Posts</span>
            <span className="si-sh-plan-desc">
              Scan high-performing posts and trending articles to remix winning hooks for your campaign.
            </span>
          </Link>
          <Link href="/content-hub" className="si-sh-plan-card">
            <div className="si-sh-plan-thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/videos/posters/global-publishing.jpg" alt="Imperial AI Post Composer preview" loading="lazy" decoding="async" />
            </div>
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
                  <div className="si-sh-video-thumb" style={{ position: 'relative', overflow: 'hidden' }}>
                    {v.outputUrl ? (
                      <video
                        src={resolveStudioMediaUrl(v.outputUrl)}
                        muted
                        playsInline
                        preload="none"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                        }}
                      />
                    ) : (
                      <Video size={26} aria-hidden="true" />
                    )}
                    <span className={`si-sh-video-status ${isReady ? 'ready' : ''}`} style={{ position: 'relative', zIndex: 2 }}>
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
