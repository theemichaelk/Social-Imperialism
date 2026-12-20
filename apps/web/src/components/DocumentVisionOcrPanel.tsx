'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@/lib/api';

type OcrMode = 'standard' | 'brand_doc' | 'competitor_teardown' | 'thumbnail_audit';

type OcrTable = {
  title: string;
  headers: string[];
  rows: string[][];
  markdown: string;
};

type OcrBlock = {
  id: string;
  type: string;
  text: string;
  bbox: number[];
  confidence: number;
};

type CompetitorTeardown = {
  hook: string;
  valueProp: string;
  cta: string;
  pricingSignals: string[];
  targetAudience: string;
  rewriteAngles: string[];
};

type ThumbnailAudit = {
  wordCount: number;
  estimatedTextCoveragePct: number;
  readabilityScore: number;
  safeZonePass: boolean;
  warnings: string[];
  recommendedFix: string;
};

type OcrScan = {
  id: string;
  fileName: string;
  mimeType: string;
  mode: OcrMode;
  engineTier: string;
  engineLabel: string;
  detectedLanguage: string;
  orientationDegrees: number;
  qualityScore: number;
  documentType: string;
  markdown: string;
  plainText: string;
  blocks: OcrBlock[];
  tables: OcrTable[];
  chunks?: string[];
  competitorTeardown?: CompetitorTeardown | null;
  thumbnailAudit?: ThumbnailAudit | null;
  durationMs: number;
  createdAt: string;
  sentToBrandAt?: string | null;
};

type OcrEngineStatus = {
  activeTier?: string;
  cloudVisionReady?: boolean;
  desktopLocalBridgeReady?: boolean;
  ramFootprintProfile?: string;
  maxPayloadMb?: number;
  supportedLanguages?: { code: string; label: string }[];
  stats?: {
    totalScans: number;
    totalTablesExtracted: number;
    totalBrandIngests: number;
    totalRepurposed: number;
  };
};

const MODES: { id: OcrMode; label: string; hint: string }[] = [
  { id: 'standard', label: 'Document & Tables', hint: 'PDFs, menus, flyers & tables to Markdown/JSON' },
  { id: 'brand_doc', label: 'Brand Knowledge Ingest', hint: 'Brand books & brochures chunked for RAG memory' },
  { id: 'competitor_teardown', label: 'Competitor Ad Teardown', hint: 'Extract hooks, CTAs, pricing & counter-angles' },
  { id: 'thumbnail_audit', label: 'Thumbnail Text Audit', hint: 'Check word density, coverage & 9:16 safe-zone' },
];

