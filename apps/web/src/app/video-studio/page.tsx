'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { PageShell } from '@/components/PageShell';
import { LiveDataGatewayWorkbench } from '@/components/LiveDataGatewayWorkbench';
import { TemplateCatalogBrowser } from '@/components/templates/TemplateCatalogBrowser';
import { TemplatePickerDrawer } from '@/components/templates/TemplatePickerDrawer';
import { studioFetch } from '@/lib/studioApi';
import { getApiBase, getToken } from '@/lib/api';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';
import {
  STUDIO_TEMPLATE_CATALOG,
  getTemplateById,
  getVfxPipelineById,
  selectUniqueTemplateFormula,
  type StudioTemplate,
} from '@/lib/templatesCatalog';
import {
  buildContentHubHref,
  readLocalPresets,
  SI_CREDITS_CHANGED,
  readFlowHandoff,
  readStudioHandoff,
  type QuickPromptToVideoStudioHandoff,
  writeLocalPresets,
  writeStudioHandoff,
  type SavedTemplatePreset,
  type StudioHandoffAsset,
} from '@/lib/studioHandoff';
import { VideoEngineeringPanel } from '@/components/knowledge/VideoEngineeringPanel';

function PanelSlot({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" style={{ minHeight: 180, display: 'grid', placeItems: 'center' }}>
      <p style={{ margin: 0 }}>{label}</p>
    </div>
  );
}

