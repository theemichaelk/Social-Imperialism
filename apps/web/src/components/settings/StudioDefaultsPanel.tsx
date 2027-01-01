'use client';

import { useEffect, useState } from 'react';
import { flowFetch, userTimeZone } from '@/lib/studioFlowApi';

interface DictTerm { term: string; replacement: string }
interface StudioSettings {
  brandContext: { brandName: string; audience: string; voiceTone: string; offer: string; callToAction: string; notes: string };
  transcriptionDictionary: DictTerm[];
  videoDefaults: { aspectRatio: string; silencePace: string; aiDisclosureDefault: boolean; renderTarget: string; captionStyle: string };
  timezone: string;
}
interface Provider { id: string; label: string; configured: boolean; masked: string | null; status: string }

const card = 'rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-3';
const input = 'rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 w-full';
const btn = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-50';
const btnGhost = 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-400';

const FALLBACK: StudioSettings = {
  brandContext: { brandName: '', audience: '', voiceTone: '', offer: '', callToAction: '', notes: '' },
  transcriptionDictionary: [],
  videoDefaults: { aspectRatio: '9:16', silencePace: 'natural', aiDisclosureDefault: true, renderTarget: 'cloud', captionStyle: 'imperial_gold' },
  timezone: 'America/Chicago',
};