export function DocumentVisionOcrPanel({ defaultMode = 'standard' }: { defaultMode?: OcrMode }) {
  const [engineStatus, setEngineStatus] = useState<OcrEngineStatus | null>(null);
  const [mode, setMode] = useState<OcrMode>(defaultMode);
  const [languageHint, setLanguageHint] = useState('auto');
  const [pasteText, setPasteText] = useState('');
  const [selectedFile, setSelectedFile] = useState<{ name: string; mimeType: string; base64: string; sizeKb: number } | null>(null);
  const [scans, setScans] = useState<OcrScan[]>([]);
  const [activeScan, setActiveScan] = useState<OcrScan | null>(null);
  const [resultTab, setResultTab] = useState<'markdown' | 'tables' | 'blocks' | 'insights'>('markdown');
  const [repurposeFormat, setRepurposeFormat] = useState<'post' | 'carousel' | 'infographic_brief' | 'explainer_script' | 'counter_campaign'>('post');
  const [repurposePlatform, setRepurposePlatform] = useState('LinkedIn');
  const [repurposedOutput, setRepurposedOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [isErr, setIsErr] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadState = useCallback(async () => {
    try {
      const [stRes, listRes] = await Promise.all([
        invoke<OcrEngineStatus>('ocr-engine-status'),
        invoke<{ success?: boolean; scans?: OcrScan[] }>('ocr-list-scans', { limit: 15 }),
      ]);
      if (stRes) setEngineStatus(stRes);
      if (listRes?.success && Array.isArray(listRes.scans)) {
        setScans(listRes.scans);
        if (!activeScan && listRes.scans.length > 0) {
          setActiveScan(listRes.scans[0]);
        }
      }
    } catch { /* ignore */ }
  }, [activeScan]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  function handleFilePicked(file: File | null) {
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setIsErr(true);
      setStatusMsg('File exceeds the 12 MB safety cap. Compress or split the PDF first.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setSelectedFile({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64: result,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
      });
      setIsErr(false);
      setStatusMsg(`Loaded ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB) — ready to scan.`);
    };
    reader.readAsDataURL(file);
  }

  async function handleRunScan(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile && !pasteText.trim()) {
      setIsErr(true);
      setStatusMsg('Drop an image/PDF or paste document text/CSV to scan.');
      return;
    }
    setBusy(true);
    setIsErr(false);
    setRepurposedOutput('');
    setStatusMsg('Running 4-stage layout & OCR pipeline…');
    try {
      const res = await invoke<{ success?: boolean; scan?: OcrScan; error?: string }>('ocr-scan-document', {
        fileName: selectedFile?.name || `pasted-${mode}.txt`,
        mimeType: selectedFile?.mimeType || 'text/plain',
        fileBase64: selectedFile?.base64 || undefined,
        rawText: pasteText.trim() || undefined,
        mode,
        languageHint,
      });
      if (!res?.success || !res.scan) throw new Error(res?.error || 'OCR scan failed');
      setActiveScan(res.scan);
      if (res.scan.competitorTeardown || res.scan.thumbnailAudit) setResultTab('insights');
      else if (res.scan.tables?.length) setResultTab('tables');
      else setResultTab('markdown');
      setStatusMsg(
        `Parsed "${res.scan.fileName}" via ${res.scan.engineLabel} (${res.scan.detectedLanguage.toUpperCase()} · Quality ${res.scan.qualityScore}/100 · ${res.scan.tables?.length || 0} table(s)).`,
      );
      await loadState();
    } catch (err) {
      setIsErr(true);
      setStatusMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handlePushToBrand() {
    if (!activeScan) return;
    setBusy(true);
    setIsErr(false);
    try {
      const res = await invoke<{ success?: boolean; message?: string; error?: string }>('ocr-send-to-brand', {
        scanId: activeScan.id,
      });
      if (!res?.success) throw new Error(res?.error || 'Could not push to Brand Brain');
      setStatusMsg(res.message || 'Pushed into Brand Command Center & Imperial Smart Memory.');
      await loadState();
    } catch (err) {
      setIsErr(true);
      setStatusMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRepurpose() {
    if (!activeScan) return;
    setBusy(true);
    setIsErr(false);
    try {
      const res = await invoke<{ success?: boolean; content?: string; error?: string }>('ocr-repurpose-content', {
        scanId: activeScan.id,
        format: repurposeFormat,
        platform: repurposePlatform,
      });
      if (!res?.success || !res.content) throw new Error(res?.error || 'Repurpose failed');
      setRepurposedOutput(res.content);
      setStatusMsg(`Generated ${repurposeFormat.replace('_', ' ')} for ${repurposePlatform} from "${activeScan.fileName}".`);
      await loadState();
    } catch (err) {
      setIsErr(true);
      setStatusMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteScan(scanId: string) {
    try {
      await invoke('ocr-delete-scan', { scanId });
      if (activeScan?.id === scanId) setActiveScan(null);
      await loadState();
    } catch { /* ignore */ }
  }

  function handleCopyMarkdown() {
    if (!activeScan?.markdown) return;
    try {
      navigator.clipboard.writeText(activeScan.markdown);
      setStatusMsg('Copied clean Markdown to clipboard.');
      setIsErr(false);
    } catch { /* ignore */ }
  }

  function handleDownloadJson() {
    if (!activeScan) return;
    const blob = new Blob([JSON.stringify(activeScan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeScan.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}.ocr.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section
      aria-label="Imperial Document and Vision OCR Studio"
      className="card"
      style={{ borderColor: 'rgba(56, 189, 248, 0.32)', display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <span className="badge" style={{ color: '#38bdf8', marginBottom: 6, whiteSpace: 'normal', textAlign: 'left' }}>
            IMPERIAL DOCUMENT &amp; VISION OCR · 100+ LANGUAGES · LAYOUT &amp; TABLE PARSER
          </span>
          <h3 style={{ margin: '4px 0' }}>Document, PDF &amp; Screenshot Intelligence</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Drop any PDF brochure, restaurant menu, pricing sheet, competitor ad screenshot, or video thumbnail to extract clean Markdown, structured tables, RAG Brand Knowledge, or 1-click social campaigns.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className="badge" style={{ color: engineStatus?.desktopLocalBridgeReady ? '#34d399' : '#7dd3fc' }}>
            {engineStatus?.desktopLocalBridgeReady ? 'Desktop Local + Cloud Hybrid' : 'Cloud Vision Hybrid'}
          </span>
          <span className="badge" style={{ color: '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
            {engineStatus?.stats?.totalScans ?? scans.length} Scans
          </span>
        </div>
      </div>

      {/* Mode Selector */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="radiogroup" aria-label="OCR extraction mode">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`btn btn-sm ${mode === m.id ? 'primary' : ''}`}
            onClick={() => setMode(m.id)}
            title={m.hint}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Upload & Scan Form */}
      <form onSubmit={handleRunScan} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFilePicked(e.dataTransfer.files?.[0] || null);
            }}
            style={{
              border: '1px dashed rgba(56, 189, 248, 0.45)',
              borderRadius: 12,
              padding: 14,
              background: 'rgba(15, 23, 42, 0.55)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              justifyContent: 'center',
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 600, color: '#e2e8f0' }}>
              {selectedFile ? `${selectedFile.name} (${selectedFile.sizeKb} KB)` : 'Drop PNG, JPG, WEBP, PDF, or CSV (<= 12 MB)'}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                Choose File
              </button>
              {selectedFile && (
                <button type="button" className="btn btn-sm" onClick={() => setSelectedFile(null)}>
                  Clear File
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.md,.csv"
              style={{ display: 'none' }}
              onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
              Language Detection
              <select
                className="input"
                style={{ marginTop: 4 }}
                value={languageHint}
                onChange={(e) => setLanguageHint(e.target.value)}
              >
                {(engineStatus?.supportedLanguages || [{ code: 'auto', label: 'Auto-Detect (100+ Languages)' }, { code: 'en', label: 'English' }]).map((l) => (
                  <option key={l.code} value={l.code}>{l.label}</option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
              Or Paste Raw Text / Pricing CSV / Ad Copy
              <textarea
                rows={3}
                className="input"
                style={{ marginTop: 4, resize: 'vertical' }}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Paste flyer text, CSV pricing sheet, or ad copy for instant structured parsing…"
              />
            </label>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="submit" className="btn primary btn-sm" disabled={busy}>
            {busy ? 'Scanning Document…' : 'Run 4-Stage OCR Scan'}
          </button>
          <span style={{ fontSize: 11.5, color: '#94a3b8' }}>
            Memory-safe hybrid routing · No raw binaries persisted · 100% private workspace vault
          </span>
        </div>
      </form>

      {statusMsg && (
        <div
          role="status"
          aria-live="polite"
          className="post-card"
          style={{
            margin: 0,
            borderColor: isErr ? 'rgba(248, 113, 113, 0.5)' : 'rgba(16, 185, 129, 0.45)',
            color: isErr ? '#fca5a5' : '#a7f3d0',
            fontSize: 12.5,
          }}
        >
          {statusMsg}
        </div>
      )}

      {/* Active Scan Result Viewer */}
      {activeScan && (
        <div className="post-card" style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <strong style={{ fontSize: 13.5, color: '#f8fafc' }}>{activeScan.fileName}</strong>
              <span className="badge" style={{ color: '#38bdf8' }}>{activeScan.detectedLanguage.toUpperCase()}</span>
              <span className="badge" style={{ color: '#34d399', fontVariantNumeric: 'tabular-nums' }}>Quality {activeScan.qualityScore}/100</span>
              <span className="badge" style={{ color: '#c084fc' }}>{activeScan.documentType}</span>
              <span className="badge" style={{ color: '#94a3b8' }}>{activeScan.engineLabel}</span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" onClick={handleCopyMarkdown}>Copy Markdown</button>
              <button type="button" className="btn btn-sm" onClick={handleDownloadJson}>Export JSON</button>
              <button type="button" className="btn primary btn-sm" onClick={handlePushToBrand} disabled={busy}>
                {activeScan.sentToBrandAt ? 'Re-Sync Brand Brain' : 'Push to Brand Brain'}
              </button>
            </div>
          </div>

          {/* Result Tabs */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className={`btn btn-sm ${resultTab === 'markdown' ? 'primary' : ''}`} onClick={() => setResultTab('markdown')}>
              Clean Markdown
            </button>
            <button type="button" className={`btn btn-sm ${resultTab === 'tables' ? 'primary' : ''}`} onClick={() => setResultTab('tables')}>
              Tables ({activeScan.tables?.length || 0})
            </button>
            <button type="button" className={`btn btn-sm ${resultTab === 'blocks' ? 'primary' : ''}`} onClick={() => setResultTab('blocks')}>
              Layout Blocks ({activeScan.blocks?.length || 0})
            </button>
            {(activeScan.competitorTeardown || activeScan.thumbnailAudit) && (
              <button type="button" className={`btn btn-sm ${resultTab === 'insights' ? 'primary' : ''}`} onClick={() => setResultTab('insights')}>
                {activeScan.competitorTeardown ? 'Competitor Teardown' : 'Thumbnail Audit'}
              </button>
            )}
          </div>

          {resultTab === 'markdown' && (
            <pre
              style={{
                margin: 0,
                padding: 12,
                borderRadius: 10,
                background: 'rgba(2, 6, 23, 0.78)',
                border: '1px solid rgba(148, 163, 184, 0.18)',
                color: '#e2e8f0',
                fontSize: 12,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                maxHeight: 280,
                overflowY: 'auto',
              }}
            >
              {activeScan.markdown}
            </pre>
          )}

          {resultTab === 'tables' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowX: 'auto' }}>
              {(activeScan.tables || []).length === 0 ? (
                <div style={{ fontSize: 12, color: '#94a3b8' }}>No structured tables detected in this document.</div>
              ) : (
                activeScan.tables.map((t, idx) => (
                  <div key={idx} style={{ border: '1px solid rgba(148,163,184,0.2)', borderRadius: 8, padding: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#7dd3fc', marginBottom: 6 }}>{t.title}</div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr>
                          {t.headers.map((h, i) => (
                            <th key={i} style={{ textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid rgba(148,163,184,0.25)', color: '#f8fafc' }}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {t.rows.map((r, ri) => (
                          <tr key={ri}>
                            {r.map((cell, ci) => (
                              <td key={ci} style={{ padding: '5px 8px', borderBottom: '1px solid rgba(148,163,184,0.12)', color: '#cbd5e1' }}>
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))
              )}
            </div>
          )}

          {resultTab === 'blocks' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
              {(activeScan.blocks || []).map((b) => (
                <div key={b.id} style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 12, borderBottom: '1px solid rgba(148,163,184,0.1)', paddingBottom: 4 }}>
                  <span className="badge" style={{ fontSize: 10, color: '#38bdf8' }}>{b.type}</span>
                  <span style={{ color: '#e2e8f0', flex: 1, minWidth: 0, wordBreak: 'break-word' }}>{b.text}</span>
                  <span style={{ fontSize: 10.5, color: '#94a3b8', fontVariantNumeric: 'tabular-nums' }}>
                    [{b.bbox.join(',')}] · {Math.round((b.confidence || 0.95) * 100)}%
                  </span>
                </div>
              ))}
            </div>
          )}

          {resultTab === 'insights' && activeScan.competitorTeardown && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5, color: '#e2e8f0' }}>
              <div><strong>Extracted Hook:</strong> {activeScan.competitorTeardown.hook}</div>
              <div><strong>Value Prop:</strong> {activeScan.competitorTeardown.valueProp}</div>
              <div><strong>CTA:</strong> {activeScan.competitorTeardown.cta}</div>
              <div><strong>Target Audience:</strong> {activeScan.competitorTeardown.targetAudience}</div>
              {activeScan.competitorTeardown.pricingSignals?.length > 0 && (
                <div><strong>Pricing Signals:</strong> {activeScan.competitorTeardown.pricingSignals.join(' · ')}</div>
              )}
              <div>
                <strong>3 Differentiated Counter-Angles:</strong>
                <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                  {activeScan.competitorTeardown.rewriteAngles.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              </div>
            </div>
          )}

          {resultTab === 'insights' && activeScan.thumbnailAudit && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5, color: '#e2e8f0' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span className="badge" style={{ color: activeScan.thumbnailAudit.safeZonePass ? '#34d399' : '#fbbf24' }}>
                  {activeScan.thumbnailAudit.safeZonePass ? 'SAFE-ZONE PASS' : 'NEEDS TRIM'}
                </span>
                <span className="badge" style={{ fontVariantNumeric: 'tabular-nums' }}>Words: {activeScan.thumbnailAudit.wordCount}</span>
                <span className="badge" style={{ fontVariantNumeric: 'tabular-nums' }}>Coverage: {activeScan.thumbnailAudit.estimatedTextCoveragePct}%</span>
                <span className="badge" style={{ fontVariantNumeric: 'tabular-nums' }}>Readability: {activeScan.thumbnailAudit.readabilityScore}/100</span>
              </div>
              {activeScan.thumbnailAudit.warnings.length > 0 && (
                <ul style={{ margin: '0 0 0 18px', color: '#fde68a' }}>
                  {activeScan.thumbnailAudit.warnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              )}
              <div><strong>Recommended Fix:</strong> {activeScan.thumbnailAudit.recommendedFix}</div>
            </div>
          )}

          {/* 1-Click Content Repurposing */}
          <div style={{ borderTop: '1px solid rgba(148,163,184,0.18)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: '#7dd3fc' }}>
              1-Click Repurpose to Campaign Content
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                aria-label="Repurpose output format"
                className="input"
                style={{ width: 195 }}
                value={repurposeFormat}
                onChange={(e) => setRepurposeFormat(e.target.value as any)}
              >
                <option value="post">Social Authority Post</option>
                <option value="carousel">Multi-Slide Carousel</option>
                <option value="infographic_brief">Infographic Data Brief</option>
                <option value="explainer_script">Code-Motion Explainer Script</option>
                <option value="counter_campaign">Competitor Counter-Campaign</option>
              </select>
              <select
                aria-label="Target platform"
                className="input"
                style={{ width: 145 }}
                value={repurposePlatform}
                onChange={(e) => setRepurposePlatform(e.target.value)}
              >
                <option value="LinkedIn">LinkedIn</option>
                <option value="Instagram">Instagram</option>
                <option value="TikTok">TikTok</option>
                <option value="YouTube">YouTube</option>
                <option value="X / Twitter">X / Twitter</option>
                <option value="Facebook">Facebook</option>
              </select>
              <button type="button" className="btn primary btn-sm" onClick={handleRepurpose} disabled={busy}>
                Generate Content
              </button>
            </div>
            {repurposedOutput && (
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  borderRadius: 10,
                  background: 'rgba(16, 185, 129, 0.08)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  color: '#ecfdf5',
                  fontSize: 12,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                }}
              >
                {repurposedOutput}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* Recent Scans */}
      {scans.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
            Recent Document Scans ({scans.length})
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {scans.slice(0, 8).map((s) => (
              <div key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${activeScan?.id === s.id ? 'primary' : ''}`}
                  onClick={() => setActiveScan(s)}
                >
                  {s.fileName} ({s.detectedLanguage.toUpperCase()})
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={`Delete scan ${s.fileName}`}
                  onClick={() => handleDeleteScan(s.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