const GenreDirectorPanel = dynamic(
  () => import('@/components/studio/GenreDirectorPanel').then((m) => m.GenreDirectorPanel),
  { ssr: false, loading: () => <PanelSlot label="Loading genre director blueprints…" /> },
);
const ViralVideoDirectorPanel = dynamic(
  () => import('@/components/studio/ViralVideoDirectorPanel').then((m) => m.ViralVideoDirectorPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening the viral director…" /> },
);
const CodeMotionExplainerPanel = dynamic(
  () => import('@/components/studio/CodeMotionExplainerPanel').then((m) => m.CodeMotionExplainerPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening the explainer…" /> },
);
const ImperialVideoLabPanel = dynamic(
  () => import('@/components/studio/ImperialVideoLabPanel'),
  { ssr: false, loading: () => <PanelSlot label="Opening the video lab…" /> },
);
const VideoAnalyticsPanel = dynamic(
  () => import('@/components/studio/VideoAnalyticsPanel'),
  { ssr: false, loading: () => <PanelSlot label="Opening video analytics…" /> },
);
const VideosPipelineHub = dynamic(
  () => import('@/components/studio/VideosPipelineHub').then((m) => m.VideosPipelineHub),
  { ssr: false, loading: () => <PanelSlot label="Opening the videos pipeline…" /> },
);
const ImperialVideoEditorPanel = dynamic(
  () => import('@/components/studio/ImperialVideoEditorPanel').then((m) => m.ImperialVideoEditorPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening the Imperial Video Editor…" /> },
);
const ImperialVideoStudioPanel = dynamic(
  () => import('@/components/ImperialVideoStudioPanel').then((m) => m.ImperialVideoStudioPanel),
  { ssr: false, loading: () => <PanelSlot label="Opening production pipelines…" /> },
);

type VideoStudioTab = 'videos' | 'editor' | 'templates' | 'director' | 'explainer' | 'lab' | 'viral-spy' | 'analytics' | 'pipelines';
const VIDEO_STUDIO_TABS: VideoStudioTab[] = ['videos', 'editor', 'templates', 'director', 'explainer', 'lab', 'viral-spy', 'analytics', 'pipelines'];

function resolveInitialTab(params: URLSearchParams): VideoStudioTab {
  const tabParam = params.get('tab') as VideoStudioTab | null;
  if (tabParam && VIDEO_STUDIO_TABS.includes(tabParam)) {
    return tabParam;
  }
  // Deep link straight to a video project opens it in the lab editor.
  if (params.get('projectId')) return 'lab';
  const mode = (params.get('mode') || '').toLowerCase();
  if (mode.includes('explainer')) return 'explainer';
  if (
    mode.includes('url')
    || mode.includes('avatar')
    || mode.includes('talking')
    || mode.includes('script')
    || mode.includes('animated-doc')
    || mode.includes('auto-edit')
    || mode.includes('clip')
    || mode.includes('audio')
  ) return 'lab';
  if (params.get('templateId') || params.get('presetId')) return 'templates';
  return 'director';
}

function VideoStudioInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [tab, setTab] = useState<VideoStudioTab>(() => resolveInitialTab(searchParams));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showEditorHeader, setShowEditorHeader] = useState(false);

  // Active template + non-destructive 3-5 template formula
  const [activeTemplateId, setActiveTemplateId] = useState<string>(
    () => searchParams.get('templateId') || STUDIO_TEMPLATE_CATALOG[0].id,
  );
  const [activeFormulaIds, setActiveFormulaIds] = useState<string[]>(() => {
    const initialId = searchParams.get('templateId') || STUDIO_TEMPLATE_CATALOG[0].id;
    return [initialId];
  });
  const [draftTopic, setDraftTopic] = useState<string>(() => searchParams.get('topic') || searchParams.get('format') || '');
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => searchParams.get('projectId'));
  const [pipelineRefreshKey, setPipelineRefreshKey] = useState(0);
  const [attachedAsset, setAttachedAsset] = useState<StudioHandoffAsset | null>(null);
  const [presets, setPresets] = useState<SavedTemplatePreset[]>([]);
  const [brandDna, setBrandDna] = useState<{ brandName?: string; palette?: string[] } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [campaignChangedBanner, setCampaignChangedBanner] = useState<{ newCampaignId: string | null } | null>(null);
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const [incomingBrief, setIncomingBrief] = useState<QuickPromptToVideoStudioHandoff | null>(null);

  // Sync URL query params whenever deep-linked from /dashboard, /content-hub, /content-library, or /browse-posts
  useEffect(() => {
    const nextTab = resolveInitialTab(searchParams);
    setTab(nextTab);
    const tplParam = searchParams.get('templateId');
    const projParam = searchParams.get('projectId');
    const formatParam = searchParams.get('format');
    const assetParam = searchParams.get('assetId');

    if (tplParam && getTemplateById(tplParam)) {
      setActiveTemplateId(tplParam);
      setActiveFormulaIds((prev) => (prev.includes(tplParam) ? prev : [tplParam, ...prev.slice(0, 3)]));
    }
    if (projParam) setActiveProjectId(projParam);
    if (formatParam && !draftTopic) setDraftTopic(formatParam);

    const handoff = readStudioHandoff(false);
    if (handoff) {
      if (handoff.templateId && getTemplateById(handoff.templateId) && !tplParam) {
        setActiveTemplateId(handoff.templateId);
      }
      if (Array.isArray(handoff.templateFormulaIds) && handoff.templateFormulaIds.length) {
        setActiveFormulaIds(handoff.templateFormulaIds);
      }
      if (handoff.topic) setDraftTopic(handoff.topic);
      if (handoff.projectId && !projParam) setActiveProjectId(handoff.projectId);
      if (handoff.asset) {
        setAttachedAsset(handoff.asset);
      } else if (assetParam) {
        setAttachedAsset({ id: assetParam, name: `Library Asset (${assetParam})`, url: '', assetType: 'video' });
      }
    } else if (assetParam) {
      setAttachedAsset({ id: assetParam, name: `Library Asset (${assetParam})`, url: '', assetType: 'video' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const loadCredits = useCallback(async () => {
    try {
      const token = getToken();
      if (!token) return;
      const res = await fetch(getApiBase() + '/api/billing/credits', {
        headers: { Authorization: 'Bearer ' + token },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data?.balance === 'number') setCreditBalance(data.balance);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    void loadCredits();
    const onCredits = (ev: Event) => {
      const detail = (ev as CustomEvent<{ balance?: number | null }>).detail;
      if (typeof detail?.balance === 'number') setCreditBalance(detail.balance);
      else void loadCredits();
    };
    window.addEventListener(SI_CREDITS_CHANGED, onCredits);
    return () => window.removeEventListener(SI_CREDITS_CHANGED, onCredits);
  }, [loadCredits]);

  useEffect(() => {
    const camp = typeof window !== 'undefined' ? window.localStorage.getItem('siActiveCampaignId') : null;
    const h = readFlowHandoff('quickPromptToVideoStudio', { consume: true, activeCampaignId: camp });
    if (h) {
      setIncomingBrief(h);
      if (h.title) setDraftTopic(h.title);
      setStatusMsg('Loaded video brief "' + h.title + '" from your handoff.');
    }
  }, [searchParams]);

  const selectTab = useCallback((nextTab: VideoStudioTab) => {
    setTab(nextTab);
    const qs = new URLSearchParams();
    qs.set('tab', nextTab);
    if (activeProjectId && (nextTab === 'editor' || nextTab === 'lab')) qs.set('projectId', activeProjectId);
    router.replace('/video-studio?' + qs.toString(), { scroll: false });
  }, [activeProjectId, router]);

  const loadBrandAndPresets = useCallback(async () => {
    try {
      const [dnaRes, presetRes] = await Promise.all([
        studioFetch<{ brandDna?: { brandName?: string; palette?: string[] } }>('/brand-dna').catch(() => null),
        studioFetch<{ presets?: SavedTemplatePreset[] }>('/templates/presets').catch(() => null),
      ]);
      if (dnaRes?.brandDna) setBrandDna(dnaRes.brandDna);
      if (presetRes?.presets) {
        setPresets(presetRes.presets);
        writeLocalPresets(presetRes.presets);
      } else {
        setPresets(readLocalPresets());
      }
    } catch {
      setPresets(readLocalPresets());
    }
  }, []);

  useEffect(() => {
    void loadBrandAndPresets();
  }, [loadBrandAndPresets]);

  // Hydrate bookmarked ?presetId= when presets load (even if sessionStorage is empty)
  useEffect(() => {
    const presetIdParam = searchParams.get("presetId");
    if (!presetIdParam || presets.length === 0) return;
    const match = presets.find((p) => p.id === presetIdParam);
    if (!match) return;
    if (match.templateId && getTemplateById(match.templateId)) {
      setActiveTemplateId(match.templateId);
    }
    if (Array.isArray(match.templateFormulaIds) && match.templateFormulaIds.length) {
      setActiveFormulaIds(match.templateFormulaIds);
    }
    if (match.topic && !draftTopic) {
      setDraftTopic(match.topic);
    }
  }, [searchParams, presets, draftTopic]);

  // Non-destructive campaign-switch banner so unsaved video drafts are never silently overwritten
  useEffect(() => {
    const onCampaignChanged = (ev: Event) => {
      const newCampaignId = (ev as CustomEvent<{ campaignId?: string }>).detail?.campaignId || null;
      setCampaignChangedBanner({ newCampaignId });
    };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onCampaignChanged);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onCampaignChanged);
  }, []);

  const activeTemplate = useMemo(
    () => getTemplateById(activeTemplateId) || STUDIO_TEMPLATE_CATALOG[0],
    [activeTemplateId],
  );
  const activeVfx = getVfxPipelineById(activeTemplate.vfxPipeline);
  const activeFormulaTemplates = useMemo(
    () => activeFormulaIds.map((id) => getTemplateById(id)).filter((t): t is StudioTemplate => Boolean(t)),
    [activeFormulaIds],
  );
  const starredIds = useMemo(() => new Set(presets.map((p) => p.templateId)), [presets]);

  const handleApplyTemplateLive = (tpl: StudioTemplate) => {
    setActiveTemplateId(tpl.id);
    setActiveFormulaIds((prev) => {
      const rest = prev.filter((id) => id !== tpl.id);
      return [tpl.id, ...rest].slice(0, 5);
    });
    setStatusMsg(`Applied "${tpl.name}" (${getVfxPipelineById(tpl.vfxPipeline).label}) non-destructively — your script, captions, and attached media are preserved.`);
  };

  const handleAutoMixFormula = () => {
    const formula = selectUniqueTemplateFormula({
      topic: draftTopic || activeTemplate.defaultTopic,
      assetType: attachedAsset?.assetType,
      excludeIds: activeFormulaIds,
      count: 4,
    });
    if (formula.length) {
      setActiveTemplateId(formula[0].id);
      setActiveFormulaIds(formula.map((t) => t.id));
      setStatusMsg(`Auto-mixed ${formula.length} unique templates for scene-by-scene variety (zero repetition).`);
    }
  };

  const handleToggleStar = async (tpl: StudioTemplate) => {
    const existing = presets.find((p) => p.templateId === tpl.id);
    if (existing) {
      const next = presets.filter((p) => p.id !== existing.id);
      setPresets(next);
      writeLocalPresets(next);
      try {
        await studioFetch(`/templates/presets/${encodeURIComponent(existing.id)}`, { method: 'DELETE' });
      } catch {
        /* ignore */
      }
      return;
    }
    const optimistic: SavedTemplatePreset = {
      id: `local_${Date.now()}_${tpl.id}`,
      templateId: tpl.id,
      templateName: tpl.name,
      category: tpl.category,
      vfxPipeline: tpl.vfxPipeline,
      templateFormulaIds: activeFormulaIds.length ? activeFormulaIds : [tpl.id],
      name: `${tpl.name} Kit`,
      topic: draftTopic || tpl.defaultTopic,
      aspectRatio: '9:16',
      durationSec: tpl.durationSec,
      starred: true,
      useBrandDna: true,
      createdAt: new Date().toISOString(),
    };
    const next = [optimistic, ...presets];
    setPresets(next);
    writeLocalPresets(next);
    try {
      const res = await studioFetch<{ preset?: SavedTemplatePreset }>('/templates/presets', {
        method: 'POST',
        body: JSON.stringify(optimistic),
      });
      if (res?.preset) {
        const saved = res.preset;
        setPresets((prev) => {
          const synced = prev.map((p) => (p.id === optimistic.id ? saved : p));
          writeLocalPresets(synced);
          return synced;
        });
      }
    } catch {
      /* keep local */
    }
  };

  const handleSavePresetToLibrary = async () => {
    const entry: SavedTemplatePreset = {
      id: `local_${Date.now()}_${activeTemplate.id}`,
      templateId: activeTemplate.id,
      templateName: activeTemplate.name,
      category: activeTemplate.category,
      vfxPipeline: activeTemplate.vfxPipeline,
      templateFormulaIds: activeFormulaIds.length ? activeFormulaIds : [activeTemplate.id],
      name: `${activeTemplate.name} — ${(draftTopic || 'Studio Kit').slice(0, 36)}`,
      topic: draftTopic || activeTemplate.defaultTopic,
      aspectRatio: '9:16',
      durationSec: activeTemplate.durationSec,
      starred: true,
      useBrandDna: true,
      assetIds: attachedAsset ? [attachedAsset.id] : [],
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...presets];
    setPresets(next);
    writeLocalPresets(next);
    try {
      const res = await studioFetch<{ preset?: SavedTemplatePreset }>('/templates/presets', {
        method: 'POST',
        body: JSON.stringify(entry),
      });
      if (res?.preset) {
        const saved = res.preset;
        setPresets((prev) => {
          const synced = prev.map((p) => (p.id === entry.id ? saved : p));
          writeLocalPresets(synced);
          return synced;
        });
      }
    } catch {
      /* local saved */
    }
    setStatusMsg(`Saved "${entry.name}" to Content Library → Saved Templates & Kits.`);
  };

  const handleSendToComposer = () => {
    writeStudioHandoff({
      source: 'video-studio',
      templateId: activeTemplate.id,
      templateFormulaIds: activeFormulaIds,
      draftProjectId: activeProjectId || undefined,
      topic: draftTopic || activeTemplate.defaultTopic,
      captionText: `${draftTopic || activeTemplate.defaultTopic}\n\nProduced with ${activeTemplate.name}.`,
      mediaUrl: attachedAsset?.url || undefined,
      isAiVideo: true,
    });
    router.push(
      buildContentHubHref({
        tab: 'compose',
        draftProjectId: activeProjectId || undefined,
        templateId: activeTemplate.id,
      }),
    );
  };

  const compactEditorMode = tab === 'editor' && !showEditorHeader;

  return (
    <div className="space-y-4">
      {!compactEditorMode && (
        <PageShell
          title="Imperial Video Studio"
          subtitle="Templates Studio (369+ Animated Templates), Talking-Head Auto B-Roll, Transcript Editing, AI Avatars, URL-to-Video Ads, Viral Outlier Formats, and Video Performance Analytics."
          eyebrow="Create & Publish"
          actions={
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="btn"
              >
                ✦ Templates ({STUDIO_TEMPLATE_CATALOG.length}+)
              </button>
              <Link href="/content-library" className="btn">Library</Link>
              <Link href="/scheduler" className="btn primary">Schedule AI Video →</Link>
            </div>
          }
        />
      )}

      {/* Non-destructive campaign switch banner */}
      {campaignChangedBanner && (
        <div
          role="alert"
          className="rounded-xl border border-amber-400/50 bg-amber-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100"
        >
          <span>
            Active campaign changed in the sidebar. Apply the new campaign&apos;s Brand DNA &amp; presets, or keep your current video draft untouched?
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setCampaignChangedBanner(null);
                void loadBrandAndPresets();
                setStatusMsg('Applied new campaign Brand DNA & presets without clearing your draft.');
              }}
              className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold"
            >
              Apply New Brand DNA
            </button>
            <button
              type="button"
              onClick={() => setCampaignChangedBanner(null)}
              className="px-3 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 font-semibold"
            >
              Keep Current Draft
            </button>
          </div>
        </div>
      )}

      {/* Pre-bound Content Library Asset Chip */}
      {attachedAsset && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/30 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
          <span>
            Pre-bound Content Library {attachedAsset.assetType.toUpperCase()}:{' '}
            <strong>{attachedAsset.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => setAttachedAsset(null)}
            className="text-emerald-300 hover:underline font-semibold"
          >
            Detach asset ✕
          </button>
        </div>
      )}

      {/* Shared Active Template & Formula Strip (hidden by default in compact Video Editor mode so the editor fills the screen) */}
      {!compactEditorMode && (
      <div className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className="w-3 h-3 rounded-full inline-block shrink-0"
            style={{ background: brandDna?.palette?.[0] || activeVfx.accent }}
          />
          <div className="text-xs">
            <span className="text-slate-400">Active Template: </span>
            <strong className="text-white">{activeTemplate.name}</strong>
            <span className="text-sky-400 ml-1.5">({activeVfx.label})</span>
            {activeFormulaTemplates.length > 1 && (
              <span className="ml-2 px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-bold text-sky-200">
                {activeFormulaTemplates.length}-Template Formula
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-label="Workspace credit balance"
            className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-[11px] font-extrabold text-amber-200"
          >
            {creditBalance == null ? '— cr' : creditBalance.toLocaleString() + ' cr'}
          </span>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-sky-300"
          >
            Swap Template
          </button>
          <button
            type="button"
            onClick={handleAutoMixFormula}
            className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px]"
          >
            ✦ Auto-Mix 3–5 Templates
          </button>
          <button
            type="button"
            onClick={() => void handleSavePresetToLibrary()}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-emerald-300"
          >
            ♥ Save Preset to Library
          </button>
          <button
            type="button"
            onClick={handleSendToComposer}
            className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-[11px]"
          >
            Send to Post Composer →
          </button>
        </div>
      </div>
      )}

      {statusMsg && (
        <div role="status" aria-live="polite" className="rounded-xl bg-sky-500/10 border border-sky-500/30 px-4 py-2 text-xs text-sky-200">
          {statusMsg}
        </div>
      )}

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'videos', label: 'Videos Pipeline (Editing → Ready → Scheduled → Published)' },
          { id: 'editor', label: 'Video Editor (Timeline NLE)' },
          { id: 'templates', label: `Templates Studio (${STUDIO_TEMPLATE_CATALOG.length}+ Animated)` },
          { id: 'director', label: '5-Agent Viral Director & Originality Gate (Manual / Auto)' },
          { id: 'explainer', label: 'Code-Motion Explainer Studio (24 Styles · $0 60fps)' },
          { id: 'lab', label: 'AI Video Lab (Talking-Head, Avatars, URL-to-Ad, Outliers)' },
          { id: 'viral-spy', label: 'Live Viral & Ad Spy Feed' },
          { id: 'analytics', label: 'Video Hook-Rate & Retention Analytics' },
          { id: 'pipelines', label: '12 AI Production Pipelines' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => selectTab(t.id as VideoStudioTab)}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
              tab === t.id
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-[#071124]/95 text-slate-300 border-slate-800 hover:border-sky-400'
            }`}
            style={{ minHeight: 38 }}
          >
            {t.label}
          </button>
        ))}
        {tab === 'editor' && (
          <button
            type="button"
            onClick={() => setShowEditorHeader((v) => !v)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-700 bg-slate-900 text-sky-300 hover:border-sky-400 ml-auto"
          >
            {showEditorHeader ? 'Hide Studio Header' : 'Show Studio Header'}
          </button>
        )}
      </div>

      {tab === 'templates' && (
        <section className="rounded-2xl border border-slate-800 bg-[#071124]/90 p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-end">
            <div className="lg:col-span-2 space-y-1">
              <label htmlFor="vs-template-topic" className="block text-xs font-bold text-slate-200">
                Active Video Brief / Topic
              </label>
              <input
                id="vs-template-topic"
                value={draftTopic}
                onChange={(e) => setDraftTopic(e.target.value)}
                placeholder={activeTemplate.defaultTopic}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-sky-400"
              />
            </div>
            <div className="text-xs text-slate-400">
              Brand DNA: <strong className="text-slate-200">{brandDna?.brandName || 'Active Campaign'}</strong>
              {activeProjectId && (
                <span className="ml-2 text-sky-400">· Draft #{activeProjectId.slice(0, 8)}</span>
              )}
            </div>
          </div>

          {activeFormulaTemplates.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {activeFormulaTemplates.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTemplateId(t.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] border transition ${
                    t.id === activeTemplate.id
                      ? 'bg-sky-500 text-slate-950 border-sky-400 font-extrabold'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-sky-500'
                  }`}
                >
                  Scene {i + 1}: {t.name}
                </button>
              ))}
            </div>
          )}

          <TemplateCatalogBrowser
            mode="picker"
            selectedTemplateId={activeTemplate.id}
            assetTypeFilter={(attachedAsset?.assetType as 'image' | 'video' | 'audio') || 'all'}
            starredIds={starredIds}
            brandAccent={brandDna?.palette?.[0]}
            onToggleStar={handleToggleStar}
            onPrimaryAction={(tpl, carPrompt) => {
              if (carPrompt) setDraftTopic(carPrompt);
              handleApplyTemplateLive(tpl);
            }}
            primaryActionLabel="Apply Template Live"
          />
        </section>
      )}

      {tab === 'videos' && (
        <VideosPipelineHub
          activeProjectId={activeProjectId}
          incomingBrief={incomingBrief}
          onClearIncomingBrief={() => setIncomingBrief(null)}
          refreshKey={pipelineRefreshKey}
          onOpenEditor={(id) => {
            setActiveProjectId(id);
            setTab('lab');
            router.replace('/video-studio?tab=lab&projectId=' + encodeURIComponent(id), { scroll: false });
          }}
          onOpenNle={(id) => {
            setActiveProjectId(id);
            setTab('editor');
            router.replace('/video-studio?tab=editor&projectId=' + encodeURIComponent(id), { scroll: false });
          }}
        />
      )}
      {tab === 'editor' && (
        <ImperialVideoEditorPanel
          projectId={activeProjectId}
          onProjectChange={(id) => {
            setActiveProjectId(id);
            router.replace('/video-studio?tab=editor' + (id ? '&projectId=' + encodeURIComponent(id) : ''), { scroll: false });
          }}
        />
      )}
      {tab === 'director' && (
        <div className="space-y-5">
          <GenreDirectorPanel
            onSendToPipeline={(brief) => {
              setIncomingBrief(brief);
              selectTab('videos');
            }}
            onOpenNle={() => selectTab('editor')}
          />
          <ViralVideoDirectorPanel />
          <VideoEngineeringPanel />
        </div>
      )}
      {tab === 'explainer' && <CodeMotionExplainerPanel />}
      {tab === 'lab' && (
        <ImperialVideoLabPanel
          selectedProjectId={activeProjectId}
          onProjectSaved={(p) => {
            setActiveProjectId(p.id);
            setPipelineRefreshKey((k) => k + 1);
          }}
          onBackToPipeline={() => {
            setPipelineRefreshKey((k) => k + 1);
            setTab('videos');
            router.replace('/video-studio?tab=videos', { scroll: false });
          }}
        />
      )}
      {tab === 'viral-spy' && <LiveDataGatewayWorkbench mode="viral" />}
      {tab === 'analytics' && <VideoAnalyticsPanel />}
      {tab === 'pipelines' && <ImperialVideoStudioPanel />}

      <TemplatePickerDrawer
        open={drawerOpen}
        activeTemplateId={activeTemplate.id}
        activeFormulaIds={activeFormulaIds}
        topic={draftTopic}
        assetType={(attachedAsset?.assetType as 'image' | 'video' | 'audio') || 'all'}
        starredIds={starredIds}
        onClose={() => setDrawerOpen(false)}
        onApplyTemplate={handleApplyTemplateLive}
        onApplyFormula={(formula) => {
          if (formula.length) {
            setActiveTemplateId(formula[0].id);
            setActiveFormulaIds(formula.map((t) => t.id));
            setStatusMsg(`Applied ${formula.length}-template formula live without losing your draft.`);
          }
          setDrawerOpen(false);
        }}
        onToggleStar={handleToggleStar}
      />
    </div>
  );
}

export default function VideoStudioPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-400">Loading Imperial Video Studio…</div>}>
      <VideoStudioInner />
    </Suspense>
  );
}
