'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { suiteFetch } from '@/lib/suiteApi';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';

function activeCampaignId(): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem('siActiveCampaignId') : null;
  } catch {
    return null;
  }
}

export default function PostDraftTools() {
  const [posts, setPosts] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const camp = activeCampaignId();
    const qs = camp ? `?campaignId=${encodeURIComponent(camp)}` : '';
    const res = await suiteFetch<{ posts: any[] }>(`/planner/posts${qs}`);
    setPosts(res.posts || []);
  }, []);

  useEffect(() => {
    void load().catch(() => {});
    const onSwitch = () => { void load().catch(() => {}); };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
    return () => window.removeEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
  }, [load]);

  const act = async (path: string, body?: object) => {
    setErrMsg(null);
    try {
      const res = await suiteFetch<any>(path, { method: 'POST', body: JSON.stringify(body || {}) });
      setMsg(res.note || 'Saved. The original post is still there.');
      await load();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-3">
      <h2 className="text-base font-bold text-white">Duplicate, make similar, shuffle</h2>
      <p className="text-xs text-slate-400">Duplicate leaves the original. Make similar stores a new draft you can edit before scheduling. Shuffle only moves times.</p>
      {posts.length > 0 && (
        <button type="button" className="btn" onClick={() => void act('/planner/posts/shuffle', { ids: posts.slice(0, 8).map((post) => post.id) })}>Shuffle these times</button>
      )}
      {!posts.length && (
        <p className="text-xs text-slate-400">No posts in this campaign yet. Create or schedule a post above to duplicate or shuffle it.</p>
      )}
      {posts.slice(0, 8).map((post) => (
        <div key={post.id} className="flex flex-wrap items-center gap-2 text-xs text-slate-200">
          <span className="flex-1 min-w-0 truncate">{post.content}</span>
          <button type="button" className="btn btn-sm" onClick={() => void act(`/planner/posts/${post.id}/duplicate`)}>Duplicate</button>
          <button type="button" className="btn btn-sm" onClick={() => void act(`/planner/posts/${post.id}/make-similar`)}>Make similar</button>
        </div>
      ))}
      {errMsg && <p role="alert" className="text-xs text-rose-300">{errMsg}</p>}
      {msg && <p role="status" className="text-xs text-emerald-200">{msg}</p>}
    </section>
  );
}
