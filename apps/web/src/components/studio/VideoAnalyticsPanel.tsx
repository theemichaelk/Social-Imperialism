'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { studioFetch } from '@/lib/studioApi';

interface VideoEntry {
  id: string;
  platform: string;
  title: string;
  hookText: string | null;
  formatTemplate: string;
  funnelStage: string;
  isAiGenerated: boolean;
  views: number;
  retentionPct: number;
  hookRatePct: number;
  likes: number;
  shares: number;
  followersGained: number;
}

export default function VideoAnalyticsPanel() {
  const router = useRouter();
  const [summary, setSummary] = useState<any>(null);
  const [entries, setEntries] = useState<VideoEntry[]>([]);
  const [title, setTitle] = useState('');
  const [hookText, setHookText] = useState('');
  const [platform, setPlatform] = useState('instagram');
  const [formatTemplate, setFormatTemplate] = useState('tier_list');
  const [funnelStage, setFunnelStage] = useState('TOFU');
  const [views, setViews] = useState('18400');
  const [hookRatePct, setHookRatePct] = useState('72');
  const [retentionPct, setRetentionPct] = useState('48');

  const load = useCallback(async () => {
    try {
      const res = await studioFetch<{ summary: any; entries: VideoEntry[] }>('/video/analytics');
      setSummary(res.summary);
      setEntries(res.entries || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const logVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await studioFetch('/video/analytics', {
      method: 'POST',
      body: JSON.stringify({
        title: title.trim(),
        hookText: hookText.trim() || title.trim(),
        platform,
        formatTemplate,
        funnelStage,
        views: Number(views) || 0,
        hookRatePct: Number(hookRatePct) || 0,
        retentionPct: Number(retentionPct) || 0,
        isAiGenerated: true,
      }),
    });
    setTitle('');
    setHookText('');
    await load();
  };

  const remixWinner = (entry: VideoEntry) => {
    try {
      sessionStorage.setItem(
        'si_discovery_draft',
        `Remix of top performer (${entry.hookRatePct}% hook rate): ${entry.hookText || entry.title}`
      );
    } catch {
      /* ignore */
    }
    router.push('/video-studio');
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <div className="border-b border-sky-500/15 pb-3">
        <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial Short-Form Video Analytics</span>
        <h2 className="text-lg font-bold text-white">Hook-Rate, Retention, Visual Format & Funnel Attribution</h2>
      </div>

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#050a14] border border-slate-800 p-3">
            <div className="text-[10px] uppercase text-slate-400">Tracked Videos</div>
            <div className="text-xl font-black text-white">{summary.totalVideos}</div>
          </div>
          <div className="rounded-xl bg-[#050a14] border border-slate-800 p-3">
            <div className="text-[10px] uppercase text-slate-400">Total Views</div>
            <div className="text-xl font-black text-sky-300">{(summary.totalViews || 0).toLocaleString()}</div>
          </div>
          <div className="rounded-xl bg-[#050a14] border border-slate-800 p-3">
            <div className="text-[10px] uppercase text-slate-400">Avg 3s Hook Rate</div>
            <div className="text-xl font-black text-amber-300">{summary.avgHookRatePct}%</div>
          </div>
          <div className="rounded-xl bg-[#050a14] border border-slate-800 p-3">
            <div className="text-[10px] uppercase text-slate-400">Avg Retention</div>
            <div className="text-xl font-black text-emerald-300">{summary.avgRetentionPct}%</div>
          </div>
        </div>
      )}

      <form onSubmit={logVideo} className="grid grid-cols-2 md:grid-cols-6 gap-2 rounded-xl border border-slate-800 bg-[#050a14] p-3">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Video title" className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white" />
        <input value={hookText} onChange={(e) => setHookText(e.target.value)} placeholder="Opening 3s hook" className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white" />
        <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white">
          <option value="instagram">Instagram Reels</option>
          <option value="tiktok">TikTok</option>
          <option value="youtube">YouTube Shorts</option>
          <option value="linkedin">LinkedIn Video</option>
        </select>
        <select value={formatTemplate} onChange={(e) => setFormatTemplate(e.target.value)} className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white">
          <option value="tier_list">Tier List</option>
          <option value="green_screen">Green Screen</option>
          <option value="do_dont">Do vs Don&apos;t</option>
          <option value="standard">Talking-Head</option>
        </select>
        <input value={views} onChange={(e) => setViews(e.target.value)} placeholder="Views" className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white" />
        <button type="submit" className="rounded-lg bg-sky-500 text-slate-950 font-bold text-xs">+ Track Video</button>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="py-2">Video & Hook</th>
              <th>Platform</th>
              <th>Format / Funnel</th>
              <th>Views</th>
              <th>Hook / Retention</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="border-b border-slate-900 text-slate-200">
                <td className="py-2">
                  <div className="font-bold text-white">{e.title}</div>
                  {e.hookText && <div className="text-[10px] text-slate-400 truncate max-w-xs">&ldquo;{e.hookText}&rdquo;</div>}
                </td>
                <td className="uppercase text-sky-300 text-[10px]">{e.platform}</td>
                <td>{e.formatTemplate} · <span className="text-amber-300">{e.funnelStage}</span></td>
                <td>{e.views.toLocaleString()}</td>
                <td className="text-emerald-300">{e.hookRatePct}% / {e.retentionPct}%</td>
                <td className="text-right">
                  <button type="button" onClick={() => remixWinner(e)} className="px-2.5 py-1 rounded bg-amber-400/20 text-amber-300 text-[10px] font-bold">
                    Remix Winner →
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
