'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { PageShell } from '@/components/PageShell';
import { ViralDeconstructorPanel } from '@/components/ViralDeconstructorPanel';
import { ContentSourcingPanel } from '@/components/ContentSourcingPanel';
import { MultiAccountOperationsPanel } from '@/components/MultiAccountOperationsPanel';
import ImperialComposerPanel from '@/components/suite/ImperialComposerPanel';
import PostDraftTools from '@/components/suite/PostDraftTools';
import WebsiteCampaignWizardPanel from '@/components/studio/WebsiteCampaignWizardPanel';
import { DocumentVisionOcrPanel } from '@/components/DocumentVisionOcrPanel';
import { TemplateCatalogBrowser } from '@/components/templates/TemplateCatalogBrowser';
import { TemplateProduceModal } from '@/components/templates/TemplateProduceModal';
import { suiteFetch } from '@/lib/suiteApi';
import { studioFetch } from '@/lib/studioApi';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';
import {
  STUDIO_TEMPLATE_CATALOG,
  recommendTemplatesForBrief,
  type StudioTemplate,
} from '@/lib/templatesCatalog';
import {
  buildContentHubHref,
  readLocalPresets,
  readStudioHandoff,
  writeLocalPresets,
  writeStudioHandoff,
  type SavedTemplatePreset,
} from '@/lib/studioHandoff';
import { FileSpreadsheet, FileText, PenLine, Rocket } from '@/components/ui/app-dashboard-shell-utils/icons';
import ImperialPostsBoard from '@/components/suite/ImperialPostsBoard';
import ImperialQuickPromptBar from '@/components/studio/ImperialQuickPromptBar';
import ImperialAiWizardPanel from '@/components/studio/ImperialAiWizardPanel';

const CONTENT_HUB_TABS = ['compose', 'templates', 'ocr', 'campaign', 'bulk_csv', 'posts', 'quick-prompt', 'wizard'] as const;
type ContentHubTab = (typeof CONTENT_HUB_TABS)[number];
const isContentHubTab = (v: unknown): v is ContentHubTab => typeof v === 'string' && (CONTENT_HUB_TABS as readonly string[]).includes(v);

function ContentHubInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const draftProjectId = searchParams.get('draftProjectId');
  const presetIdParam = searchParams.get('presetId');

  const [modeTab, setModeTab] = useState<ContentHubTab>(
    isContentHubTab(initialTabParam)
      ? initialTabParam
      : 'compose',
  );
  const [csvText, setCsvText] = useState(
    'scheduledFor,platforms,content,mediaUrl,category,firstComment\n' +
      '2026-12-18T14:00:00Z,facebook|instagram|linkedin,"3 growth systems every brand needs in 2026.",,Educational,"Bookmark for Q1!"',
  );
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [briefText, setBriefText] = useState('');
  const [briefPlatforms, setBriefPlatforms] = useState<string[]>(['tiktok', 'instagram', 'youtube']);
  const [recommendedFormula, setRecommendedFormula] = useState<StudioTemplate[]>([]);
  const [recommendedReason, setRecommendedReason] = useState<string>('');
  const [recBusy, setRecBusy] = useState(false);
  const [produceTemplate, setProduceTemplate] = useState<StudioTemplate | null>(null);
  const [produceTopicOverride, setProduceTopicOverride] = useState<string | undefined>(undefined);
  const [presets, setPresets] = useState<SavedTemplatePreset[]>([]);
  const [brandAccent, setBrandAccent] = useState<string>('#38bdf8');
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);

  useEffect(() => {
    if (isContentHubTab(initialTabParam)) {
      setModeTab(initialTabParam);
    }
  }, [initialTabParam]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      setActiveCampaignId(window.localStorage.getItem('siActiveCampaignId'));
    } catch {
      /* ignore */
    }
    const handoff = readStudioHandoff(false);
    if (handoff?.topic && !briefText) {
      setBriefText(handoff.topic);
    }
  }, [briefText]);

  const loadTemplateContext = useCallback(async () => {
    try {
      const [presetRes, dnaRes] = await Promise.all([
        studioFetch<{ presets?: SavedTemplatePreset[] }>('/templates/presets').catch(() => null),
        studioFetch<{ brandDna?: { palette?: string[] } }>('/brand-dna').catch(() => null),
      ]);
      if (presetRes?.presets) {
        setPresets(presetRes.presets);
        writeLocalPresets(presetRes.presets);
      } else {
        setPresets(readLocalPresets());
      }
      const primaryColor = dnaRes?.brandDna?.palette?.[0];
      if (primaryColor) setBrandAccent(primaryColor);
    } catch {
      setPresets(readLocalPresets());
    }
  }, []);

  useEffect(() => {
    void loadTemplateContext();
    const onCampaignChanged = (ev: Event) => {
      const id = (ev as CustomEvent<{ campaignId?: string }>).detail?.campaignId || null;
      setActiveCampaignId(id);
      void loadTemplateContext();
    };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onCampaignChanged);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onCampaignChanged);
  }, [loadTemplateContext]);

  const starredIds = useMemo(() => new Set(presets.map((p) => p.templateId)), [presets]);

  const handleToggleStar = async (tpl: StudioTemplate) => {
    const existing = presets.find((p) => p.templateId === tpl.id);
    if (existing) {
      const next = presets.filter((p) => p.id !== existing.id);
      setPresets(next);
      writeLocalPresets(next);
      try {
        await studioFetch(`/templates/presets/${encodeURIComponent(existing.id)}`, { method: 'DELETE' });
      } catch {
        /* local state already updated */
      }
      return;
    }

    const optimistic: SavedTemplatePreset = {
      id: `local_${Date.now()}_${tpl.id}`,
      campaignId: activeCampaignId,
      templateId: tpl.id,
      templateName: tpl.name,
      category: tpl.category,
      vfxPipeline: tpl.vfxPipeline,
      templateFormulaIds: [tpl.id],
      name: `${tpl.name} Kit`,
      topic: briefText.trim() || tpl.defaultTopic,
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
      /* keep local preset */
    }
  };

  const runRecommendFormula = async () => {
    setRecBusy(true);
    const excludeIds = recommendedFormula.map((t) => t.id);
    try {
      const res = await studioFetch<{ formula?: StudioTemplate[]; reason?: string }>('/templates/recommend', {
        method: 'POST',
        body: JSON.stringify({
          text: briefText,
          platforms: briefPlatforms,
          excludeIds,
          count: 4,
        }),
      });
      if (res?.formula?.length) {
        setRecommendedFormula(res.formula);
        setRecommendedReason(res.reason || 'Matched to your brief & Brand DNA');
        setRecBusy(false);
        return;
      }
    } catch {
      /* fallback to local deterministic recommender */
    }
    const localRec = recommendTemplatesForBrief({
      text: briefText,
      platforms: briefPlatforms,
      excludeIds,
      count: 4,
    });
    setRecommendedFormula(localRec.formula);
    setRecommendedReason(localRec.reason);
    setRecBusy(false);
  };

  const toggleBriefPlatform = (id: string) => {
    setBriefPlatforms((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  };

  const sendFormulaToCampaign = () => {
    const ids = recommendedFormula.map((t) => t.id);
    writeStudioHandoff({
      source: 'content-hub',
      templateId: ids[0],
      templateFormulaIds: ids,
      topic: briefText.trim() || recommendedFormula[0]?.defaultTopic || '',
      platforms: briefPlatforms,
      campaignId: activeCampaignId,
    });
    setModeTab('campaign');
    setMsg(`Attached ${ids.length}-template formula to your 30-Day Website Auto-Campaign wizard.`);
    router.replace(buildContentHubHref({ tab: 'campaign', templateId: ids[0] }));
  };

  const runBulkCsv = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await suiteFetch<{ scheduledCount: number }>('/composer/bulk-csv/schedule', {
        method: 'POST',
        body: JSON.stringify({ csv: csvText }),
      });
      setMsg(`Bulk scheduled ${res.scheduledCount} post(s) onto your Imperial Calendar!`);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageShell
        title="Imperial Post Composer"
        subtitle="3-Column Social Composer with Imperial AI (Write, Generate Image, Generate Video), Templates Studio (369+ Animated Templates), Drag/Drop File Uploader, Per-Platform Settings, AI Video Disclosure & Full Posting Schedule."
        eyebrow="Create & Publish"
        actions={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <Link href="/content-library" className="btn">Content Library</Link>
            <Link href="/calendar" className="btn">Open Planner</Link>
            <Link href="/video-studio" className="btn primary">AI Video Studio</Link>
          </div>
        }
      />

      <ViralDeconstructorPanel surface="content-hub" />
      <ContentSourcingPanel surface="content-hub" />
      <MultiAccountOperationsPanel surface="content-hub" />

      <div role="tablist" aria-label="Composer modes" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {[
          { id: 'compose' as const, label: 'Social Post Composer (3-Column)', Icon: PenLine },
          { id: 'templates' as const, label: `Templates Studio (${STUDIO_TEMPLATE_CATALOG.length}+)`, Icon: Rocket },
          { id: 'ocr' as const, label: 'Document & Screenshot OCR', Icon: FileText },
          { id: 'campaign' as const, label: '30-Day Website Auto-Campaign', Icon: Rocket },
          { id: 'bulk_csv' as const, label: 'Bulk Schedule via CSV (500)', Icon: FileSpreadsheet },
          { id: 'posts' as const, label: 'Posts Board', Icon: FileSpreadsheet },
          { id: 'quick-prompt' as const, label: 'Quick Prompt', Icon: PenLine },
          { id: 'wizard' as const, label: 'AI Campaign Wizard', Icon: Rocket },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={modeTab === id}
            onClick={() => {
              setModeTab(id);
              // Keep the URL shareable/bookmarkable (e.g. ?tab=posts) without a navigation.
              try { const u = new URL(window.location.href); if (id === 'compose') u.searchParams.delete('tab'); else u.searchParams.set('tab', id); window.history.replaceState(null, '', u.toString()); } catch { /* ignore */ }
            }}
            className={`btn btn-sm ${modeTab === id ? 'primary' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Icon size={14} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <ImperialQuickPromptBar workspace={modeTab === 'quick-prompt'} key={modeTab === 'quick-prompt' ? 'qp-workspace' : 'qp-bar'} />

      {msg && (
        <div role="status" aria-live="polite" className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2 text-xs text-emerald-200">
          {msg}
        </div>
      )}

      {presetIdParam && modeTab === 'campaign' && (
        <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 px-4 py-2 text-xs text-sky-200">
          Loaded saved template preset <strong>{presetIdParam}</strong> for your 30-Day Auto-Campaign batch.
        </div>
      )}

      {modeTab === 'compose' && (
        <>
          <ImperialComposerPanel
            draftProjectId={draftProjectId}
            onOpenTemplatesStudio={(brief) => {
              if (brief) setBriefText(brief);
              setModeTab('templates');
            }}
          />
          <PostDraftTools />
        </>
      )}

      {modeTab === 'templates' && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-sky-500/30 bg-[#071124]/95 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-white m-0">
                  Brief-to-Template Formula Matcher (3–5 Unique Templates)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 mb-0">
                  Describe your post, product, or campaign angle to get a zero-repetition multi-VFX formula tuned to your platforms and Brand DNA.
                </p>
              </div>
              <Link href="/design-studio" className="btn btn-sm">
                Need Static Graphics? Open Design Studio →
              </Link>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <textarea
                rows={2}
                value={briefText}
                onChange={(e) => setBriefText(e.target.value)}
                placeholder="e.g., Launch our new SaaS dashboard with a bold 3D hook, product showcase, and customer proof reel..."
                className="lg:col-span-2 rounded-xl bg-slate-950 border border-slate-700 p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
              <div className="flex flex-col justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {['tiktok', 'instagram', 'youtube', 'linkedin', 'facebook'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => toggleBriefPlatform(p)}
                      aria-pressed={briefPlatforms.includes(p)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase border transition ${
                        briefPlatforms.includes(p)
                          ? 'bg-sky-500/20 text-sky-200 border-sky-400/60'
                          : 'bg-slate-950 text-slate-400 border-slate-800'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={recBusy}
                  onClick={runRecommendFormula}
                  className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs transition"
                >
                  {recBusy ? 'Matching Formula…' : '✦ Match 3–5 Unique Templates'}
                </button>
              </div>
            </div>

            {recommendedFormula.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-sky-300">{recommendedReason}</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={sendFormulaToCampaign}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px]"
                    >
                      Add to 30-Day Campaign →
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProduceTopicOverride(briefText.trim() || undefined);
                        setProduceTemplate(recommendedFormula[0]);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-[11px]"
                    >
                      Produce Formula in Video Studio →
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {recommendedFormula.map((tpl, idx) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setProduceTopicOverride(briefText.trim() || undefined);
                        setProduceTemplate(tpl);
                      }}
                      className="text-left rounded-xl border border-slate-800 hover:border-sky-400 bg-slate-900/90 p-3 transition"
                    >
                      <div className="text-[10px] font-bold text-sky-400">
                        #{idx + 1} · {tpl.category}
                      </div>
                      <div className="text-xs font-bold text-white mt-0.5">{tpl.name}</div>
                      <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">{tpl.description}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-800 bg-[#071124]/85 p-5">
            <TemplateCatalogBrowser
              mode="launcher"
              starredIds={starredIds}
              brandAccent={brandAccent}
              onToggleStar={handleToggleStar}
              onPrimaryAction={(tpl, carPrompt) => {
                setProduceTopicOverride(carPrompt || briefText.trim() || undefined);
                setProduceTemplate(tpl);
              }}
              primaryActionLabel="Produce in Video Studio →"
            />
          </section>
        </div>
      )}

      {modeTab === 'posts' && <ImperialPostsBoard />}
      {modeTab === 'wizard' && <ImperialAiWizardPanel entryMode="content" />}
      {modeTab === 'ocr' && <DocumentVisionOcrPanel defaultMode="competitor_teardown" />}
      {modeTab === 'campaign' && <WebsiteCampaignWizardPanel />}
      {modeTab === 'bulk_csv' && (
        <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-3">
          <h2 className="text-base font-bold text-white">Bulk Schedule via CSV (Up to 500 Posts)</h2>
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 p-3 font-mono text-xs text-slate-200"
          />
          <button
            type="button"
            disabled={busy}
            onClick={runBulkCsv}
            className="px-5 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs"
          >
            {busy ? 'Scheduling…' : 'Schedule All CSV Rows'}
          </button>
        </section>
      )}

      <TemplateProduceModal
        template={produceTemplate}
        initialTopic={produceTopicOverride}
        initialFormula={recommendedFormula.length >= 3 ? recommendedFormula : undefined}
        campaignId={activeCampaignId}
        source="content-hub"
        onClose={() => setProduceTemplate(null)}
      />
    </div>
  );
}

export default function ContentHubPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-400">Loading Imperial Post Composer…</div>}>
      <ContentHubInner />
    </Suspense>
  );
}
