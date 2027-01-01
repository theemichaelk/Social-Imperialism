'use client';

import React, { useEffect } from 'react';
import { TemplateCatalogBrowser } from './TemplateCatalogBrowser';
import {
  getTemplateById,
  selectUniqueTemplateFormula,
  type StudioTemplate,
} from '@/lib/templatesCatalog';

export interface TemplatePickerDrawerProps {
  open: boolean;
  activeTemplateId: string | null;
  activeFormulaIds: string[];
  topic?: string;
  assetType?: 'all' | 'image' | 'video' | 'audio';
  starredIds?: Set<string>;
  onClose: () => void;
  onApplyTemplate: (template: StudioTemplate) => void;
  onApplyFormula: (formula: StudioTemplate[]) => void;
  onToggleStar?: (template: StudioTemplate) => void;
}

export function TemplatePickerDrawer({
  open,
  activeTemplateId,
  activeFormulaIds,
  topic,
  assetType = 'all',
  starredIds,
  onClose,
  onApplyTemplate,
  onApplyFormula,
  onToggleStar,
}: TemplatePickerDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeTemplate = getTemplateById(activeTemplateId);

  const handleAutoMix = () => {
    const formula = selectUniqueTemplateFormula({
      topic: topic || activeTemplate?.defaultTopic || '',
      assetType: assetType === 'all' ? undefined : assetType,
      excludeIds: activeFormulaIds,
      count: 4,
    });
    onApplyFormula(formula);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Templates Studio live picker"
      onClick={onClose}
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl h-full bg-[#071124] border-l border-sky-500/30 flex flex-col shadow-2xl"
      >
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-white m-0">
              Templates Studio Live Picker (369 Animated Templates)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5 mb-0">
              Swap visual styles or auto-mix 3–5 templates live without losing your script, captions, or attached media.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAutoMix}
              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px] transition whitespace-nowrap"
            >
              ✦ Auto-Mix 3–5 Templates
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close templates drawer"
              className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center text-sm font-bold"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <TemplateCatalogBrowser
            mode="picker"
            compact
            selectedTemplateId={activeTemplateId}
            assetTypeFilter={assetType}
            starredIds={starredIds}
            onToggleStar={onToggleStar}
            onPrimaryAction={(tpl) => {
              onApplyTemplate(tpl);
              onClose();
            }}
            primaryActionLabel="Swap Live (Non-Destructive)"
          />
        </div>
      </div>
    </div>
  );
}
