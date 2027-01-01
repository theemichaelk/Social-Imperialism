'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { flowFetch } from '@/lib/studioFlowApi';
import { AUTOMATION_PLATFORM_IDS } from '@/lib/platforms';
import { dispatchCreditsChanged, readFlowHandoff, writeFlowHandoff, FLOW_HANDOFF_ROUTES } from '@/lib/studioHandoff';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';

type EntryMode = 'content' | 'design';
type Format = 'photo' | 'carousel' | 'thread' | 'video' | 'infographic' | 'bulk-week';
type IdeaSource = 'topics' | 'questions' | 'holidays' | 'testimonials' | 'news' | 'rss' | 'website';

interface Idea { title: string; angle?: string; date?: string }
interface Variant {
  title: string;
  hook: string;
  caption: string;
  postType: string;
  script?: string | null;
  mediaUrl?: string | null;
  mediaAssetId?: string | null;
  storageRef?: string | null;
  layoutId?: string | null;
  layoutName?: string | null;
  viralTemplateId?: string | null;
  viralTemplateName?: string | null;
  viralCategories?: string[];
}
interface WizardContext {
  topics: Array<{ id: string; title: string; angle: string | null }>;
  documents: Array<{ id: string; title: string; sourceType: string; includeInAiContext?: boolean }>;
  viralTemplates?: Array<{ templateId: string; name: string; description?: string; categories: string[]; aspectRatio?: string; exampleCount?: number }>;
  viralCategories?: string[];
  layouts: Array<{ id: string; name: string; family: string; format: string; aspectRatio: string }>;
  channelSets: Array<{ id: string; name: string; platforms: string[] }>;
  library: Array<{ id: string; name: string; url: string }>;
  holidays: Idea[];
  costs: { ai_wizard_batch: number; ai_image_generation: number };
}

const ghost = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400';
const PLATFORMS = [...new Set(['instagram', 'facebook', 'linkedin', 'x', 'tiktok', 'youtube', 'threads', 'pinterest', ...AUTOMATION_PLATFORM_IDS])];
const SOURCES: Array<[IdeaSource, string]> = [
  ['topics', 'Topic Pillars'], ['questions', 'Audience Questions'], ['holidays', 'Upcoming Holidays'],
  ['testimonials', 'Testimonials'], ['news', 'Industry News'], ['rss', 'RSS Feed'], ['website', 'Website URL'],
];

function activeCampaign(): string | null {
  try { return window.localStorage.getItem('siActiveCampaignId'); } catch { return null; }
}

