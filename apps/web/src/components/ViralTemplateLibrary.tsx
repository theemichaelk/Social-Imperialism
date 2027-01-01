'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  viralTemplateLibraryApi,
  type ViralTemplate,
  type ViralTemplateRecommendation,
} from '@/lib/commandoApi';

const FIRST_CLASS = ['seo', 'geo', 'aeo', 'ai', 'news', 'puzzles', 'quotes', 'lead-magnet', 'sports', 'startups', 'faith', 'business', 'humor', 'lifestyle'];
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

const box: React.CSSProperties = { padding: 12, borderRadius: 10, border: '1px solid rgba(148,163,184,0.25)', marginTop: 12 };
const chip = (active: boolean): React.CSSProperties => ({
  padding: '3px 10px', borderRadius: 999, fontSize: 12, cursor: 'pointer',
  border: '1px solid ' + (active ? 'rgba(56,189,248,0.8)' : 'rgba(148,163,184,0.35)'),
  background: active ? 'rgba(56,189,248,0.25)' : 'transparent', color: 'inherit',
});
const badge: React.CSSProperties = { fontSize: 11, padding: '1px 7px', borderRadius: 999, background: 'rgba(148,163,184,0.18)' };

export function categoryLabel(c: string): string {
  if (c === 'seo' || c === 'ai' || c === 'geo' || c === 'aeo') return c.toUpperCase();
  return c.split('-').map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('-');
}

function libErr(e: unknown): string {
  const err = e as { status?: number; message?: string };
  if (err?.status === 423) return 'Automation is frozen (423). Unfreeze to change the template library.';
  if (err?.status === 403) return 'This template belongs to another tenant or campaign (403).';
  if (err?.status === 413) return 'Image exceeds the 15 MB limit (413).';
  if (err?.status === 415) return 'That file is not a PNG, JPEG, WebP or HEIC image (415).';
  if (err?.status === 400) return err?.message || 'The request was rejected (400).';
  return err?.message || 'Template library request failed';
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the image'));
    reader.readAsDataURL(file);
  });
}

function parseCategories(s: string): string[] {
  return s.split(',').map((c) => c.trim()).filter(Boolean);
}

