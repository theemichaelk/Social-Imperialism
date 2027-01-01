'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { flowFetch, copyText, formatInZone, userTimeZone } from '@/lib/studioFlowApi';
import { dispatchCreditsChanged } from '@/lib/studioHandoff';
import { SI_CAMPAIGN_CHANGED } from '@/lib/campaignContext';

type BoardTab = 'draft' | 'scheduled' | 'published' | 'trash';
type ViewMode = 'grid' | 'list' | 'calendar';

interface BoardPost {
  id: string;
  campaignId: string | null;
  platform: string | null;
  content: string;
  mediaUrl: string | null;
  scheduledFor: string;
  status: string;
  boardStatus: BoardTab;
  firstComment: string | null;
  deletedAt: string | null;
  platforms: string[];
  postType: string | null;
  share: { active: boolean; expiresAt?: string | null };
}

interface BoardResponse { counts: Record<BoardTab, number>; posts: BoardPost[]; trashRetentionDays: number; page?: number; pageSize?: number; total?: number; totalPages?: number; sort?: string }

const ghost = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400';
const TABS: Array<[BoardTab, string]> = [['draft', 'Draft'], ['scheduled', 'Scheduled'], ['published', 'Published'], ['trash', 'Trash']];

function activeCampaign(): string | null {
  try { return window.localStorage.getItem('siActiveCampaignId'); } catch { return null; }
}