export default function ImperialAiWizardPanel({ entryMode = 'content' }: { entryMode?: EntryMode }) {
  const router = useRouter();
  const design = entryMode === 'design';
  const [step, setStep] = useState(1);
  const [ctx, setCtx] = useState<WizardContext | null>(null);
  const [format, setFormat] = useState<Format>(design ? 'photo' : 'photo');
  const [platforms, setPlatforms] = useState<string[]>(['instagram', 'linkedin']);
  const [channelSetId, setChannelSetId] = useState('');
  const [source, setSource] = useState<IdeaSource>('topics');
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [documentIds, setDocumentIds] = useState<string[]>([]);
  const [seed, setSeed] = useState('');
  const [url, setUrl] = useState('');
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [customIdea, setCustomIdea] = useState('');
  const [layoutId, setLayoutId] = useState('');
  const [viralCategory, setViralCategory] = useState('');
  const [viralTemplateId, setViralTemplateId] = useState('');
  const [mediaAssetId, setMediaAssetId] = useState('');
  const [generateImages, setGenerateImages] = useState(design);
  const [variantsPerIdea, setVariantsPerIdea] = useState(1);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [insightTopic, setInsightTopic] = useState<string | null>(null);

  const loadCtx = useCallback(async () => {
    const camp = activeCampaign();
    try {
      const res = await flowFetch<WizardContext>('/api/studio/wizard/context' + (camp ? '?campaignId=' + encodeURIComponent(camp) : ''));
      setCtx(res);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    void loadCtx();
    const insight = readFlowHandoff('insightsToWizard', { consume: true, activeCampaignId: activeCampaign() });
    if (insight?.winningTopic) {
      setInsightTopic(insight.winningTopic);
      setIdeas((prev) => [{ title: insight.winningTopic, angle: 'Winning topic from Growth Insights.' }, ...prev]);
      if (['photo', 'carousel', 'video'].includes(insight.recommendedFormat)) setFormat(insight.recommendedFormat as Format);
    }
    const cmd = readFlowHandoff('commanderToModule', { consume: true, activeCampaignId: activeCampaign() });
    if (cmd?.draftText && cmd.target === 'wizard') setIdeas((prev) => [{ title: cmd.draftText.slice(0, 160), angle: 'From Imperial Commander.' }, ...prev]);
    const onSwitch = () => { void loadCtx(); };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
  }, [loadCtx]);

  const formats: Array<[Format, string]> = design
    ? [['photo', 'Photo Post'], ['carousel', 'Carousel'], ['infographic', 'Infographic'], ['video', 'Thumbnail / Video Cover']]
    : [['photo', 'Photo Post'], ['carousel', 'Carousel'], ['thread', 'Text Thread'], ['video', 'Video Brief'], ['bulk-week', 'Bulk Week (7 Posts)']];

  const findIdeas = async () => {
    setBusy('ideas');
    setError(null);
    try {
      const res = await flowFetch<{ ideas: Idea[] }>('/api/studio/wizard/ideas', {
        method: 'POST',
        body: JSON.stringify({ source, topicIds, seed, url, campaignId: activeCampaign() || undefined }),
      });
      setIdeas((prev) => {
        const merged = [...prev];
        for (const i of res.ideas || []) if (!merged.some((m) => m.title === i.title)) merged.push(i);
        return merged.slice(0, 12);
      });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const costs = ctx?.costs || { ai_wizard_batch: 4, ai_image_generation: 3 };
  const estimated = costs.ai_wizard_batch + (generateImages && format !== 'video' && !mediaAssetId ? costs.ai_image_generation * ideas.length * variantsPerIdea : 0);

  const generate = async () => {
    if (!ideas.length) { setError('Pick or add at least one idea.'); return; }
    setBusy('generate');
    setError(null);
    try {
      const res = await flowFetch<{ variants: Variant[] }>('/api/studio/wizard/generate', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'wiz_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8) },
        body: JSON.stringify({ format, ideas, variantsPerIdea, generateImages, platforms: channelSetId ? [] : platforms, channelSetId: channelSetId || undefined, layoutId: layoutId || undefined, viralTemplateId: viralTemplateId || undefined, viralCategory: viralCategory || undefined, mediaAssetId: mediaAssetId || undefined, topicIds, documentIds, campaignId: activeCampaign() || undefined }),
      });
      setVariants(res.variants || []);
      setStep(4);
      dispatchCreditsChanged({ feature: 'ai_wizard_batch' });
    } catch (e: any) {
      setError(e.status === 402 ? 'Not enough credits for this batch. Top up in Settings → Billing.' : e.message);
    } finally {
      setBusy(null);
    }
  };

  const saveAll = async () => {
    setBusy('save');
    try {
      const res = await flowFetch<{ count: number }>('/api/studio/flow/save-drafts', {
        method: 'POST',
        body: JSON.stringify({ items: variants.map((v) => ({ ...v, postType: v.postType === 'thread' || v.postType === 'infographic' || v.postType === 'bulk-week' ? 'photo' : v.postType })), platforms: channelSetId ? (ctx?.channelSets.find((c) => c.id === channelSetId)?.platforms || []) : platforms, source: design ? 'design_wizard' : 'ai_wizard', campaignId: activeCampaign() || undefined }),
      });
      setMsg('Saved ' + res.count + ' draft(s) to the Posts Board.');
      window.dispatchEvent(new Event('si-posts-changed'));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const toCanvas = (v: Variant) => {
    writeFlowHandoff('wizardToDesignCanvas', { campaignId: activeCampaign(), layoutId: v.layoutId || layoutId || null, headline: v.hook || v.title, subcopy: v.caption.slice(0, 200), mediaAssetId: v.mediaAssetId || null, storageRef: v.storageRef || null });
    router.push(FLOW_HANDOFF_ROUTES.wizardToDesignCanvas);
  };

  const toVideo = (v: Variant) => {
    writeFlowHandoff('quickPromptToVideoStudio', { campaignId: activeCampaign(), title: v.title, script: v.script || v.caption, aspectRatio: '9:16' });
    router.push(FLOW_HANDOFF_ROUTES.quickPromptToVideoStudio);
  };

  const stepLabels = design ? ['Visual Format', 'Idea Source', 'Visuals & Brand Layouts', 'Review & Send'] : ['Format & Channels', 'Idea Source', 'Visuals & Brand Layouts', 'Review & Dispatch'];

  return (
    <section aria-label="AI Campaign Wizard" className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-4">
      <div>
        <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">AI Campaign Wizard</span>
        <h2 className="text-lg font-bold text-white m-0">{design ? 'Guided branded visuals → Freeform Canvas' : 'Guided multi-platform posts, carousels & video briefs'}</h2>
        {insightTopic && <p className="text-xs text-sky-200 m-0">Seeded from Growth Insights: <strong>{insightTopic}</strong></p>}
      </div>

      <ol className="flex flex-wrap gap-2 text-[11px]">
        {stepLabels.map((label, i) => (
          <li key={label}>
            <button type="button" onClick={() => setStep(i + 1)} className={'px-2.5 py-1 rounded-full border ' + (step === i + 1 ? 'border-amber-300 bg-amber-400/15 text-amber-100' : 'border-slate-700 text-slate-300')}>{i + 1}. {label}</button>
          </li>
        ))}
      </ol>

      {error && <div role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">{error}</div>}
      {msg && <p role="status" aria-live="polite" className="text-xs text-emerald-200">{msg} <a href="/content-hub?tab=posts" className="text-sky-300">Open Posts Board →</a></p>}

      {step === 1 && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {formats.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={format === id} onClick={() => setFormat(id)} className={'px-3 py-2 rounded-xl border text-xs font-semibold ' + (format === id ? 'border-amber-300 bg-amber-400/15 text-amber-100' : 'border-slate-700 text-slate-200')}>{label}</button>
            ))}
          </div>
          {!design && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-white">Channels</div>
              {ctx && ctx.channelSets.length > 0 && (
                <select value={channelSetId} onChange={(e) => setChannelSetId(e.target.value)} className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white" aria-label="Channel set">
                  <option value="">Custom selection</option>
                  {ctx.channelSets.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.platforms.join(', ')})</option>)}
                </select>
              )}
              {!channelSetId && (
                <div className="flex flex-wrap gap-2">
                  {PLATFORMS.map((p) => (
                    <label key={p} className="flex items-center gap-1 text-[11px] text-slate-200 capitalize"><input type="checkbox" checked={platforms.includes(p)} onChange={() => setPlatforms((s) => s.includes(p) ? s.filter((x) => x !== p) : [...s, p])} />{p}</label>
                  ))}
                </div>
              )}
            </div>
          )}
          <button type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950" onClick={() => setStep(2)}>Next: Idea Source →</button>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <div role="tablist" aria-label="Idea sources" className="flex flex-wrap gap-1.5">
            {SOURCES.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={source === id} className={ghost + (source === id ? ' border-sky-400 text-sky-200' : '')} onClick={() => setSource(id)}>{label}</button>)}
          </div>
          {source === 'topics' && (
            <div className="flex flex-wrap gap-2">
              {(ctx?.topics || []).map((t) => (
                <label key={t.id} className="flex items-center gap-1 text-[11px] text-slate-200"><input type="checkbox" checked={topicIds.includes(t.id)} onChange={() => setTopicIds((s) => s.includes(t.id) ? s.filter((x) => x !== t.id) : [...s, t.id])} />{t.title}</label>
              ))}
              {ctx && ctx.topics.length === 0 && <span className="text-[11px] text-slate-500">No Topic Pillars yet — your Brand DNA topics will be used. Add pillars in Content Library.</span>}
            </div>
          )}
          {['questions', 'testimonials', 'news'].includes(source) && (
            <textarea rows={3} value={seed} onChange={(e) => setSeed(e.target.value)} placeholder={source === 'testimonials' ? 'Paste testimonials, one per line' : source === 'news' ? 'Headlines (one per line) or an https:// news URL' : 'Audience or product to ask about'} className="w-full rounded-xl bg-slate-950 border border-slate-700 p-2 text-xs text-white" />
          )}
          {['rss', 'website'].includes(source) && (
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={source === 'rss' ? 'https://example.com/feed.xml' : 'https://yourbrand.com'} aria-label="Source URL" className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
          )}
          {source === 'website' && <p className="text-[11px] text-slate-500">For a full 30-day plan from your website, use the <a className="text-sky-300" href="/content-hub?tab=campaign">30-Day Website Auto-Campaign</a>.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ghost} disabled={busy === 'ideas'} onClick={() => void findIdeas()}>{busy === 'ideas' ? 'Finding…' : 'Find Ideas'}</button>
            <input value={customIdea} onChange={(e) => setCustomIdea(e.target.value)} placeholder="Or type your own idea" aria-label="Custom idea" className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white" />
            <button type="button" className={ghost} onClick={() => { if (customIdea.trim()) { setIdeas((s) => [...s, { title: customIdea.trim() }]); setCustomIdea(''); } }}>Add Idea</button>
          </div>
          {ideas.length > 0 && (
            <ul className="space-y-1">
              {ideas.map((i, idx) => (
                <li key={i.title + idx} className="flex justify-between gap-2 rounded-lg border border-slate-800 bg-[#050a14] px-3 py-1.5 text-xs text-slate-200">
                  <span>{i.title}{i.angle && <span className="text-slate-500"> — {i.angle}</span>}</span>
                  <button type="button" className="text-slate-500 hover:text-rose-300" aria-label={'Remove idea ' + i.title} onClick={() => setIdeas((s) => s.filter((_, j) => j !== idx))}>×</button>
                </li>
              ))}
            </ul>
          )}
          {ctx && ctx.documents.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-bold text-white">Brand Docs as context</div>
              <div className="flex flex-wrap gap-2">
                {ctx.documents.map((d) => (
                  <label key={d.id} className="flex items-center gap-1 text-[11px] text-slate-200"><input type="checkbox" checked={documentIds.includes(d.id)} onChange={() => setDocumentIds((s) => s.includes(d.id) ? s.filter((x) => x !== d.id) : documentIds.length >= 6 ? s : [...s, d.id])} />{d.title}</label>
                ))}
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" className={ghost} onClick={() => setStep(1)}>← Back</button>
            <button type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950" disabled={!ideas.length} onClick={() => setStep(3)}>Next: Visuals →</button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3">
          {ctx && (ctx.viralTemplates?.length || 0) > 0 && (
            <div className="rounded-xl border border-amber-400/25 bg-slate-950/75 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-amber-300">Categorized Viral Template Library ({ctx.viralTemplates?.length || 0})</span>
                <a href="/content-library" className="text-[10px] text-sky-300 hover:underline">Manage Library →</a>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <select aria-label="Viral template category" value={viralCategory} onChange={(e) => { setViralCategory(e.target.value); setViralTemplateId(''); }} className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white">
                  <option value="">All categories (auto-match best)</option>
                  {(ctx.viralCategories || []).map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                </select>
                <select aria-label="Viral template" value={viralTemplateId} onChange={(e) => setViralTemplateId(e.target.value)} className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white">
                  <option value="">Auto-recommend from ideas</option>
                  {(ctx.viralTemplates || []).filter((t) => !viralCategory || t.categories.includes(viralCategory)).map((t) => (
                    <option key={t.templateId} value={t.templateId}>{t.name} [{t.categories.slice(0, 3).join(', ')}]</option>
                  ))}
                </select>
              </div>
            </div>
          )}
          <div className="space-y-1">
            <div className="text-xs font-bold text-white">Brand Layout</div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={ghost + (!layoutId ? ' border-sky-400 text-sky-200' : '')} onClick={() => setLayoutId('')}>Auto</button>
              {(ctx?.layouts || []).slice(0, design ? 60 : 18).map((l) => (
                <button key={l.id} type="button" className={ghost + (layoutId === l.id ? ' border-sky-400 text-sky-200' : '')} onClick={() => setLayoutId(l.id)}>{l.name} <span className="text-slate-500">{l.aspectRatio}</span></button>
              ))}
              {ctx && ctx.layouts.length === 0 && <span className="text-[11px] text-slate-500">No saved brand layouts yet.</span>}
            </div>
          </div>
          {ctx && ctx.library.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-bold text-white">Use a Library visual</div>
              <div className="flex gap-2 overflow-x-auto">
                <button type="button" className={ghost + (!mediaAssetId ? ' border-sky-400 text-sky-200' : '')} onClick={() => setMediaAssetId('')}>None</button>
                {ctx.library.map((a) => (
                  <button key={a.id} type="button" onClick={() => setMediaAssetId(a.id)} aria-pressed={mediaAssetId === a.id} className={'shrink-0 rounded-lg border ' + (mediaAssetId === a.id ? 'border-amber-300' : 'border-slate-700')}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.url} alt={a.name} className="h-16 w-16 object-cover rounded-lg" />
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={generateImages} disabled={format === 'video' || !!mediaAssetId} onChange={(e) => setGenerateImages(e.target.checked)} /> Generate branded visuals (+{costs.ai_image_generation} cr each)</label>
            <label className="flex items-center gap-1">Variants per idea
              <select value={variantsPerIdea} onChange={(e) => setVariantsPerIdea(Number(e.target.value))} className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white">{[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</select>
            </label>
            <span className="text-slate-500">Pre-flight: {estimated} cr</span>
          </div>
          <div className="flex gap-2">
            <button type="button" className={ghost} onClick={() => setStep(2)}>← Back</button>
            <button type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950" disabled={busy === 'generate'} onClick={() => void generate()}>{busy === 'generate' ? 'Generating…' : 'Generate Batch · ' + estimated + ' cr'}</button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-3">
          {variants.length === 0 && <p className="text-xs text-slate-400">Generate a batch in step 3 to review it here.</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {variants.map((v, i) => (
              <article key={i} className="rounded-xl border border-slate-800 bg-[#050a14] p-3 space-y-2">
                {v.mediaUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={v.mediaUrl} alt={v.title} className="w-full rounded-lg border border-slate-800" />
                )}
                <div className="text-sm font-bold text-white">{v.title}</div>
                {v.layoutName && <div className="text-[10px] text-slate-500">Layout: {v.layoutName}</div>}
                <p className="text-xs text-slate-200 whitespace-pre-wrap m-0">{v.caption}</p>
                <div className="flex flex-wrap gap-1.5">
                  {design || v.postType !== 'video'
                    ? <button type="button" className={ghost} onClick={() => toCanvas(v)}>Edit Layers in Freeform Canvas</button>
                    : null}
                  {v.postType === 'video' && <button type="button" className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-400 text-slate-950" onClick={() => toVideo(v)}>Produce in Video Studio</button>}
                </div>
              </article>
            ))}
          </div>
          {variants.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950" disabled={busy === 'save'} onClick={() => void saveAll()}>Save All to Posts Board</button>
              <button type="button" className={ghost} onClick={() => { setVariants([]); setStep(1); }}>Start Over</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
