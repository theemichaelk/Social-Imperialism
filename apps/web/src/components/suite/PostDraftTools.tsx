'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { suiteFetch } from '@/lib/suiteApi';

export default function PostDraftTools() {
  const [posts, setPosts] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await suiteFetch<{ posts: any[] }>('/planner/posts');
    setPosts(res.posts || []);
  }, []);

  useEffect(() => { void load().catch(() => {}); }, [load]);

  const act = async (path: string, body?: object) => {
    const res = await suiteFetch<any>(path, { method: 'POST', body: JSON.stringify(body || {}) });
    setMsg(res.note || 'Saved. The original post is still there.');
    await load();
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-3">
      <h2 className="text-base font-bold text-white">Duplicate, make similar, shuffle</h2>
      <p className="text-xs text-slate-400">Duplicate leaves the original. Make similar stores a new draft you can edit before scheduling. Shuffle only moves times.</p>
      <button type="button" className="btn" onClick={() => void act('/planner/posts/shuffle', { ids: posts.slice(0, 8).map((post) => post.id) })}>Shuffle these times</button>
      {posts.slice(0, 8).map((post) => (
        <div key={post.id} className="flex flex-wrap items-center gap-2 text-xs text-slate-200">
          <span className="flex-1 truncate">{post.content}</span>
          <button type="button" className="btn btn-sm" onClick={() => void act(`/planner/posts/${post.id}/duplicate`)}>Duplicate</button>
          <button type="button" className="btn btn-sm" onClick={() => void act(`/planner/posts/${post.id}/make-similar`)}>Make similar</button>
        </div>
      ))}
      {msg && <p className="text-xs text-emerald-200">{msg}</p>}
    </section>
  );
}
