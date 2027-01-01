'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { SUITE_NETWORKS, suiteFetch } from '@/lib/suiteApi';

interface PlannerPost {
  id: string;
  platform: string;
  content: string;
  mediaUrl: string | null;
  scheduledFor: string;
  status: string;
  meta?: { categoryId?: string; firstComment?: string; evergreen?: boolean };
}

interface ContentCategory {
  id: string;
  name: string;
  color: string;
  isEvergreen: boolean;
  recycleIntervalHours: number;
  queueSlots: Array<{ dayOfWeek: number; time: string }>;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function ImperialPlannerSuite() {
  const [view, setView] = useState<'calendar' | 'list' | 'feed' | 'grid' | 'categories'>('calendar');
  const [posts, setPosts] = useState<PlannerPost[]>([]);
  const [categories, setCategories] = useState<ContentCategory[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [platformFilter, setPlatformFilter] = useState('all');
  const [dragPostId, setDragPostId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // Calendar shows 14 days starting at rangeStart; the API loads exactly that visible range.
  const [rangeStart, setRangeStart] = useState<Date>(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; });
  const [listPage, setListPage] = useState(1);
  const [listTotal, setListTotal] = useState<number | null>(null);
  const LIST_PAGE_SIZE = 50;

  // Category creation state
  const [catName, setCatName] = useState('');
  const [catColor, setCatColor] = useState('#38bdf8');
  const [catEvergreen, setCatEvergreen] = useState(true);
  const [catDay, setCatDay] = useState(2);
  const [catTime, setCatTime] = useState('09:30');

  const loadAll = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      params.set('status', statusFilter);
      params.set('platform', platformFilter);
      if (view === 'calendar') {
        const end = new Date(rangeStart.getTime() + 14 * 86400000 - 1);
        params.set('from', rangeStart.toISOString());
        params.set('to', end.toISOString());
      } else if (view === 'list' || view === 'feed') {
        // Newest first, paged on the server.
        params.set('order', 'desc');
        params.set('limit', String(LIST_PAGE_SIZE));
        params.set('page', String(listPage));
      } else {
        params.set('order', 'desc');
        params.set('limit', '9');
      }
      const [pRes, cRes] = await Promise.all([
        suiteFetch<{ posts: PlannerPost[]; total?: number }>(`/planner/posts?${params.toString()}`),
        suiteFetch<{ categories: ContentCategory[] }>('/categories'),
      ]);
      setPosts(pRes.posts || []);
      setListTotal(typeof pRes.total === 'number' ? pRes.total : null);
      setCategories(cRes.categories || []);
    } catch {
      /* handled softly */
    }
  }, [statusFilter, platformFilter, view, rangeStart, listPage]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const weekDays = useMemo(() => {
    const start = new Date(rangeStart);
    start.setHours(0, 0, 0, 0);
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date(start.getTime() + i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { key, date: d };
    });
  }, [rangeStart]);

  const localDayKey = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const shiftRange = (days: number) => {
    setRangeStart((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() + days);
      d.setHours(0, 0, 0, 0);
      return d;
    });
  };

  const handleDropOnDay = async (dayKey: string) => {
    if (!dragPostId) return;
    const post = posts.find((p) => p.id === dragPostId);
    setDragPostId(null);
    if (!post) return;
    const prevTime = new Date(post.scheduledFor);
    const target = new Date(`${dayKey}T${String(prevTime.getHours()).padStart(2, '0')}:${String(prevTime.getMinutes()).padStart(2, '0')}:00`);
    try {
      await suiteFetch(`/planner/posts/${post.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ scheduledFor: target.toISOString() }),
      });
      setMsg(`Rescheduled post to ${target.toLocaleDateString()}.`);
      await loadAll();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleDeletePost = async (id: string) => {
    await suiteFetch(`/planner/posts/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    try {
      await suiteFetch('/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: catName.trim(),
          color: catColor,
          isEvergreen: catEvergreen,
          queueSlots: [{ dayOfWeek: catDay, time: catTime }],
        }),
      });
      setCatName('');
      setMsg(`Created content category "${catName.trim()}".`);
      await loadAll();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    await suiteFetch(`/categories/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const categoryColor = (catId?: string) => categories.find((c) => c.id === catId)?.color || '#38bdf8';

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial Content Planner</span>
          <h2 className="text-lg font-bold text-white">Multi-View Planner, Drag-and-Drop Calendar & Evergreen Categories</h2>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'calendar', label: 'Calendar (Drag & Drop)' },
            { id: 'list', label: 'List' },
            { id: 'feed', label: 'Feed' },
            { id: 'grid', label: 'IG Grid' },
            { id: 'categories', label: 'Categories & Queues' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setView(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                view === t.id ? 'bg-sky-500 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-700 hover:border-sky-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      {view !== 'categories' && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-200"
          >
            <option value="all">All Statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-200"
          >
            <option value="all">All Networks</option>
            {SUITE_NETWORKS.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
          <span className="text-slate-400 ml-auto">{view === 'calendar' ? `${posts.length} post(s) in these 14 days` : `${listTotal ?? posts.length} post(s) in planner`}</span>
        </div>
      )}

      {msg && <div className="rounded-lg bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-200">{msg}</div>}

      {/* 14-day Drag-and-Drop Calendar */}
      {view === 'calendar' && (
        <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="planner-range-nav">
          <button type="button" onClick={() => shiftRange(-14)} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 hover:border-sky-400">Previous 14 days</button>
          <button type="button" onClick={() => { const d = new Date(); d.setHours(0, 0, 0, 0); setRangeStart(d); }} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 hover:border-sky-400">Today</button>
          <button type="button" onClick={() => shiftRange(14)} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 hover:border-sky-400">Next 14 days</button>
          <span className="text-slate-300">{weekDays[0].date.toLocaleDateString()} – {weekDays[13].date.toLocaleDateString()}</span>
        </div>
      )}
      {view === 'calendar' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {weekDays.map(({ key, date }) => {
            const dayPosts = posts.filter((p) => localDayKey(p.scheduledFor) === key);
            return (
              <div
                key={key}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => void handleDropOnDay(key)}
                className="min-h-[140px] rounded-xl border border-slate-800 bg-[#050a14] p-2 flex flex-col gap-1.5 hover:border-sky-500/50 transition"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-400 border-b border-slate-800/80 pb-1">
                  <span className="font-semibold text-slate-200">{DAYS[date.getDay()]}</span>
                  <span>{date.getDate()}</span>
                </div>
                {dayPosts.map((p) => (
                  <div
                    key={p.id}
                    draggable
                    onDragStart={() => setDragPostId(p.id)}
                    style={{ borderLeftColor: categoryColor(p.meta?.categoryId) }}
                    className="cursor-grab active:cursor-grabbing rounded-md bg-slate-900/90 border border-slate-700 border-l-4 p-1.5 text-[11px] space-y-0.5"
                  >
                    <div className="flex items-center justify-between text-[10px] text-sky-300 font-semibold uppercase">
                      <span>{p.platform || 'social'}</span>
                      <span className="text-slate-400">{new Date(p.scheduledFor).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <div className="text-slate-200 line-clamp-2">{p.content}</div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {/* List View */}
      {view === 'list' && (
        <div className="space-y-2">
          {posts.length === 0 && <div className="text-xs text-slate-400 py-6 text-center">No scheduled posts yet — create one in the Imperial Composer.</div>}
          {posts.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 max-w-2xl">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-semibold uppercase">{p.platform}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300">{p.status}</span>
                  {p.meta?.evergreen && <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">Evergreen</span>}
                  <span className="text-slate-400">{new Date(p.scheduledFor).toLocaleString()}</span>
                </div>
                <p className="text-xs text-slate-100">{p.content}</p>
              </div>
              <button
                type="button"
                onClick={() => handleDeletePost(p.id)}
                className="text-xs text-rose-400 hover:text-rose-300 px-2 py-1 rounded border border-rose-500/30"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Feed View */}
      {view === 'feed' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {posts.map((p) => (
            <article key={p.id} className="rounded-xl border border-slate-800 bg-[#0b162c] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-sky-300 uppercase">{p.platform}</span>
                <span className="text-slate-400">{new Date(p.scheduledFor).toLocaleDateString()}</span>
              </div>
              {p.mediaUrl && <img src={p.mediaUrl} alt="" className="w-full h-40 object-cover rounded-lg border border-slate-700" />}
              <p className="text-xs text-slate-100 whitespace-pre-wrap line-clamp-4">{p.content}</p>
            </article>
          ))}
        </div>
      )}

      {/* Instagram Grid Preview */}
      {view === 'grid' && (
        <div className="max-w-md mx-auto rounded-2xl border border-slate-700 bg-slate-950 p-4 space-y-3">
          <div className="text-center text-xs font-bold text-white">Instagram 3×3 Visual Grid Preview</div>
          <div className="grid grid-cols-3 gap-1">
            {Array.from({ length: 9 }).map((_, idx) => {
              const p = posts[idx];
              return (
                <div key={idx} className="aspect-square rounded bg-slate-900 border border-slate-800 overflow-hidden relative flex items-center justify-center p-1.5 text-center">
                  {p?.mediaUrl ? (
                    <img src={p.mediaUrl} alt="" className="w-full h-full object-cover" />
                  ) : p ? (
                    <span className="text-[10px] text-slate-300 line-clamp-4">{p.content}</span>
                  ) : (
                    <span className="text-[10px] text-slate-600">Slot {idx + 1}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Content Categories & Evergreen Queues */}
      {view === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onSubmit={handleCreateCategory} className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-950/90 p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">New Content Category & Queue Slot</h3>
            <input
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="e.g. Educational Tips, Case Studies, Launches"
              className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Color</label>
                <input type="color" value={catColor} onChange={(e) => setCatColor(e.target.value)} className="w-full h-8 rounded bg-slate-900 border border-slate-700" />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Queue Day</label>
                <select value={catDay} onChange={(e) => setCatDay(Number(e.target.value))} className="w-full h-8 rounded bg-slate-900 border border-slate-700 text-xs text-white px-2">
                  {DAYS.map((d, i) => (
                    <option key={d} value={i}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Queue Time</label>
                <input type="time" value={catTime} onChange={(e) => setCatTime(e.target.value)} className="w-full h-8 rounded bg-slate-900 border border-slate-700 text-xs text-white px-2" />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={catEvergreen} onChange={(e) => setCatEvergreen(e.target.checked)} />
              Enable Evergreen Auto-Recycling
            </label>
            <button type="submit" className="w-full py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs">
              Create Category
            </button>
          </form>

          <div className="lg:col-span-7 space-y-2">
            {categories.length === 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                No categories created yet. Add buckets like Educational, Proof, and Offers to organize your content mix.
              </div>
            )}
            {categories.map((c) => (
              <div key={c.id} className="rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: c.color }} />
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      {c.name}
                      {c.isEvergreen && <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">Evergreen Loop</span>}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Slots: {(c.queueSlots || []).map((s) => `${DAYS[s.dayOfWeek]} ${s.time}`).join(', ') || 'Flexible'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteCategory(c.id)}
                  className="text-xs text-rose-400 hover:text-rose-300"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {(view === 'list' || view === 'feed') && listTotal !== null && listTotal > LIST_PAGE_SIZE && (
        <div className="flex items-center justify-center gap-2 text-xs" data-testid="planner-pager">
          <button type="button" disabled={listPage <= 1} onClick={() => setListPage((p) => Math.max(1, p - 1))} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 disabled:opacity-40">Previous</button>
          <span className="text-slate-300">Page {listPage} of {Math.max(1, Math.ceil(listTotal / LIST_PAGE_SIZE))} · newest first</span>
          <button type="button" disabled={listPage >= Math.ceil(listTotal / LIST_PAGE_SIZE)} onClick={() => setListPage((p) => p + 1)} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 disabled:opacity-40">Next</button>
        </div>
      )}
    </section>
  );
}
