'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getApiBase, getProjectId, getToken } from '@/lib/api';

export interface BrandGroupChannel {
  accountId: string;
  platform: string;
  platformSlug: string;
  name: string;
  handle: string;
  accountType?: string;
  status?: string;
  parentEmail?: string | null;
  matchReason?: string;
  matchConfidence?: number;
}

export interface BrandGroup {
  id: string;
  name: string;
  slug: string;
  description?: string;
  accountIds: string[];
  platforms: string[];
  channels: BrandGroupChannel[];
  autoMatched: boolean;
  manuallyEdited?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SelectableAccount {
  id: string;
  platform: string;
  handle: string;
  accountType?: string;
  status?: string;
}

interface BrandGroupSelectorProps {
  connectedAccounts: SelectableAccount[];
  selectedAccountIds: string[];
  onApplySelection: (accountIds: string[], platformSlugs: string[], brandGroup: BrandGroup | null) => void;
  onAccountsUpdated?: () => void;
}

const PLATFORM_BADGE: Record<string, { icon: string; label: string }> = {
  youtube: { icon: '▶', label: 'YouTube' },
  facebook: { icon: 'f', label: 'Facebook' },
  instagram: { icon: '◎', label: 'Instagram' },
  linkedin: { icon: 'in', label: 'LinkedIn' },
  x: { icon: '𝕏', label: 'X' },
  tiktok: { icon: '♪', label: 'TikTok' },
  tumblr: { icon: 't', label: 'Tumblr' },
  pinterest: { icon: 'P', label: 'Pinterest' },
  reddit: { icon: 'r/', label: 'Reddit' },
  threads: { icon: '@', label: 'Threads' },
  bluesky: { icon: '☁', label: 'Bluesky' },
  google_business: { icon: 'G', label: 'Google Business' },
};

function toPlatformSlug(platform: string): string {
  const low = String(platform || '').trim().toLowerCase();
  if (low === 'twitter' || low === 'twitter / x' || low === 'twitter/x' || low === 'x') return 'x';
  if (low === 'google business' || low === 'google_business') return 'google_business';
  return low.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'other';
}

async function brandApiFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const projectId = getProjectId();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (projectId) headers['x-project-id'] = projectId;