function idemKey(prefix: string) {
  return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function download(filename: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function csvCell(v: unknown) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export default function ImperialPostsBoard({ refreshKey = 0 }: { refreshKey?: number }) {
  const [tab, setTab] = useState<BoardTab>('draft');
  const [view, setView] = useState<ViewMode>('grid');
  const [data, setData] = useState<BoardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [allCampaigns, setAllCampaigns] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<'newest' | 'oldest' | 'relevant'>('newest');
  const PAGE_SIZE = 60;
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<BoardPost | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editFirst, setEditFirst] = useState('');
  const [shareInfo, setShareInfo] = useState<{ postId: string; url: string; expiresAt: string } | null>(null);
  const tz = useMemo(() => userTimeZone(), []);

  const load = useCallback(async () => {
    setLoading(true);
    const camp = activeCampaign();
    const params = new URLSearchParams();
    params.set('status', view === 'calendar' ? 'all' : tab);
    // The default campaign is the project itself; it means "all campaigns".
    let projectId: string | null = null;
    try { projectId = window.localStorage.getItem('si_project_id'); } catch { projectId = null; }
    if (camp && !allCampaigns && camp !== projectId) params.set('campaign', camp);
    if (query.trim()) params.set('q', query.trim());
    // Server-side paging, sorting and (calendar view) visible date range.
    params.set('sort', query.trim() && sort === 'newest' ? 'relevant' : sort);
    if (view === 'calendar') {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      params.set('from', start.toISOString());
      params.set('to', new Date(start.getTime() + 14 * 86400000 - 1).toISOString());
      params.set('status', 'all');
      params.set('pageSize', '200');
      params.set('sort', 'oldest');
    } else {
      params.set('page', String(page));
      params.set('pageSize', String(PAGE_SIZE));
    }
    try {
      const res = await flowFetch<BoardResponse>('/api/suite/posts-board?' + params.toString());
      setData(res);
      setError(null);
      setSelected((s) => s.filter((id) => res.posts.some((p) => p.id === id)));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [tab, view, allCampaigns, query, page, sort]);

  useEffect(() => { void load(); }, [load, refreshKey]);
  useEffect(() => {
    const onSwitch = () => { void load(); };
    window.addEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
    const onPosts = () => { void load(); };
    window.addEventListener('si-posts-changed', onPosts);
    return () => {
      window.removeEventListener(SI_CAMPAIGN_CHANGED, onSwitch);
      window.removeEventListener('si-posts-changed', onPosts);
    };
  }, [load]);

  useEffect(() => {
    if (!editing && !shareInfo) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setEditing(null); setShareInfo(null); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, shareInfo]);

  const act = async (label: string, fn: () => Promise<string | void>) => {
    setBusy(label);
    setMsg(null);
    try {
      const m = await fn();
      if (m) setMsg(m);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const bulkSchedule = () => act('bulk', async () => {
    const res = await flowFetch<{ count: number; usedDefaultSlots: boolean }>('/api/suite/posts-board/bulk-schedule', { method: 'POST', body: JSON.stringify({ ids: selected }) });
    setSelected([]);
    return 'Scheduled ' + res.count + ' post(s) onto ' + (res.usedDefaultSlots ? 'default weekly slots (set your own in Settings → Studio Defaults)' : 'your weekly schedule slots') + '.';
  });

  const bulkDelete = () => act('bulk', async () => {
    const permanent = tab === 'trash';
    if (permanent && !window.confirm('Permanently delete ' + selected.length + ' post(s)? This cannot be undone.')) return;
    const res = await flowFetch<{ deleted: number }>('/api/suite/posts-board/bulk-delete', { method: 'POST', body: JSON.stringify({ ids: selected, permanent }) });
    setSelected([]);
    return (permanent ? 'Permanently deleted ' : 'Moved to Trash: ') + res.deleted + ' post(s).';
  });

  const bulkRestore = () => act('bulk', async () => {
    const res = await flowFetch<{ restored: number }>('/api/suite/posts-board/bulk-restore', { method: 'POST', body: JSON.stringify({ ids: selected }) });
    setSelected([]);
    return 'Restored ' + res.restored + ' post(s).';
  });

  const shuffle = () => act('shuffle', async () => {
    const ids = selected.length ? selected : (data?.posts || []).filter((p) => p.boardStatus === 'scheduled').map((p) => p.id);
    const { suiteFetch } = await import('@/lib/suiteApi');
    await suiteFetch('/planner/posts/shuffle', { method: 'POST', body: JSON.stringify({ ids }) });
    return 'Queue shuffled.';
  });

  const duplicate = (p: BoardPost) => act('dup' + p.id, async () => {
    const { suiteFetch } = await import('@/lib/suiteApi');
    await suiteFetch('/planner/posts/' + p.id + '/duplicate', { method: 'POST', body: '{}' });
    return 'Duplicated as a new draft.';
  });

  const makeSimilar = (p: BoardPost) => act('sim' + p.id, async () => {
    const { suiteFetch } = await import('@/lib/suiteApi');
    await suiteFetch('/planner/posts/' + p.id + '/make-similar', { method: 'POST', body: '{}' });
    return 'Created a similar draft.';
  });

  const trash = (p: BoardPost) => act('trash' + p.id, async () => {
    await flowFetch('/api/suite/posts-board/' + p.id + '/trash', { method: 'POST', body: '{}' });
    return 'Moved to Trash. Restore it within ' + (data?.trashRetentionDays || 30) + ' days.';
  });

  const restore = (p: BoardPost) => act('restore' + p.id, async () => {
    await flowFetch('/api/suite/posts-board/' + p.id + '/restore', { method: 'POST', body: '{}' });
    return 'Post restored.';
  });

  const aiFirstComment = (p: BoardPost) => act('fc' + p.id, async () => {
    const res = await flowFetch<{ firstComment: string; credits?: { balance: number | null } }>('/api/studio/ai/first-comment', {
      method: 'POST',
      headers: { 'Idempotency-Key': idemKey('fc') },
      body: JSON.stringify({ postId: p.id }),
    });
    dispatchCreditsChanged({ balance: res.credits?.balance ?? null, feature: 'ai_first_comment' });
    return 'First comment generated (1 cr).';
  });

  const share = (p: BoardPost) => act('share' + p.id, async () => {
    const res = await flowFetch<{ path: string; expiresAt: string }>('/api/suite/posts-board/' + p.id + '/share-link', { method: 'POST', body: JSON.stringify({}) });
    const url = window.location.origin + res.path;
    setShareInfo({ postId: p.id, url, expiresAt: res.expiresAt });
    await copyText(url);
    return 'Client feedback link created and copied. It expires ' + formatInZone(res.expiresAt, tz) + '.';
  });

  const revoke = (p: BoardPost) => act('revoke' + p.id, async () => {
    await flowFetch('/api/suite/posts-board/' + p.id + '/share-link', { method: 'DELETE' });
    setShareInfo(null);
    return 'Client feedback link revoked.';
  });

  const saveEdit = () => act('save', async () => {
    if (!editing) return;
    await flowFetch('/api/suite/posts-board/' + editing.id, { method: 'PATCH', body: JSON.stringify({ content: editContent, firstComment: editFirst }) });
    setEditing(null);
    return 'Post updated.';
  });

  const exportAs = (kind: 'csv' | 'json') => {
    const posts = (data?.posts || []).filter((p) => !selected.length || selected.includes(p.id));
    if (kind === 'json') return download('posts-board.json', JSON.stringify(posts, null, 2), 'application/json');
    const rows = [['scheduledFor', 'platforms', 'content', 'mediaUrl', 'status', 'firstComment']];
    posts.forEach((p) => rows.push([p.scheduledFor, (p.platforms.length ? p.platforms : [p.platform || '']).join('|'), p.content, p.mediaUrl || '', p.status, p.firstComment || '']));
    download('posts-board.csv', rows.map((r) => r.map(csvCell).join(',')).join('\n'), 'text/csv');
  };

  const days = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return Array.from({ length: 14 }, (_, i) => new Date(start.getTime() + i * 86400000));
  }, []);

  const posts = data?.posts || [];

  const card = (p: BoardPost) => (
    <article key={p.id} className={'rounded-xl border p-3 space-y-2 ' + (selected.includes(p.id) ? 'border-amber-300 bg-amber-400/5' : 'border-slate-800 bg-[#050a14]')}>
      <div className="flex items-start justify-between gap-2">
        <label className="flex items-center gap-2 text-[11px] text-slate-400">
          <input type="checkbox" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} aria-label="Select post" />
          <span className="uppercase">{p.platform || (p.platforms[0] ?? 'any')}</span>
          {p.postType && <span className="rounded bg-slate-800 px-1.5 py-0.5">{p.postType}</span>}
        </label>
        <span className="text-[10px] text-slate-500">{formatInZone(p.scheduledFor, tz)}</span>
      </div>
      {p.mediaUrl && !p.mediaUrl.startsWith('sto:') && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.mediaUrl} alt="" className="w-full max-h-40 object-cover rounded-lg border border-slate-800" />
      )}
      <p className={'text-xs text-slate-200 whitespace-pre-wrap m-0 ' + (view === 'grid' ? 'line-clamp-5' : '')}>{p.content}</p>
      {p.firstComment && <p className="text-[11px] text-sky-200 m-0">💬 {p.firstComment}</p>}
      {p.share.active && <span className="inline-block text-[10px] text-emerald-300">Feedback link active</span>}
      <div className="flex flex-wrap gap-1.5">
        {p.boardStatus === 'trash' ? (
          <button type="button" className={ghost} disabled={!!busy} onClick={() => void restore(p)}>Restore</button>
        ) : (
          <>
            <button type="button" className={ghost} onClick={() => { setEditing(p); setEditContent(p.content); setEditFirst(p.firstComment || ''); }}>Edit</button>
            <button type="button" className={ghost} disabled={!!busy} onClick={() => void duplicate(p)}>Duplicate</button>
            <button type="button" className={ghost} disabled={!!busy} onClick={() => void makeSimilar(p)}>Make Similar</button>
            <button type="button" className={ghost} disabled={!!busy} onClick={() => void aiFirstComment(p)}>{busy === 'fc' + p.id ? 'Writing…' : 'AI First Comment (1 cr)'}</button>
            {p.share.active
              ? <button type="button" className={ghost} disabled={!!busy} onClick={() => void revoke(p)}>Revoke Feedback Link</button>
              : <button type="button" className={ghost} disabled={!!busy} onClick={() => void share(p)}>Share for Feedback</button>}
            <button type="button" className={ghost + ' hover:border-rose-400'} disabled={!!busy} onClick={() => void trash(p)}>Delete</button>
          </>
        )}
      </div>
    </article>
  );

  return (
    <section aria-label="Posts Board" className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Posts Board</span>
          <h2 className="text-lg font-bold text-white m-0">Drafts, scheduled, published &amp; trash in one board</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/content-hub?tab=quick-prompt" className={ghost}>Quick Prompt</Link>
          <Link href="/content-hub?tab=wizard" className={ghost}>AI Campaign Wizard</Link>
          <Link href="/calendar" className={ghost}>Full calendar →</Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Post status" className="flex flex-wrap gap-1.5">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id && view !== 'calendar'} onClick={() => { setTab(id); setPage(1); if (view === 'calendar') setView('grid'); setSelected([]); }} className={'btn btn-sm ' + (tab === id && view !== 'calendar' ? 'primary' : '')}>
              {label} <span className="ml-1 opacity-70">{data?.counts?.[id] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="flex gap-1 ml-auto">
          {(['grid', 'list', 'calendar'] as const).map((v) => (
            <button key={v} type="button" className={ghost + (view === v ? ' border-sky-400 text-sky-200' : '')} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'calendar' ? '14-Day Calendar' : v[0].toUpperCase() + v.slice(1)}</button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="Search posts…" aria-label="Search posts" className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white" />
        {view !== 'calendar' && (
          <select value={sort} onChange={(e) => { setSort(e.target.value as 'newest' | 'oldest' | 'relevant'); setPage(1); }} aria-label="Sort posts" className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-white">
            <option value="newest">Newest first</option>
            <option value="relevant">Most relevant first</option>
            <option value="oldest">Oldest first</option>
          </select>
        )}
        <label className="flex items-center gap-1.5 text-[11px] text-slate-300"><input type="checkbox" checked={allCampaigns} onChange={(e) => setAllCampaigns(e.target.checked)} /> All campaigns</label>
        <button type="button" className={ghost} onClick={() => setSelected(selected.length === posts.length ? [] : posts.map((p) => p.id))}>{selected.length === posts.length && posts.length ? 'Clear selection' : 'Select all'}</button>
        {selected.length > 0 && (
          <>
            <span className="text-[11px] text-amber-200">{selected.length} selected</span>
            {tab === 'trash' ? (
              <button type="button" className={ghost} disabled={!!busy} onClick={() => void bulkRestore()}>Bulk Restore</button>
            ) : (
              <button type="button" className={ghost} disabled={!!busy} onClick={() => void bulkSchedule()}>Bulk Schedule</button>
            )}
            <button type="button" className={ghost} disabled={!!busy} onClick={() => void bulkDelete()}>{tab === 'trash' ? 'Delete Permanently' : 'Bulk Delete'}</button>
          </>
        )}
        {tab === 'scheduled' && view !== 'calendar' && <button type="button" className={ghost} disabled={!!busy} onClick={() => void shuffle()}>Shuffle Queue</button>}
            <a href="/content-library" className={ghost}>Viral Templates →</a>
        <button type="button" className={ghost} onClick={() => exportAs('csv')}>Export CSV</button>
        <button type="button" className={ghost} onClick={() => exportAs('json')}>Export JSON</button>
      </div>

      {loading && !data && <p className="text-xs text-slate-400">Loading posts…</p>}
      {error && <div role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">{error}</div>}
      {msg && <p role="status" aria-live="polite" className="text-xs text-emerald-200">{msg}</p>}
      {shareInfo && (
        <div className="rounded-lg bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-100 flex flex-wrap items-center gap-2">
          <span className="break-all">{shareInfo.url}</span>
          <button type="button" className={ghost} onClick={() => void copyText(shareInfo.url)}>Copy</button>
          <button type="button" className={ghost} onClick={() => setShareInfo(null)}>Dismiss</button>
        </div>
      )}

      {data && posts.length === 0 && view !== 'calendar' && (
        <div className="rounded-xl border border-dashed border-slate-700 p-4 text-xs text-slate-400">
          {tab === 'trash' ? 'Trash is empty.' : 'No ' + tab + ' posts yet. Create some with Quick Prompt or the AI Campaign Wizard.'}
        </div>
      )}

      {view === 'grid' && <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">{posts.map(card)}</div>}
      {view === 'list' && <div className="space-y-2">{posts.map(card)}</div>}
      {view === 'calendar' && (
        <div className="grid grid-cols-2 md:grid-cols-7 gap-2">
          {days.map((d) => {
            const dayPosts = posts.filter((p) => {
              const t = new Date(p.scheduledFor);
              return t.getFullYear() === d.getFullYear() && t.getMonth() === d.getMonth() && t.getDate() === d.getDate();
            });
            return (
              <div key={d.toISOString()} className="rounded-lg border border-slate-800 bg-[#050a14] p-2 min-h-[96px] space-y-1">
                <div className="text-[10px] font-bold text-slate-300">{d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</div>
                {dayPosts.map((p) => (
                  <button key={p.id} type="button" onClick={() => { if (p.boardStatus !== 'trash') { setEditing(p); setEditContent(p.content); setEditFirst(p.firstComment || ''); } }} className={'block w-full text-left truncate rounded px-1.5 py-0.5 text-[10px] ' + (p.boardStatus === 'published' ? 'bg-emerald-500/15 text-emerald-200' : p.boardStatus === 'draft' ? 'bg-amber-500/15 text-amber-200' : 'bg-sky-500/15 text-sky-200')}>
                    {p.content.split('\n')[0]}
                  </button>
                ))}
              </div>
            );
          })}
          <div className="col-span-2 md:col-span-7"><Link href="/calendar" className="text-xs text-sky-300">Open the full Calendar →</Link></div>
        </div>
      )}

      {view !== 'calendar' && data && (data.totalPages ?? 1) > 1 && (
        <nav aria-label="Posts board pages" className="flex items-center justify-center gap-2 text-xs" data-testid="posts-board-pager">
          <button type="button" className={ghost} disabled={page <= 1 || loading} onClick={() => setPage((n) => Math.max(1, n - 1))}>Previous</button>
          <span className="text-slate-300">Page {data.page ?? page} of {data.totalPages} · {data.total} post(s) · {data.sort === 'relevant' ? 'most relevant first' : data.sort === 'oldest' ? 'oldest first' : 'newest first'}</span>
          <button type="button" className={ghost} disabled={page >= (data.totalPages ?? 1) || loading} onClick={() => setPage((n) => n + 1)}>Next</button>
        </nav>
      )}
      {view !== 'calendar' && data && (data.totalPages ?? 1) <= 1 && typeof data.total === 'number' && data.total > 0 && (
        <div className="text-center text-[11px] text-slate-400">{data.total} post(s) · {data.sort === 'relevant' ? 'most relevant first' : data.sort === 'oldest' ? 'oldest first' : 'newest first'}</div>
      )}

      {editing && (
        <div role="dialog" aria-modal="true" aria-label="Edit post" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setEditing(null)}>
          <div className="w-full max-w-lg rounded-2xl border border-sky-500/30 bg-[#071124] p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-white m-0">Edit post</h3>
            <textarea rows={7} value={editContent} onChange={(e) => setEditContent(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-700 p-3 text-xs text-white" />
            <label className="block text-[11px] text-slate-400">First comment
              <textarea rows={2} value={editFirst} onChange={(e) => setEditFirst(e.target.value)} className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 p-2 text-xs text-white" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={ghost} onClick={() => setEditing(null)}>Cancel</button>
              <button type="button" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950" disabled={busy === 'save'} onClick={() => void saveEdit()}>Save</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function notifyPostsChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('si-posts-changed'));
}
