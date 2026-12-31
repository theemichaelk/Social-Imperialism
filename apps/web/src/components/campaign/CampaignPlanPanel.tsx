'use client';

import { useCallback, useEffect, useState } from 'react';
import { flowFetch } from '@/lib/studioFlowApi';

interface Kpi { metric: string; target: string; basis: string }
interface Cadence { timezone: string; perWeek: number | null; slots: string[] }
interface CalendarEntry { id: string; date: string; day: string; time: string; scheduleTime: string; pillar: string; format: string; title: string; caption: string }
interface Plan { campaignId: string; exists: boolean; objective: string; kpis: Kpi[]; cadence: Cadence; calendar: CalendarEntry[]; pillars: string[]; readiness: string | null; updatedAt: string | null }
interface CampaignOption { id: string; name: string; domain: string; status: string | null; hasPlan: boolean }

const input = 'w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white';
const btn = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400 disabled:opacity-40';

function storedCampaign(): string | null {
  try { return window.localStorage.getItem('siActiveCampaignId'); } catch { return null; }
}

export default function CampaignPlanPanel() {
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await flowFetch<{ campaigns: CampaignOption[] }>('/api/suite/campaign-plans');
        setCampaigns(res.campaigns || []);
        let projectId: string | null = null;
        try { projectId = window.localStorage.getItem('si_project_id'); } catch { projectId = null; }
        const stored = storedCampaign();
        const active = stored && stored !== projectId ? stored : null;
        const pick = (res.campaigns || []).find((c) => c.id === active) || (res.campaigns || []).find((c) => c.hasPlan) || (res.campaigns || [])[0];
        if (pick) setSelected(pick.id);
        else setLoading(false);
      } catch (e: any) {
        setError(e.message);
        setLoading(false);
      }
    })();
  }, []);

  const loadPlan = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await flowFetch<{ plan: Plan }>('/api/suite/campaign-plans/' + encodeURIComponent(id));
      setPlan(res.plan);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadPlan(selected); }, [selected, loadPlan]);
  useEffect(() => {
    const onSwitch = () => { const a = storedCampaign(); if (a) setSelected(a); };
    window.addEventListener('si-campaign-changed', onSwitch);
    return () => window.removeEventListener('si-campaign-changed', onSwitch);
  }, []);

  const save = async () => {
    if (!plan) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await flowFetch<{ plan: Plan }>('/api/suite/campaign-plans/' + encodeURIComponent(plan.campaignId), {
        method: 'PUT',
        body: JSON.stringify({ objective: plan.objective, kpis: plan.kpis, cadence: plan.cadence, calendar: plan.calendar, pillars: plan.pillars }),
      });
      setPlan(res.plan);
      setMsg('Campaign plan saved. Nothing was scheduled or published.');
      setCampaigns((cs) => cs.map((c) => (c.id === res.plan.campaignId ? { ...c, hasPlan: true } : c)));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const update = (patch: Partial<Plan>) => setPlan((p) => (p ? { ...p, ...patch } : p));

  return (
    <section aria-label="Campaign plan" className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-4" data-testid="campaign-plan-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Campaign Plan</span>
          <h2 className="text-lg font-bold text-white m-0">Goals, KPIs, cadence &amp; content calendar</h2>
        </div>
        <label className="text-xs text-slate-300 flex items-center gap-2">Campaign
          <select value={selected} onChange={(e) => setSelected(e.target.value)} className={input + ' w-auto'} aria-label="Campaign for plan">
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}{c.hasPlan ? '' : ' (no plan yet)'}</option>)}
          </select>
        </label>
      </div>

      {error && <div className="text-xs text-rose-300">{error}</div>}
      {msg && <div className="text-xs text-emerald-300">{msg}</div>}
      {loading && <div className="text-xs text-slate-400">Loading plan…</div>}
      {!loading && campaigns.length === 0 && <div className="text-xs text-slate-400">No campaigns in this project yet.</div>}

      {!loading && plan && (
        <>
          {!plan.exists && <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">This campaign has no saved plan yet. Fill in the fields below and save to create one.</div>}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-200">Goal / objective
                <textarea rows={3} value={plan.objective} onChange={(e) => update({ objective: e.target.value })} className={input + ' mt-1'} placeholder="What this campaign should achieve" />
              </label>
              <label className="block text-xs font-semibold text-slate-200">Content pillars (one per line)
                <textarea rows={3} value={plan.pillars.join('\n')} onChange={(e) => update({ pillars: e.target.value.split('\n') })} className={input + ' mt-1'} />
              </label>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-200">Cadence</div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] text-slate-400">Posts per week
                  <input type="number" min={0} max={70} value={plan.cadence.perWeek ?? ''} onChange={(e) => update({ cadence: { ...plan.cadence, perWeek: e.target.value === '' ? null : Number(e.target.value) } })} className={input + ' mt-1'} />
                </label>
                <label className="text-[11px] text-slate-400">Timezone
                  <input value={plan.cadence.timezone} onChange={(e) => update({ cadence: { ...plan.cadence, timezone: e.target.value } })} className={input + ' mt-1'} />
                </label>
              </div>
              <label className="block text-[11px] text-slate-400">Posting slots (one per line, e.g. Mon 9:00 AM CT)
                <textarea rows={3} value={plan.cadence.slots.join('\n')} onChange={(e) => update({ cadence: { ...plan.cadence, slots: e.target.value.split('\n') } })} className={input + ' mt-1'} />
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-200">KPIs</div>
              <button type="button" className={btn} onClick={() => update({ kpis: [...plan.kpis, { metric: '', target: '', basis: '' }] })}>Add KPI</button>
            </div>
            {plan.kpis.length === 0 && <div className="text-xs text-slate-400">No KPIs set for this campaign yet.</div>}
            {plan.kpis.map((k, i) => (
              <div key={i} className="grid grid-cols-1 md:grid-cols-[2fr_1fr_2fr_auto] gap-2">
                <input aria-label="KPI metric" placeholder="Metric" value={k.metric} onChange={(e) => update({ kpis: plan.kpis.map((x, j) => (j === i ? { ...x, metric: e.target.value } : x)) })} className={input} />
                <input aria-label="KPI target" placeholder="Target" value={k.target} onChange={(e) => update({ kpis: plan.kpis.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)) })} className={input} />
                <input aria-label="KPI basis" placeholder="Basis" value={k.basis} onChange={(e) => update({ kpis: plan.kpis.map((x, j) => (j === i ? { ...x, basis: e.target.value } : x)) })} className={input} />
                <button type="button" className={btn} onClick={() => update({ kpis: plan.kpis.filter((_, j) => j !== i) })}>Remove</button>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-200">Content calendar ({plan.calendar.length} planned)</div>
              <button type="button" className={btn} onClick={() => update({ calendar: [...plan.calendar, { id: 'plan_entry_' + Date.now().toString(36), date: '', day: '', time: '', scheduleTime: '', pillar: '', format: '', title: '', caption: '' }] })}>Add calendar entry</button>
            </div>
            <p className="text-[11px] text-slate-400 m-0">Planning entries only. Editing them does not schedule or publish posts; posts still go through the approval queue.</p>
            {plan.calendar.length === 0 && <div className="text-xs text-slate-400">No content calendar saved for this campaign yet.</div>}
            {plan.calendar.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-slate-400 text-left"><tr><th className="p-1">Date</th><th className="p-1">Time</th><th className="p-1">Pillar</th><th className="p-1">Format</th><th className="p-1">Title</th><th className="p-1"></th></tr></thead>
                  <tbody>
                    {plan.calendar.map((c, i) => {
                      const set = (patch: Partial<CalendarEntry>) => update({ calendar: plan.calendar.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                      return (
                        <tr key={c.id + i} className="border-t border-slate-800 align-top">
                          <td className="p-1"><input aria-label="Entry date" type="date" value={c.date} onChange={(e) => set({ date: e.target.value })} className={input} /></td>
                          <td className="p-1"><input aria-label="Entry time" value={c.time} onChange={(e) => set({ time: e.target.value })} className={input} /></td>
                          <td className="p-1"><input aria-label="Entry pillar" value={c.pillar} onChange={(e) => set({ pillar: e.target.value })} className={input} /></td>
                          <td className="p-1"><input aria-label="Entry format" value={c.format} onChange={(e) => set({ format: e.target.value })} className={input} /></td>
                          <td className="p-1"><input aria-label="Entry title" value={c.title} onChange={(e) => set({ title: e.target.value })} className={input} /></td>
                          <td className="p-1"><button type="button" className={btn} onClick={() => update({ calendar: plan.calendar.filter((_, j) => j !== i) })}>Remove</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button type="button" disabled={saving} onClick={() => void save()} className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-slate-950 disabled:opacity-40">{saving ? 'Saving…' : 'Save plan'}</button>
            {plan.updatedAt && <span className="text-[11px] text-slate-400">Last edited {new Date(plan.updatedAt).toLocaleString()}</span>}
            {plan.readiness && <span className="text-[11px] text-slate-400">Readiness: {plan.readiness.replace(/_/g, ' ')}</span>}
          </div>
        </>
      )}
    </section>
  );
}
