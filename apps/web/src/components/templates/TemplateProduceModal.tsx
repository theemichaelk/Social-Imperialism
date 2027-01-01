'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { studioFetch } from '@/lib/studioApi';
import {
  getVfxPipelineById,
  selectUniqueTemplateFormula,
  type StudioTemplate,
} from '@/lib/templatesCatalog';
import {
  buildVideoStudioHref,
  writeStudioHandoff,
  type StudioHandoffAsset,
} from '@/lib/studioHandoff';

export interface TemplateProduceModalProps {
  template: StudioTemplate | null;
  initialTopic?: string;
  initialFormula?: StudioTemplate[];
  attachedAsset?: StudioHandoffAsset | null;
  campaignId?: string | null;
  source?: 'content-hub' | 'content-library' | 'video-studio' | 'dashboard' | 'browse-posts';
  onClose: () => void;
  onProduced?: (result: {
    projectId?: string;
    template: StudioTemplate;
    formulaIds: string[];
    topic: string;
    aspectRatio: string;
    durationSec: number;
  }) => void;
}

export function TemplateProduceModal({
  template,
  initialTopic,
  initialFormula,
  attachedAsset,
  campaignId,
  source = 'content-hub',
  onClose,
  onProduced,
}: TemplateProduceModalProps) {
  const router = useRouter();
  const [topic, setTopic] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '1:1'>('9:16');
  const [durationSec, setDurationSec] = useState<number>(15);
  const [useBrandDna, setUseBrandDna] = useState(true);
  const [formula, setFormula] = useState<StudioTemplate[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!template) return;
    setTopic(initialTopic?.trim() || template.defaultTopic);
    setDurationSec(template.durationSec || 15);
    setError(null);
    if (initialFormula && initialFormula.length >= 3) {
      const hasPrimary = initialFormula.some((t) => t.id === template.id);
      setFormula(hasPrimary ? initialFormula.slice(0, 5) : [template, ...initialFormula].slice(0, 5));
    } else {
      const extras = selectUniqueTemplateFormula({
        topic: initialTopic || template.defaultTopic,
        category: template.category,
        assetType: attachedAsset?.assetType,
        excludeIds: [template.id],
        count: 3,
      });
      setFormula([template, ...extras]);
    }
  }, [template, initialTopic, initialFormula, attachedAsset]);

  // Escape key dismissal
  useEffect(() => {
    if (!template) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [template, busy, onClose]);

  if (!template) return null;

  const vfx = getVfxPipelineById(template.vfxPipeline);

  const remixFormula = () => {
    const prevIds = formula.map((t) => t.id);
    const nextExtras = selectUniqueTemplateFormula({
      topic: topic || template.defaultTopic,
      assetType: attachedAsset?.assetType,
      excludeIds: prevIds,
      count: 3,
    });
    setFormula([template, ...nextExtras]);
  };

  const handleProduce = async () => {
    const cleanTopic = topic.trim() || template.defaultTopic;
    const formulaIds = formula.map((t) => t.id);
    setBusy(true);
    setError(null);

    let projectId: string | undefined;
    try {
      const res = await studioFetch<{ ok: boolean; project?: { id: string } }>('/templates/produce', {
        method: 'POST',
        body: JSON.stringify({
          templateId: template.id,
          templateFormulaIds: formulaIds,
          topic: cleanTopic,
          aspectRatio,
          durationSec,
          useBrandDna,
          assetIds: attachedAsset ? [attachedAsset.id] : [],
          campaignId: campaignId || null,
        }),
      });
      projectId = res?.project?.id;
    } catch {
      // Graceful offline fallback: proceed via session handoff even if API is offline
    }

    writeStudioHandoff({
      source,
      templateId: template.id,
      templateFormulaIds: formulaIds,
      projectId,
      topic: cleanTopic,
      aspectRatio,
      durationSec,
      asset: attachedAsset || null,
      campaignId: campaignId || null,
    });

    if (!mountedRef.current) return;
    setBusy(false);

    if (onProduced) {
      onProduced({ projectId, template, formulaIds, topic: cleanTopic, aspectRatio, durationSec });
      onClose();
      return;
    }

    const href = buildVideoStudioHref({
      tab: 'templates',
      templateId: template.id,
      projectId,
      assetId: attachedAsset?.id,
    });
    onClose();
    router.push(href);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Configure ${template.name}`}
      onClick={() => !busy && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-sky-500/30 bg-[#071124] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div
          className="p-4 flex items-start justify-between gap-3"
          style={{ background: vfx.gradient }}
        >
          <div>
            <span className="inline-block px-2 py-0.5 rounded bg-slate-950/75 text-[10px] font-bold text-slate-100">
              {template.category} · {vfx.label}
            </span>
            <h3 className="text-base font-extrabold text-white mt-1.5 mb-0.5">{template.name}</h3>
            <p className="text-xs text-white/85 m-0">{template.description}</p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full bg-slate-950/70 text-white hover:bg-slate-900 flex items-center justify-center text-sm font-bold"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {attachedAsset && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/30 px-3 py-2 flex items-center justify-between text-xs text-emerald-200">
              <span>
                Attached {attachedAsset.assetType.toUpperCase()} asset: <strong>{attachedAsset.name}</strong>
              </span>
              <span className="text-[10px] uppercase tracking-wide text-emerald-300">Pre-bound</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="tpl-produce-topic" className="block text-xs font-bold text-slate-200">
              Video Topic / Brief
            </label>
            <textarea
              id="tpl-produce-topic"
              rows={3}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Describe your hook, product, or story..."
              className="w-full rounded-xl bg-slate-950 border border-slate-700 p-3 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-slate-300">Aspect Ratio</label>
              <div className="flex gap-1">
                {(['9:16', '16:9', '1:1'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setAspectRatio(r)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition ${
                      aspectRatio === r
                        ? 'bg-sky-500 text-slate-950 border-sky-400'
                        : 'bg-slate-950 text-slate-300 border-slate-700'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="tpl-produce-duration" className="block text-[11px] font-bold text-slate-300">
                Target Duration
              </label>
              <select
                id="tpl-produce-duration"
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value={15}>15s (Short Hook)</option>
                <option value={30}>30s (Reel / TikTok)</option>
                <option value={45}>45s (Explainer)</option>
                <option value={60}>60s (Full Story)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-slate-300">Brand DNA Skin</label>
              <button
                type="button"
                aria-pressed={useBrandDna}
                onClick={() => setUseBrandDna((v) => !v)}
                className={`w-full py-1.5 rounded-lg text-xs font-bold border transition ${
                  useBrandDna
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60'
                    : 'bg-slate-950 text-slate-400 border-slate-700'
                }`}
              >
                {useBrandDna ? '✓ Brand DNA Active' : 'Off'}
              </button>
            </div>
          </div>

          {/* 3-5 Unique Template Formula Preview */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-sky-300">
                Multi-Scene Formula ({formula.length} Unique Templates · Zero Repetition)
              </span>
              <button
                type="button"
                onClick={remixFormula}
                className="text-[11px] font-semibold text-amber-300 hover:underline"
              >
                ↻ Auto-Mix New Formula
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {formula.map((t, i) => (
                <span
                  key={t.id}
                  className={`px-2 py-1 rounded-lg text-[11px] border ${
                    i === 0
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-100 font-bold'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  {i + 1}. {t.name}
                </span>
              ))}
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleProduce}
              className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs transition"
            >
              {busy ? 'Creating Video Draft…' : 'Open in Video Studio →'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