export default function StudioDefaultsPanel() {
  const [settings, setSettings] = useState<StudioSettings>(FALLBACK);
  const [dna, setDna] = useState<{ brandName: string; audience: string; voiceTone: string } | null>(null);
  const [limit, setLimit] = useState(50);
  const [options, setOptions] = useState<{ aspectRatios: string[]; silencePaces: string[]; renderTargets: string[] }>({
    aspectRatios: ['9:16', '16:9', '1:1', '4:5'], silencePaces: ['off', 'natural', 'tight', 'extreme'], renderTargets: ['cloud', 'desktop'],
  });
  const [term, setTerm] = useState('');
  const [replacement, setReplacement] = useState('');
  const [syncDna, setSyncDna] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [testing, setTesting] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    flowFetch<{ settings: StudioSettings; brandDna: any; limits: { transcriptionDictionary: number }; options: any }>('/api/settings/studio')
      .then((r) => {
        setSettings({ ...FALLBACK, ...r.settings, brandContext: { ...FALLBACK.brandContext, ...(r.settings?.brandContext || {}) }, videoDefaults: { ...FALLBACK.videoDefaults, ...(r.settings?.videoDefaults || {}) } });
        setDna(r.brandDna || null);
        if (r.limits?.transcriptionDictionary) setLimit(r.limits.transcriptionDictionary);
        if (r.options) setOptions(r.options);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const bc = (k: keyof StudioSettings['brandContext'], v: string) => setSettings((s) => ({ ...s, brandContext: { ...s.brandContext, [k]: v } }));
  const vd = (k: keyof StudioSettings['videoDefaults'], v: string | boolean) => setSettings((s) => ({ ...s, videoDefaults: { ...s.videoDefaults, [k]: v } }));

  const addTerm = () => {
    const t = term.trim();
    if (!t) return;
    if (settings.transcriptionDictionary.length >= limit) { setMsg('Dictionary limit reached (' + limit + ' terms).'); return; }
    if (settings.transcriptionDictionary.some((d) => d.term.toLowerCase() === t.toLowerCase())) { setMsg('That term is already in the dictionary.'); return; }
    setSettings((s) => ({ ...s, transcriptionDictionary: [...s.transcriptionDictionary, { term: t, replacement: replacement.trim() || t }] }));
    setTerm('');
    setReplacement('');
  };

  const save = async () => {
    setSaving(true);
    try {
      const r = await flowFetch<{ settings: StudioSettings }>('/api/settings/studio', { method: 'PUT', body: JSON.stringify({ ...settings, syncBrandDna: syncDna }) });
      setSettings(r.settings);
      setMsg('Studio settings saved.');
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      const r = await flowFetch<{ providers: Provider[] }>('/api/settings/test-connection', { method: 'POST', body: '{}' });
      setProviders(r.providers || []);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setTesting(false);
    }
  };

  const tzValid = (() => { try { new Intl.DateTimeFormat('en-US', { timeZone: settings.timezone }); return true; } catch { return false; } })();

  return (
    <div className="space-y-4">
      {loading && <p className="text-xs text-slate-400">Loading studio settings…</p>}
      {error && <div className="text-xs text-rose-300">{error}</div>}
      {msg && <div role="status" className="rounded-lg bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-200">{msg}</div>}

      <section className={card}>
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Studio &amp; Workspace Settings</span>
          <h2 className="text-lg font-bold text-white">Brand Context for AI Planning &amp; Scripts</h2>
          <p className="text-xs text-slate-400">Used by the calendar AI plan generator, Discover remixes, and Video Studio scripts.</p>
        </div>
        {dna && !settings.brandContext.brandName && (
          <button type="button" className={btnGhost} onClick={() => setSettings((s) => ({ ...s, brandContext: { ...s.brandContext, brandName: dna.brandName || '', audience: dna.audience || '', voiceTone: dna.voiceTone || '' } }))}>
            Use Brand DNA ({dna.brandName})
          </button>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {([['brandName', 'Brand name'], ['voiceTone', 'Voice & tone'], ['audience', 'Audience'], ['offer', 'Offer / product'], ['callToAction', 'Default call to action']] as const).map(([k, label]) => (
            <label key={k} className="text-[11px] text-slate-300 space-y-1">
              <span>{label}</span>
              <input className={input} value={settings.brandContext[k]} onChange={(e) => bc(k, e.target.value)} />
            </label>
          ))}
          <label className="text-[11px] text-slate-300 space-y-1 md:col-span-2">
            <span>Notes for AI</span>
            <textarea className={input} rows={3} value={settings.brandContext.notes} onChange={(e) => bc('notes', e.target.value)} />
          </label>
        </div>
        <label className="text-[11px] text-slate-300 flex items-center gap-2">
          <input type="checkbox" checked={syncDna} onChange={(e) => setSyncDna(e.target.checked)} /> Also update Brand DNA brand name, audience, and voice
        </label>
      </section>

      <section className={card}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Transcription Dictionary</h3>
          <span className="text-[11px] text-slate-400">{settings.transcriptionDictionary.length}/{limit}</span>
        </div>
        <p className="text-xs text-slate-400">Custom spellings for brand, product, and jargon terms so captions come out right.</p>
        <div className="flex flex-wrap gap-2">
          <input className={input + ' !w-48'} value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Heard as…" onKeyDown={(e) => e.key === 'Enter' && addTerm()} aria-label="Dictionary term" />
          <input className={input + ' !w-48'} value={replacement} onChange={(e) => setReplacement(e.target.value)} placeholder="Write as… (optional)" onKeyDown={(e) => e.key === 'Enter' && addTerm()} aria-label="Dictionary replacement" />
          <button type="button" className={btn} onClick={addTerm} disabled={settings.transcriptionDictionary.length >= limit}>Add term</button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {settings.transcriptionDictionary.map((d) => (
            <span key={d.term} className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200">
              {d.term}{d.replacement !== d.term ? ' → ' + d.replacement : ''}
              <button type="button" aria-label={'Remove ' + d.term} className="text-rose-300" onClick={() => setSettings((s) => ({ ...s, transcriptionDictionary: s.transcriptionDictionary.filter((x) => x.term !== d.term) }))}>×</button>
            </span>
          ))}
        </div>
      </section>

      <section className={card}>
        <h3 className="text-sm font-bold text-white">Video Studio Defaults</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <label className="text-[11px] text-slate-300 space-y-1"><span>Aspect ratio</span>
            <select className={input} value={settings.videoDefaults.aspectRatio} onChange={(e) => vd('aspectRatio', e.target.value)}>{options.aspectRatios.map((a) => <option key={a}>{a}</option>)}</select>
          </label>
          <label className="text-[11px] text-slate-300 space-y-1"><span>Silence pace</span>
            <select className={input} value={settings.videoDefaults.silencePace} onChange={(e) => vd('silencePace', e.target.value)}>{options.silencePaces.map((a) => <option key={a}>{a}</option>)}</select>
          </label>
          <label className="text-[11px] text-slate-300 space-y-1"><span>Render target</span>
            <select className={input} value={settings.videoDefaults.renderTarget} onChange={(e) => vd('renderTarget', e.target.value)}>{options.renderTargets.map((a) => <option key={a}>{a}</option>)}</select>
          </label>
          <label className="text-[11px] text-slate-300 space-y-1"><span>Calendar timezone</span>
            <input className={input + (tzValid ? '' : ' border-rose-400')} value={settings.timezone} onChange={(e) => setSettings((s) => ({ ...s, timezone: e.target.value }))} />
            {!tzValid && <span className="text-rose-300">Unknown timezone</span>}
            <button type="button" className="text-[10px] text-sky-300 underline" onClick={() => setSettings((s) => ({ ...s, timezone: userTimeZone() }))}>Use this device ({userTimeZone()})</button>
          </label>
        </div>
        <label className="text-[11px] text-slate-300 flex items-center gap-2">
          <input type="checkbox" checked={settings.videoDefaults.aiDisclosureDefault} onChange={(e) => vd('aiDisclosureDefault', e.target.checked)} /> Default AI disclosure on for AI-generated video
        </label>
        <button type="button" className={btn} disabled={saving || !tzValid} onClick={save}>{saving ? 'Saving…' : 'Save studio settings'}</button>
      </section>

      <section className={card}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Workspace Provider Keys</h3>
          <button type="button" className={btnGhost} disabled={testing} onClick={test}>{testing ? 'Checking…' : 'Test connections'}</button>
        </div>
        <p className="text-xs text-slate-400">Checks only keys saved in this workspace. Platform-managed keys are never shown.</p>
        {providers && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {providers.map((p) => (
              <div key={p.id} className="flex justify-between rounded-lg border border-slate-800 bg-[#050a14] px-3 py-2 text-xs">
                <span className="text-slate-200">{p.label}</span>
                <span className={p.configured ? 'text-emerald-300' : 'text-slate-500'}>{p.configured ? 'Saved ' + (p.masked || '') : 'Not saved'}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
