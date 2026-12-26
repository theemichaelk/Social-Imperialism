'use client';

import React, { useMemo } from 'react';
import {
  buildVideoModules,
  getNextStepTab,
  recommendGoalForBrief,
  STRICT_VIDEO_GUARDS,
  VIDEO_GOAL_RECIPES,
  VIDEO_STAGES,
  type VideoGoalRecipe,
  type VideoStudioTabId,
} from './videoCommandWorkflow';

interface VideoCommandFlowProps {
  activeTab: VideoStudioTabId;
  templateCount: number;
  draftTopic: string;
  activeFormulaCount: number;
  activeProjectId: string | null;
  selectedGoalId: string | null;
  onSelectGoal: (goal: VideoGoalRecipe) => void;
  onSelectTab: (tab: VideoStudioTabId) => void;
  extraRightControl?: React.ReactNode;
}

export function VideoCommandFlow({
  activeTab,
  templateCount,
  draftTopic,
  activeFormulaCount,
  activeProjectId,
  selectedGoalId,
  onSelectGoal,
  onSelectTab,
  extraRightControl,
}: VideoCommandFlowProps) {
  const modules = useMemo(() => buildVideoModules(templateCount), [templateCount]);

  const activeGoal = useMemo<VideoGoalRecipe>(() => {
    if (selectedGoalId) {
      const explicit = VIDEO_GOAL_RECIPES.find((g) => g.id === selectedGoalId);
      if (explicit) return explicit;
    }
    return recommendGoalForBrief(draftTopic);
  }, [selectedGoalId, draftTopic]);

  const currentMeta = modules[activeTab];
  const nextTabId = getNextStepTab(activeTab, activeGoal);
  const nextMeta = nextTabId ? modules[nextTabId] : null;
  const activePathSet = useMemo(() => new Set(activeGoal.path), [activeGoal]);

  return (
    <section
      aria-label="Unified Video Production Command Flow"
      className="rounded-2xl border border-slate-800/90 bg-[#050d1d]/95 p-3.5 sm:p-4 space-y-3 shadow-lg shadow-black/25"
    >
      {/* Top Row: Smart Goal Router + Strict Guardrails */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-wider font-extrabold text-sky-400 mr-1">
            Goal Flow
          </span>
          {VIDEO_GOAL_RECIPES.map((goal) => {
            const isSelected = activeGoal.id === goal.id;
            return (
              <button
                key={goal.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  onSelectGoal(goal);
                  if (!goal.path.includes(activeTab)) {
                    onSelectTab(goal.path[0]);
                  }
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                  isSelected
                    ? 'bg-sky-500/20 text-white border-sky-400 shadow-sm shadow-sky-500/20'
                    : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                }`}
                style={isSelected ? { borderColor: goal.accent } : undefined}
                title={goal.summary}
              >
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle"
                  style={{ backgroundColor: goal.accent }}
                />
                {goal.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {STRICT_VIDEO_GUARDS.map((guard) => (
            <span
              key={guard}
              className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-bold text-emerald-300"
            >
              ✓ {guard}
            </span>
          ))}
        </div>
      </div>

      {/* Middle Row: 5-Stage Lifecycle Rail Combining All 9 Video Modules */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2">
        {VIDEO_STAGES.map((stage) => {
          const stageHasActive = stage.tabs.includes(activeTab);
          const stageInGoal = stage.tabs.some((t) => activePathSet.has(t));
          return (
            <div
              key={stage.id}
              className={`rounded-xl border p-2 transition flex flex-col gap-1.5 ${
                stageHasActive
                  ? 'border-sky-400/70 bg-sky-500/10'
                  : stageInGoal
                    ? 'border-slate-700/90 bg-slate-900/60'
                    : 'border-slate-800/80 bg-[#071124]/60 opacity-85'
              }`}
            >
              <div className="flex items-center justify-between gap-1 px-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                      stageHasActive
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {stage.step}
                  </span>
                  <span className="text-[11px] font-extrabold text-white truncate">
                    {stage.label}
                  </span>
                </div>
                {stageInGoal && (
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: activeGoal.accent }}
                    title={`Part of ${activeGoal.label} flow`}
                  />
                )}
              </div>

              <div className="flex flex-col gap-1">
                {stage.tabs.map((tabId) => {
                  const meta = modules[tabId];
                  const isActive = tabId === activeTab;
                  const inGoal = activePathSet.has(tabId);
                  return (
                    <button
                      key={tabId}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={meta.fullLabel}
                      title={`${meta.fullLabel} — ${meta.hint}`}
                      onClick={() => onSelectTab(tabId)}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition flex items-center justify-between gap-1.5 ${
                        isActive
                          ? 'bg-sky-500 text-slate-950 border-sky-300 shadow-sm'
                          : inGoal
                            ? 'bg-slate-950/85 text-slate-100 border-slate-700/80 hover:border-sky-400/70'
                            : 'bg-slate-950/45 text-slate-400 border-slate-800/80 hover:border-slate-600 hover:text-slate-200'
                      }`}
                    >
                      <span className="truncate">{meta.shortLabel}</span>
                      {meta.badge && (
                        <span
                          className={`text-[9px] font-black px-1.5 py-0.5 rounded shrink-0 ${
                            isActive
                              ? 'bg-slate-950/20 text-slate-950'
                              : 'bg-slate-800 text-sky-300'
                          }`}
                        >
                          {meta.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Row: Shared Context + Smart Next Step Handoff */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-[#071124]/85 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300 min-w-0">
          <span className="text-sky-300 font-bold truncate max-w-[340px]" title={currentMeta.fullLabel}>
            {currentMeta.fullLabel}
          </span>
          <span className="text-slate-500 hidden sm:inline">•</span>
          <span className="text-slate-400 text-[11px]">{activeGoal.firstStepNote}</span>
          {activeFormulaCount > 1 && (
            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-bold text-sky-200">
              {activeFormulaCount}-Template Mix
            </span>
          )}
          {activeProjectId && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-200">
              Draft #{activeProjectId.slice(0, 8)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {extraRightControl}
          {nextMeta ? (
            <button
              type="button"
              onClick={() => onSelectTab(nextMeta.id)}
              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-[11px] transition"
            >
              Next: {nextMeta.shortLabel} →
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSelectTab('viral-spy')}
              className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-[11px] transition"
            >
              Start Next Video Loop ↻
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
