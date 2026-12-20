'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PageShell } from '@/components/PageShell';
import { ManageableTabNav } from '@/components/ManageableTabNav';
import { suiteFetch } from '@/lib/suiteApi';
import LibraryNotesPanel from '@/components/suite/LibraryNotesPanel';

interface MediaFolder {
  id: string;
  name: string;
}

interface MediaAsset {
  id: string;
  name: string;
  url: string;
  assetType: string;
  folderId: string | null;
  tags: string[] | Record<string, unknown>;
  createdAt: string;
}

const LIBRARY_TABS = [
  { id: 'all', label: 'All Uploads' },
  { id: 'ai', label: 'AI Creations' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
  { id: 'audio', label: 'Audio' },
  { id: 'stock', label: 'Stock Media' },
];

export default function ContentLibraryPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('all');
  const [folders, setFolders] = useState<MediaFolder[]>([]);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [activeFolder, setActiveFolder] = useState('all');
  const [search, setSearch] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [assetType, setAssetType] = useState('image');
  const [isAiTag, setIsAiTag] = useState(false);
  const [stockQuery, setStockQuery] = useState('modern brand studio');
  const [stockItems, setStockItems] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [fRes, aRes] = await Promise.all([
        suiteFetch<{ folders: MediaFolder[] }>('/media/folders'),
        suiteFetch<{ assets: MediaAsset[] }>(`/media/assets?folderId=${activeFolder}`),
      ]);
      setFolders(fRes.folders || []);
      setAssets(aRes.assets || []);
    } catch {
      /* ignore */
    }
  }, [activeFolder]);

  useEffect(() => {
    void load();
  }, [load]);

  const searchStock = async () => {
    const res = await suiteFetch<{ items: any[] }>(`/media/stock?q=${encodeURIComponent(stockQuery)}`);
    setStockItems(res.items || []);
  };

  useEffect(() => {
    if (activeTab === 'stock' && !stockItems.length) void searchStock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const addAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;
    await suiteFetch('/media/assets', {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        url: url.trim(),
        assetType,
        folderId: activeFolder === 'all' ? null : activeFolder,
        tags: isAiTag ? ['ai-generated', 'synthetic-media'] : ['brand-upload'],
      }),
    });
    setName('');
    setUrl('');
    setMsg('Asset uploaded to Imperial Content Library.');
    await load();
  };

  const tagList = (tags: MediaAsset['tags']) => (Array.isArray(tags) ? tags : []);

  const sendToComposer = (a: MediaAsset) => {
    const isAi = tagList(a.tags).some((t) => /ai-generated|synthetic/i.test(t));
    try {
      sessionStorage.setItem(
        'si_video_draft',
        JSON.stringify({ mediaUrl: a.url, isAiVideo: isAi && a.assetType === 'video', title: a.name })
      );
      sessionStorage.setItem('si_discovery_draft', `${a.name}\n\n`);
    } catch {
      /* ignore */
    }
    router.push('/content-hub');
  };

  const visible = assets.filter((a) => {
    if (search.trim() && !a.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (activeTab === 'ai') return tagList(a.tags).some((t) => /ai-generated|synthetic/i.test(t));
    if (['image', 'video', 'audio'].includes(activeTab)) return a.assetType === activeTab;
    return true;
  });

  return (
    <div className="space-y-4">
      <PageShell
        title="Content Library"
        subtitle="Centralized digital asset manager with Folders, AI Creation badges, Stock Media, and 1-click Send to Composer."
        eyebrow="Create & Publish"
        actions={
          <div className="flex gap-2">
            <Link href="/design-studio" className="btn">Design Studio</Link>
            <Link href="/video-studio" className="btn primary">AI Video Studio</Link>
          </div>
        }
      />

      <ManageableTabNav
        pageId="content-library"
        catalog={LIBRARY_TABS}
        active={activeTab}
        onChange={setActiveTab}
      />

      <LibraryNotesPanel />

      {msg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2 text-xs text-emerald-200">
          {msg}
        </div>
      )}

      {activeTab === 'stock' ? (
        <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-4">
          <div className="flex gap-2">
            <input value={stockQuery} onChange={(e) => setStockQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void searchStock()} placeholder="Search royalty-free stock media…" className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
            <button type="button" onClick={searchStock} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs">Search Stock</button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {stockItems.map((it) => (
              <div key={it.id} className="rounded-xl border border-slate-800 bg-[#050a14] overflow-hidden">
                <img src={it.thumbnailUrl} alt={it.name} className="w-full h-32 object-cover" />
                <div className="p-2.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-200 truncate">{it.name}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await suiteFetch('/media/assets', { method: 'POST', body: JSON.stringify({ name: it.name, url: it.url, assetType: 'image', tags: it.tags }) });
                      setMsg(`Saved "${it.name}" to Library.`);
                      await load();
                    }}
                    className="px-2.5 py-1 rounded bg-sky-500 text-slate-950 text-[10px] font-bold"
                  >
                    Save
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Folder Sidebar */}
          <aside className="lg:col-span-3 rounded-2xl border border-sky-500/20 bg-[#071124]/95 p-4 space-y-3">
            <div className="text-xs font-bold text-white">Folders</div>
            <button type="button" onClick={() => setActiveFolder('all')} className={`w-full text-left px-3 py-1.5 rounded-lg text-xs ${activeFolder === 'all' ? 'bg-sky-500/20 text-sky-200 font-bold' : 'text-slate-400'}`}>
              All Uploads ({assets.length})
            </button>
            {folders.map((f) => (
              <button key={f.id} type="button" onClick={() => setActiveFolder(f.id)} className={`w-full text-left px-3 py-1.5 rounded-lg text-xs ${activeFolder === f.id ? 'bg-sky-500/20 text-sky-200 font-bold' : 'text-slate-400'}`}>
                {f.name}
              </button>
            ))}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newFolder.trim()) return;
                await suiteFetch('/media/folders', { method: 'POST', body: JSON.stringify({ name: newFolder.trim() }) });
                setNewFolder('');
                await load();
              }}
              className="flex gap-1.5 pt-2 border-t border-slate-800"
            >
              <input value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="New folder" className="flex-1 rounded bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white" />
              <button type="submit" className="px-2.5 rounded bg-sky-500 text-slate-950 font-bold text-xs">+</button>
            </form>
          </aside>

          {/* Main Asset Grid */}
          <div className="lg:col-span-9 space-y-3">
            <form onSubmit={addAsset} className="rounded-2xl border border-sky-500/20 bg-[#071124]/95 p-4 grid grid-cols-1 md:grid-cols-6 gap-2 items-center">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Asset name" className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Media URL (image/video/audio)" className="md:col-span-2 rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <select value={assetType} onChange={(e) => setAssetType(e.target.value)} className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white">
                <option value="image">Image</option>
                <option value="video">Video</option>
                <option value="audio">Audio</option>
              </select>
              <label className="flex items-center gap-1.5 text-[11px] text-amber-300 cursor-pointer">
                <input type="checkbox" checked={isAiTag} onChange={(e) => setIsAiTag(e.target.checked)} />
                AI-Generated
              </label>
              <button type="submit" className="py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs">+ Upload</button>
            </form>

            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search library assets…" className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {visible.length === 0 && (
                <div className="col-span-full rounded-2xl border border-slate-800 bg-[#071124]/95 p-8 text-center text-xs text-slate-400">
                  No assets in this view yet. Upload above, save from Stock Media, or render a video in Video Studio.
                </div>
              )}
              {visible.map((a) => {
                const isAi = tagList(a.tags).some((t) => /ai-generated|synthetic/i.test(t));
                return (
                  <div key={a.id} className="rounded-xl border border-slate-800 bg-[#050a14] overflow-hidden flex flex-col">
                    <div className="h-32 bg-slate-900 flex items-center justify-center relative overflow-hidden">
                      {a.assetType === 'video' ? (
                        <video src={a.url} muted className="w-full h-full object-cover" />
                      ) : a.assetType === 'image' ? (
                        <img src={a.url} alt={a.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-xs font-bold uppercase text-sky-300">{a.assetType}</span>
                      )}
                      {isAi && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black uppercase" style={{ position: 'absolute', top: 6, right: 6 }}>
                          AI Media
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                      <div className="text-xs font-bold text-white truncate">{a.name}</div>
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <button type="button" onClick={() => sendToComposer(a)} className="px-2 py-1 rounded bg-sky-500 text-slate-950 font-bold">
                          Compose →
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await suiteFetch(`/media/assets/${a.id}`, { method: 'DELETE' });
                            await load();
                          }}
                          className="text-rose-400"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
