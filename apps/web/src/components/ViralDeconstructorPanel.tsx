'use client';

import { useCallback, useEffect, useState } from 'react';
import { ViralTemplateLibrary } from '@/components/ViralTemplateLibrary';
import {
  viralDeconstructorApi,
  type ViralJob,
  type ViralKitSummary,
  type ViralVariation,
} from '@/lib/commandoApi';

type Surface = 'design-studio' | 'content-library' | 'content-hub' | 'engagement' | 'seo-tools';

const STEPS = ['Ingest', 'Study', 'Deconstruct', 'Captions', 'Kit', 'Variations'] as const;
const card: React.CSSProperties = { padding: 14, borderRadius: 12, border: '1px solid rgba(148,163,184,0.25)', background: 'rgba(15,23,42,0.3)', marginBottom: 14 };

const SURFACE_COPY: Record<Surface, { title: string; hint: string }> = {
  'design-studio': { title: 'Deconstruct viral image/URL', hint: 'Break a viral image into Words, Backgrounds and Characters and feed the parts to the canvas.' },
  'content-library': { title: 'Viral Format Studio — kit library', hint: 'Saved kits, components, variations and Drive links.' },
  'content-hub': { title: 'Replicate viral format', hint: 'Turn variations into draft posts with captions.' },
  engagement: { title: 'Deconstruct this viral post', hint: 'Study a viral post, build a puzzle-format kit, and plan variations.' },
  'seo-tools': { title: 'Viral Format Studio for SEO content', hint: 'Pick SEO-categorized viral templates and examples, or deconstruct a viral image into a reusable kit.' },
};

function errText(e: unknown): string {
  const err = e as { status?: number; message?: string };
  if (err?.status === 423) return 'Automation is frozen (423). Unfreeze to continue.';
  if (err?.status === 428) return 'Drive export needs explicit approval (428).';
  if (err?.status === 403) return 'This kit belongs to another tenant or campaign (403).';
  return err?.message || 'Request failed';
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the image'));
    reader.readAsDataURL(file);
  });
}

export function ViralKitCard({ kit, onOpen }: { kit: ViralKitSummary; onOpen?: (kitId: string) => void }) {
  return (
    <div data-testid="viral-kit-card" style={{ padding: 10, borderRadius: 10, border: '1px solid rgba(148,163,184,0.25)' }}>
      <strong>{kit.formatName}</strong>
      <div style={{ opacity: 0.8, fontSize: 12 }}>{kit.rootFolderName} · {kit.status} · {kit.variations} variations</div>
      {kit.drive?.link && <a href={kit.drive.link} target="_blank" rel="noreferrer">Drive kit</a>}
      {onOpen && <button type="button" className="btn" onClick={() => onOpen(kit.kitId)}>Open kit</button>}
    </div>
  );
}