  const res = await fetch(`${getApiBase()}/api/brand-groups${path}`, {
    ...init,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export default function BrandGroupSelector({
  connectedAccounts,
  selectedAccountIds,
  onApplySelection,
  onAccountsUpdated,
}: BrandGroupSelectorProps) {
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const [groups, setGroups] = useState<BrandGroup[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [discovering, setDiscovering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Create / Edit inline form state
  const [editorMode, setEditorMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftAccountIds, setDraftAccountIds] = useState<string[]>([]);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await brandApiFetch<{ brandGroups?: BrandGroup[] }>('');
      if (mountedRef.current) setGroups(Array.isArray(res.brandGroups) ? res.brandGroups : []);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Could not load brand groups.' });
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  // Close inline editor on Escape key
  useEffect(() => {
    if (editorMode === 'closed') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeEditor();
        setEditingGroupId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editorMode]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || null,
    [groups, activeGroupId]
  );

  function selectBrandGroup(group: BrandGroup) {
    setActiveGroupId(group.id);
    const ids = group.channels.map((c) => c.accountId);
    const slugs = Array.from(new Set(group.channels.map((c) => c.platformSlug || toPlatformSlug(c.platform))));
    onApplySelection(ids, slugs, group);
    setFeedback({
      type: 'ok',
      text: `Selected "${group.name}" (${ids.length} channel${ids.length === 1 ? '' : 's'}).`,
    });
  }

  function toggleChannelInActiveGroup(ch: BrandGroupChannel) {
    if (!activeGroup) return;
    const exists = selectedAccountIds.includes(ch.accountId);
    const nextIds = exists
      ? selectedAccountIds.filter((id) => id !== ch.accountId)
      : [...selectedAccountIds, ch.accountId];
    const nextSlugs = Array.from(
      new Set(
        activeGroup.channels
          .filter((c) => nextIds.includes(c.accountId))
          .map((c) => c.platformSlug || toPlatformSlug(c.platform))
      )
    );
    onApplySelection(nextIds, nextSlugs, activeGroup);
  }

  async function handleDiscover() {
    setDiscovering(true);
    setFeedback(null);
    try {
      const res = await brandApiFetch<{
        brandGroups?: BrandGroup[];
        addedCount?: number;
        discoveredCount?: number;
        warnings?: string[];
      }>('/discover', {
        method: 'POST',
        body: JSON.stringify({ liveFetch: true }),
      });
      const nextGroups = Array.isArray(res.brandGroups) ? res.brandGroups : [];
      setGroups(nextGroups);
      if (onAccountsUpdated) onAccountsUpdated();
      const added = Number(res.addedCount || 0);
      const warnCount = Array.isArray(res.warnings) ? res.warnings.length : 0;
      setFeedback({
        type: warnCount > 0 ? 'warn' : 'ok',
        text: `Matched ${nextGroups.length} brand group${nextGroups.length === 1 ? '' : 's'}${added > 0 ? ` (+${added} newly discovered)` : ''}${warnCount > 0 ? ` · ${warnCount} warning${warnCount === 1 ? '' : 's'}` : ''}.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Brand discovery failed.' });
    } finally {
      setDiscovering(false);
    }
  }

  function openCreateForm() {
    setEditorMode('create');
    setEditingGroupId(null);
    setDraftName('');
    setDraftAccountIds([]);
  }

  function closeEditor() {
    setEditorMode('closed');
    setEditingGroupId(null);
    setDraftName('');
    setDraftAccountIds([]);
  }

  useEffect(() => {
    if (editorMode === 'closed') return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') closeEditor();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editorMode]);

  function openEditForm(group: BrandGroup) {
    setEditorMode('edit');
    setEditingGroupId(group.id);
    setDraftName(group.name);
    setDraftAccountIds([...group.accountIds]);
  }

  async function handleSaveEditor(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed) {
      setFeedback({ type: 'err', text: 'Enter a brand group name.' });
      return;
    }
    setSaving(true);
    try {
      if (editorMode === 'create') {
        const res = await brandApiFetch<{ brandGroup: BrandGroup; brandGroups: BrandGroup[] }>('', {
          method: 'POST',
          body: JSON.stringify({ name: trimmed, accountIds: draftAccountIds }),
        });
        setGroups(res.brandGroups || []);
        if (res.brandGroup) selectBrandGroup(res.brandGroup);
      } else if (editorMode === 'edit' && editingGroupId) {
        const res = await brandApiFetch<{ brandGroup: BrandGroup; brandGroups: BrandGroup[] }>(
          `/${encodeURIComponent(editingGroupId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ name: trimmed, accountIds: draftAccountIds }),
          }
        );
        setGroups(res.brandGroups || []);
        if (res.brandGroup) selectBrandGroup(res.brandGroup);
      }
      closeEditor();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Could not save brand group.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteGroup(group: BrandGroup) {
    setSaving(true);
    try {
      const res = await brandApiFetch<{ brandGroups: BrandGroup[] }>(`/${encodeURIComponent(group.id)}`, {
        method: 'DELETE',
      });
      setGroups(res.brandGroups || []);
      if (activeGroupId === group.id) {
        setActiveGroupId(null);
        onApplySelection([], [], null);
      }
      setFeedback({ type: 'ok', text: `Deleted brand group "${group.name}".` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Could not delete brand group.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-label="Brand Group Selector"
      className="rounded-2xl border border-slate-800 bg-[#071124]/95 p-3.5 text-slate-100 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-sky-400">
            Brand Groups · Cross-Channel Posting
          </div>
          <div className="text-[11px] text-slate-400">
            Deep Discovery keeps manually edited groups and ignores generic names like News, Official, or Media.
          </div>
          <p className="text-[11px] text-slate-400">
            Pick a brand to target all of its matched social channels at once, or toggle individual channels below.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDiscover}
            disabled={discovering}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/40 hover:bg-sky-500/25 disabled:opacity-50"
          >
            {discovering ? 'Discovering…' : 'Discover & Match Brands'}
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700"
          >
            + New Brand Group
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg px-3 py-1.5 text-xs border ${
            feedback.type === 'err'
              ? 'bg-rose-950/50 border-rose-700/60 text-rose-200'
              : feedback.type === 'warn'
                ? 'bg-amber-950/50 border-amber-700/60 text-amber-200'
                : 'bg-emerald-950/40 border-emerald-700/50 text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <div className="text-xs text-slate-400 py-2">Loading brand groups…</div>
      ) : groups.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 p-3 text-xs text-slate-400">
          No brand groups yet. Connect social accounts or click <strong className="text-slate-200">Discover &amp; Match Brands</strong> to automatically cluster matching channels across platforms.
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {groups.map((group) => {
            const isActive = group.id === activeGroupId;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => selectBrandGroup(group)}
                className={`group flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition ${
                  isActive
                    ? 'border-sky-400 bg-sky-500/20 text-white shadow-sm'
                    : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-slate-600'
                }`}
              >
                <div className="flex flex-col">
                  <span className="text-xs font-bold leading-tight">{group.name}</span>
                  <span className="text-[10px] text-slate-400">
                    {group.channels.length} channel{group.channels.length === 1 ? '' : 's'} ·{' '}
                    {group.autoMatched && !group.manuallyEdited ? 'Auto-matched' : 'Custom'}
                  </span>
                </div>
                <div className="flex items-center gap-1 ml-1">
                  {group.platforms.slice(0, 4).map((plat) => {
                    const slug = toPlatformSlug(plat);
                    const badge = PLATFORM_BADGE[slug] || { icon: '●', label: plat };
                    return (
                      <span
                        key={plat}
                        title={badge.label}
                        className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-slate-800 px-1 text-[10px] font-bold text-slate-200 border border-slate-700"
                      >
                        {badge.icon}
                      </span>
                    );
                  })}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {activeGroup && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-200">
              {activeGroup.name} — Channels ({activeGroup.channels.filter((c) => selectedAccountIds.includes(c.accountId)).length}/{activeGroup.channels.length} selected)
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => selectBrandGroup(activeGroup)}
                className="text-sky-400 hover:underline"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => onApplySelection([], [], activeGroup)}
                className="text-slate-400 hover:underline"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => openEditForm(activeGroup)}
                className="text-amber-300 hover:underline"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => handleDeleteGroup(activeGroup)}
                disabled={saving}
                className="text-rose-400 hover:underline disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {activeGroup.channels.map((ch) => {
              const checked = selectedAccountIds.includes(ch.accountId);
              const slug = ch.platformSlug || toPlatformSlug(ch.platform);
              const badge = PLATFORM_BADGE[slug] || { icon: '●', label: ch.platform };
              return (
                <label
                  key={ch.accountId}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 cursor-pointer text-xs ${
                    checked
                      ? 'border-sky-500/60 bg-sky-500/10 text-white'
                      : 'border-slate-800 bg-slate-900/50 text-slate-400'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-800 text-[11px] font-bold text-slate-100">
                      {badge.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{ch.name}</div>
                      <div className="truncate text-[10px] text-slate-400">
                        {ch.platform} {ch.handle ? `· ${ch.handle}` : ''}
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleChannelInActiveGroup(ch)}
                    className="h-3.5 w-3.5 accent-sky-400"
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}

      {editorMode !== 'closed' && (
        <form
          onSubmit={handleSaveEditor}
          className="rounded-xl border border-sky-500/40 bg-slate-950/90 p-3 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-sky-300">
              {editorMode === 'create' ? 'Create Brand Group' : 'Edit Brand Group'}
            </div>
            <button
              type="button"
              onClick={closeEditor}
              className="text-xs text-slate-400 hover:text-white"
            >
              Cancel (Esc)
            </button>
          </div>
          <input
            type="text"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder="Brand name (e.g. Upper Room DFW)"
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
          />
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-slate-300">
              Include Connected Channels ({draftAccountIds.length} selected)
            </div>
            <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
              {connectedAccounts.length === 0 ? (
                <div className="text-[11px] text-slate-500">No connected accounts yet.</div>
              ) : (
                connectedAccounts.map((acc) => {
                  const checked = draftAccountIds.includes(acc.id);
                  return (
                    <label
                      key={acc.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-[11px] cursor-pointer"
                    >
                      <span className="truncate text-slate-200">
                        <strong className="uppercase text-sky-400 mr-1">{acc.platform}</strong>
                        {acc.handle}
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setDraftAccountIds((prev) =>
                            prev.includes(acc.id) ? prev.filter((id) => id !== acc.id) : [...prev, acc.id]
                          )
                        }
                        className="accent-sky-400"
                      />
                    </label>
                  );
                })
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={saving}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {saving ? 'Saving…' : editorMode === 'create' ? 'Save Brand Group' : 'Update Brand Group'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
