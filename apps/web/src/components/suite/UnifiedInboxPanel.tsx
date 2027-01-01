'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { SUITE_NETWORKS, suiteFetch } from '@/lib/suiteApi';
import { dispatchCreditsChanged } from '@/lib/studioHandoff';
import { studioRequest } from '@/components/studio/videoPipelineTypes';
import { CommandoWarmLeadsPanel } from '@/components/CommandoWarmLeadsPanel';

interface InboxMessage {
  id: string;
  direction: 'inbound' | 'outbound' | 'internal_note';
  senderName: string;
  body: string;
  createdAt: string;
}

interface InboxThread {
  id: string;
  platform: string;
  threadType: string;
  contactName: string;
  contactHandle: string | null;
  status: string;
  assigneeEmail: string | null;
  tags: string[];
  sentiment: string;
  rating?: number | null;
  reviewSource?: string | null;
  lastMessageAt: string;
  messages: InboxMessage[];
}

interface SavedReply {
  id: string;
  title: string;
  shortcut: string | null;
  category: string;
  body: string;
}

export default function UnifiedInboxPanel() {
  const [threads, setThreads] = useState<InboxThread[]>([]);
  const [savedReplies, setSavedReplies] = useState<SavedReply[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'dm' | 'comment' | 'mention' | 'review'>('all');
  const [ratingFilter, setRatingFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [newRating, setNewRating] = useState<number>(5);
  const [newReviewSource, setNewReviewSource] = useState('google_business');
  const [inboxNotice, setInboxNotice] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyMode, setReplyMode] = useState<'outbound' | 'internal_note'>('outbound');
  const [assigneeInput, setAssigneeInput] = useState('');
  const [newTag, setNewTag] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  // Quick log / test inbound thread & saved reply modals
  const [showNewThread, setShowNewThread] = useState(false);
  const [newPlatform, setNewPlatform] = useState('instagram');
  const [newType, setNewType] = useState('comment');
  const [newContact, setNewContact] = useState('');
  const [newBody, setNewBody] = useState('');

  const [showSavedForm, setShowSavedForm] = useState(false);
  const [srTitle, setSrTitle] = useState('');
  const [srBody, setSrBody] = useState('');

  const load = useCallback(async () => {
    try {
      const [tRes, sRes] = await Promise.all([
        suiteFetch<{ threads: InboxThread[] }>('/inbox/threads?status=' + encodeURIComponent(statusFilter) + (typeFilter !== 'all' ? '&threadType=' + encodeURIComponent(typeFilter) : '') + (ratingFilter !== 'all' ? '&rating=' + encodeURIComponent(ratingFilter) : '')),
        suiteFetch<{ replies: SavedReply[] }>('/inbox/saved-replies'),
      ]);
      const list = tRes.threads || [];
      setThreads(list);
      setSavedReplies(sRes.replies || []);
      if (list.length && !list.some((x) => x.id === selectedId)) {
        setSelectedId(list[0].id);
      }
    } catch {
      /* ignore */
    }
  }, [statusFilter, typeFilter, ratingFilter, selectedId]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeThread = threads.find((t) => t.id === selectedId) || null;

  useEffect(() => {
    setAssigneeInput(activeThread?.assigneeEmail || '');
  }, [activeThread?.id, activeThread?.assigneeEmail]);

  const sendMessage = async () => {
    if (!activeThread || !replyText.trim()) return;
    await suiteFetch(`/inbox/threads/${activeThread.id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body: replyText.trim(), direction: replyMode }),
    });
    setReplyText('');
    await load();
  };

  const updateThread = async (patch: Record<string, any>) => {
    if (!activeThread) return;
    await suiteFetch(`/inbox/threads/${activeThread.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    await load();
  };

  const draftAiReply = async () => {
    if (!activeThread) return;
    setAiBusy(true);
    setInboxNotice(null);
    try {
      const res = await studioRequest<{ reply: string; credits?: { balanceAfter?: number | null } }>('/inbox/ai-reply', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'inbox_reply_' + activeThread.id + '_' + Date.now() },
        body: JSON.stringify({
          threadId: activeThread.id,
          threadType: activeThread.threadType,
          rating: activeThread.rating,
        }),
      });
      setReplyMode('outbound');
      setReplyText(res.reply);
      dispatchCreditsChanged({ balance: res.credits?.balanceAfter ?? null, feature: 'ai_inbox_reply' });
      setInboxNotice('AI reply drafted (1 cr). Review and edit before sending.');
    } catch {
      const res = await suiteFetch<{ output: string }>('/inbox/threads/' + activeThread.id + '/ai-reply', { method: 'POST' });
      setReplyMode('outbound');
      setReplyText(res.output);
    } finally {
      setAiBusy(false);
    }
  };

  const createInboundThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBody.trim()) return;
    await suiteFetch('/inbox/threads', {
      method: 'POST',
      body: JSON.stringify({
        platform: newPlatform,
        threadType: newType,
        contactName: newContact.trim() || 'Audience Member',
        contactHandle: `@${(newContact.trim() || 'user').toLowerCase().replace(/\s+/g, '')}`,
        body: newBody.trim(),
        ...(newType === 'review' ? { rating: newRating, reviewSource: newReviewSource } : {}),
      }),
    });
    setNewContact('');
    setNewBody('');
    setShowNewThread(false);
    await load();
  };

  const createSavedReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srTitle.trim() || !srBody.trim()) return;
    await suiteFetch('/inbox/saved-replies', {
      method: 'POST',
      body: JSON.stringify({ title: srTitle.trim(), body: srBody.trim() }),
    });
    setSrTitle('');
    setSrBody('');
    setShowSavedForm(false);
    await load();
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <CommandoWarmLeadsPanel />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Imperial Community Desk</span>
          <h2 className="text-lg font-bold text-white">Unified Social Inbox &amp; Reviews (DMs, Comments, Mentions &amp; 1–5★ Reviews)</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {['all', 'open', 'snoozed', 'resolved'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded-lg text-xs capitalize font-semibold ${
                statusFilter === st ? 'bg-sky-500 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-700'
              }`}
            >
              {st}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowNewThread((v) => !v)}
            className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold"
          >
            + Log Conversation
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(['all', 'dm', 'comment', 'mention', 'review'] as const).map((tp) => (
          <button
            key={tp}
            type="button"
            onClick={() => setTypeFilter(tp)}
            className={'px-2.5 py-1 rounded-lg font-semibold capitalize ' + (typeFilter === tp ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-700')}
          >
            {tp === 'all' ? 'All Types' : tp === 'review' ? '★ Reviews' : tp + 's'}
          </button>
        ))}
        {typeFilter === 'review' && (
          <select value={ratingFilter} onChange={(e) => setRatingFilter(e.target.value)} aria-label="Filter by star rating" className="rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-amber-200">
            <option value="all">All Ratings</option>
            <option value="5">5 Stars</option>
            <option value="4">4 Stars</option>
            <option value="3">3 Stars</option>
            <option value="2">2 Stars</option>
            <option value="1">1 Star</option>
          </select>
        )}
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search contacts or messages…"
          aria-label="Search inbox threads"
          className="ml-auto min-w-[180px] rounded-lg bg-slate-950 border border-slate-700 px-3 py-1 text-xs text-white"
        />
      </div>
      {inboxNotice && <div role="status" className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-200">{inboxNotice}</div>}

      {showNewThread && (
        <form onSubmit={createInboundThread} className="rounded-xl border border-amber-400/30 bg-slate-950 p-3 grid grid-cols-1 md:grid-cols-4 gap-2">
          <select value={newPlatform} onChange={(e) => setNewPlatform(e.target.value)} className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white">
            {SUITE_NETWORKS.map((n) => (
              <option key={n.id} value={n.id}>{n.label}</option>
            ))}
          </select>
          <select value={newType} onChange={(e) => setNewType(e.target.value)} className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white">
            <option value="comment">Comment</option>
            <option value="dm">Direct Message</option>
            <option value="mention">Mention</option>
              <option value="review">Review (1–5★)</option>
          </select>
          <input value={newContact} onChange={(e) => setNewContact(e.target.value)} placeholder="Contact name" className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white" />
          <div className="flex gap-2">
            <input value={newBody} onChange={(e) => setNewBody(e.target.value)} placeholder="Message text…" className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white" />
            <button type="submit" className="px-3 py-1.5 rounded bg-sky-500 text-slate-950 text-xs font-bold">Add</button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[420px]">
        {/* Thread list */}
        <div className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#050a14] p-2 space-y-1.5 overflow-y-auto max-h-[520px]">
          {threads.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-400">
              Inbox clear! Log a conversation or connect social webhooks to stream comments & DMs here.
            </div>
          )}
          {threads.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelectedId(t.id)}
              className={`w-full text-left rounded-lg p-3 border transition ${
                selectedId === t.id
                  ? 'bg-sky-500/15 border-sky-400'
                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-white">{t.contactName}</span>
                <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-sky-300">{t.platform} · {t.threadType}</span>
              </div>
              <p className="text-xs text-slate-300 truncate mt-1">
                {t.messages[t.messages.length - 1]?.body || 'No messages'}
              </p>
              <div className="flex items-center justify-between mt-1.5 text-[10px] text-slate-400">
                <span className="capitalize">{t.status}</span>
                <span>{t.assigneeEmail || 'Unassigned'}</span>
              </div>
            </button>
          ))}
        </div>

        {/* Active Conversation */}
        <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-[#050a14] p-4 flex flex-col gap-3">
          {!activeThread ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500">Select a conversation to view and reply.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div>
                  <div className="text-sm font-bold text-white">
                    {activeThread.contactName} <span className="text-xs text-slate-400 font-normal">{activeThread.contactHandle}</span>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {(activeThread.tags || []).map((tg) => (
                      <span key={tg} className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 text-[10px]">#{tg}</span>
                    ))}
                    <input
                      value={newTag}
                      onChange={(e) => setNewTag(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newTag.trim()) {
                          e.preventDefault();
                          void updateThread({ tags: [...(activeThread.tags || []), newTag.trim()] });
                          setNewTag('');
                        }
                      }}
                      placeholder="+ tag"
                      className="w-20 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[10px] text-white"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <input
                    value={assigneeInput}
                    onChange={(e) => setAssigneeInput(e.target.value)}
                    onBlur={() => void updateThread({ assigneeEmail: assigneeInput.trim() || null })}
                    placeholder="Assign email…"
                    className="w-40 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-white"
                  />
                  {(['open', 'snoozed', 'resolved'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void updateThread({ status: st })}
                      className={`px-2 py-1 rounded text-[11px] capitalize ${
                        activeThread.status === st ? 'bg-emerald-500 text-slate-950 font-bold' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Message timeline */}
              <div className="flex-1 space-y-2 overflow-y-auto max-h-64 pr-1">
                {activeThread.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl px-3.5 py-2 text-xs max-w-[85%] ${
                      m.direction === 'internal_note'
                        ? 'bg-amber-500/15 border border-amber-400/40 text-amber-100 mx-auto'
                        : m.direction === 'outbound'
                        ? 'bg-sky-500/20 border border-sky-400/30 text-white ml-auto'
                        : 'bg-slate-900 border border-slate-800 text-slate-100'
                    }`}
                  >
                    <div className="text-[10px] text-slate-400 mb-0.5">
                      {m.direction === 'internal_note' ? 'Internal Team Note · ' : ''}
                      {m.senderName} · {new Date(m.createdAt).toLocaleTimeString()}
                    </div>
                    <div className="whitespace-pre-wrap">{m.body}</div>
                  </div>
                ))}
              </div>

              {/* Saved Replies Bar */}
              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800 pt-2">
                <span className="text-[11px] text-slate-400">Saved Replies:</span>
                {savedReplies.map((sr) => (
                  <button
                    key={sr.id}
                    type="button"
                    onClick={() => setReplyText(sr.body)}
                    className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-sky-200"
                  >
                    {sr.title}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowSavedForm((v) => !v)}
                  className="text-[11px] text-amber-300 hover:underline ml-auto"
                >
                  + Save Template
                </button>
              </div>

              {showSavedForm && (
                <form onSubmit={createSavedReply} className="flex gap-2">
                  <input value={srTitle} onChange={(e) => setSrTitle(e.target.value)} placeholder="Title" className="w-36 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-white" />
                  <input value={srBody} onChange={(e) => setSrBody(e.target.value)} placeholder="Template response text…" className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-white" />
                  <button type="submit" className="px-3 py-1 rounded bg-amber-400 text-slate-950 text-xs font-bold">Save</button>
                </form>
              )}

              {/* Reply composer */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setReplyMode('outbound')}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold ${replyMode === 'outbound' ? 'bg-sky-500 text-slate-950' : 'bg-slate-900 text-slate-300'}`}
                    >
                      Public Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyMode('internal_note')}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold ${replyMode === 'internal_note' ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-300'}`}
                    >
                      Internal Note
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={draftAiReply}
                    className="px-3 py-1 rounded-lg bg-sky-500/20 border border-sky-400 text-sky-200 text-[11px] font-semibold"
                  >
                    {aiBusy ? 'Drafting…' : 'AI Smart Reply'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[11px] text-slate-400">Stars</span>
                  {[1, 2, 3, 4, 5].map((star) => {
                    const tags = Array.isArray(activeThread.tags) ? activeThread.tags : [];
                    const current = Number(String(tags.find((tag) => /^stars:\d$/.test(tag)) || '').replace('stars:', '')) || 0;
                    return (
                      <button
                        key={star}
                        type="button"
                        aria-label={`${star} star${star === 1 ? '' : 's'}`}
                        onClick={() => void updateThread({ rating: star })}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${current >= star ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-400 border border-slate-700'}`}
                      >
                        {star}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={replyMode === 'internal_note' ? 'Add a private note for your team…' : 'Write your reply…'}
                    className="flex-1 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={sendMessage}
                    className="px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs"
                  >
                    Send
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">Saving this reply stays in this inbox. It does not post to the network.</p>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
