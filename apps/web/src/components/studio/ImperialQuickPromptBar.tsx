'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { flowFetch } from '@/lib/studioFlowApi';
import { dispatchCreditsChanged, readFlowHandoff, writeFlowHandoff, FLOW_HANDOFF_ROUTES } from '@/lib/studioHandoff';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';

type PostType = 'photo' | 'carousel' | 'video';
type CreativeMode = 'auto' | 'templated' | 'basic';

interface Variant {
  index: number;
  title: string;
  hook: string;
  caption: string;
  postType: PostType;
  aspectRatio: string;
  script: string | null;
  mediaUrl?: string | null;
  mediaAssetId?: string | null;
}

interface Recipe {
  id: string;
  name: string;
  prompt: string;
  postType: PostType;
  creativeMode: CreativeMode;
  count: number;
  generateImages: boolean;
}

interface Costs { ai_quick_prompt: number; ai_image_generation: number }

const ghost = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400';

function activeCampaign(): string | null {
  try { return window.localStorage.getItem('siActiveCampaignId'); } catch { return null; }
}

function notifyPostsChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('si-posts-changed'));
}

export default function ImperialQuickPromptBar({ workspace = false }: { workspace?: boolean }) {
  const router = useRouter();
  const [prompt, setPrompt] = useState('');
  const [postType, setPostType] = useState<PostType>('photo');
  const [creativeMode, setCreativeMode] = useState<CreativeMode>('auto');
  const [count, setCount] = useState(1);
  const [generateImages, setGenerateImages] = useState(false);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [costs, setCosts] = useState<Costs>({ ai_quick_prompt: 2, ai_image_generation: 3 });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(!workspace);
  const [recipeName, setRecipeName] = useState('');
  const [contextNote, setContextNote] = useState<string | null>(null);

  const loadRecipes = useCallback(async () => {
    const camp = activeCampaign();
    try {
      const res = await flowFetch<{ recipes: Recipe[] }>('/api/studio/quick-prompt/recipes' + (camp ? '?campaignId=' + encodeURIComponent(camp) : ''));
      setRecipes(res.recipes || []);
    } catch {
      /* recipes optional */
    }
  }, []);

  useEffect(() => {
    void loadRecipes();
    flowFetch<{ costs: Costs }>('/api/studio/quick-prompt/costs').then((r) => r.costs && setCosts(r.costs)).catch(() => {});
    const seed = readFlowHandoff('quickPromptSeed', { consume: true, activeCampaignId: activeCampaign() });
    if (seed?.prompt) { setPrompt(seed.prompt); if (seed.format) setPostType(seed.format); setCollapsed(false); }
    const cmd = readFlowHandoff('commanderToModule', { consume: true, activeCampaignId: activeCampaign() });
    if (cmd?.draftText && cmd.target === 'quick-prompt') { setPrompt(cmd.draftText); setCollapsed(false); }
    const onSwitch = () => { void loadRecipes(); };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
  }, [loadRecipes]);

  const estimated = costs.ai_quick_prompt + (generateImages && postType !== 'video' ? costs.ai_image_generation * count : 0);

  const generate = async () => {
    if (prompt.trim().length < 3) { setError('Describe what you want to create.'); return; }
    setBusy('generate');
    setError(null);
    setMsg(null);
    try {
      const res = await flowFetch<{ variants: Variant[]; brandContext?: { rulesUsed: number } }>('/api/studio/quick-prompt/generate', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'qp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8) },
        body: JSON.stringify({ prompt, postType, creativeMode, count, generateImages, campaignId: activeCampaign() || undefined }),
      });
      setVariants(res.variants || []);
      setContextNote(res.brandContext ? 'Brand DNA + ' + res.brandContext.rulesUsed + ' accepted brand rule(s) applied.' : null);
      dispatchCreditsChanged({ feature: 'ai_quick_prompt' });
    } catch (e: any) {
      setError(e.status === 402 ? 'Not enough credits for this generation. Top up in Settings → Billing.' : e.message);
    } finally {
      setBusy(null);
    }
  };

  const saveDrafts = async (items: Variant[]) => {
    setBusy('save');
    try {
      const res = await flowFetch<{ count: number }>('/api/studio/flow/save-drafts', { method: 'POST', body: JSON.stringify({ items, source: 'quick_prompt', campaignId: activeCampaign() || undefined }) });
      setMsg('Saved ' + res.count + ' draft(s) to the Posts Board.');
      notifyPostsChanged();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const produceVideo = (v: Variant) => {
    writeFlowHandoff('quickPromptToVideoStudio', { campaignId: activeCampaign(), title: v.title, script: v.script || v.caption, aspectRatio: v.aspectRatio || '9:16' });
    router.push(FLOW_HANDOFF_ROUTES.quickPromptToVideoStudio);
  };

  const refine = (v: Variant, where: 'compose' | 'design') => {
    try { window.sessionStorage.setItem('si_discovery_draft', v.caption); } catch { /* ignore */ }
    router.push(where === 'compose' ? '/content-hub?tab=compose' : '/design-studio');
  };

  const saveRecipe = async () => {
    if (prompt.trim().length < 3) { setError('Write a prompt before saving a recipe.'); return; }
    setBusy('recipe');
    try {
      await flowFetch('/api/studio/quick-prompt/recipes', { method: 'POST', body: JSON.stringify({ name: recipeName.trim() || undefined, prompt, postType, creativeMode, count, generateImages, campaignId: activeCampaign() || undefined }) });
      setRecipeName('');
      setMsg('Recipe saved.');
      await loadRecipes();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const applyRecipe = (r: Recipe) => {
    setPrompt(r.prompt);
    setPostType(r.postType);
    setCreativeMode(r.creativeMode);
    setCount(r.count);
    setGenerateImages(r.generateImages);
    setCollapsed(false);
  };

  const deleteRecipe = async (id: string) => {
    try {
      await flowFetch('/api/studio/quick-prompt/recipes/' + id, { method: 'DELETE' });
      await loadRecipes();
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <section aria-label="Quick Prompt" className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-4 space-y-3" style={{ marginBottom: 12 }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Quick Prompt Bar &amp; Recipes</span>
          {workspace && <h2 className="text-lg font-bold text-white m-0">Describe it once — get on-brand variants</h2>}
        </div>
        {!workspace && <button type="button" className={ghost} onClick={() => setCollapsed((c) => !c)} aria-expanded={!collapsed}>{collapsed ? 'Open Quick Prompt' : 'Hide'}</button>}
      </div>

      {!collapsed && (
        <>
          <div className="flex flex-col md:flex-row gap-2">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void generate(); }}
              rows={workspace ? 3 : 2}
              placeholder="e.g. Announce our spring offer with a friendly, confident tone"
              aria-label="Quick prompt"
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700 p-3 text-sm text-white"
            />
            <button type="button" className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs" disabled={busy === 'generate'} onClick={() => void generate()}>
              {busy === 'generate' ? 'Generating…' : 'Generate · ' + estimated + ' cr'}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
            <div className="flex gap-1" role="radiogroup" aria-label="Format">
              {(['photo', 'carousel', 'video'] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={postType === t} className={ghost + (postType === t ? ' border-sky-400 text-sky-200' : '')} onClick={() => setPostType(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
              ))}
            </div>
            <label className="flex items-center gap-1">Mode
              <select value={creativeMode} onChange={(e) => setCreativeMode(e.target.value as CreativeMode)} className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white">
                <option value="auto">Auto</option>
                <option value="templated">Templated</option>
                <option value="basic">Basic</option>
              </select>
            </label>
            <label className="flex items-center gap-1">Variants
              <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white">
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={generateImages} disabled={postType === 'video'} onChange={(e) => setGenerateImages(e.target.checked)} /> Generate Visuals (+{costs.ai_image_generation} cr each)</label>
            <span className="text-slate-500">Pre-flight: {estimated} cr</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input value={recipeName} onChange={(e) => setRecipeName(e.target.value)} placeholder="Recipe name (optional)" aria-label="Recipe name" className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white" />
            <button type="button" className={ghost} disabled={busy === 'recipe'} onClick={() => void saveRecipe()}>Save as Recipe</button>
            {recipes.map((r) => (
              <span key={r.id} className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200">
                <button type="button" onClick={() => applyRecipe(r)} title={r.prompt}>{r.name}</button>
                <button type="button" aria-label={'Delete recipe ' + r.name} className="text-slate-500 hover:text-rose-300" onClick={() => void deleteRecipe(r.id)}>×</button>
              </span>
            ))}
            {workspace && recipes.length === 0 && <span className="text-[11px] text-slate-500">No saved recipes yet.</span>}
          </div>
        </>
      )}

      {error && <div role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">{error}</div>}
      {msg && <p role="status" aria-live="polite" className="text-xs text-emerald-200">{msg} <a href="/content-hub?tab=posts" className="text-sky-300">Open Posts Board →</a></p>}
      {contextNote && variants.length > 0 && <p className="text-[11px] text-slate-500">{contextNote}</p>}

      {variants.length > 0 && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {variants.map((v) => (
              <article key={v.index} className="rounded-xl border border-slate-800 bg-[#050a14] p-3 space-y-2">
                {v.mediaUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={v.mediaUrl} alt={v.title} className="w-full rounded-lg border border-slate-800" />
                )}
                <div className="text-sm font-bold text-white">{v.title}</div>
                <p className="text-xs text-slate-200 whitespace-pre-wrap m-0">{v.caption}</p>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={ghost} disabled={busy === 'save'} onClick={() => void saveDrafts([v])}>Save to Posts Board</button>
                  {postType === 'video'
                    ? <button type="button" className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-400 text-slate-950" onClick={() => produceVideo(v)}>Produce in Video Studio</button>
                    : <button type="button" className={ghost} onClick={() => refine(v, 'design')}>Refine in Design Studio</button>}
                  <button type="button" className={ghost} onClick={() => refine(v, 'compose')}>Refine in Composer</button>
                </div>
              </article>
            ))}
          </div>
          {variants.length > 1 && <button type="button" className={ghost} disabled={busy === 'save'} onClick={() => void saveDrafts(variants)}>Save all {variants.length} to Posts Board</button>}
        </>
      )}
    </section>
  );
}
