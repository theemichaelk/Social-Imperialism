'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { suiteFetch } from '@/lib/suiteApi';

interface MediaFolder {
  id: string;
  name: string;
  color: string;
}

interface MediaAsset {
  id: string;
  name: string;
  url: string;
  assetType: string;
  folderId: string | null;
  tags: string[];
}

interface StockItem {
  id: string;
  name: string;
  url: string;
  thumbnailUrl: string;
  assetType: string;
  tags: string[];
}

export default function MediaAssetManagerPanel() {
  const [folders, setFolders] = useState<MediaFolder[]>([]);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [activeFolder, setActiveFolder] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [newFolder, setNewFolder] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetUrl, setAssetUrl] = useState('');
  const [assetType, setAssetType] = useState('image');
  const [assetTags, setAssetTags] = useState('brand, social');
  const [stockQuery, setStockQuery] = useState('modern workspace');
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [tab, setTab] = useState<'library' | 'stock'>('library');
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [fRes, aRes] = await Promise.all([
        suiteFetch<{ folders: MediaFolder[] }>('/media/folders'),
        suiteFetch<{ assets: MediaAsset[] }>(`/media/assets?folderId=${activeFolder}&assetType=${typeFilter}`),
      ]);
      setFolders(fRes.folders || []);
      setAssets(aRes.assets || []);
    } catch {
      /* ignore */
    }
  }, [activeFolder, typeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const searchStock = async () => {
    const res = await suiteFetch<{ items: StockItem[] }>(`/media/stock?q=${encodeURIComponent(stockQuery)}`);
    setStockItems(res.items || []);
  };

  const addFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolder.trim()) return;
    await suiteFetch('/media/folders', { method: 'POST', body: JSON.stringify({ name: newFolder.trim() }) });
    setNewFolder('');
    await load();
  };

  const addAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetName.trim() || !assetUrl.trim()) return;
    await suiteFetch('/media/assets', {
      method: 'POST',
      body: JSON.stringify({
        name: assetName.trim(),
        url: assetUrl.trim(),
        assetType,
        folderId: activeFolder === 'all' ? null : activeFolder,
        tags: assetTags.split(',').map((t) => t.trim()).filter(Boolean),
      }),
    });
    setAssetName('');
    setAssetUrl('');
    setMsg('Asset added to Media Library.');
    await load();
  };

  const saveStockToLibrary = async (item: StockItem) => {
    await suiteFetch('/media/assets', {
      method: 'POST',
      body: JSON.stringify({
        name: item.name,
        url: item.url,
        assetType: item.assetType,
        folderId: activeFolder === 'all' ? null : activeFolder,
        tags: item.tags,
      }),
    });
    setMsg(`Saved "${item.name}" to your Media Library.`);
    await load();
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial Digital Asset Manager</span>
          <h2 className="text-lg font-bold text-white">Folders, Brand Assets & Royalty-Free Stock Media</h2>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === 'library' ? 'bg-sky-500 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-700'}`}
          >
            Brand Library ({assets.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('stock');
              if (!stockItems.length) void searchStock();
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === 'stock' ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-700'}`}
          >
            Stock Media Search
          </button>
        </div>
      </div>

      {msg && <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">{msg}</div>}

      {tab === 'library' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Folders Sidebar */}
          <div className="lg:col-span-3 space-y-2 rounded-xl border border-slate-800 bg-[#050a14] p-3">
            <div className="text-xs font-bold text-slate-200">Folders</div>
            <button
              type="button"
              onClick={() => setActiveFolder('all')}
              className={`w-full text-left px-2.5 py-1.5 rounded text-xs ${activeFolder === 'all' ? 'bg-sky-500/20 text-sky-200 font-semibold' : 'text-slate-400 hover:text-white'}`}
            >
              All Assets
            </button>
            {folders.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFolder(f.id)}
                className={`w-full text-left px-2.5 py-1.5 rounded text-xs ${activeFolder === f.id ? 'bg-sky-500/20 text-sky-200 font-semibold' : 'text-slate-400 hover:text-white'}`}
              >
                {f.name}
              </button>
            ))}
            <form onSubmit={addFolder} className="pt-2 border-t border-slate-800 flex gap-1">
              <input value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="New folder" className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-white" />
              <button type="submit" className="px-2 py-1 rounded bg-sky-500 text-slate-950 text-xs font-bold" aria-label="Create folder" title="Create folder">+</button>
            </form>
          </div>

          {/* Assets Grid */}
          <div className="lg:col-span-9 space-y-3">
            <form onSubmit={addAsset} className="grid grid-cols-1 md:grid-cols-5 gap-2 rounded-xl border border-slate-800 bg-[#050a14] p-3">
              <input value={assetName} onChange={(e) => setAssetName(e.target.value)} placeholder="Asset name" className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <input value={assetUrl} onChange={(e) => setAssetUrl(e.target.value)} placeholder="Image/Video/Audio URL" className="md:col-span-2 rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white" />
              <select value={assetType} onChange={(e) => setAssetType(e.target.value)} className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white">
                <option value="image">Image</option>
                <option value="video">Video</option>
                <option value="audio">Audio</option>
                <option value="template">Template</option>
              </select>
              <button type="submit" className="rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold">
                + Add Asset
              </button>
            </form>

            <div className="flex gap-1.5 text-xs">
              {['all', 'image', 'video', 'audio', 'template'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-2.5 py-1 rounded capitalize ${typeFilter === t ? 'bg-sky-500 text-slate-950 font-semibold' : 'bg-slate-900 text-slate-400'}`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {assets.map((a) => (
                <div key={a.id} className="rounded-xl border border-slate-800 bg-[#050a14] overflow-hidden flex flex-col">
                  <div className="h-28 bg-slate-900 flex items-center justify-center overflow-hidden">
                    {a.assetType === 'image' ? (
                      <img src={a.url} alt={a.name} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xs uppercase text-sky-300 font-bold">{a.assetType}</span>
                    )}
                  </div>
                  <div className="p-2.5 space-y-1 flex-1 flex flex-col justify-between">
                    <div className="text-xs font-semibold text-white truncate">{a.name}</div>
                    <div className="flex items-center justify-between text-[10px]">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(a.url);
                          setMsg('Copied asset URL to clipboard.');
                        }}
                        className="text-sky-300 hover:underline"
                      >
                        Copy URL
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
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              value={stockQuery}
              onChange={(e) => setStockQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void searchStock()}
              placeholder="Search royalty-free stock photos…"
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <button type="button" onClick={searchStock} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold">
              Search Stock
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {stockItems.map((it) => (
              <div key={it.id} className="rounded-xl border border-slate-800 bg-[#050a14] overflow-hidden">
                <img src={it.thumbnailUrl} alt={it.name} className="w-full h-32 object-cover" />
                <div className="p-2.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-200 truncate">{it.name}</span>
                  <button
                    type="button"
                    onClick={() => saveStockToLibrary(it)}
                    className="px-2 py-1 rounded bg-sky-500 text-slate-950 text-[10px] font-bold shrink-0"
                  >
                    Save
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
