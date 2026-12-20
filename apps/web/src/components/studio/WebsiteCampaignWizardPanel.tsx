'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { studioFetch } from '@/lib/studioApi';

interface BatchPost {
  id: string;
  title: string;
  caption: string;
  hashtags: string | null;
  mediaUrl: string | null;
  platform: string;
  format: string;
  layoutSlug: string | null;
  funnelStage: string;
  isAiGenerated: boolean;
  scheduledFor: string | null;
  status: string;
}

export default function WebsiteCampaignWizardPanel() {
  const [websiteUrl, setWebsiteUrl] = useState('https://socialimperialism.com');
  const [days, setDays] = useState(30);
  const [dnaSummary, setDnaSummary] = useState<any>(null);
  const [posts, setPosts] = useState<BatchPost[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [dRes, cRes] = await Promise.all([
        studioFetch<{ dna: any }>('/brand-dna'),
        studioFetch<{ posts: BatchPost[] }>('/campaigns'),
      ]);
      setDnaSummary(dRes.dna);
      if (dRes.dna?.websiteUrl) setWebsiteUrl(dRes.dna.websiteUrl);
      setPosts(cRes.posts || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const extractDna = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await studioFetch<{ dna: any }>('/brand-dna/extract', {
        method: 'POST',
        body: JSON.stringify({ url: websiteUrl }),
      });
      setDnaSummary(res.dna);
      setMsg(`Extracted Brand DNA for "${res.dna.brandName}" (${res.dna.topics?.length || 0} topics + 3-color Brand Kit).`);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const generate30Day = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await studioFetch<{ count: number; posts: BatchPost[] }>('/campaigns/generate-30-day', {
        method: 'POST',
        body: JSON.stringify({ websiteUrl, days }),
      });
      setMsg(`Generated ${res.count}-day branded social campaign across your active Layout Pool!`);
      await load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const updatePost = async (id: string, patch: Record<string, any>) => {
    await studioFetch(`/campaigns/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
    await load();
  };

  const pendingPosts = posts.filter((p) => p.status === 'pending');

  return (
    <section className="rounded-2xl border border-amber-400/30 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <div className="border-b border-amber-400/15 pb-3">
        <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Website-to-Social Auto Engine</span>
        <h2 className="text-lg font-bold text-white">Extract Brand DNA → Generate 30-Day Branded Campaign → Swipe & Schedule</h2>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          value={websiteUrl}
          onChange={(e) => setWebsiteUrl(e.target.value)}
          placeholder="https://yourwebsite.com"
          className="flex-1 min-w-[240px] rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
        />
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
        >
          <option value={7}>7-Day Sprint</option>
          <option value={14}>14-Day Batch</option>
          <option value={30}>30-Day Full Calendar</option>
        </select>
        <button
          type="button"
          disabled={busy}
          onClick={extractDna}
          className="px-4 py-2 rounded-xl bg-sky-500/20 border border-sky-400 text-sky-200 font-bold text-xs"
        >
          {busy ? 'Scanning…' : '1. Extract Brand DNA'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={generate30Day}
          className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
        >
          {busy ? 'Generating…' : `2. Generate ${days}-Day Campaign`}
        </button>
      </div>

      {msg && <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">{msg}</div>}

      {dnaSummary && (
        <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="flex gap-1">
              {(dnaSummary.palette || []).map((c: string, i: number) => (
                <span key={i} className="w-4 h-4 rounded-full border border-white/20" style={{ backgroundColor: c }} />
              ))}
            </div>
            <span className="font-bold text-white">{dnaSummary.brandName}</span>
            <span className="text-slate-400">· {dnaSummary.topics?.length || 0} Topics · {dnaSummary.aspectRatio}</span>
          </div>
          <span className="text-amber-300 font-semibold">{pendingPosts.length} post(s) ready to swipe & approve</span>
        </div>
      )}

      {/* Swipe / Approve Campaign Deck */}
      {posts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[520px] overflow-y-auto pr-1">
          {posts.slice(0, 12).map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-800 bg-[#050a14] p-3.5 flex flex-col justify-between gap-2.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="uppercase font-bold text-sky-300">{p.platform} · {p.format} · {p.funnelStage}</span>
                  <span
                    className={`px-2 py-0.5 rounded uppercase font-bold ${
                      p.status === 'scheduled' ? 'bg-emerald-500/20 text-emerald-300' : p.status === 'skipped' ? 'bg-slate-800 text-slate-500' : 'bg-amber-400/20 text-amber-300'
                    }`}
                  >
                    {p.status}
                  </span>
                </div>
                <div className="text-xs font-bold text-white">{p.title}</div>
                {p.mediaUrl && <img src={p.mediaUrl} alt="" className="w-full h-28 object-cover rounded-lg border border-slate-800" />}
                <p className="text-[11px] text-slate-300 whitespace-pre-wrap line-clamp-4">{p.caption}</p>
              </div>
              {p.status === 'pending' && (
                <div className="flex gap-1.5 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => updatePost(p.id, { status: 'scheduled' })}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px]"
                  >
                    Approve & Schedule
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePost(p.id, { status: 'skipped' })}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-400 text-[11px]"
                  >
                    Skip
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
