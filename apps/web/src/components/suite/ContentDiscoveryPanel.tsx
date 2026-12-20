'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { suiteFetch } from '@/lib/suiteApi';

interface DiscoveryItem {
  id: string;
  source: string;
  title: string;
  link: string;
  summary: string;
  publishedAt: string;
  imageUrl?: string | null;
}

interface SavedFeed {
  id: string;
  name: string;
  folder: string;
  query: string;
  sourceType: string;
  items: DiscoveryItem[];
}

export default function ContentDiscoveryPanel() {
  const router = useRouter();
  const [query, setQuery] = useState('AI marketing growth');
  const [sourceType, setSourceType] = useState<'news' | 'video' | 'influencer' | 'rss'>('news');
  const [rssUrl, setRssUrl] = useState('');
  const [items, setItems] = useState<DiscoveryItem[]>([]);
  const [feeds, setFeeds] = useState<SavedFeed[]>([]);
  const [feedFolder, setFeedFolder] = useState('Industry Trends');
  const [searching, setSearching] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadFeeds = useCallback(async () => {
    try {
      const res = await suiteFetch<{ feeds: SavedFeed[] }>('/discovery/feeds');
      setFeeds(res.feeds || []);
    } catch {
      /* ignore */
    }
  }, []);

  const runSearch = useCallback(async () => {
    setSearching(true);
    try {
      const qs = new URLSearchParams({ q: query, sourceType, rssUrl }).toString();
      const res = await suiteFetch<{ items: DiscoveryItem[] }>(`/discovery/search?${qs}`);
      setItems(res.items || []);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSearching(false);
    }
  }, [query, sourceType, rssUrl]);

  useEffect(() => {
    void loadFeeds();
    void runSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveTopicFeed = async () => {
    if (!query.trim()) return;
    await suiteFetch('/discovery/feeds', {
      method: 'POST',
      body: JSON.stringify({
        name: query.trim(),
        folder: feedFolder.trim() || 'General',
        query: query.trim(),
        sourceType,
        rssUrl,
      }),
    });
    setMsg(`Saved "${query.trim()}" to folder "${feedFolder}".`);
    await loadFeeds();
  };

  const sendToComposer = (item: DiscoveryItem) => {
    const draft = `${item.title}\n\n${item.summary}\n\nRead more: ${item.link}`;
    try {
      sessionStorage.setItem('si_discovery_draft', draft);
    } catch {
      /* ignore */
    }
    router.push('/content-hub');
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <div className="border-b border-sky-500/15 pb-3">
        <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial Content Discovery</span>
        <h2 className="text-lg font-bold text-white">Trending Articles, Videos, Influencers & Curated Topic Folders</h2>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void runSearch()}
          placeholder="Search trending topics, niches, or creators…"
          className="flex-1 min-w-[220px] rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
        />
        <select
          value={sourceType}
          onChange={(e) => setSourceType(e.target.value as any)}
          className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
        >
          <option value="news">Trending Articles</option>
          <option value="video">Trending Videos</option>
          <option value="influencer">Influencers & Founders</option>
          <option value="rss">Custom RSS Feed</option>
        </select>
        {sourceType === 'rss' && (
          <input
            value={rssUrl}
            onChange={(e) => setRssUrl(e.target.value)}
            placeholder="https://example.com/feed.xml"
            className="w-60 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
          />
        )}
        <button
          type="button"
          disabled={searching}
          onClick={() => void runSearch()}
          className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs"
        >
          {searching ? 'Searching…' : 'Discover'}
        </button>
        <input
          value={feedFolder}
          onChange={(e) => setFeedFolder(e.target.value)}
          placeholder="Folder name"
          className="w-36 rounded-xl bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white"
        />
        <button
          type="button"
          onClick={saveTopicFeed}
          className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
        >
          Save Feed
        </button>
      </div>

      {msg && <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">{msg}</div>}

      {feeds.length > 0 && (
        <div className="flex flex-wrap gap-1.5 items-center">
          <span className="text-[11px] text-slate-400">Saved Feeds:</span>
          {feeds.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setQuery(f.query);
                setItems(f.items || []);
              }}
              className="px-2.5 py-1 rounded-full bg-slate-900 hover:bg-sky-500/20 border border-slate-700 text-[11px] text-sky-200"
            >
              [{f.folder}] {f.name}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.map((item) => (
          <article key={item.id} className="rounded-xl border border-slate-800 bg-[#050a14] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] text-sky-300">
                <span>{item.source}</span>
                <span className="text-slate-500">{new Date(item.publishedAt).toLocaleDateString()}</span>
              </div>
              <h3 className="text-xs font-bold text-white leading-snug">{item.title}</h3>
              <p className="text-[11px] text-slate-400 line-clamp-3">{item.summary}</p>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <a href={item.link} target="_blank" rel="noreferrer" className="text-[11px] text-slate-400 hover:text-sky-300 underline">
                Open source
              </a>
              <button
                type="button"
                onClick={() => sendToComposer(item)}
                className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-bold"
              >
                Compose Post →
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
