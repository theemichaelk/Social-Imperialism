'use client';
import { LibraryTopicsAndDocsPanel } from '@/components/suite/LibraryTopicsAndDocsPanel';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { PageShell } from '@/components/PageShell';
import { ViralDeconstructorPanel } from '@/components/ViralDeconstructorPanel';
import { ContentSourcingPanel } from '@/components/ContentSourcingPanel';
import { ManageableTabNav } from '@/components/ManageableTabNav';
import { suiteFetch } from '@/lib/suiteApi';
import { studioFetch } from '@/lib/studioApi';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';
import LibraryNotesPanel from '@/components/suite/LibraryNotesPanel';
import { TemplateCatalogBrowser } from '@/components/templates/TemplateCatalogBrowser';
import { TemplateProduceModal } from '@/components/templates/TemplateProduceModal';
import {
  getVfxPipelineById,
  recommendTemplatesForBrief,
  type StudioTemplate,
} from '@/lib/templatesCatalog';
import {
  buildContentHubHref,
  buildVideoStudioHref,
  readLocalPresets,
  writeLocalPresets,
  writeFlowHandoff,
  writeStudioHandoff,
  type SavedTemplatePreset,
  type StudioHandoffAsset,
} from '@/lib/studioHandoff';
import { ResearchLibraryPanel } from '@/components/ResearchLibraryPanel';

interface MediaFolder {
  id: string;
  name: string;
}

interface MediaAsset {
  id: string;
  name: string;
  url: string;
  assetType: string;
  folderId: string | null;
  tags: string[] | Record<string, unknown>;
  createdAt: string;
}

