'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  commanderTargetHref,
  dispatchCreditsChanged,
  writeFlowHandoff,
  type CommanderToModuleHandoff,
} from '@/lib/studioHandoff';
import { studioRequest } from '@/components/studio/videoPipelineTypes';

interface CommanderSkill {
  id: string;
  label: string;
  description: string;
}

interface CommanderThread {
  id: string;
  title: string;
  activeSkill?: string | null;
  updatedAt: string;
}

interface CommanderMessage {
  id: string;
  role: string;
  content: string;
  creditsUsed?: number;
  createdAt: string;
}

interface ProposedAction {
  type: string;
  title: string;
  summary: string;
  estimatedCredits: number;
  confirmationToken: string;
  expiresAt: string;
  target: CommanderToModuleHandoff['target'];
  payload?: Record<string, unknown>;
}

interface BrandDocItem {
  id: string;
  title: string;
  sourceType: string;
}

interface TopicItem {
  id: string;
  title: string;
}

export function ImperialCommanderPanel() {
  const router = useRouter();
  const [threads, setThreads] = useState<CommanderThread[]>([]);
  const [skills, setSkills] = useState<CommanderSkill[]>([]);
  const [turnCost, setTurnCost] = useState<number>(2);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [activeSkill, setActiveSkill] = useState<string>('strategist');
  const [messages, setMessages] = useState<CommanderMessage[]>([]);
  const [input, setInput] = useState<string>('');
  const [docs, setDocs] = useState<BrandDocItem[]>([]);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const [proposedAction, setProposedAction] = useState<ProposedAction | null>(null);
  const [lastHandoff, setLastHandoff] = useState<CommanderToModuleHandoff | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [confirmBusy, setConfirmBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadThreads = useCallback(async () => {
    try {
      const [tRes, dRes, topRes] = await Promise.all([
        studioRequest<{ threads: CommanderThread[]; skills: CommanderSkill[]; turnCost?: number }>('/commander/threads'),
        studioRequest<{ documents: BrandDocItem[] }>('/library/brand-docs').catch(() => ({ documents: [] })),
        studioRequest<{ topics: TopicItem[] }>('/library/topics').catch(() => ({ topics: [] })),
      ]);
      const list = tRes.threads || [];
      setThreads(list);
      setSkills(tRes.skills || []);
      if (typeof tRes.turnCost === 'number') setTurnCost(tRes.turnCost);
      setDocs(dRes.documents || []);
      setTopics(topRes.topics || []);
      if (list.length && !activeThreadId) {
        setActiveThreadId(list[0].id);
        if (list[0].activeSkill) setActiveSkill(list[0].activeSkill);
      }
    } catch (e: any) {
      setError(e?.message || 'Could not load Imperial Commander.');
    }
  }, [activeThreadId]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (!proposedAction) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setProposedAction(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [proposedAction]);

  const loadMessages = useCallback(async (threadId: string) => {
    try {
      const res = await studioRequest<{ messages: CommanderMessage[] }>('/commander/threads/' + encodeURIComponent(threadId) + '/messages');
      setMessages(res.messages || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load messages.');
    }
  }, []);

  useEffect(() => {
    if (activeThreadId) {
      setProposedAction(null);
      void loadMessages(activeThreadId);
    } else {
      setMessages([]);
    }
  }, [activeThreadId, loadMessages]);

  const createThread = async () => {
    setError(null);
    try {
      const res = await studioRequest<{ thread: CommanderThread }>('/commander/threads', {
        method: 'POST',
        body: JSON.stringify({ title: 'New Commander Thread', activeSkill }),
      });
      if (res.thread) {
        setThreads((prev) => [res.thread, ...prev]);
        setActiveThreadId(res.thread.id);
        setMessages([]);
        setProposedAction(null);
      }
    } catch (e: any) {
      setError(e?.message || 'Could not start a new thread.');
    }
  };

  const deleteThread = async (id: string) => {
    try {
      await studioRequest('/commander/threads/' + encodeURIComponent(id), { method: 'DELETE' });
      const remaining = threads.filter((t) => t.id !== id);
      setThreads(remaining);
      if (activeThreadId === id) setActiveThreadId(remaining[0]?.id || null);
    } catch (e: any) {
      setError(e?.message || 'Could not delete thread.');
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    setProposedAction(null);
    try {
      let tid = activeThreadId;
      if (!tid) {
        const created = await studioRequest<{ thread: CommanderThread }>('/commander/threads', {
          method: 'POST',
          body: JSON.stringify({ title: text.slice(0, 60), activeSkill }),
        });
        tid = created.thread.id;
        setThreads((prev) => [created.thread, ...prev]);
        setActiveThreadId(tid);
      }
      const res = await studioRequest<{
        userMessage: CommanderMessage;
        assistantMessage: CommanderMessage;
        proposedAction?: ProposedAction | null;
        credits?: { balanceAfter?: number | null };
      }>('/commander/threads/' + encodeURIComponent(tid) + '/message', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'cmd_turn_' + tid + '_' + Date.now() },
        body: JSON.stringify({
          message: text,
          activeSkill,
          documentIds: selectedDocIds,
          topicIds: selectedTopicIds,
        }),
      });
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setInput('');
      if (res.proposedAction) setProposedAction(res.proposedAction);
      dispatchCreditsChanged({ balance: res.credits?.balanceAfter ?? null, feature: 'ai_commander_turn' });
      void loadThreads();
    } catch (err: any) {
      setError(err?.message || 'Could not send message to Imperial Commander.');
    } finally {
      setBusy(false);
    }
  };

  const confirmAction = async () => {
    if (!proposedAction) return;
    setConfirmBusy(true);
    setError(null);
    try {
      const res = await studioRequest<{
        executed: boolean;
        handoff?: CommanderToModuleHandoff | null;
        message?: CommanderMessage;
      }>('/commander/confirm-action', {
        method: 'POST',
        body: JSON.stringify({ confirmationToken: proposedAction.confirmationToken }),
      });
      if (res.message) setMessages((prev) => [...prev, res.message!]);
      if (res.handoff) setLastHandoff(res.handoff);
      setNotice('Action verified and executed: ' + proposedAction.title);
      setProposedAction(null);
    } catch (err: any) {
      setError(err?.message || 'Action confirmation failed.');
    } finally {
      setConfirmBusy(false);
    }
  };

  const openModuleHandoff = (handoff: CommanderToModuleHandoff) => {
    const camp = typeof window !== 'undefined' ? window.localStorage.getItem('siActiveCampaignId') : null;
    writeFlowHandoff('commanderToModule', { ...handoff, campaignId: camp });
    if (handoff.target === 'video-studio') {
      writeFlowHandoff('quickPromptToVideoStudio', {
        campaignId: camp,
        title: 'Imperial Commander Video Brief',
        script: handoff.draftText,
      });
    } else if (handoff.target === 'quick-prompt') {
      writeFlowHandoff('quickPromptSeed', { campaignId: camp, prompt: handoff.draftText });
    }
    router.push(commanderTargetHref(handoff.target));
  };

  const toggleId = (list: string[], id: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">AI Strategy Desk</span>
          <h2 className="text-lg font-bold text-white">Imperial Commander Chat</h2>
          <p className="text-xs text-slate-400">
            Multi-thread brand copilot grounded in your Topic Pillars &amp; Brand Docs. Every mutating action requires a server-verified confirmation card.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-200">
            {turnCost} cr / turn
          </span>
          <button type="button" onClick={() => void createThread()} className="rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs px-3 py-1.5">
            + New Thread
          </button>
        </div>
      </div>

      {/* Skill Modes */}
      <div className="flex flex-wrap gap-2">
        {skills.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setActiveSkill(s.id)}
            className={'rounded-lg border px-3 py-1.5 text-xs font-semibold transition ' + (activeSkill === s.id ? 'bg-sky-500 text-slate-950 border-sky-400' : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-sky-400')}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Context Pills (Brand Docs & Topics) */}
      {(docs.length > 0 || topics.length > 0) && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2 text-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Context Grounding (Optional)</div>
          <div className="flex flex-wrap gap-1.5">
            {topics.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleId(selectedTopicIds, t.id, setSelectedTopicIds)}
                className={'rounded-full border px-2.5 py-0.5 text-[11px] ' + (selectedTopicIds.includes(t.id) ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200' : 'border-slate-700 text-slate-400')}
              >
                Topic: {t.title}
              </button>
            ))}
            {docs.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => toggleId(selectedDocIds, d.id, setSelectedDocIds)}
                className={'rounded-full border px-2.5 py-0.5 text-[11px] ' + (selectedDocIds.includes(d.id) ? 'border-sky-400 bg-sky-500/20 text-sky-200' : 'border-slate-700 text-slate-400')}
              >
                Doc: {d.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{notice}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <aside className="lg:col-span-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2 max-h-[460px] overflow-y-auto">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Threads ({threads.length})</div>
          {threads.map((t) => (
            <div
              key={t.id}
              className={'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer ' + (activeThreadId === t.id ? 'border-sky-400 bg-sky-500/15 text-white' : 'border-slate-800 bg-[#071124] text-slate-300 hover:border-slate-700')}
              onClick={() => { setActiveThreadId(t.id); if (t.activeSkill) setActiveSkill(t.activeSkill); }}
            >
              <div className="truncate font-semibold">{t.title}</div>
              <button
                type="button"
                aria-label={'Delete thread ' + t.title}
                onClick={(e) => { e.stopPropagation(); void deleteThread(t.id); }}
                className="text-slate-500 hover:text-rose-300 text-[11px] px-1"
              >
                ✕
              </button>
            </div>
          ))}
          {!threads.length && <p className="text-xs text-slate-500">Start a thread to strategize with Imperial Commander.</p>}
        </aside>

        <div className="lg:col-span-8 flex flex-col rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-3">
          <div className="flex-1 space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
            {messages.map((m) => (
              <div
                key={m.id}
                className={'rounded-xl px-3.5 py-2.5 text-xs whitespace-pre-wrap ' + (m.role === 'user' ? 'bg-sky-500/15 border border-sky-500/30 text-sky-100 ml-8' : 'bg-[#071124] border border-slate-800 text-slate-200 mr-8')}
              >
                <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1 font-bold">
                  {m.role === 'user' ? 'You' : 'Imperial Commander'}
                </div>
                {m.content}
              </div>
            ))}
            {!messages.length && (
              <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                Ask Imperial Commander to draft a post, set a growth goal, or build a Video Studio brief.
              </div>
            )}
          </div>

          {proposedAction && (
            <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-amber-200">Action Confirmation Required: {proposedAction.title}</span>
                <span className="text-[10px] text-amber-300">Single-use verified token</span>
              </div>
              <p className="text-slate-200">{proposedAction.summary}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={() => void confirmAction()}
                  className="rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold px-3 py-1.5 disabled:opacity-50"
                >
                  {confirmBusy ? 'Executing…' : 'Approve & Execute'}
                </button>
                <button
                  type="button"
                  onClick={() => setProposedAction(null)}
                  className="rounded-lg border border-slate-700 text-slate-300 px-3 py-1.5"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {lastHandoff && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <span>Ready to continue in <strong>{lastHandoff.target}</strong>.</span>
              <button
                type="button"
                onClick={() => openModuleHandoff(lastHandoff)}
                className="rounded-lg bg-emerald-400 text-slate-950 font-extrabold px-3 py-1"
              >
                Open in module →
              </button>
            </div>
          )}

          <form onSubmit={(e) => void sendMessage(e)} className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g. Create a LinkedIn draft post about our Q1 launch, or set a goal of 30 posts…"
              className="flex-1 rounded-xl bg-[#071124] border border-slate-700 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs px-4 py-2 disabled:opacity-50"
            >
              {busy ? 'Thinking…' : 'Send (' + turnCost + ' cr)'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}

export default ImperialCommanderPanel;
