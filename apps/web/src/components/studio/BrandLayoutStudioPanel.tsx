'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { studioFetch } from '@/lib/studioApi';

interface BrandDna {
  brandName: string;
  websiteUrl: string | null;
  logoUrl: string | null;
  logoBackground: string;
  useLogoOnPost: boolean;
  palette: string[];
  titleFont: string;
  bodyFont: string;
  aspectRatio: string;
  musicMood: string;
  voiceTone: string;
  rotatingCtas: string[];
  captionPrompt: string | null;
  carouselPrompt: string | null;
  defaultAiVideoDisclosure: boolean;
}

interface BrandLayout {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  family: string;
  format: string;
  mediaMode: string;
  isUsing: boolean;
  isBuiltin: boolean;
  aspectRatio: string;
  slideCount: number;
  layers: any[];
}

export default function BrandLayoutStudioPanel() {
  const [dna, setDna] = useState<BrandDna | null>(null);
  const [layouts, setLayouts] = useState<BrandLayout[]>([]);
  const [mediaFilter, setMediaFilter] = useState('all');
  const [formatFilter, setFormatFilter] = useState('all');
  const [editing, setEditing] = useState<BrandLayout | null>(null);
  const [seeWithPost, setSeeWithPost] = useState(false);
  const [ctaInput, setCtaInput] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [showAddRule, setShowAddRule] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newFormat, setNewFormat] = useState('graphic');
  const [newMediaMode, setNewMediaMode] = useState('uses_pictures');
  const [newAspect, setNewAspect] = useState('4:5');
  const [newSlides, setNewSlides] = useState(1);

  const addNewLayoutRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await studioFetch('/layouts', {
      method: 'POST',
      body: JSON.stringify({
        name: newName.trim(),
        description: newDesc.trim() || 'Custom AI brand-token layout rule',
        format: newFormat,
        mediaMode: newMediaMode,
        aspectRatio: newAspect,
        slideCount: Number(newSlides) || 1,
        isUsing: true,
      }),
    });
    setMsg(`Added custom layout rule "${newName.trim()}" to the active AI brainstorming pool.`);
    setNewName('');
    setNewDesc('');
    setShowAddRule(false);
    await load();
  };

  const load = useCallback(async () => {
    try {
      const [dRes, lRes] = await Promise.all([
        studioFetch<{ dna: BrandDna }>('/brand-dna'),
        studioFetch<{ layouts: BrandLayout[] }>('/layouts'),
      ]);
      setDna(dRes.dna);
      setLayouts(lRes.layouts || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateDna = async (patch: Record<string, any>) => {
    const res = await studioFetch<{ dna: BrandDna }>('/brand-dna', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setDna(res.dna);
    setMsg('Brand Kit updated — all 27+ layouts re-skinned live.');
  };

  const toggleUsing = async (l: BrandLayout) => {
    await studioFetch(`/layouts/${l.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isUsing: !l.isUsing }),
    });
    await load();
  };

  const duplicateLayout = async (l: BrandLayout) => {
    await studioFetch(`/layouts/${l.id}/duplicate`, { method: 'POST' });
    setMsg(`Duplicated "${l.name}" into your active pool.`);
    await load();
  };

  const saveEditedLayout = async () => {
    if (!editing) return;
    await studioFetch(`/layouts/${editing.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: editing.name, layers: editing.layers, format: editing.format }),
    });
    setMsg(`Saved layout "${editing.name}".`);
    setEditing(null);
    await load();
  };

  const palette = dna?.palette || ['#38bdf8', '#0a1530', '#f5c04a'];
  const filtered = layouts.filter((l) => {
    if (mediaFilter !== 'all' && l.mediaMode !== mediaFilter) return false;
    if (formatFilter !== 'all' && l.format !== formatFilter) return false;
    return true;
  });
  const usingList = filtered.filter((l) => l.isUsing);
  const notUsingList = filtered.filter((l) => !l.isUsing);

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-amber-400 font-semibold">Internal System Rules Engine (Hidden from End-User Canvases)</span>
          <h2 className="text-lg font-bold text-white">27+ Brand-Token Layouts, Pool Curation &amp; Writing Rules</h2>
          <p className="text-xs text-slate-400 mt-0.5">The AI automatically brainstorms &amp; plans from these active rules whenever users generate social images, posts, or infographics.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-semibold">Active Pool: {usingList.length}</span>
          <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">Standby: {notUsingList.length}</span>
          <button
            type="button"
            onClick={() => setShowAddRule((v) => !v)}
            className="btn btn-sm primary"
          >
            {showAddRule ? 'Close Form' : '+ Add Layout Rule'}
          </button>
        </div>
      </div>

      {showAddRule && (
        <form onSubmit={addNewLayoutRule} style={{ borderRadius: 12, border: '1px solid rgba(56,189,248,0.3)', background: 'rgba(4,9,20,0.88)', padding: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Rule / Layout Name (e.g. Case Study Metric Card)"
            required
            className="input"
          />
          <input
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="When should the AI choose this layout?"
            className="input"
          />
          <select value={newFormat} onChange={(e) => setNewFormat(e.target.value)} className="input">
            <option value="graphic">Graphic</option>
            <option value="carousel">Carousel</option>
            <option value="video">Video (9:16)</option>
          </select>
          <select value={newMediaMode} onChange={(e) => setNewMediaMode(e.target.value)} className="input">
            <option value="uses_pictures">Uses Pictures</option>
            <option value="text_only">Text Only</option>
          </select>
          <select value={newAspect} onChange={(e) => setNewAspect(e.target.value)} className="input">
            <option value="4:5">4:5 Feed</option>
            <option value="1:1">1:1 Square</option>
            <option value="9:16">9:16 Vertical</option>
            <option value="16:9">16:9 Wide</option>
          </select>
          <input
            type="number"
            min={1}
            max={10}
            value={newSlides}
            onChange={(e) => setNewSlides(Number(e.target.value))}
            placeholder="Slides"
            className="input"
          />
          <button type="submit" className="btn primary btn-sm">
            Save Rule to Active Pool
          </button>
        </form>
      )}

      {msg && <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">{msg}</div>}

      {/* Brand Kit & Writing Rules Strip */}
      {dna && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 rounded-xl border border-slate-800 bg-[#050a14] p-4">
          <div className="lg:col-span-5 space-y-2.5">
            <div className="text-xs font-bold text-white">Live Brand Tokens (Re-Skins All Layouts Instantly)</div>
            <div className="flex flex-wrap items-center gap-2">
              {palette.map((hex, i) => (
                <label key={i} className="flex items-center gap-1.5 text-[11px] text-slate-300">
                  <input
                    type="color"
                    value={hex}
                    onChange={(e) => {
                      const next = [...palette];
                      next[i] = e.target.value;
                      void updateDna({ palette: next });
                    }}
                    className="w-7 h-7 rounded border border-slate-700 bg-transparent"
                  />
                  <span>{i === 0 ? 'Primary' : i === 1 ? 'Canvas' : 'Accent'}</span>
                </label>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <select value={dna.aspectRatio} onChange={(e) => void updateDna({ aspectRatio: e.target.value })} className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white">
                <option value="4:5">4:5 (Recommended)</option>
                <option value="1:1">1:1 (Square)</option>
              </select>
              <select value={dna.musicMood} onChange={(e) => void updateDna({ musicMood: e.target.value })} className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white">
                {['Inspiring', 'Serious', 'Warm', 'Playful', 'Curious', 'Random mix'].map((m) => (
                  <option key={m} value={m}>Music: {m}</option>
                ))}
              </select>
              <select value={dna.logoBackground} onChange={(e) => void updateDna({ logoBackground: e.target.value })} className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white">
                <option value="none">Logo BG: None</option>
                <option value="white">Logo BG: White</option>
                <option value="black">Logo BG: Black</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={dna.useLogoOnPost} onChange={(e) => void updateDna({ useLogoOnPost: e.target.checked })} />
              Show brand logo on generated posts
            </label>
          </div>

          <div className="lg:col-span-7 space-y-2">
            <div className="text-xs font-bold text-white">Rotating End-of-Caption CTAs ({dna.rotatingCtas.length})</div>
            <div className="flex flex-wrap gap-1.5">
              {dna.rotatingCtas.map((cta, i) => (
                <span key={i} className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-[11px] text-sky-200 flex items-center gap-1.5">
                  {cta}
                  <button
                    type="button"
                    onClick={() => void updateDna({ rotatingCtas: dna.rotatingCtas.filter((_, idx) => idx !== i) })}
                    className="text-rose-400"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={ctaInput}
                onChange={(e) => setCtaInput(e.target.value)}
                placeholder="Add rotating CTA (e.g. Book a strategy call → link in bio)"
                className="flex-1 rounded bg-slate-900 border border-slate-700 px-2.5 py-1 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (!ctaInput.trim()) return;
                  void updateDna({ rotatingCtas: [...dna.rotatingCtas, ctaInput.trim()] });
                  setCtaInput('');
                }}
                className="px-3 py-1 rounded bg-sky-500 text-slate-950 text-xs font-bold"
              >
                + Add CTA
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <select value={mediaFilter} onChange={(e) => setMediaFilter(e.target.value)} className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white">
          <option value="all">All Media</option>
          <option value="uses_pictures">Uses Pictures</option>
          <option value="text_only">Text Only</option>
        </select>
        <select value={formatFilter} onChange={(e) => setFormatFilter(e.target.value)} className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white">
          <option value="all">All Formats</option>
          <option value="graphic">Graphic</option>
          <option value="carousel">Carousel</option>
          <option value="video">Video (9:16)</option>
        </select>
      </div>

      {/* Active Using Pool Grid */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-emerald-300 uppercase tracking-wider">Active AI Pool — Using ({usingList.length})</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {usingList.map((l) => (
            <div key={l.id} className="rounded-xl border border-sky-500/30 bg-[#050a14] overflow-hidden flex flex-col">
              <div
                style={{ backgroundColor: palette[1], borderBottom: `3px solid ${palette[2]}` }}
                className="h-28 p-2.5 flex flex-col justify-between relative"
              >
                <div className="flex justify-between text-[9px] font-bold">
                  <span style={{ color: palette[0] }} className="uppercase">{l.format}</span>
                  <span className="text-slate-300">{l.slideCount > 1 ? `${l.slideCount} slides` : l.aspectRatio}</span>
                </div>
                <div style={{ color: '#ffffff' }} className="text-xs font-extrabold leading-tight line-clamp-2">
                  {l.name}
                </div>
                <div className="flex items-center justify-between text-[9px]">
                  <span style={{ color: palette[2] }}>{l.mediaMode === 'text_only' ? 'Text only' : 'Photo + Copy'}</span>
                  {dna?.useLogoOnPost && <span className="px-1 rounded bg-white/15 text-white">LOGO</span>}
                </div>
              </div>
              <div className="p-2 flex items-center justify-between gap-1 text-[10px]">
                <button type="button" onClick={() => setEditing(l)} className="text-sky-300 hover:underline font-semibold">Edit</button>
                <button type="button" onClick={() => duplicateLayout(l)} className="text-slate-300 hover:underline">Clone</button>
                <button type="button" onClick={() => toggleUsing(l)} className="text-amber-300 hover:underline">Stop using</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Not Using Pool */}
      {notUsingList.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Available Gallery — Not Using ({notUsingList.length})</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {notUsingList.map((l) => (
              <div key={l.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex flex-col justify-between gap-2">
                <div>
                  <div className="text-[10px] text-sky-400 uppercase font-bold">{l.format} · {l.slideCount > 1 ? `${l.slideCount} slides` : l.aspectRatio}</div>
                  <div className="text-xs font-bold text-slate-200 mt-0.5">{l.name}</div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleUsing(l)}
                  className="w-full py-1 rounded bg-sky-500/20 hover:bg-sky-500 text-sky-200 hover:text-slate-950 text-[11px] font-bold transition"
                >
                  + Start Using
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Layout Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-2xl border border-sky-500/40 bg-[#0a1530] p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="text-[10px] uppercase text-amber-400 font-bold">Interactive Brand-Token Layout Editor</div>
                <input
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="bg-transparent text-base font-bold text-white outline-none border-b border-transparent focus:border-sky-400"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-sky-300 cursor-pointer">
                  <input type="checkbox" checked={seeWithPost} onChange={(e) => setSeeWithPost(e.target.checked)} />
                  See with a post
                </label>
                <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-white text-sm px-2">✕</button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Layer Controls */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-300">Layer Stack (Placeholder vs. Static & Move Animation)</div>
                {(editing.layers || []).map((ly, idx) => (
                  <div key={ly.id || idx} className="rounded-lg bg-slate-950 border border-slate-800 p-2.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white capitalize">{ly.role || ly.type}</span>
                      <span className="text-[10px] text-sky-300">{ly.type}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(ly.type === 'text' || ly.type === 'media') && (
                        <select
                          value={ly.mode || 'placeholder'}
                          onChange={(e) => {
                            const next = [...editing.layers];
                            next[idx] = { ...ly, mode: e.target.value };
                            setEditing({ ...editing, layers: next });
                          }}
                          className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-[11px] text-white"
                        >
                          <option value="placeholder">Placeholder (AI fills)</option>
                          <option value="static">Same on every post</option>
                        </select>
                      )}
                      <select
                        value={ly.move || 'none'}
                        onChange={(e) => {
                          const next = [...editing.layers];
                          next[idx] = { ...ly, move: e.target.value };
                          setEditing({ ...editing, layers: next });
                        }}
                        className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-[11px] text-amber-200"
                      >
                        <option value="none">Move: None</option>
                        <option value="fade">Move: Fade (→ Video)</option>
                        <option value="slide">Move: Slide (→ Video)</option>
                        <option value="type">Move: Typewriter (→ Video)</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>

              {/* Live Brand-Token Preview */}
              <div
                style={{ backgroundColor: palette[1], borderColor: palette[0] }}
                className="rounded-xl border-2 p-6 flex flex-col justify-between min-h-[280px]"
              >
                <div style={{ color: palette[2] }} className="text-[11px] font-bold uppercase tracking-widest">
                  {seeWithPost ? 'THIS WEEK · GROWTH PLAYBOOK' : 'FEATURED INSIGHT'}
                </div>
                <div className="text-xl font-black text-white leading-snug">
                  {seeWithPost ? `How ${dna?.brandName || 'Your Brand'} Scales 10x Faster` : 'Your headline goes here'}
                </div>
                <div className="text-xs text-slate-300">
                  {seeWithPost ? (dna?.rotatingCtas[0] || 'Tap the link in bio to start.') : 'Supporting takeaway or call to action'}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setEditing(null)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs">Cancel</button>
              <button type="button" onClick={saveEditedLayout} className="px-4 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold text-xs">Save Layout Changes</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