const LIBRARY_TABS = [
  { id: 'all', label: 'All Uploads' },
  { id: 'ai', label: 'AI Creations' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
  { id: 'audio', label: 'Audio' },
  { id: 'stock', label: 'Stock Media' },
  { id: 'presets', label: 'Saved Templates & Kits' },
  { id: 'topics', label: 'Topic Pillars' },
  { id: 'docs', label: 'Brand Docs & URL Import' },
];

function ContentLibraryInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState(
    tabParam && LIBRARY_TABS.some((t) => t.id === tabParam) ? tabParam : 'all',
  );
  const [folders, setFolders] = useState<MediaFolder[]>([]);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [activeFolder, setActiveFolder] = useState('all');
  const [search, setSearch] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [assetType, setAssetType] = useState('image');
  const [isAiTag, setIsAiTag] = useState(false);
  const [stockQuery, setStockQuery] = useState('modern brand studio');
  const [stockItems, setStockItems] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  // Templates & Presets Vault state
  const [presets, setPresets] = useState<SavedTemplatePreset[]>([]);
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [animateAsset, setAnimateAsset] = useState<StudioHandoffAsset | null>(null);
  const [produceTemplate, setProduceTemplate] = useState<StudioTemplate | null>(null);
  const [produceAsset, setProduceAsset] = useState<StudioHandoffAsset | null>(null);

  useEffect(() => {
    if (tabParam && LIBRARY_TABS.some((t) => t.id === tabParam)) {
      setActiveTab(tabParam);
    }
  }, [tabParam]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      setActiveCampaignId(window.localStorage.getItem('siActiveCampaignId'));
    } catch {
      /* ignore */
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const [fRes, aRes] = await Promise.all([
        suiteFetch<{ folders: MediaFolder[] }>('/media/folders'),
        suiteFetch<{ assets: MediaAsset[] }>(`/media/assets?folderId=${activeFolder}`),
      ]);
      setFolders(fRes.folders || []);
      setAssets(aRes.assets || []);
    } catch {
      /* ignore */
    }
  }, [activeFolder]);

  const loadPresets = useCallback(async () => {
    try {
      const q = activeCampaignId ? `?campaignId=${encodeURIComponent(activeCampaignId)}` : '';
      const res = await studioFetch<{ presets?: SavedTemplatePreset[] }>(`/templates/presets${q}`);
      if (res?.presets) {
        setPresets(res.presets);
        writeLocalPresets(res.presets);
        return;
      }
    } catch {
      /* fallback to local storage */
    }
    setPresets(readLocalPresets());
  }, [activeCampaignId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadPresets();
    const onCampaignChanged = (ev: Event) => {
      const id = (ev as CustomEvent<{ campaignId?: string }>).detail?.campaignId || null;
      setActiveCampaignId(id);
      void load();
      void loadPresets();
    };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onCampaignChanged);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onCampaignChanged);
  }, [load, loadPresets]);

  // Escape key closes the asset compatibility picker modal
  useEffect(() => {
    if (!animateAsset) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAnimateAsset(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [animateAsset]);

  const searchStock = async () => {
    try {
      const res = await suiteFetch<{ items: any[] }>(`/media/stock?q=${encodeURIComponent(stockQuery)}`);
      setStockItems(res.items || []);
    } catch {
      setStockItems([]);
    }
  };

  useEffect(() => {
    if (activeTab === 'stock' && !stockItems.length) void searchStock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const addAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;
    await suiteFetch('/media/assets', {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        url: url.trim(),
        assetType,
        folderId: activeFolder === 'all' ? null : activeFolder,
        tags: isAiTag ? ['ai-generated', 'synthetic-media'] : ['brand-upload'],
      }),
    });
    setName('');
    setUrl('');
    setMsg('Asset uploaded to Imperial Content Library.');
    await load();
  };

  const tagList = (tags: MediaAsset['tags']) => (Array.isArray(tags) ? tags : []);

  const sendToComposer = (a: MediaAsset) => {
    const isAi = tagList(a.tags).some((t) => /ai-generated|synthetic/i.test(t));
    writeStudioHandoff({
      source: 'content-library',
      mediaUrl: a.url,
      isAiVideo: isAi && a.assetType === 'video',
      topic: a.name,
      captionText: `${a.name}\n\n`,
      asset: { id: a.id, name: a.name, url: a.url, assetType: a.assetType, tags: tagList(a.tags) },
    });
    writeFlowHandoff('libraryAssetToComposer', { assetId: a.id, storageRef: a.url, assetType: a.assetType, captionHint: a.name, campaignId: activeCampaignId });
    router.push('/content-hub?tab=compose&handoff=1');
  };

  const starredIds = useMemo(() => new Set(presets.map((p) => p.templateId)), [presets]);

  const handleToggleStar = async (tpl: StudioTemplate) => {
    const existing = presets.find((p) => p.templateId === tpl.id);
    if (existing) {
      await handleDeletePreset(existing.id);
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
      topic: tpl.defaultTopic,
      aspectRatio: '9:16',
      durationSec: tpl.durationSec,
      starred: true,
      useBrandDna: true,
      createdAt: new Date().toISOString(),
    };
    const next = [optimistic, ...presets];
    setPresets(next);
    writeLocalPresets(next);
    setMsg(`Saved "${tpl.name}" to Saved Templates & Kits.`);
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

  const handleDeletePreset = async (id: string) => {
    const next = presets.filter((p) => p.id !== id);
    setPresets(next);
    writeLocalPresets(next);
    try {
      await studioFetch(`/templates/presets/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      /* local already updated */
    }
  };

  const openPresetInVideoStudio = (preset: SavedTemplatePreset) => {
    writeStudioHandoff({
      source: 'content-library',
      presetId: preset.id,
      templateId: preset.templateId,
      templateFormulaIds: preset.templateFormulaIds,
      topic: preset.topic,
      aspectRatio: preset.aspectRatio,
      durationSec: preset.durationSec,
      campaignId: preset.campaignId || activeCampaignId,
    });
    router.push(
      buildVideoStudioHref({
        tab: 'templates',
        templateId: preset.templateId,
        presetId: preset.id,
      }),
    );
  };

  const spinCampaignFromPreset = (preset: SavedTemplatePreset) => {
    writeStudioHandoff({
      source: 'content-library',
      presetId: preset.id,
      templateId: preset.templateId,
      templateFormulaIds: preset.templateFormulaIds,
      topic: preset.topic,
      campaignId: preset.campaignId || activeCampaignId,
    });
    router.push(buildContentHubHref({ tab: 'campaign', presetId: preset.id, templateId: preset.templateId }));
  };

  const launchAssetWithTemplate = (asset: StudioHandoffAsset, tpl: StudioTemplate) => {
    const rec = recommendTemplatesForBrief({
      text: asset.name,
      assetType: asset.assetType,
      excludeIds: [tpl.id],
      count: 3,
    });
    writeStudioHandoff({
      source: 'content-library',
      templateId: tpl.id,
      templateFormulaIds: [tpl.id, ...rec.formula.map((f) => f.id)],
      topic: asset.name,
      asset,
      campaignId: activeCampaignId,
    });
    setAnimateAsset(null);
    router.push(
      buildVideoStudioHref({
        tab: 'templates',
        templateId: tpl.id,
        assetId: asset.id,
      }),
    );
  };

  const visible = assets.filter((a) => {
    if (search.trim() && !a.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (activeTab === 'ai') return tagList(a.tags).some((t) => /ai-generated|synthetic/i.test(t));
    if (['image', 'video', 'audio'].includes(activeTab)) return a.assetType === activeTab;
    return true;
  });

  const compatibleQuickPicks = useMemo(() => {
    if (!animateAsset) return [];
    return recommendTemplatesForBrief({
      text: animateAsset.name,
      assetType: animateAsset.assetType,
      count: 4,
    }).formula;
  }, [animateAsset]);

  return (
    <div className="space-y-4">
      <PageShell
        title="Content Library"
        subtitle="Centralized digital asset vault with Folders, AI Creation badges, Stock Media, Saved Templates & Kits, and 1-click Animate with Template."
        eyebrow="Create & Publish"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/content-hub?tab=templates" className="btn">Templates Hub</Link>
            <Link href="/design-studio" className="btn">Design Studio</Link>
            <Link href="/video-studio" className="btn primary">AI Video Studio</Link>
          </div>
        }
      />

      <ViralDeconstructorPanel surface="content-library" />
      <ContentSourcingPanel surface="content-library" />
      <ResearchLibraryPanel surface="content-library" />

      <ManageableTabNav
        pageId="content-library"
        catalog={LIBRARY_TABS}
        active={activeTab}
        onChange={(next) => {
          setActiveTab(next);
          if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.set('tab', next);
            window.history.replaceState({}, '', url.pathname + url.search);
          }
        }}
      />

      <LibraryNotesPanel />

      {msg && (
        <div role="status" aria-live="polite" className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2 text-xs text-emerald-200">
          {msg}
        </div>
      )}

      {activeTab === 'topics' ? (
        <LibraryTopicsAndDocsPanel mode="topics" />
      ) : activeTab === 'docs' ? (
        <LibraryTopicsAndDocsPanel mode="docs" onMediaImported={() => void load()} />
      ) : activeTab === 'presets' ? (
        <div className="space-y-4">
          <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-white m-0">
                  Saved Templates &amp; Brand-DNA Kits ({presets.length})
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 mb-0">
                  Campaign-scoped favorites and reusable Brand-DNA video kits. Launch straight into Video Studio or spin a 30-Day Campaign batch.
                </p>
              </div>
              <Link href="/video-studio?tab=templates" className="btn btn-sm primary">
                Open Templates Studio →
              </Link>
            </div>

            {presets.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-6 text-center text-xs text-slate-400">
                No saved template presets for this campaign yet — star any template below or save a kit from Video Studio.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {presets.map((p) => {
                  const vfx = getVfxPipelineById(p.vfxPipeline);
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-slate-800 bg-[#050a14] overflow-hidden flex flex-col justify-between"
                    >
                      <div className="p-3" style={{ background: vfx.gradient }}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded bg-slate-950/75 text-[10px] font-bold text-slate-100">
                            {p.category}
                          </span>
                          <span className="text-[10px] font-bold text-white/90">
                            {p.aspectRatio} · {p.durationSec}s
                          </span>
                        </div>
                        <div className="text-sm font-extrabold text-white mt-2">{p.name}</div>
                      </div>
                      <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="text-[11px] font-semibold text-sky-300">{p.templateName}</div>
                          <p className="text-[11px] text-slate-400 mt-1 mb-0 line-clamp-2">{p.topic}</p>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => openPresetInVideoStudio(p)}
                            className="flex-1 px-2.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px]"
                          >
                            Video Studio →
                          </button>
                          <button
                            type="button"
                            onClick={() => spinCampaignFromPreset(p)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px]"
                          >
                            30-Day Batch
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeletePreset(p.id)}
                            className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-rose-400 text-[11px]"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-800 bg-[#071124]/85 p-5 space-y-2">
            <h3 className="text-sm font-extrabold text-white m-0">Browse &amp; Star Templates for Your Vault</h3>
            <TemplateCatalogBrowser
              mode="vault"
              starredIds={starredIds}
              onToggleStar={handleToggleStar}
              onPrimaryAction={(tpl) => {
                setProduceAsset(null);
                setProduceTemplate(tpl);
              }}
              primaryActionLabel="Use Template →"
            />
          </section>
        </div>
      ) : activeTab === 'stock' ? (
        <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-4">
          <div className="flex gap-2">
            <input
              value={stockQuery}
              onChange={(e) => setStockQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void searchStock()}
              placeholder="Search royalty-free stock media…"
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <button type="button" onClick={searchStock} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs">
              Search Stock
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {stockItems.map((it) => (
              <div key={it.id} className="rounded-xl border border-slate-800 bg-[#050a14] overflow-hidden flex flex-col justify-between">
                <img src={it.thumbnailUrl} alt={it.name} className="w-full h-32 object-cover" />
                <div className="p-2.5 space-y-2">
                  <div className="text-[11px] text-slate-200 truncate">{it.name}</div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await suiteFetch('/media/assets', {
                          method: 'POST',
                          body: JSON.stringify({ name: it.name, url: it.url, assetType: 'image', tags: it.tags }),
                        });
                        setMsg(`Saved "${it.name}" to Library.`);
                        await load();
                      }}
                      className="px-2.5 py-1 rounded bg-sky-500 text-slate-950 text-[10px] font-bold"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setAnimateAsset({
                          id: String(it.id),
                          name: it.name,
                          url: it.url,
                          assetType: 'image',
                        })
                      }
                      className="flex-1 px-2 py-1 rounded bg-amber-400/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold"
                    >
                      Animate →
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Folder Sidebar */}
          <aside className="lg:col-span-3 rounded-2xl border border-sky-500/20 bg-[#071124]/95 p-4 space-y-3">
            <div className="text-xs font-bold text-white">Folders</div>
            <button
              type="button"
              onClick={() => setActiveFolder('all')}
              className={`w-full text-left px-3 py-1.5 rounded-lg text-xs ${activeFolder === 'all' ? 'bg-sky-500/20 text-sky-200 font-bold' : 'text-slate-400'}`}
            >
              All Uploads ({assets.length})
            </button>
            {folders.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFolder(f.id)}
                className={`w-full text-left px-3 py-1.5 rounded-lg text-xs ${activeFolder === f.id ? 'bg-sky-500/20 text-sky-200 font-bold' : 'text-slate-400'}`}
              >
                {f.name}
              </button>
            ))}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newFolder.trim()) return;
                await suiteFetch('/media/folders', { method: 'POST', body: JSON.stringify({ name: newFolder.trim() }) });
                setNewFolder('');
                await load();
              }}
              className="flex gap-1.5 pt-2 border-t border-slate-800"
            >
              <input
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value)}
                placeholder="New folder"
                className="flex-1 rounded bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white"
              />
              <button type="submit" className="px-2.5 rounded bg-sky-500 text-slate-950 font-bold text-xs">
                +
              </button>
            </form>
          </aside>

          {/* Main Asset Grid */}
          <div className="lg:col-span-9 space-y-3">
            <form onSubmit={addAsset} className="rounded-2xl border border-sky-500/20 bg-[#071124]/95 p-4 grid grid-cols-1 md:grid-cols-6 gap-2 items-center">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Asset name" className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Media URL (image/video/audio)" className="md:col-span-2 rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <select value={assetType} onChange={(e) => setAssetType(e.target.value)} className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white">
                <option value="image">Image</option>
                <option value="video">Video</option>
                <option value="audio">Audio</option>
              </select>
              <label className="flex items-center gap-1.5 text-[11px] text-amber-300 cursor-pointer">
                <input type="checkbox" checked={isAiTag} onChange={(e) => setIsAiTag(e.target.checked)} />
                AI-Generated
              </label>
              <button type="submit" className="py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs">+ Upload</button>
            </form>

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search library assets…"
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            />

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {visible.length === 0 && (
                <div className="col-span-full rounded-2xl border border-slate-800 bg-[#071124]/95 p-8 text-center text-xs text-slate-400">
                  No assets in this view yet. Upload above, save from Stock Media, or render a video in Video Studio.
                </div>
              )}
              {visible.map((a) => {
                const isAi = tagList(a.tags).some((t) => /ai-generated|synthetic/i.test(t));
                return (
                  <div key={a.id} className="rounded-xl border border-slate-800 bg-[#050a14] overflow-hidden flex flex-col">
                    <div className="h-32 bg-slate-900 flex items-center justify-center relative overflow-hidden">
                      {a.assetType === 'video' ? (
                        <video src={a.url} muted className="w-full h-full object-cover" />
                      ) : a.assetType === 'image' ? (
                        <img src={a.url} alt={a.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-xs font-bold uppercase text-sky-300">{a.assetType}</span>
                      )}
                      {isAi && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black uppercase"
                          style={{ position: 'absolute', top: 6, right: 6 }}
                        >
                          AI Media
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                      <div className="text-xs font-bold text-white truncate">{a.name}</div>
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setAnimateAsset({
                              id: a.id,
                              name: a.name,
                              url: a.url,
                              assetType: a.assetType,
                              tags: tagList(a.tags),
                            })
                          }
                          className="w-full px-2 py-1 rounded bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 text-amber-200 font-bold text-[10px] transition"
                        >
                          ✦ Animate with Template →
                        </button>
                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <button type="button" onClick={() => sendToComposer(a)} className="px-2 py-1 rounded bg-sky-500 text-slate-950 font-bold">
                            Compose →
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await suiteFetch(`/media/assets/${a.id}`, { method: 'DELETE' });
                              await load();
                            }}
                            className="text-rose-400"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Asset-Compatible Template Picker Modal */}
      {animateAsset && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Animate ${animateAsset.name} with a template`}
          onClick={() => setAnimateAsset(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[85vh] rounded-2xl border border-sky-500/30 bg-[#071124] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-white m-0">
                  Animate &ldquo;{animateAsset.name}&rdquo; with a Compatible Template
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5 mb-0">
                  Filtered to {animateAsset.assetType.toUpperCase()}-compatible templates. Your asset will open pre-bound in Video Studio.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAnimateAsset(null)}
                aria-label="Close compatibility picker"
                className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 flex items-center justify-center text-sm font-bold"
              >
                ✕
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-4">
              {compatibleQuickPicks.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-amber-300">Recommended for this {animateAsset.assetType}:</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {compatibleQuickPicks.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => launchAssetWithTemplate(animateAsset, tpl)}
                        className="text-left rounded-xl border border-amber-400/35 hover:border-amber-400 bg-slate-900/90 p-2.5 transition"
                      >
                        <div className="text-[10px] font-bold text-amber-300">{tpl.category}</div>
                        <div className="text-xs font-bold text-white mt-0.5">{tpl.name}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <TemplateCatalogBrowser
                mode="vault"
                compact
                assetTypeFilter={(animateAsset.assetType as 'image' | 'video' | 'audio') || 'all'}
                starredIds={starredIds}
                onToggleStar={handleToggleStar}
                onPrimaryAction={(tpl) => launchAssetWithTemplate(animateAsset, tpl)}
                primaryActionLabel="Animate in Video Studio →"
              />
            </div>
          </div>
        </div>
      )}

      <TemplateProduceModal
        template={produceTemplate}
        attachedAsset={produceAsset}
        campaignId={activeCampaignId}
        source="content-library"
        onClose={() => {
          setProduceTemplate(null);
          setProduceAsset(null);
        }}
      />
    </div>
  );
}

export default function ContentLibraryPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-400">Loading Imperial Content Library…</div>}>
      <ContentLibraryInner />
    </Suspense>
  );
}
