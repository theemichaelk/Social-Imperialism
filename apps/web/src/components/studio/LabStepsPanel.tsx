'use client';

import React, { useState } from 'react';
import { studioFetch } from '@/lib/studioApi';
import LabMotionStage, { LAB_TOPICS, parseLabSlides } from '@/components/studio/LabMotionStage';

type LabToolGroup = 'cuts' | 'captions' | 'audio' | 'avatars' | 'urls';

const TOOL_GROUPS: Array<{ id: LabToolGroup; label: string; hint: string }> = [
  { id: 'cuts', label: 'Silence, Retakes & Shorts', hint: 'Trim dead air, remove retakes, slice clips' },
  { id: 'captions', label: 'Captions, Title & Stock', hint: 'Translate, social rewrite, burned title, stock still' },
  { id: 'audio', label: 'Audio, End Card & Jobs', hint: 'Audiogram, music bed, end card, render queue' },
  { id: 'avatars', label: 'Avatars, Split Screen & Slides', hint: 'Talking photo, presenter looks, 2-host & slides' },
  { id: 'urls', label: 'URL Ads & Batch', hint: 'Single product URL ad or up to 10 batch URLs' },
];

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

export default function LabStepsPanel({
  active,
  onProject,
  onMessage,
}: {
  active: { id: string; title?: string; metadata?: any; scriptText?: string } | null;
  onProject?: (project: any) => void;
  onMessage: (text: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [group, setGroup] = useState<LabToolGroup>('cuts');
  const [showMotionPreview, setShowMotionPreview] = useState(false);

  const [pace, setPace] = useState('tight');
  const [language, setLanguage] = useState('Spanish');
  const [platform, setPlatform] = useState('linkedin');
  const [title, setTitle] = useState('');
  const [cta, setCta] = useState(LAB_TOPICS.cta);
  const [endOn, setEndOn] = useState(false);
  const [stockQuery, setStockQuery] = useState(LAB_TOPICS.stock);
  const [audiogramTitle, setAudiogramTitle] = useState(LAB_TOPICS.audiogramTitle);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [takes, setTakes] = useState<any[] | null>(null);
  const [retakeNote, setRetakeNote] = useState('');
  const [productUrl, setProductUrl] = useState('');
  const [batchUrls, setBatchUrls] = useState('');
  const [leftName, setLeftName] = useState(LAB_TOPICS.leftName);
  const [rightName, setRightName] = useState(LAB_TOPICS.rightName);
  const [leftRole, setLeftRole] = useState(LAB_TOPICS.leftRole);
  const [rightRole, setRightRole] = useState(LAB_TOPICS.rightRole);
  const [leftLine, setLeftLine] = useState(LAB_TOPICS.leftLine);
  const [rightLine, setRightLine] = useState(LAB_TOPICS.rightLine);
  const [slides, setSlides] = useState(LAB_TOPICS.slides);
  const [sentence, setSentence] = useState(LAB_TOPICS.portrait);
  const [productName, setProductName] = useState(LAB_TOPICS.product);
  const [busy, setBusy] = useState(false);

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (err: any) {
      onMessage(err?.message || `${label} failed.`);
    } finally {
      setBusy(false);
    }
  };

  const openGroup = (next: LabToolGroup) => {
    if (expanded && group === next) {
      setExpanded(false);
      return;
    }
    setGroup(next);
    setExpanded(true);
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-[#050a14] p-3 space-y-3" aria-label="Compact Lab Tools">
      {/* Minimized 1-row header with focused quick-open category pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-white">Lab Tools</span>
          <span className="text-[11px] text-slate-400">Extra studio utilities — click a toolkit to expand</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {TOOL_GROUPS.map((g) => {
            const isSelected = expanded && group === g.id;
            return (
              <button
                key={g.id}
                type="button"
                title={g.hint}
                onClick={() => openGroup(g.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition border ${
                  isSelected
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-sky-400'
                }`}
              >
                {g.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-expanded={expanded}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-sky-400"
          >
            {expanded ? 'Minimize ▲' : 'Expand ▼'}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-slate-800/80 pt-3 space-y-3">
          {/* GROUP 1: Silence, Retakes & Clip Shorts */}
          {group === 'cuts' && (
            <div className="grid gap-3 md:grid-cols-3">
              <label className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Auto-Cut Silence</div>
                <select value={pace} onChange={(e) => setPace(e.target.value)} className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white">
                  <option value="off">Off</option>
                  <option value="natural">Natural</option>
                  <option value="tight">Tight (default)</option>
                  <option value="extreme">Extreme</option>
                </select>
                <input type="file" accept="video/*" disabled={busy} className="w-full text-[11px]" onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  void run('Silence', async () => {
                    const dataUrl = await fileToDataUrl(file);
                    const res = await studioFetch<any>('/video/silence', { method: 'POST', body: JSON.stringify({ dataUrl, pace }) });
                    if (res.project) onProject?.(res.project);
                    onMessage(res.cut?.note || `${pace} export is ${res.cut?.finalSec}s (was ${res.cut?.originalSec}s).`);
                  });
                }} />
              </label>

              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Remove Retakes</div>
                <p className="text-[11px] text-slate-400">Preview duplicate takes from the transcript before cutting.</p>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Retakes', async () => {
                    const res = await studioFetch<any>(`/video/projects/${active!.id}/retakes`, { method: 'POST', body: '{}' });
                    setTakes(res.takes || []);
                    setRetakeNote(res.note || '');
                    onMessage(res.note || `Found ${(res.takes || []).length} lines.`);
                  })}>List retakes</button>
                  <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Cancel', async () => {
                    const res = await studioFetch<any>(`/video/projects/${active!.id}/retakes/apply`, { method: 'POST', body: JSON.stringify({ confirm: false }) });
                    setTakes(null);
                    onMessage(res.note || 'Nothing was cut.');
                  })}>Cancel</button>
                  <button type="button" className="btn btn-sm primary" disabled={!active || busy || !takes?.length} onClick={() => void run('Confirm', async () => {
                    const dropIds = (takes || []).filter((t) => t.isRetake).map((t) => t.id);
                    const res = await studioFetch<any>(`/video/projects/${active!.id}/retakes/apply`, { method: 'POST', body: JSON.stringify({ confirm: true, dropIds }) });
                    if (res.project) onProject?.(res.project);
                    onMessage(`Removed ${res.removed || 0} repeated line(s).`);
                  })}>Confirm cut</button>
                </div>
                {retakeNote && <p className="text-[11px] text-sky-300">{retakeNote}</p>}
                {takes && takes.slice(0, 6).map((take) => (
                  <p key={take.id} className="text-[11px]">{take.isRetake ? 'Repeat' : 'Keep'}: {take.text}</p>
                ))}
              </div>

              <label className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Slice Upload into Shorts</div>
                <textarea id="shortRanges" rows={2} className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" defaultValue={'0-4\n4-8'} />
                <input type="file" accept="video/*" disabled={busy} className="w-full text-[11px]" onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const raw = (document.getElementById('shortRanges') as HTMLTextAreaElement)?.value || '';
                  const clips = raw.split(/\n/).map((line) => line.split('-').map(Number)).filter((pair) => pair.length === 2 && pair[1] > pair[0]).map((pair, i) => ({ start: pair[0], end: pair[1], title: `Short ${i + 1}` }));
                  void run('Shorts', async () => {
                    const dataUrl = await fileToDataUrl(file);
                    const res = await studioFetch<any>('/video/clip-shorts', { method: 'POST', body: JSON.stringify({ dataUrl, clips }) });
                    const okCount = (res.clips || []).filter((c: any) => c.ok).length;
                    onMessage(`Created ${okCount} short clip(s).`);
                  });
                }} />
              </label>
            </div>
          )}

          {/* GROUP 2: Captions, Title & Stock Still */}
          {group === 'captions' && (
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Translate &amp; Rewrite Captions</div>
                <div className="flex gap-1.5">
                  <input value={language} onChange={(e) => setLanguage(e.target.value)} className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                  <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Translate', async () => {
                    const res = await studioFetch<any>(`/video/projects/${active!.id}/translate`, { method: 'POST', body: JSON.stringify({ language }) });
                    const t = res.translation;
                    onMessage(t?.skipped ? t.note : `Original and ${t.language} captions saved.`);
                  })}>Translate</button>
                </div>
                <div className="flex gap-1.5">
                  <input value={platform} onChange={(e) => setPlatform(e.target.value)} className="flex-1 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                  <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Caption', async () => {
                    const res = await studioFetch<any>(`/video/projects/${active!.id}/network-caption`, { method: 'POST', body: JSON.stringify({ platform }) });
                    const text = res.networkCaption?.text || '';
                    if (text) await navigator.clipboard.writeText(text);
                    onMessage(res.networkCaption?.skipped ? res.networkCaption.note : `${platform} caption copied to clipboard.`);
                  })}>Rewrite &amp; copy</button>
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Burned-In Title Overlay</div>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title burned on frame" className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                <div className="flex gap-1.5">
                  <button type="button" className="btn btn-sm primary" disabled={!active || busy} onClick={() => void run('Title', async () => {
                    const res = await studioFetch<any>(`/video/projects/${active!.id}/title`, { method: 'POST', body: JSON.stringify({ title }) });
                    onProject?.(res.project);
                    onMessage('Title saved. Render on Cloud to burn it into the MP4.');
                  })}>Set title</button>
                  <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Undo', async () => {
                    const res = await studioFetch<any>(`/video/projects/${active!.id}/title/undo`, { method: 'POST', body: '{}' });
                    onProject?.(res.project);
                    onMessage(res.project?.title ? `Title restored to ${res.project.title}.` : 'Title cleared.');
                  })}>Undo</button>
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Place Stock Still</div>
                <input value={stockQuery} onChange={(e) => setStockQuery(e.target.value)} className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Still', async () => {
                  const res = await studioFetch<any>(`/video/projects/${active!.id}/still`, { method: 'POST', body: JSON.stringify({ query: stockQuery }) });
                  onProject?.(res.project);
                  onMessage('Stock still attached. Render to include it.');
                })}>Place first result</button>
              </div>
            </div>
          )}

          {/* GROUP 3: Audio, End Card & Render Queue */}
          {group === 'audio' && (
            <div className="grid gap-3 md:grid-cols-3">
              <label className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Audiogram (MP3 / WAV)</div>
                <input value={audiogramTitle} onChange={(e) => setAudiogramTitle(e.target.value)} className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                <input type="file" accept="audio/*" disabled={busy} className="w-full text-[11px]" onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  void run('Audiogram', async () => {
                    const dataUrl = await fileToDataUrl(file);
                    const res = await studioFetch<any>('/video/audiogram', { method: 'POST', body: JSON.stringify({ dataUrl, title: audiogramTitle, scriptText: active?.scriptText || '' }) });
                    if (res.asset?.url) setClipUrl(res.asset.url);
                    if (res.project) onProject?.(res.project);
                    onMessage(`Audiogram “${audiogramTitle}” rendered (${res.rendered?.durationSec}s).`);
                  });
                }} />
              </label>

              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Music Bed &amp; End Card</div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Music', async () => {
                    const res = await studioFetch<any>(`/video/projects/${active!.id}/bed`, { method: 'POST', body: JSON.stringify({ musicId: 'soft-pad' }) });
                    onProject?.(res.project);
                    onMessage(res.musicNote || 'Soft pad added to next render.');
                  })}>Use soft pad</button>
                  <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('No music', async () => {
                    const res = await studioFetch<any>(`/video/projects/${active!.id}/bed`, { method: 'POST', body: JSON.stringify({ musicId: 'none' }) });
                    onProject?.(res.project);
                    onMessage('Music bed removed (voice only).');
                  })}>No bed</button>
                </div>
                <input value={cta} onChange={(e) => setCta(e.target.value)} className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('End card', async () => {
                  const next = !endOn;
                  setEndOn(next);
                  const res = await studioFetch<any>(`/video/projects/${active!.id}/end-card`, { method: 'POST', body: JSON.stringify({ enabled: next, cta }) });
                  onProject?.(res.project);
                  onMessage(next ? 'End card enabled.' : 'End card disabled.');
                })}>{endOn ? 'Turn end card off' : 'Turn end card on'}</button>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Background Render Jobs</div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className="btn btn-sm primary" disabled={!active || busy} onClick={() => void run('Render job', async () => {
                    const res = await studioFetch<any>(`/video/projects/${active!.id}/render-async`, { method: 'POST', body: '{}' });
                    onMessage(`Render job ${res.job?.id} is ${res.job?.status}.`);
                    const listed = await studioFetch<any>('/video/jobs');
                    setJobs(listed.jobs || []);
                  })}>Start render job</button>
                  <button type="button" className="btn btn-sm" onClick={() => void run('Jobs', async () => {
                    const listed = await studioFetch<any>('/video/jobs');
                    setJobs(listed.jobs || []);
                    onMessage(`${(listed.jobs || []).length} job(s) listed.`);
                  })}>Refresh jobs</button>
                </div>
                <div className="max-h-20 overflow-y-auto space-y-0.5 text-[11px]">
                  {jobs.map((job) => <p key={job.id}>{job.status} · {job.id}</p>)}
                </div>
              </div>
            </div>
          )}

          {/* GROUP 4: Avatars, Talking Photo, Two-Host Split Screen & Campaign Slides */}
          {group === 'avatars' && (
            <div className="space-y-3">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowMotionPreview((s) => !s)}
                  className="text-[11px] font-semibold text-sky-300 hover:underline"
                >
                  {showMotionPreview ? 'Hide Motion Stage Preview' : 'Show Motion Stage Preview'}
                </button>
              </div>
              {showMotionPreview && (
                <LabMotionStage
                  slides={parseLabSlides(slides)}
                  leftName={leftName}
                  leftRole={leftRole}
                  leftLine={leftLine}
                  rightName={rightName}
                  rightRole={rightRole}
                  rightLine={rightLine}
                  cta={cta}
                  audiogramTitle={audiogramTitle}
                  portrait={productName || sentence}
                />
              )}
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                  <div className="font-bold text-white">Talking Photo &amp; Avatar Looks</div>
                  <input type="file" accept="image/*" disabled={busy} className="w-full text-[11px]" onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    void run('Talking photo', async () => {
                      const imageDataUrl = await fileToDataUrl(file);
                      const res = await studioFetch<any>('/video/talking-photo', { method: 'POST', body: JSON.stringify({ imageDataUrl, scriptText: active?.scriptText || LAB_TOPICS.talking }) });
                      if (res.asset?.url) setClipUrl(res.asset.url);
                      const mouth = res.mouth || 'still image plus voice';
                      onMessage(String(mouth).includes('still') ? `${mouth}. The camera pans across the portrait.` : mouth);
                    });
                  }} />
                  <input value={sentence} onChange={(e) => setSentence(e.target.value)} className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                  <input value={productName} onChange={(e) => setProductName(e.target.value)} placeholder="Product name" className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                  <div className="flex flex-wrap gap-1">
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run('Avatar', async () => {
                      const res = await studioFetch<any>('/video/avatars', { method: 'POST', body: JSON.stringify({ kind: 'sentence', sentence }) });
                      if (res.motionUrl) setClipUrl(res.motionUrl);
                      onMessage(res.avatar?.tags?.label || 'Presenter saved.');
                    })}>From sentence</button>
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run('Product avatar', async () => {
                      const res = await studioFetch<any>('/video/avatars', { method: 'POST', body: JSON.stringify({ kind: 'product-name', productName }) });
                      if (res.motionUrl) setClipUrl(res.motionUrl);
                      onMessage(res.avatar?.tags?.label || 'Generated portrait.');
                    })}>From product</button>
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run('Look', async () => {
                      const res = await studioFetch<any>('/video/avatars', { method: 'POST', body: JSON.stringify({ kind: 'look', lookName: 'Campaign host' }) });
                      await studioFetch(`/video/avatars/${res.avatar.id}`, { method: 'PATCH', body: JSON.stringify({ favorite: true }) });
                      if (res.motionUrl) setClipUrl(res.motionUrl);
                      onMessage('Campaign host look saved and marked favorite.');
                    })}>Save look</button>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                  <div className="font-bold text-white">Two-Host Split Screen</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input value={leftName} onChange={(e) => setLeftName(e.target.value)} aria-label="Left host name" className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                    <input value={rightName} onChange={(e) => setRightName(e.target.value)} aria-label="Right host name" className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                    <input value={leftRole} onChange={(e) => setLeftRole(e.target.value)} aria-label="Left desk" className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                    <input value={rightRole} onChange={(e) => setRightRole(e.target.value)} aria-label="Right desk" className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                  </div>
                  <input value={leftLine} onChange={(e) => setLeftLine(e.target.value)} aria-label="Left line" className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                  <input value={rightLine} onChange={(e) => setRightLine(e.target.value)} aria-label="Right line" className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                  <button type="button" className="btn btn-sm primary" disabled={busy} onClick={() => void run('Two host', async () => {
                    const res = await studioFetch<any>('/video/two-host', { method: 'POST', body: JSON.stringify({ left: { name: leftName, role: leftRole, text: leftLine, voiceId: 'v_imperial_pro' }, right: { name: rightName, role: rightRole, text: rightLine, voiceId: 'v_creator_bright' } }) });
                    if (res.asset?.url) setClipUrl(res.asset.url);
                    onMessage(res.rendered?.note || `Two-host split screen rendered (${res.rendered?.durationSec}s).`);
                  })}>Export split screen</button>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                  <div className="font-bold text-white">Campaign Slides</div>
                  <textarea value={slides} onChange={(e) => setSlides(e.target.value)} rows={4} aria-label="Campaign slides" className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                  <button type="button" className="btn btn-sm primary" disabled={busy} onClick={() => void run('Slides', async () => {
                    const res = await studioFetch<any>('/video/slides', { method: 'POST', body: JSON.stringify({ slides: parseLabSlides(slides) }) });
                    if (res.asset?.url) setClipUrl(res.asset.url);
                    onMessage([`${res.rendered?.slides} slides rendered in ${res.rendered?.durationSec}s.`, ...(res.rendered?.notes || [])].join(' '));
                  })}>Export slides</button>
                </div>
              </div>
            </div>
          )}

          {/* GROUP 5: URL Ads & Batch */}
          {group === 'urls' && (
            <div className="grid gap-3 md:grid-cols-2">
              <label className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Finish a URL Video Ad</div>
                <input value={productUrl} onChange={(e) => setProductUrl(e.target.value)} placeholder="https://yourdomain.com/product" className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                <button type="button" className="btn btn-sm primary" disabled={busy || !productUrl.trim()} onClick={() => void run('URL ad', async () => {
                  const res = await studioFetch<any>('/video/url-to-ad/finish', { method: 'POST', body: JSON.stringify({ url: productUrl, productName: productName || undefined, musicId: 'soft-pad' }) });
                  if (res.project) onProject?.(res.project);
                  onMessage(res.musicNote || 'Saved product and exported video ad.');
                })}>Save product and render</button>
              </label>

              <label className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Batch URLs (up to 10, one per line)</div>
                <textarea value={batchUrls} onChange={(e) => setBatchUrls(e.target.value)} rows={3} placeholder="https://example.com/offer-1" className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-white" />
                <button type="button" className="btn btn-sm" disabled={busy || !batchUrls.trim()} onClick={() => void run('Batch', async () => {
                  const urls = batchUrls.split(/\n/).map((line) => line.trim()).filter(Boolean).slice(0, 10);
                  const res = await studioFetch<any>('/video/batch', { method: 'POST', body: JSON.stringify({ urls }) });
                  const bad = (res.results || []).filter((row: any) => !row.ok);
                  onMessage(`Processed ${(res.results || []).length} URL(s). Failed: ${bad.length}.`);
                })}>Run batch</button>
              </label>
            </div>
          )}

          {clipUrl && (
            <div className="pt-1 flex items-center gap-3">
              <video key={clipUrl} src={clipUrl} controls playsInline className="w-full max-w-[260px] rounded-lg border border-slate-700" />
              <button type="button" onClick={() => setClipUrl(null)} className="text-xs text-slate-400 hover:text-white">Dismiss clip</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
