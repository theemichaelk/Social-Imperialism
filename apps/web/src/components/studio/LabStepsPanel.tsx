'use client';

import React, { useState } from 'react';
import { studioFetch } from '@/lib/studioApi';
import LabMotionStage, { LAB_TOPICS, parseLabSlides } from '@/components/studio/LabMotionStage';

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

  return (
    <div className="rounded-xl border border-slate-800 bg-[#050a14] p-4 space-y-4">
      <h3 className="text-sm font-bold text-white">Lab tools</h3>
      <p className="text-xs text-slate-400">These use the same export as Render. A missing music file or lip-sync key is named on screen. Nothing is invented.</p>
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

      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-xs text-slate-300 space-y-1">
          <span>Silence pace on an upload. Tight is the default.</span>
          <select value={pace} onChange={(e) => setPace(e.target.value)} className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white">
            <option value="off">Off</option>
            <option value="natural">Natural</option>
            <option value="tight">Tight</option>
            <option value="extreme">Extreme</option>
          </select>
          <input type="file" accept="video/*" disabled={busy} onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            void run('Silence', async () => {
              const dataUrl = await fileToDataUrl(file);
              const res = await studioFetch<any>('/video/silence', { method: 'POST', body: JSON.stringify({ dataUrl, pace }) });
              onMessage(res.cut?.note || `${pace} export is ${res.cut?.finalSec}s. The original was ${res.cut?.originalSec}s.`);
            });
          }} />
        </label>

        <div className="text-xs text-slate-300 space-y-1">
          <div>Retakes from the transcript. Nothing is cut until you confirm.</div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Retakes', async () => {
              const res = await studioFetch<any>(`/video/projects/${active!.id}/retakes`, { method: 'POST', body: '{}' });
              setTakes(res.takes || []);
              setRetakeNote(res.note || '');
              onMessage(res.note || `Found ${(res.takes || []).length} lines.`);
            })}>List retakes</button>
            <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Cancel', async () => {
              const res = await studioFetch<any>(`/video/projects/${active!.id}/retakes/apply`, { method: 'POST', body: JSON.stringify({ confirm: false }) });
              onMessage(res.note || 'Nothing was cut.');
            })}>Cancel</button>
            <button type="button" className="btn btn-sm primary" disabled={!active || busy} onClick={() => void run('Confirm', async () => {
              const dropIds = (takes || []).filter((t) => t.isRetake).map((t) => t.id);
              const res = await studioFetch<any>(`/video/projects/${active!.id}/retakes/apply`, { method: 'POST', body: JSON.stringify({ confirm: true, dropIds }) });
              if (res.project) onProject?.(res.project);
              onMessage(`Removed ${res.removed || 0} repeated line(s) from the transcript.`);
            })}>Confirm cut</button>
          </div>
          {retakeNote && <p>{retakeNote}</p>}
          {takes && takes.map((take) => (
            <p key={take.id}>{take.isRetake ? 'Repeat' : 'Keep'}: {take.text}</p>
          ))}
        </div>

        <label className="text-xs text-slate-300 space-y-1">
          <span>Audiogram from MP3 or WAV. The title is the growth story.</span>
          <input value={audiogramTitle} onChange={(e) => setAudiogramTitle(e.target.value)} className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <input type="file" accept="audio/*" disabled={busy} onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            void run('Audiogram', async () => {
              const dataUrl = await fileToDataUrl(file);
              const res = await studioFetch<any>('/video/audiogram', { method: 'POST', body: JSON.stringify({ dataUrl, title: audiogramTitle, scriptText: active?.scriptText || '' }) });
              if (res.asset?.url) setClipUrl(res.asset.url);
              onMessage(`Audiogram “${audiogramTitle}” is ${res.rendered?.durationSec}s. The upload was ${res.rendered?.sourceSec}s. ${res.rendered?.caption === 'script' ? 'The open script is on the frame.' : 'No script was open, so the frame says the bars follow the upload.'}`);
            });
          }} />
        </label>

        <label className="text-xs text-slate-300 space-y-1">
          <span>Cut one upload into shorts. Use start-end pairs, one per line, like 0-5 and 5-10.</span>
          <textarea id="shortRanges" rows={2} className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" defaultValue={'0-4\n4-8'} />
          <input type="file" accept="video/*" disabled={busy} onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const raw = (document.getElementById('shortRanges') as HTMLTextAreaElement)?.value || '';
            const clips = raw.split(/\n/).map((line) => line.split('-').map(Number)).filter((pair) => pair.length === 2 && pair[1] > pair[0]).map((pair, i) => ({ start: pair[0], end: pair[1], title: `Short ${i + 1}` }));
            void run('Shorts', async () => {
              const dataUrl = await fileToDataUrl(file);
              const res = await studioFetch<any>('/video/clip-shorts', { method: 'POST', body: JSON.stringify({ dataUrl, clips }) });
              const failed = (res.clips || []).filter((c: any) => !c.ok).length;
              onMessage(`Made ${(res.clips || []).filter((c: any) => c.ok).length} short(s). Failed clips: ${failed}. Upload kept: ${res.sourceKept ? 'yes' : 'no'}.`);
            });
          }} />
        </label>

        <div className="text-xs text-slate-300 space-y-1">
          <div>Second-language captions and a network caption</div>
          <input value={language} onChange={(e) => setLanguage(e.target.value)} className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Translate', async () => {
            const res = await studioFetch<any>(`/video/projects/${active!.id}/translate`, { method: 'POST', body: JSON.stringify({ language }) });
            const t = res.translation;
            onMessage(t?.skipped ? t.note : `Original and ${t.language} are saved on this project.`);
          })}>Translate captions</button>
          <input value={platform} onChange={(e) => setPlatform(e.target.value)} className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Caption', async () => {
            const res = await studioFetch<any>(`/video/projects/${active!.id}/network-caption`, { method: 'POST', body: JSON.stringify({ platform }) });
            const text = res.networkCaption?.text || '';
            if (text) await navigator.clipboard.writeText(text);
            onMessage(res.networkCaption?.skipped ? res.networkCaption.note : 'Network caption copied.');
          })}>Rewrite and copy</button>
        </div>

        <div className="text-xs text-slate-300 space-y-1">
          <div>Render progress that survives a refresh</div>
          <button type="button" className="btn btn-sm primary" disabled={!active || busy} onClick={() => void run('Render job', async () => {
            const res = await studioFetch<any>(`/video/projects/${active!.id}/render-async`, { method: 'POST', body: '{}' });
            onMessage(`Job ${res.job?.id} is ${res.job?.status}.`);
            const listed = await studioFetch<any>('/video/jobs');
            setJobs(listed.jobs || []);
          })}>Start render job</button>
          <button type="button" className="btn btn-sm" onClick={() => void run('Jobs', async () => {
            const listed = await studioFetch<any>('/video/jobs');
            setJobs(listed.jobs || []);
            onMessage(`${(listed.jobs || []).length} job(s) listed.`);
          })}>Refresh jobs</button>
          {jobs.map((job) => <p key={job.id}>{job.status} · {job.id}</p>)}
        </div>

        <div className="text-xs text-slate-300 space-y-1">
          <div>Title burned into the export, with undo</div>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title on the frame" className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Title', async () => {
            const res = await studioFetch<any>(`/video/projects/${active!.id}/title`, { method: 'POST', body: JSON.stringify({ title }) });
            onProject?.(res.project);
            onMessage('Title saved. Render to burn it in.');
          })}>Set title</button>
          <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Undo', async () => {
            const res = await studioFetch<any>(`/video/projects/${active!.id}/title/undo`, { method: 'POST', body: '{}' });
            onProject?.(res.project);
            onMessage(res.project?.title ? `Title is back to ${res.project.title}.` : 'Title cleared. The next render leaves it off the frame.');
          })}>Undo title</button>
        </div>

        <div className="text-xs text-slate-300 space-y-1">
          <div>Music under the voice, and the end card</div>
          <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Music', async () => {
            const res = await studioFetch<any>(`/video/projects/${active!.id}/bed`, { method: 'POST', body: JSON.stringify({ musicId: 'soft-pad' }) });
            onProject?.(res.project);
            onMessage(res.musicNote || 'Soft pad will sit under the voice on the next render.');
          })}>Use soft pad</button>
          <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('No music', async () => {
            const res = await studioFetch<any>(`/video/projects/${active!.id}/bed`, { method: 'POST', body: JSON.stringify({ musicId: 'none' }) });
            onProject?.(res.project);
            onMessage('No music bed. The next render is voice only.');
          })}>No bed</button>
          <input value={cta} onChange={(e) => setCta(e.target.value)} className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('End card', async () => {
            const next = !endOn;
            setEndOn(next);
            const res = await studioFetch<any>(`/video/projects/${active!.id}/end-card`, { method: 'POST', body: JSON.stringify({ enabled: next, cta }) });
            onProject?.(res.project);
            onMessage(next ? 'End card will play after the edit.' : 'End card is off. The main edit is unchanged.');
          })}>{endOn ? 'Turn end card off' : 'Turn end card on'}</button>
        </div>

        <div className="text-xs text-slate-300 space-y-1">
          <div>Stock still on this project</div>
          <input value={stockQuery} onChange={(e) => setStockQuery(e.target.value)} className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <button type="button" className="btn btn-sm" disabled={!active || busy} onClick={() => void run('Still', async () => {
            const res = await studioFetch<any>(`/video/projects/${active!.id}/still`, { method: 'POST', body: JSON.stringify({ query: stockQuery }) });
            onProject?.(res.project);
            onMessage('Still saved. Render to see it in the video.');
          })}>Place first result</button>
        </div>

        <label className="text-xs text-slate-300 space-y-1">
          <span>Talking photo. Without a lip-sync result the screen says still image plus voice.</span>
          <input type="file" accept="image/*" disabled={busy} onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            void run('Talking photo', async () => {
              const imageDataUrl = await fileToDataUrl(file);
              const res = await studioFetch<any>('/video/talking-photo', { method: 'POST', body: JSON.stringify({ imageDataUrl, scriptText: active?.scriptText || LAB_TOPICS.talking }) });
              if (res.asset?.url) setClipUrl(res.asset.url);
              const mouth = res.mouth || 'still image plus voice';
              onMessage(String(mouth).includes('still') ? `${mouth}. The picture pans across the still.` : mouth);
            });
          }} />
        </label>

        <div className="text-xs text-slate-300 space-y-1">
          <div>Avatar rows the lab can select</div>
          <input value={sentence} onChange={(e) => setSentence(e.target.value)} className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <input value={productName} onChange={(e) => setProductName(e.target.value)} placeholder="Product name" className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run('Avatar', async () => {
            const res = await studioFetch<any>('/video/avatars', { method: 'POST', body: JSON.stringify({ kind: 'sentence', sentence }) });
            if (res.motionUrl) setClipUrl(res.motionUrl);
            onMessage(res.avatar?.tags?.label || 'Presenter saved.');
          })}>From a sentence</button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run('Product avatar', async () => {
            const res = await studioFetch<any>('/video/avatars', { method: 'POST', body: JSON.stringify({ kind: 'product-name', productName }) });
            if (res.motionUrl) setClipUrl(res.motionUrl);
            onMessage(res.avatar?.tags?.label || 'Generated portrait from a name.');
          })}>From a product name</button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run('Look', async () => {
            const res = await studioFetch<any>('/video/avatars', { method: 'POST', body: JSON.stringify({ kind: 'look', lookName: 'Campaign host' }) });
            await studioFetch(`/video/avatars/${res.avatar.id}`, { method: 'PATCH', body: JSON.stringify({ favorite: true }) });
            if (res.motionUrl) setClipUrl(res.motionUrl);
            onMessage('Campaign host look saved and marked favorite.');
          })}>Save a favorite look</button>
          <input type="file" accept="image/*" disabled={busy} onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            void run('Upload avatar', async () => {
              const imageDataUrl = await fileToDataUrl(file);
              const res = await studioFetch<any>('/video/avatars', { method: 'POST', body: JSON.stringify({ kind: 'upload', imageDataUrl }) });
              onMessage(res.avatar?.tags?.label || 'Photo saved.');
            });
          }} />
        </div>

        <div className="text-xs text-slate-300 space-y-1">
          <div>Two desks. Alex on the campaign brief. Maya on the lab.</div>
          <input value={leftName} onChange={(e) => setLeftName(e.target.value)} aria-label="Left host name" className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <input value={leftRole} onChange={(e) => setLeftRole(e.target.value)} aria-label="Left desk" className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <input value={leftLine} onChange={(e) => setLeftLine(e.target.value)} aria-label="Left line" className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <input value={rightName} onChange={(e) => setRightName(e.target.value)} aria-label="Right host name" className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <input value={rightRole} onChange={(e) => setRightRole(e.target.value)} aria-label="Right desk" className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <input value={rightLine} onChange={(e) => setRightLine(e.target.value)} aria-label="Right line" className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run('Two host', async () => {
            const res = await studioFetch<any>('/video/two-host', { method: 'POST', body: JSON.stringify({ left: { name: leftName, role: leftRole, text: leftLine, voiceId: 'v_imperial_pro' }, right: { name: rightName, role: rightRole, text: rightLine, voiceId: 'v_creator_bright' } }) });
            if (res.asset?.url) setClipUrl(res.asset.url);
            onMessage(res.rendered?.note || `Two-host video is ${res.rendered?.durationSec}s. Labels: ${(res.rendered?.labels || []).join(', ')}.`);
          })}>Export split screen</button>
        </div>

        <div className="text-xs text-slate-300 space-y-1">
          <div>Campaign slides. Title, then a bar, then the line.</div>
          <textarea value={slides} onChange={(e) => setSlides(e.target.value)} rows={4} aria-label="Campaign slides" className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run('Slides', async () => {
            const res = await studioFetch<any>('/video/slides', { method: 'POST', body: JSON.stringify({ slides: parseLabSlides(slides) }) });
            if (res.asset?.url) setClipUrl(res.asset.url);
            onMessage([`${res.rendered?.slides} slides in ${res.rendered?.durationSec}s.`, ...(res.rendered?.notes || [])].join(' '));
          })}>Export slides</button>
        </div>

        <label className="text-xs text-slate-300 space-y-1">
          <span>Finish a URL ad. Optional photo. Soft pad if you want music.</span>
          <input value={productUrl} onChange={(e) => setProductUrl(e.target.value)} placeholder="https://example.com" className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <button type="button" className="btn btn-sm primary" disabled={busy || !productUrl.trim()} onClick={() => void run('URL ad', async () => {
            const res = await studioFetch<any>('/video/url-to-ad/finish', { method: 'POST', body: JSON.stringify({ url: productUrl, productName: productName || undefined, musicId: 'soft-pad' }) });
            if (res.project) onProject?.(res.project);
            onMessage(res.musicNote || `Saved the product and exported the ad.`);
          })}>Save product and render</button>
        </label>

        <label className="text-xs text-slate-300 space-y-1">
          <span>Batch, up to 10 URLs. One per line.</span>
          <textarea value={batchUrls} onChange={(e) => setBatchUrls(e.target.value)} rows={3} className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-white" />
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run('Batch', async () => {
            const urls = batchUrls.split(/\n/).map((line) => line.trim()).filter(Boolean).slice(0, 10);
            const res = await studioFetch<any>('/video/batch', { method: 'POST', body: JSON.stringify({ urls }) });
            const bad = (res.results || []).filter((row: any) => !row.ok);
            onMessage(`${(res.results || []).length} URL(s). Failed: ${bad.length}.`);
          })}>Run batch</button>
        </label>
      </div>
      {clipUrl && (
        <video key={clipUrl} src={clipUrl} controls playsInline className="w-full max-w-xs rounded-lg border border-slate-700" />
      )}
    </div>
  );
}