export function ViralDeconstructorPanel({ surface = 'design-studio', label }: { surface?: Surface; label?: string }) {
  const copy = SURFACE_COPY[surface];
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [job, setJob] = useState<ViralJob | null>(null);
  const [kits, setKits] = useState<ViralKitSummary[]>([]);
  const [kitId, setKitId] = useState<string | null>(null);
  const [tree, setTree] = useState<Array<{ path: string; type: string }>>([]);
  const [part, setPart] = useState<'words' | 'backgrounds' | 'characters'>('words');
  const [components, setComponents] = useState<Record<string, unknown> | null>(null);
  const [variations, setVariations] = useState<ViralVariation[]>([]);
  const [sheets, setSheets] = useState<string[]>([]);
  const [plan, setPlan] = useState<Record<string, unknown> | null>(null);
  const [approveOpen, setApproveOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const refreshKits = useCallback(async () => {
    try {
      const r = await viralDeconstructorApi.listJobs();
      setKits(r.kits || []);
    } catch { /* strip stays quiet when signed out */ }
  }, []);
  useEffect(() => { refreshKits(); }, [refreshKits]);
  useEffect(() => {
    if (!approveOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setApproveOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [approveOpen]);

  const stepIndex = (() => {
    const s = job?.status || '';
    if (variations.length) return 5;
    if (s === 'kit_built' || kitId) return 4;
    if (s === 'needs_upload') return 0;
    return job ? 1 : -1;
  })();

  async function openKit(id: string) {
    setKitId(id);
    try {
      const k = await viralDeconstructorApi.getKit(id);
      setTree(k.kit?.tree || []);
      const c = await viralDeconstructorApi.listComponents(id, part);
      setComponents(c as unknown as Record<string, unknown>);
      const v = await viralDeconstructorApi.listVariations(id);
      setVariations(v.variations || []);
      setSheets(v.contactSheets || []);
    } catch (e) { setMsg(errText(e)); }
  }

  async function start() {
    setBusy(true); setMsg('');
    try {
      let body: Record<string, unknown>;
      if (file && file.size > 15 * 1024 * 1024) { setMsg('Image exceeds the 15 MB limit.'); setBusy(false); return; }
      if (file) body = { kind: 'upload', mimeType: file.type, fileName: file.name, bytesBase64: await fileToBase64(file), captionText: caption || undefined };
      else if (url.trim()) body = { kind: 'url', url: url.trim(), captionText: caption || undefined };
      else { setMsg('Upload an image or paste a public post URL.'); setBusy(false); return; }
      const r = await viralDeconstructorApi.startJob(body);
      setJob(r.job);
      if (r.status === 'needs_upload') setMsg(r.job?.message || 'Upload a screenshot and paste the caption.');
      if (r.kit?.kitId) await openKit(r.kit.kitId);
      await refreshKits();
    } catch (e) { setMsg(errText(e)); }
    setBusy(false);
  }

  async function showPart(p: 'words' | 'backgrounds' | 'characters') {
    setPart(p);
    if (!kitId) return;
    try { setComponents((await viralDeconstructorApi.listComponents(kitId, p)) as unknown as Record<string, unknown>); } catch (e) { setMsg(errText(e)); }
  }

  async function generate() {
    if (!kitId) return;
    setBusy(true);
    try {
      const r = await viralDeconstructorApi.generateVariations(kitId, { count: 35 });
      setVariations(r.variations || []);
      setSheets(r.contactSheets || []);
      await refreshKits();
    } catch (e) { setMsg(errText(e)); }
    setBusy(false);
  }

  async function planExport() {
    if (!kitId) return;
    try {
      const r = await viralDeconstructorApi.planDriveExport(kitId);
      setPlan(r.plan as unknown as Record<string, unknown>);
      setApproveOpen(true);
    } catch (e) { setMsg(errText(e)); }
  }

  async function exportApproved() {
    if (!kitId) return;
    setApproveOpen(false);
    try {
      const r = await viralDeconstructorApi.driveExport(kitId, true);
      if (r.status === 'drive_not_connected') setMsg('Google Drive is not connected. The local kit is kept; a zip fallback is available from the kit.');
      else setMsg(r.status === 'exported' ? 'Drive kit exported and verified.' : String(r.status));
      await refreshKits();
    } catch (e) { setMsg(errText(e)); }
  }

  async function downloadZip() {
    if (!kitId) return;
    try {
      const r = await viralDeconstructorApi.downloadKitZip(kitId);
      const bin = atob(r.zip.bytesBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'application/zip' });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = r.zip.fileName || 'format-kit.zip';
      a.click();
      URL.revokeObjectURL(href);
      setMsg('Downloaded the local zip fallback. Nothing was written to Google Drive.');
    } catch (e) { setMsg(errText(e)); }
  }

  async function handoff(to: 'library' | 'design' | 'create' | 'scheduler') {
    if (!kitId) return;
    try {
      const r = await viralDeconstructorApi.handoff(kitId, to);
      setMsg('Sent ' + (r.drafts?.length || 0) + ' draft(s) to ' + to + '. Nothing was published or scheduled.');
    } catch (e) { setMsg(errText(e)); }
  }

  return (
    <section data-testid="viral-deconstructor-panel" data-surface={surface} style={card}>
      <h3 style={{ marginTop: 0 }}>{label || copy.title}</h3>
      <p style={{ opacity: 0.85, marginTop: 0 }}>{copy.hint}</p>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) setFile(f); }}
        style={{ border: '1px dashed rgba(148,163,184,0.5)', borderRadius: 10, padding: 12, marginBottom: 8 }}
      >
        <label>
          Drop a viral image or choose a file{' '}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/heic" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        {file && <div style={{ fontSize: 12 }}>{file.name}</div>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input aria-label="Viral post URL" placeholder="https:// public post URL" value={url} onChange={(e) => setUrl(e.target.value)} style={{ flex: '1 1 260px' }} />
        <input aria-label="Caption" placeholder="Caption (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} style={{ flex: '1 1 220px' }} />
        <button type="button" className="btn primary" disabled={busy} onClick={start}>Deconstruct</button>
      </div>
      <ol style={{ display: 'flex', gap: 8, flexWrap: 'wrap', listStyle: 'none', padding: 0, fontSize: 12 }}>
        {STEPS.map((s, i) => (
          <li key={s} style={{ padding: '2px 8px', borderRadius: 999, background: i <= stepIndex ? 'rgba(56,189,248,0.25)' : 'rgba(148,163,184,0.15)' }}>{s}</li>
        ))}
      </ol>
      {msg && <p role="status">{msg}</p>}

      {job?.study && (
        <div>
          <h4>Format blueprint: {job.study.formatName}</h4>
          <p>Hook: {job.study.hook?.text} · Family: {job.study.formatFamily}</p>
          <p>Comment trigger: {job.study.commentTrigger}</p>
        </div>
      )}
      {job?.captionBlueprint && (
        <div>
          <h4>Caption blueprint</h4>
          <p>{(job.captionBlueprint.structure || []).join(' → ')} · {job.captionBlueprint.spacerPattern}</p>
        </div>
      )}

      {kitId && (
        <div>
          <div role="tablist" aria-label="Kit components" style={{ display: 'flex', gap: 6 }}>
            {(['words', 'backgrounds', 'characters'] as const).map((p) => (
              <button key={p} type="button" role="tab" aria-selected={part === p} className={'btn ' + (part === p ? 'primary' : '')} onClick={() => showPart(p)}>
                {p[0].toUpperCase() + p.slice(1)}
              </button>
            ))}
          </div>
          {components && <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, maxHeight: 220, overflow: 'auto' }}>{JSON.stringify((components as { metadata?: unknown }).metadata ?? components, null, 2)}</pre>}
          <h4>Kit tree</h4>
          <ul style={{ fontSize: 12 }}>
            {tree.map((t) => <li key={t.path}>{JSON.stringify(t.path)}{t.type === 'dir' ? '/' : ''}</li>)}
          </ul>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn" disabled={busy} onClick={generate}>Generate variations</button>
            <button type="button" className="btn" onClick={planExport}>Plan Drive export</button>
            <button type="button" className="btn" onClick={downloadZip}>Download zip</button>
            <button type="button" className="btn" onClick={() => handoff('library')}>Send to Library</button>
            <button type="button" className="btn" onClick={() => handoff('design')}>Send to Design Studio</button>
            <button type="button" className="btn" onClick={() => handoff('create')}>Send to Create</button>
            <button type="button" className="btn" onClick={() => handoff('scheduler')}>Send to Scheduler</button>
          </div>
        </div>
      )}

      {variations.length > 0 && (
        <div>
          <h4>Variations ({variations.length})</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
            {variations.map((v) => (
              <div key={v.id} style={{ fontSize: 12, padding: 8, borderRadius: 8, border: '1px solid rgba(148,163,184,0.2)' }}>
                <strong>{v.file}</strong>
                <div>{v.hook}</div>
                <div>{v.status} · QA {v.qa?.score ?? '-'}</div>
              </div>
            ))}
          </div>
          {sheets.length > 0 && <p style={{ fontSize: 12 }}>Contact sheets: {sheets.join(', ')}</p>}
        </div>
      )}

      {approveOpen && plan && (
        <div role="dialog" aria-modal="true" aria-label="Approve Drive export" style={{ ...card, borderColor: 'rgba(56,189,248,0.6)' }}>
          <h4>Approve Google Drive export?</h4>
          <p>Folder: {String(plan.rootFolder && (plan.rootFolder as { name?: string }).name || '')} · files: {String(plan.fileCount ?? '')}</p>
          <p>Nothing is written to Drive until you approve.</p>
          <button type="button" className="btn primary" onClick={exportApproved}>Export to Drive</button>
          <button type="button" className="btn" onClick={() => setApproveOpen(false)}>Cancel</button>
        </div>
      )}

      <ViralTemplateLibrary surface={surface} />

      {kits.length > 0 && (
        <div>
          <h4>Saved kits</h4>
          <div style={{ display: 'grid', gap: 8 }}>
            {kits.slice(0, 8).map((k) => <ViralKitCard key={k.kitId} kit={k} onOpen={openKit} />)}
          </div>
        </div>
      )}
    </section>
  );
}

export default ViralDeconstructorPanel;
