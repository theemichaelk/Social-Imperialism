'use client';

import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  STUDIO_TEMPLATE_CATALOG,
  STUDIO_TEMPLATE_CATEGORIES,
  VFX_PIPELINES,
  VIRAL_CAR_SUGGESTIONS,
  getVfxPipelineById,
  type StudioTemplate,
} from '@/lib/templatesCatalog';

export interface TemplateCatalogBrowserProps {
  mode: 'launcher' | 'vault' | 'picker';
  selectedTemplateId?: string | null;
  assetTypeFilter?: 'all' | 'image' | 'video' | 'audio';
  starredIds?: Set<string>;
  brandAccent?: string;
  onSelectTemplate?: (template: StudioTemplate) => void;
  onToggleStar?: (template: StudioTemplate) => void;
  onPrimaryAction?: (template: StudioTemplate, extraTopic?: string) => void;
  onSecondaryAction?: (template: StudioTemplate) => void;
  primaryActionLabel?: string;
  secondaryActionLabel?: string;
  compact?: boolean;
}

const PAGE_SIZE = 24;

export function TemplateCatalogBrowser({
  mode,
  selectedTemplateId,
  assetTypeFilter = 'all',
  starredIds,
  brandAccent,
  onSelectTemplate,
  onToggleStar,
  onPrimaryAction,
  onSecondaryAction,
  primaryActionLabel,
  secondaryActionLabel,
  compact = false,
}: TemplateCatalogBrowserProps) {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [category, setCategory] = useState<string>('All');
  const [vfxFilter, setVfxFilter] = useState<string>('all');
  const [assetFilter, setAssetFilter] = useState<string>(assetTypeFilter);
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [onlyPremium, setOnlyPremium] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedCarPrompt, setSelectedCarPrompt] = useState<string>('');

  // Keep assetFilter in sync if parent changes assetTypeFilter
  React.useEffect(() => {
    setAssetFilter(assetTypeFilter);
    setVisibleCount(PAGE_SIZE);
  }, [assetTypeFilter]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return STUDIO_TEMPLATE_CATALOG.filter((t) => {
      if (category !== 'All' && t.category !== category) return false;
      if (vfxFilter !== 'all' && t.vfxPipeline !== vfxFilter) return false;
      if (assetFilter !== 'all' && !t.compatibleAssets.includes(assetFilter as any)) return false;
      if (onlyPremium && !t.premium) return false;
      if (onlyStarred && !(starredIds && starredIds.has(t.id))) return false;
      if (q) {
        const hay = `${t.name} ${t.category} ${t.description} ${t.vfxPipeline} ${t.defaultTopic}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [deferredSearch, category, vfxFilter, assetFilter, onlyPremium, onlyStarred, starredIds]);

  const visibleItems = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);
  const remaining = Math.max(0, filtered.length - visibleItems.length);

  const defaultPrimaryLabel =
    primaryActionLabel ||
    (mode === 'launcher'
      ? 'Produce in Video Studio →'
      : mode === 'vault'
        ? 'Use Template →'
        : 'Apply Template');

  const isCarCategory = category === 'Car Edit Director';

  return (
    <div className="space-y-3">
      {/* Search & Filter Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          placeholder={`Search ${STUDIO_TEMPLATE_CATALOG.length} animated templates (3D, Glitch, Product Ads, Hooks, Car Edit)...`}
          aria-label="Search Templates Studio catalog"
          className="flex-1 min-w-[220px] rounded-xl bg-slate-950/90 border border-slate-700/80 px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
        />

        <select
          aria-label="Filter by VFX pipeline"
          value={vfxFilter}
          onChange={(e) => {
            setVfxFilter(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          className="rounded-xl bg-slate-950/90 border border-slate-700/80 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-sky-400"
        >
          <option value="all">All 12 VFX Pipelines</option>
          {VFX_PIPELINES.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by compatible asset type"
          value={assetFilter}
          onChange={(e) => {
            setAssetFilter(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          className="rounded-xl bg-slate-950/90 border border-slate-700/80 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-sky-400"
        >
          <option value="all">All Asset Types</option>
          <option value="image">Image-Ready</option>
          <option value="video">Video-Ready</option>
          <option value="audio">Audio / Voice-Ready</option>
        </select>

        <button
          type="button"
          onClick={() => {
            setOnlyPremium((v) => !v);
            setVisibleCount(PAGE_SIZE);
          }}
          aria-pressed={onlyPremium}
          className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
            onlyPremium
              ? 'bg-amber-400/20 text-amber-200 border-amber-400/60'
              : 'bg-slate-900/90 text-slate-300 border-slate-700/80 hover:border-slate-500'
          }`}
        >
          ★ Signature
        </button>

        {starredIds && (
          <button
            type="button"
            onClick={() => {
              setOnlyStarred((v) => !v);
              setVisibleCount(PAGE_SIZE);
            }}
            aria-pressed={onlyStarred}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
              onlyStarred
                ? 'bg-sky-500/20 text-sky-200 border-sky-400/60'
                : 'bg-slate-900/90 text-slate-300 border-slate-700/80 hover:border-slate-500'
            }`}
          >
            ♥ Saved ({starredIds.size})
          </button>
        )}
      </div>

      {/* 21 Category Pills */}
      <div
        className="flex flex-wrap gap-1.5"
        role="tablist"
        aria-label="Template categories"
      >
        <button
          type="button"
          role="tab"
          aria-selected={category === 'All'}
          onClick={() => {
            setCategory('All');
            setVisibleCount(PAGE_SIZE);
          }}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
            category === 'All'
              ? 'bg-sky-500 text-slate-950 border-sky-400'
              : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:border-sky-500/50'
          }`}
        >
          All ({STUDIO_TEMPLATE_CATALOG.length})
        </button>
        {STUDIO_TEMPLATE_CATEGORIES.map((c) => (
          <button
            key={c.slug}
            type="button"
            role="tab"
            aria-selected={category === c.name}
            onClick={() => {
              setCategory(c.name);
              setVisibleCount(PAGE_SIZE);
            }}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
              category === c.name
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:border-sky-500/50'
            }`}
          >
            {c.name} ({c.count})
          </button>
        ))}
      </div>

      {/* Viral Car Director Quick-Pick Strip */}
      {isCarCategory && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-rose-200">
              Viral Car Edit Director — 10 Pre-Built Supercar Presets
            </span>
            {selectedCarPrompt && (
              <button
                type="button"
                onClick={() => setSelectedCarPrompt('')}
                className="text-[11px] text-rose-300 hover:underline"
              >
                Clear car preset
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {VIRAL_CAR_SUGGESTIONS.map((car) => {
              const prompt = `${car.name} in ${car.bestColor} — ${car.editStyle} at ${car.location}`;
              const active = selectedCarPrompt === prompt;
              return (
                <button
                  key={car.index}
                  type="button"
                  onClick={() => setSelectedCarPrompt(active ? '' : prompt)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] border transition ${
                    active
                      ? 'bg-rose-500 text-white border-rose-400'
                      : 'bg-slate-950/80 text-slate-200 border-slate-700 hover:border-rose-400/60'
                  }`}
                >
                  #{car.index} {car.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Results meta */}
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>
          Showing <strong className="text-slate-200">{visibleItems.length}</strong> of{' '}
          <strong className="text-slate-200">{filtered.length}</strong> matching templates
          {category !== 'All' ? ` in ${category}` : ''}
        </span>
        {(search || category !== 'All' || vfxFilter !== 'all' || onlyPremium || onlyStarred) && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCategory('All');
              setVfxFilter('all');
              setOnlyPremium(false);
              setOnlyStarred(false);
              setVisibleCount(PAGE_SIZE);
            }}
            className="text-sky-400 hover:underline"
          >
            Reset filters
          </button>
        )}
      </div>

      {/* Template Grid */}
      {visibleItems.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-200 m-0">No templates matched those filters</p>
          <p className="text-xs text-slate-400 m-0">
            Try clearing your search or switching back to All ({STUDIO_TEMPLATE_CATALOG.length}) templates.
          </p>
        </div>
      ) : (
        <div
          className={
            compact
              ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
              : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3'
          }
        >
          {visibleItems.map((tpl) => {
            const vfx = getVfxPipelineById(tpl.vfxPipeline);
            const isSelected = selectedTemplateId === tpl.id;
            const isStarred = Boolean(starredIds && starredIds.has(tpl.id));
            return (
              <div
                key={tpl.id}
                onClick={() => onSelectTemplate?.(tpl)}
                className={`group rounded-2xl border overflow-hidden transition flex flex-col justify-between bg-[#071124]/95 ${
                  isSelected
                    ? 'border-sky-400 ring-2 ring-sky-400/30'
                    : 'border-slate-800/90 hover:border-sky-500/60'
                }`}
              >
                {/* Pure CSS-gradient visual header (fast, zero DOM bloat) */}
                <div
                  className="relative p-3 min-h-[84px] flex flex-col justify-between"
                  style={{
                    background: vfx.gradient,
                    borderBottom: brandAccent ? `2px solid ${brandAccent}` : '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-slate-950/75 text-[10px] font-bold text-slate-100 backdrop-blur-sm">
                      {tpl.category}
                    </span>
                    <div className="flex items-center gap-1">
                      {tpl.premium && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400/90 text-slate-950 text-[10px] font-extrabold">
                          ★ PRO
                        </span>
                      )}
                      {onToggleStar && (
                        <button
                          type="button"
                          aria-label={isStarred ? `Remove ${tpl.name} from saved` : `Save ${tpl.name}`}
                          aria-pressed={isStarred}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleStar(tpl);
                          }}
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-xs transition ${
                            isStarred
                              ? 'bg-rose-500 text-white'
                              : 'bg-slate-950/70 text-slate-200 hover:bg-slate-900'
                          }`}
                        >
                          {isStarred ? '♥' : '♡'}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-white/90 font-semibold mt-3">
                    <span>{vfx.label}</span>
                    <span>{tpl.durationSec}s</span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                  <div>
                    <h4 className="text-xs font-bold text-white m-0 leading-snug">{tpl.name}</h4>
                    <p className="text-[11px] text-slate-400 mt-1 mb-0 line-clamp-2 leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {tpl.compatibleAssets.map((a) => (
                      <span
                        key={a}
                        className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300 uppercase"
                      >
                        {a}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    {onPrimaryAction && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPrimaryAction(tpl, selectedCarPrompt || undefined);
                        }}
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] transition text-center"
                      >
                        {defaultPrimaryLabel}
                      </button>
                    )}
                    {onSecondaryAction && secondaryActionLabel && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSecondaryAction(tpl);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-[11px] font-semibold transition"
                      >
                        {secondaryActionLabel}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Paginated Load More */}
      {remaining > 0 && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-sky-300 transition"
          >
            Load More Templates ({remaining} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
