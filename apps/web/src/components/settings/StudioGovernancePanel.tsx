'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { SI_CREDITS_CHANGED } from '@/lib/studioHandoff';
import { AUTOMATION_PLATFORM_IDS } from '@/lib/platforms';
import { studioRequest } from '@/components/studio/videoPipelineTypes';

interface ChannelSet {
  id: string;
  name: string;
  platforms: string[];
}

interface ScheduleSlot {
  id: string;
  dayOfWeek: number;
  timeLocal: string;
  timezone: string;
}

interface BrandMemoryRule {
  id: string;
  category: string;
  ruleText: string;
  status: string;
}

interface RateCardRow {
  feature: string;
  label: string;
  credits: number;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ALL_PLATFORMS = [...new Set(['instagram', 'tiktok', 'youtube', 'linkedin', 'x', 'facebook', 'threads', 'bluesky', ...AUTOMATION_PLATFORM_IDS])];

export function StudioGovernancePanel({ section = 'all' }: { section?: 'all' | 'studio' | 'rate-card' }) {
  const [channelSets, setChannelSets] = useState<ChannelSet[]>([]);
  const [scheduleSlots, setScheduleSlots] = useState<ScheduleSlot[]>([]);
  const [rules, setRules] = useState<BrandMemoryRule[]>([]);
  const [rateCard, setRateCard] = useState<RateCardRow[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Forms
  const [csName, setCsName] = useState('');
  const [csPlatforms, setCsPlatforms] = useState<string[]>(['instagram', 'linkedin']);
  const [slotDay, setSlotDay] = useState<number>(1);
  const [slotTime, setSlotTime] = useState('09:00');
  const [ruleText, setRuleText] = useState('');
  const [ruleCat, setRuleCat] = useState('voice');

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await studioRequest<{
        channelSets: ChannelSet[];
        scheduleSlots: ScheduleSlot[];
        brandMemoryRules: BrandMemoryRule[];
        creditRateCard: RateCardRow[];
        credits?: { balance?: number | null };
      }>('/settings/governance');
      setChannelSets(res.channelSets || []);
      setScheduleSlots(res.scheduleSlots || []);
      setRules(res.brandMemoryRules || []);
      setRateCard(res.creditRateCard || []);
      if (typeof res.credits?.balance === 'number') setBalance(res.credits.balance);
    } catch (e: any) {
      setError(e?.message || 'Could not load workspace governance.');
    }
  }, []);

  useEffect(() => {
    void load();
    const onCredits = () => void load();
    window.addEventListener(SI_CREDITS_CHANGED, onCredits);
    return () => window.removeEventListener(SI_CREDITS_CHANGED, onCredits);
  }, [load]);

  const addChannelSet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csName.trim()) return;
    try {
      const res = await studioRequest<{ channelSet: ChannelSet }>('/settings/channel-sets', {
        method: 'POST',
        body: JSON.stringify({ name: csName.trim(), platforms: csPlatforms }),
      });
      if (res.channelSet) setChannelSets((prev) => [res.channelSet, ...prev]);
      setCsName('');
      setNotice('Saved channel set.');
    } catch (e: any) { setError(e?.message || 'Could not save channel set.'); }
  };

  const deleteChannelSet = async (id: string) => {
    try {
      await studioRequest('/settings/channel-sets/' + encodeURIComponent(id), { method: 'DELETE' });
      setChannelSets((prev) => prev.filter((c) => c.id !== id));
    } catch (e: any) { setError(e?.message || 'Could not delete channel set.'); }
  };

  const addSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await studioRequest<{ scheduleSlot: ScheduleSlot }>('/settings/schedule-slots', {
        method: 'POST',
        body: JSON.stringify({ dayOfWeek: slotDay, timeLocal: slotTime, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago' }),
      });
      if (res.scheduleSlot) setScheduleSlots((prev) => [...prev, res.scheduleSlot]);
      setNotice('Added weekly schedule slot.');
    } catch (e: any) { setError(e?.message || 'Could not add schedule slot.'); }
  };

  const deleteSlot = async (id: string) => {
    try {
      await studioRequest('/settings/schedule-slots/' + encodeURIComponent(id), { method: 'DELETE' });
      setScheduleSlots((prev) => prev.filter((s) => s.id !== id));
    } catch (e: any) { setError(e?.message || 'Could not delete slot.'); }
  };

  const addRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ruleText.trim().length < 4) return;
    try {
      const res = await studioRequest<{ rule: BrandMemoryRule }>('/settings/brand-memory', {
        method: 'POST',
        body: JSON.stringify({ category: ruleCat, ruleText: ruleText.trim(), status: 'accepted' }),
      });
      if (res.rule) setRules((prev) => [res.rule, ...prev]);
      setRuleText('');
      setNotice('Added brand learning memory rule.');
    } catch (e: any) { setError(e?.message || 'Could not add rule.'); }
  };

  const setRuleStatus = async (id: string, status: 'accepted' | 'rejected') => {
    try {
      const res = await studioRequest<{ rule: BrandMemoryRule }>('/settings/brand-memory/' + encodeURIComponent(id), {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (res.rule) setRules((prev) => prev.map((r) => (r.id === id ? res.rule : r)));
    } catch (e: any) { setError(e?.message || 'Could not update rule.'); }
  };

  const deleteRule = async (id: string) => {
    try {
      await studioRequest('/settings/brand-memory/' + encodeURIComponent(id), { method: 'DELETE' });
      setRules((prev) => prev.filter((r) => r.id !== id));
    } catch (e: any) { setError(e?.message || 'Could not delete rule.'); }
  };

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{notice}</div>}

      {(section === 'all' || section === 'studio') && (
        <>
          {/* Brand Learning Memory */}
          <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-3">
            <div>
              <span className="text-[11px] uppercase tracking-widest text-amber-400 font-bold">Brand Learning Memory</span>
              <h3 className="text-base font-extrabold text-white">Voice, Visual &amp; Compliance Rules ({rules.length})</h3>
              <p className="text-xs text-slate-400">Accepted rules are automatically injected into Quick Prompt, AI Campaign Wizard, Inbox AI Reply, and Imperial Commander.</p>
            </div>
            <form onSubmit={(e) => void addRule(e)} className="flex flex-wrap gap-2">
              <select value={ruleCat} onChange={(e) => setRuleCat(e.target.value)} className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white">
                <option value="voice">Voice</option>
                <option value="visual">Visual</option>
                <option value="compliance">Compliance</option>
                <option value="audience">Audience</option>
                <option value="cta">CTA</option>
              </select>
              <input value={ruleText} onChange={(e) => setRuleText(e.target.value)} placeholder="e.g. Always open with a concrete metric; avoid corporate clichés" className="flex-1 min-w-[220px] rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
              <button type="submit" className="rounded-xl bg-sky-500 text-slate-950 font-extrabold text-xs px-4 py-2">+ Add Rule</button>
            </form>
            <div className="space-y-2">
              {rules.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs">
                  <div>
                    <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-sky-300 mr-2">{r.category}</span>
                    <span className="text-slate-200">{r.ruleText}</span>
                    <span className={'ml-2 text-[10px] font-bold uppercase ' + (r.status === 'accepted' ? 'text-emerald-300' : r.status === 'rejected' ? 'text-rose-300' : 'text-amber-300')}>({r.status})</span>
                  </div>
                  <div className="flex gap-1.5">
                    {r.status !== 'accepted' && <button type="button" onClick={() => void setRuleStatus(r.id, 'accepted')} className="rounded bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-emerald-200">Accept</button>}
                    {r.status !== 'rejected' && <button type="button" onClick={() => void setRuleStatus(r.id, 'rejected')} className="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-amber-200">Reject</button>}
                    <button type="button" onClick={() => void deleteRule(r.id)} className="rounded border border-slate-700 px-2 py-0.5 text-slate-400 hover:text-rose-300">Delete</button>
                  </div>
                </div>
              ))}
              {!rules.length && <p className="text-xs text-slate-500">No brand memory rules yet.</p>}
            </div>
          </section>

          {/* Channel Sets & Weekly Schedule Slots */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-white">Saved Channel Sets ({channelSets.length})</h3>
              <form onSubmit={(e) => void addChannelSet(e)} className="space-y-2">
                <input value={csName} onChange={(e) => setCsName(e.target.value)} placeholder="Channel set name (e.g. Core Short-Form)" className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
                <div className="flex flex-wrap gap-1.5">
                  {ALL_PLATFORMS.map((p) => {
                    const active = csPlatforms.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setCsPlatforms(active ? csPlatforms.filter((x) => x !== p) : [...csPlatforms, p])}
                        className={'rounded-lg border px-2 py-1 text-[11px] capitalize ' + (active ? 'border-sky-400 bg-sky-500/20 text-sky-200' : 'border-slate-700 text-slate-400')}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
                <button type="submit" className="rounded-xl bg-sky-500 text-slate-950 font-extrabold text-xs px-3.5 py-1.5">+ Save Channel Set</button>
              </form>
              <div className="space-y-1.5">
                {channelSets.map((cs) => (
                  <div key={cs.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs">
                    <div>
                      <strong className="text-white">{cs.name}</strong>
                      <span className="ml-2 text-slate-400">{cs.platforms.join(', ')}</span>
                    </div>
                    <button type="button" onClick={() => void deleteChannelSet(cs.id)} className="text-slate-500 hover:text-rose-300">✕</button>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-white">Weekly Schedule Slots ({scheduleSlots.length})</h3>
              <form onSubmit={(e) => void addSlot(e)} className="flex flex-wrap gap-2">
                <select value={slotDay} onChange={(e) => setSlotDay(Number(e.target.value))} className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white">
                  {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
                <input type="time" value={slotTime} onChange={(e) => setSlotTime(e.target.value)} className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
                <button type="submit" className="rounded-xl bg-sky-500 text-slate-950 font-extrabold text-xs px-3.5 py-2">+ Add Slot</button>
              </form>
              <div className="flex flex-wrap gap-2">
                {scheduleSlots.map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/75 px-2.5 py-1 text-xs text-slate-200">
                    {DAYS[s.dayOfWeek] || 'Day'} {s.timeLocal}
                    <button type="button" onClick={() => void deleteSlot(s.id)} className="text-slate-500 hover:text-rose-300">✕</button>
                  </span>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      {(section === 'all' || section === 'rate-card') && (
        <section className="rounded-2xl border border-amber-400/30 bg-[#071124]/95 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] uppercase tracking-widest text-amber-400 font-bold">Transparent Credit Metering</span>
              <h3 className="text-base font-extrabold text-white">Per-Feature Credit Rate Card</h3>
            </div>
            <span className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-xs font-extrabold text-amber-200">
              Current Balance: {balance == null ? '— cr' : balance.toLocaleString() + ' cr'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {rateCard.map((row) => (
              <div key={row.feature} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs">
                <span className="text-slate-200">{row.label}</span>
                <span className={'font-extrabold ' + (row.credits === 0 ? 'text-emerald-300' : 'text-amber-300')}>
                  {row.credits === 0 ? 'Free (0 cr)' : row.credits + ' cr'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
