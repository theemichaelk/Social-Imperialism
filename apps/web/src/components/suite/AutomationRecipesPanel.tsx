'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { SUITE_NETWORKS, suiteFetch } from '@/lib/suiteApi';

interface Recipe {
  id: string;
  name: string;
  recipeType: string;
  sourceUrl: string | null;
  platforms: string[];
  keywordsInclude: string | null;
  keywordsExclude: string | null;
  hashtags: string | null;
  firstComment: string | null;
  scheduleMode: string;
  enabled: boolean;
  lastRunAt: string | null;
  runCount: number;
  lastResult: string | null;
}

const RECIPE_NETWORKS = SUITE_NETWORKS.filter((n) => (
  ['x', 'linkedin', 'instagram', 'facebook', 'tiktok', 'youtube', 'pinterest', 'threads'].includes(n.id)
));

const RECIPE_TYPES = [
  { id: 'rss_to_social', label: 'RSS / Atom Feed → Social' },
  { id: 'evergreen_recycle', label: 'Evergreen Queue → Auto-Recycle' },
  { id: 'blog_to_social', label: 'Blog / Article → Social' },
  { id: 'youtube_to_social', label: 'YouTube / Podcast Feed → Social' },
];

export default function AutomationRecipesPanel() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [name, setName] = useState('');
  const [recipeType, setRecipeType] = useState('rss_to_social');
  const [sourceUrl, setSourceUrl] = useState('');
  const [platforms, setPlatforms] = useState<string[]>(['linkedin', 'x']);
  const [keywordsInclude, setKeywordsInclude] = useState('');
  const [keywordsExclude, setKeywordsExclude] = useState('');
  const [hashtags, setHashtags] = useState('#Growth #Marketing');
  const [firstComment, setFirstComment] = useState('');
  const [utmCampaign, setUtmCampaign] = useState('imperial-auto');
  const [scheduleMode, setScheduleMode] = useState('queue');
  const [runningId, setRunningId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await suiteFetch<{ recipes: Recipe[] }>('/recipes');
      setRecipes(res.recipes || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleNet = (id: string) => {
    setPlatforms((prev) => (prev.includes(id) ? (prev.length > 1 ? prev.filter((p) => p !== id) : prev) : [...prev, id]));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await suiteFetch('/recipes', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          recipeType,
          sourceUrl: sourceUrl.trim(),
          platforms,
          keywordsInclude,
          keywordsExclude,
          hashtags,
          firstComment,
          utmParams: { source: 'social-imperialism', medium: 'recipe', campaign: utmCampaign },
          scheduleMode,
        }),
      });
      setName('');
      setSourceUrl('');
      setMsg('Automation Recipe created!');
      await load();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const handleRunNow = async (id: string) => {
    setRunningId(id);
    setMsg(null);
    try {
      const res = await suiteFetch<{ summary: string }>(`/recipes/${id}/run`, { method: 'POST' });
      setMsg(res.summary);
      await load();
    } catch (err: any) {
      setMsg(err.message);
    } finally {
      setRunningId(null);
    }
  };

  const handleToggle = async (r: Recipe) => {
    await suiteFetch(`/recipes/${r.id}`, { method: 'PATCH', body: JSON.stringify({ enabled: !r.enabled }) });
    await load();
  };

  const handleDelete = async (id: string) => {
    await suiteFetch(`/recipes/${id}`, { method: 'DELETE' });
    await load();
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <div className="border-b border-sky-500/15 pb-3">
        <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial Automation Recipes</span>
        <h2 className="text-lg font-bold text-white">RSS → Social, Evergreen Recycling & Content Pipelines</h2>
      </div>

      {msg && <div className="rounded-lg bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-200">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={handleCreate} className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#050a14] p-4 space-y-3">
          <h3 className="text-sm font-bold text-white">Create Automation Recipe</h3>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Recipe name (e.g. Industry News → LinkedIn)"
            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white"
          />
          <select
            value={recipeType}
            onChange={(e) => setRecipeType(e.target.value)}
            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white"
          >
            {RECIPE_TYPES.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>

          {recipeType !== 'evergreen_recycle' && (
            <input
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="RSS / Atom / YouTube channel XML URL"
              className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white"
            />
          )}

          <div>
            <div className="text-[11px] text-slate-400 mb-1">Target Networks</div>
            <div className="flex flex-wrap gap-1">
              {RECIPE_NETWORKS.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => toggleNet(n.id)}
                  className={`px-3 rounded text-[11px] border ${
                    platforms.includes(n.id) ? 'bg-sky-500/20 border-sky-400 text-sky-200' : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                  style={{ minHeight: 44 }}
                >
                  {n.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input value={keywordsInclude} onChange={(e) => setKeywordsInclude(e.target.value)} placeholder="Include keywords (csv)" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
            <input value={keywordsExclude} onChange={(e) => setKeywordsExclude(e.target.value)} placeholder="Exclude keywords (csv)" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
            <input value={hashtags} onChange={(e) => setHashtags(e.target.value)} placeholder="Auto hashtags" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
            <input value={utmCampaign} onChange={(e) => setUtmCampaign(e.target.value)} placeholder="UTM campaign" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
          </div>

          <input value={firstComment} onChange={(e) => setFirstComment(e.target.value)} placeholder="Optional auto first comment" className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />

          <select value={scheduleMode} onChange={(e) => setScheduleMode(e.target.value)} className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white">
            <option value="queue">Add to Scheduled Queue</option>
            <option value="approval">Route to Client Approval Workflow</option>
            <option value="immediate">Publish Immediately</option>
          </select>

          <button type="submit" className="w-full py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs">
            Save Automation Recipe
          </button>
        </form>

        <div className="lg:col-span-7 space-y-2.5">
          {recipes.length === 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
              No automation recipes yet. Create an RSS → Social or Evergreen Recycling recipe on the left.
            </div>
          )}
          {recipes.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-800 bg-[#050a14] p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    {r.name}
                    <span className={`px-2 py-0.5 rounded text-[10px] ${r.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
                      {r.enabled ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <div className="text-[11px] text-sky-300">
                    {RECIPE_TYPES.find((t) => t.id === r.recipeType)?.label || r.recipeType} · {r.platforms.join(', ')} · Mode: {r.scheduleMode}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={runningId === r.id}
                    onClick={() => handleRunNow(r.id)}
                    className="px-3 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold disabled:opacity-50"
                  >
                    {runningId === r.id ? 'Running…' : 'Run Now'}
                  </button>
                  <button type="button" onClick={() => handleToggle(r)} className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 text-xs">
                    {r.enabled ? 'Pause' : 'Resume'}
                  </button>
                  <button type="button" onClick={() => handleDelete(r.id)} className="px-2 py-1 rounded-lg text-rose-400 text-xs">
                    Delete
                  </button>
                </div>
              </div>
              {r.lastResult && (
                <div className="text-[11px] text-slate-400 bg-slate-900/70 rounded px-2.5 py-1.5">
                  Runs: {r.runCount} · Last result: {r.lastResult}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