export function ViralTemplateLibrary({ surface, defaultCategory }: { surface?: string; defaultCategory?: string }) {
  const initial = defaultCategory || (surface === 'seo-tools' ? 'seo' : 'all');
  const [category, setCategory] = useState<string>(initial);
  const [search, setSearch] = useState('');
  const [topic, setTopic] = useState('');
  const [templates, setTemplates] = useState<ViralTemplate[]>([]);
  const [categories, setCategories] = useState<string[]>(FIRST_CLASS);
  const [recs, setRecs] = useState<ViralTemplateRecommendation[] | null>(null);
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [uploadFor, setUploadFor] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCats, setUploadCats] = useState('');
  const [editCats, setEditCats] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const r = await viralTemplateLibraryApi.list({
        category: category !== 'all' ? category : undefined,
        search: search.trim() || undefined,
        topic: topic.trim() || undefined,
      });
      setTemplates(r.templates || []);
      if (Array.isArray(r.categories) && r.categories.length) setCategories(r.categories);
      setRecs(r.recommendations || null);
    } catch (e) {
      setMsg(libErr(e));
    }
    setLoading(false);
  }, [category, search, topic]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!uploadFor) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setUploadFor(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [uploadFor]);

  const chips = useMemo(() => {
    const first = FIRST_CLASS.filter((c) => categories.includes(c));
    const custom = categories.filter((c) => !FIRST_CLASS.includes(c)).sort();
    return [...first, ...custom];
  }, [categories]);

  function startUpload(t: ViralTemplate) {
    setUploadFor(t.templateId);
    setUploadFile(null);
    setUploadCats(category !== 'all' ? category : t.categories.join(', '));
    setEditCats(t.categories.join(', '));
    setMsg('');
  }

  async function submitExample(templateId: string) {
    if (!uploadFile) { setMsg('Choose an example image to upload.'); return; }
    if (uploadFile.size > MAX_UPLOAD_BYTES) { setMsg('Image exceeds the 15 MB limit.'); return; }
    setBusy(true);
    try {
      const cats = parseCategories(uploadCats);
      const r = await viralTemplateLibraryApi.addExample(templateId, {
        bytesBase64: await fileToBase64(uploadFile),
        mimeType: uploadFile.type || undefined,
        fileName: uploadFile.name,
        categories: cats,
      });
      const wanted = parseCategories(editCats);
      const current = r.template?.categories || [];
      const changed = wanted.length !== current.length || wanted.some((c) => !current.map((x) => x.toLowerCase()).includes(c.toLowerCase()));
      if (changed) await viralTemplateLibraryApi.assignCategories(templateId, wanted, 'replace');
      setMsg(r.duplicate ? 'That example image was already attached; categories were updated.' : 'Example image added' + (cats.length ? ' under ' + cats.join(', ') : '') + '.');
      setUploadFor(null);
      setUploadFile(null);
      await refresh();
    } catch (e) { setMsg(libErr(e)); }
    setBusy(false);
  }

  async function saveCategories(templateId: string) {
    setBusy(true);
    try {
      const r = await viralTemplateLibraryApi.assignCategories(templateId, parseCategories(editCats), 'replace');
      setMsg('Categories updated: ' + (r.categories.join(', ') || '(none)'));
      await refresh();
    } catch (e) { setMsg(libErr(e)); }
    setBusy(false);
  }

  return (
    <div data-testid="viral-template-library" data-surface={surface} style={box}>
      <h4 style={{ margin: '0 0 4px' }}>Categorized Viral Template Library</h4>
      <p style={{ opacity: 0.8, marginTop: 0, fontSize: 13 }}>
        Verified viral format kits grouped by category. Filter by SEO, AI, News and more, or describe a topic to get recommendations.
      </p>
      <div role="group" aria-label="Template categories" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        <button type="button" aria-pressed={category === 'all'} style={chip(category === 'all')} onClick={() => setCategory('all')}>All</button>
        {chips.map((c) => (
          <button key={c} type="button" aria-pressed={category === c} style={chip(category === c)} onClick={() => setCategory(c)}>{categoryLabel(c)}</button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <input className="input" aria-label="Search templates" placeholder="Search templates" value={search} onChange={(e) => setSearch(e.target.value)} style={{ flex: '1 1 200px' }} />
        <input className="input" aria-label="Topic for recommendations" placeholder="Topic, e.g. SEO keywords for dentists" value={topic} onChange={(e) => setTopic(e.target.value)} style={{ flex: '1 1 240px' }} />
      </div>
      {msg && <p role="status" style={{ fontSize: 13 }}>{msg}</p>}
      {loading && <p style={{ fontSize: 12, opacity: 0.7 }}>Loading templates…</p>}
      {!loading && templates.length === 0 && <p style={{ fontSize: 13 }}>No templates match this filter.</p>}

      {recs && recs.length > 0 && (
        <p style={{ fontSize: 12 }} data-testid="viral-template-recommendations">
          Recommended for this topic: {recs.map((r) => r.formatName + ' (' + r.score + ')').join(' · ')}
        </p>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
        {templates.map((t) => {
          const open = openId === t.templateId;
          return (
            <article key={t.templateId} data-testid="viral-template-card" style={{ padding: 10, borderRadius: 10, border: '1px solid rgba(148,163,184,0.25)', overflow: 'hidden', minWidth: 0 }}>
              <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 6 }}>
                {t.examples.slice(0, 3).map((ex) => (
                  ex.previewDataUrl
                    ? <img key={ex.exampleId} src={ex.previewDataUrl} alt={(ex.gold ? 'Gold example: ' : 'Example: ') + ex.fileName} style={{ width: 72, height: 90, flexShrink: 0, objectFit: 'cover', borderRadius: 6, border: ex.gold ? '2px solid #f0b83a' : '1px solid rgba(148,163,184,0.3)' }} />
                    : (
                      <div
                        key={ex.exampleId}
                        title={ex.fileName}
                        style={{
                          width: 72,
                          height: 90,
                          flexShrink: 0,
                          overflow: 'hidden',
                          borderRadius: 6,
                          background: 'rgba(148,163,184,0.12)',
                          border: '1px solid rgba(148,163,184,0.25)',
                          fontSize: 9,
                          lineHeight: 1.25,
                          padding: 6,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          textAlign: 'center',
                          wordBreak: 'break-word',
                          color: '#cbd5e1',
                        }}
                      >
                        <span style={{ display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {ex.fileName}
                        </span>
                      </div>
                    )
                ))}
                {t.examples.length === 0 && <div style={{ fontSize: 12, opacity: 0.7 }}>No example images yet</div>}
              </div>
              <strong style={{ fontSize: 14 }}>{t.formatName}</strong>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', margin: '4px 0' }}>
                {t.categories.map((c) => <span key={c} style={badge}>{categoryLabel(c)}</span>)}
                {t.hasGoldExample && <span style={{ ...badge, background: 'rgba(240,184,58,0.25)' }}>Gold example</span>}
                {t.drive?.link && (
                  <a href={t.drive.link} target="_blank" rel="noreferrer" style={badge} title={t.drive.folderName || 'Drive kit'}>Drive kit ↗</a>
                )}
              </div>
              <div style={{ fontSize: 12, opacity: 0.75 }}>{t.exampleCount} example{t.exampleCount === 1 ? '' : 's'}{t.builtIn ? ' · verified kit' : ''}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                <button type="button" className="btn" aria-expanded={open} onClick={() => setOpenId(open ? null : t.templateId)}>{open ? 'Hide specs' : '3-layer specs'}</button>
                <button type="button" className="btn" onClick={() => startUpload(t)}>Upload Example Image + Assign Category</button>
              </div>
              {open && (
                <div style={{ fontSize: 12, marginTop: 6 }}>
                  <div><strong>Words</strong> ({JSON.stringify(t.layers?.words?.folder || 'Words')}): {t.layers?.words?.summary || '—'}</div>
                  {(t.layers?.words?.formulas || []).slice(0, 3).map((f) => <div key={f} style={{ opacity: 0.8 }}>· {f}</div>)}
                  <div><strong>Background</strong> ({JSON.stringify(t.layers?.background?.folder || 'Background ')}): {t.layers?.background?.summary || '—'}</div>
                  <div><strong>Character</strong> ({JSON.stringify(t.layers?.character?.folder || 'Character ')}): {t.layers?.character?.summary || '—'}</div>
                  {(t.captionBlueprint?.formulas || []).length > 0 && <div><strong>Caption formulas:</strong> {(t.captionBlueprint?.formulas || []).slice(0, 2).join(' | ')}</div>}
                </div>
              )}
              {uploadFor === t.templateId && (
                <div style={{ marginTop: 8, padding: 8, borderRadius: 8, background: 'rgba(15,23,42,0.25)' }}>
                  <label style={{ fontSize: 12, display: 'block' }}>
                    Example image{' '}
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/heic" onChange={(e) => setUploadFile(e.target.files?.[0] || null)} />
                  </label>
                  <label style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
                    Example categories (comma-separated){' '}
                    <input className="input" aria-label="Example categories" value={uploadCats} onChange={(e) => setUploadCats(e.target.value)} placeholder="seo, ai" style={{ marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
                    Template categories (comma-separated){' '}
                    <input className="input" aria-label="Template categories" value={editCats} onChange={(e) => setEditCats(e.target.value)} style={{ marginTop: 4 }} />
                  </label>
                  <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                    <button type="button" className="btn primary" disabled={busy} onClick={() => submitExample(t.templateId)}>Save example</button>
                    <button type="button" className="btn" disabled={busy} onClick={() => saveCategories(t.templateId)}>Save categories only</button>
                    <button type="button" className="btn" onClick={() => setUploadFor(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

export default ViralTemplateLibrary;
