'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { flowFetch } from '@/lib/studioFlowApi';
import { buildContentHubHref, buildVideoStudioHref, writeStudioHandoff } from '@/lib/studioHandoff';

interface Reel {
  id: string;
  title: string;
  link?: string;
  summary?: string;
  platform: string;
  views?: number;
  outlierScore?: number;
  countsAreEstimates?: boolean;
  formatTemplate?: string;
  funnelStage?: string;
  hook?: string;
  linkSafe?: boolean;
}

interface Remix {
  hook: string;
  script: string;
  formatTemplate: string;
  funnelStage: string;
  aspectRatio: string;
  captions: { youtubeTitle: string; instagramCaption: string; linkedinPost: string };
  originality: { score: number | null; verdict: string | null } | null;
}

const PLATFORMS = [
  { id: 'all', label: 'All platforms' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'youtube', label: 'YouTube Shorts' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'x', label: 'X' },
];

const btn = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-50';
const btnGhost = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400 disabled:opacity-50';
const input = 'rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100';

function compact(n?: number) {
  if (!n) return '—';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(0) + 'K';
  return String(n);
}

export default function DiscoverRemixRail() {
  const router = useRouter();
  const [niche, setNiche] = useState('Personal brand & video marketing');
  const [platform, setPlatform] = useState('all');
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const search = useCallback(async (q = niche, pl = platform) => {
    setLoading(true);
    setError(null);
    try {
      const res = await flowFetch<{ reels: Reel[] }>('/api/studio/discover', { method: 'POST', body: JSON.stringify({ niche: q, platform: pl }) });
      setReels(res.reels || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
      setSearched(true);
    }
  }, [niche, platform]);

  useEffect(() => {
    let initialNiche = niche;
    let initialPlatform = platform;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('niche');
      const pl = params.get('platform');
      if (q) { initialNiche = q.slice(0, 120); setNiche(initialNiche); }
      if (pl && PLATFORMS.some((p) => p.id === pl)) { initialPlatform = pl; setPlatform(pl); }
    }
    void search(initialNiche, initialPlatform);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remix = async (reel: Reel, target: 'video-studio' | 'content-hub') => {
    setBusy(reel.id + ':' + target);
    setError(null);
    try {
      const res = await flowFetch<{ remix: Remix; videoProject: { id: string } | null }>('/api/studio/discover/remix', {
        method: 'POST',
        body: JSON.stringify({ reel, target, idempotencyKey: reel.id + '-' + target }),
      });
      const r = res.remix;
      if (target === 'video-studio') {
        writeStudioHandoff({
          source: 'browse-posts',
          videoProjectId: res.videoProject?.id,
          projectId: res.videoProject?.id,
          topic: r.hook,
          captionText: r.captions.instagramCaption,
          aspectRatio: r.aspectRatio,
        });
        router.push(buildVideoStudioHref({ tab: 'videos', projectId: res.videoProject?.id }));
      } else {
        writeStudioHandoff({
          source: 'browse-posts',
          topic: r.captions.youtubeTitle,
          captionText: r.captions.linkedinPost || r.captions.instagramCaption,
        });
        router.push(buildContentHubHref({ tab: 'compose' }));
      }
    } catch (e: any) {
      setError(e.status === 402 ? 'Not enough credits to create this remix. Top up in Settings → Billing & Credits.' : e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-2xl border border-amber-400/25 bg-[#071124]/95 p-5 shadow-xl space-y-4" style={{ marginBottom: 22 }}>
      <div className="border-b border-amber-400/15 pb-3">
        <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Viral Outliers &amp; Hook Remix</span>
        <h2 className="text-lg font-bold text-white">Find What Already Works, Then Remix It</h2>
        <p className="text-xs text-slate-400">Discover outlier hooks in your niche and turn them into brand-adapted scripts for Video Studio or posts for Content Hub.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <input className={input + ' flex-1 min-w-[220px]'} value={niche} onChange={(e) => setNiche(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} placeholder="Niche or topic" aria-label="Niche" />
        <select className={input} value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label="Platform">
          {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <button type="button" className={btn} disabled={loading} onClick={() => search()}>{loading ? 'Discovering…' : 'Discover outliers'}</button>
      </div>
      {error && <div role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">{error}</div>}
      {!loading && searched && reels.length === 0 && !error && (
        <p className="text-xs text-slate-400">No outliers found for this niche. Try a broader topic or another platform.</p>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {reels.map((reel) => (
          <article key={reel.id} className="rounded-xl border border-slate-800 bg-[#050a14] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] uppercase text-sky-300 font-semibold">
                <span>{reel.platform}</span>
                <span className="text-amber-300">{reel.outlierScore ? reel.outlierScore + 'x outlier' : ''}</span>
              </div>
              <h3 className="text-xs font-bold text-white leading-snug">{reel.title}</h3>
              {reel.hook && <p className="text-[11px] text-slate-300 italic">“{reel.hook}”</p>}
              <div className="text-[10px] text-slate-500">
                {compact(reel.views)} views{reel.countsAreEstimates ? ' (estimate)' : ''} · {reel.formatTemplate || 'standard'} · {reel.funnelStage || 'TOFU'}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              {reel.link && reel.linkSafe !== false ? (
                <a href={reel.link} target="_blank" rel="noopener noreferrer" className="text-[11px] text-slate-400 hover:text-sky-300 underline">Open source</a>
              ) : <span />}
              <div className="flex gap-1.5">
                <button type="button" className={btnGhost} disabled={!!busy} onClick={() => remix(reel, 'content-hub')}>
                  {busy === reel.id + ':content-hub' ? 'Remixing…' : 'Remix into Content Hub'}
                </button>
                <button type="button" className={btn} disabled={!!busy} onClick={() => remix(reel, 'video-studio')}>
                  {busy === reel.id + ':video-studio' ? 'Remixing…' : 'Remix into Video Studio'}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
