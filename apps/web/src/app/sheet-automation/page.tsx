'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/PageShell';
import { KnowledgePackImportPanel } from '@/components/knowledge/KnowledgePackImportPanel';
import { getApiBase, getProjectId, getToken, invoke } from '@/lib/api';
import { FacebookPublishOptions, FacebookPlacement, FacebookTarget } from '@/components/FacebookPublishOptions';
import TrendingFeedPanel from './TrendingFeedPanel';

type LinkedAccount = {
  id: string;
  platform: string;
  name?: string;
  username?: string;
};

type BrandGroup = {
  id: string;
  name: string;
  accountIds?: string[];
};

type SheetRule = {
  id: string;
  name: string;
  enabled: boolean;
  sourceType: 'google_sheet' | 'excel_upload' | 'csv_upload' | 'excel_path';
  sheetUrl?: string;
  fileName?: string;
  hasUploadedFile?: boolean;
  sheetTab?: string;
  urlColumn?: string;
  frequency: 'hourly' | 'daily' | 'weekly' | 'monthly';
  linksPerRun: number;
  outputMode: 'post_only' | 'video_only' | 'content_and_video';
  videoAspectRatio: '9:16' | '16:9' | '1:1' | 'both';
  brandTone?: string;
  facebookPlacement?: FacebookPlacement;
  facebookTarget?: FacebookTarget;
  postTime: string;
  staggerMinutes: number;
  publishImmediately: boolean;
  targetAccounts: Array<{ accountId: string | null; platform: string; label?: string }>;
  brandGroupId?: string | null;
  processedCount?: number;
  linkedTrendingFeedId?: string | null;
  filePath?: string;
  lastRunAt?: string | null;
  nextRunAt?: string | null;
};

type PreviewResult = {
  success: boolean;
  error?: string;
  totalRows?: number;
  headers?: string[];
  sheetNames?: string[];
  detectedUrlColumn?: string | null;
  totalLinks?: number;
  skippedInvalid?: Array<{ rowIndex: number; rawUrl: string; reason: string }>;
  links?: Array<{ rowIndex: number; url: string; title?: string; notes?: string }>;
};

type RunHistoryItem = {
  id: string;
  ruleId: string;
  ruleName: string;
  startedAt: string;
  completedAt: string;
  totalLinksInSheet: number;
  unprocessedAvailable: number;
  linksPulled: number;
  postsCreated: number;
  results: Array<{
    url: string;
    title: string;
    summary: string;
    keyTakeaways?: string[];
    scheduledFor: string;
    postsCreated: number;
    videos?: Array<{ aspectRatio: string; success: boolean; videoPath?: string | null; error?: string | null }>;
  }>;
  errors?: Array<{ url: string; error: string }>;
};

export default function SheetAutomationPage() {
  const [rules, setRules] = useState<SheetRule[]>([]);
  const [history, setHistory] = useState<RunHistoryItem[]>([]);
  const [accounts, setAccounts] = useState<LinkedAccount[]>([]);
  const [brandGroups, setBrandGroups] = useState<BrandGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [sourceType, setSourceType] = useState<'google_sheet' | 'excel_upload'>('google_sheet');
  const [sheetUrl, setSheetUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileBase64, setFileBase64] = useState('');
  const [sheetTab, setSheetTab] = useState('');
  const [urlColumn, setUrlColumn] = useState('');
  const [frequency, setFrequency] = useState<'hourly' | 'daily' | 'weekly' | 'monthly'>('daily');
  const [linksPerRun, setLinksPerRun] = useState(3);
  const [outputMode, setOutputMode] = useState<'post_only' | 'video_only' | 'content_and_video'>('content_and_video');
  const [videoAspectRatio, setVideoAspectRatio] = useState<'9:16' | '16:9' | '1:1' | 'both'>('9:16');
  const [brandTone, setBrandTone] = useState('authoritative, clear, and engaging');
  const [postTime, setPostTime] = useState('09:00');
  const [facebookPlacement, setFacebookPlacement] = useState<FacebookPlacement>('feed');
  const [facebookTarget, setFacebookTarget] = useState<FacebookTarget>('page');
  const [staggerMinutes, setStaggerMinutes] = useState(60);
  const [publishImmediately, setPublishImmediately] = useState(false);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [brandGroupId, setBrandGroupId] = useState('');

  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [runningRuleId, setRunningRuleId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'trending' | 'sheet'>('sheet');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const fetchBrandGroups = async (): Promise<BrandGroup[]> => {
        const token = getToken();
        const projectId = getProjectId();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        if (projectId) headers['x-project-id'] = projectId;
        const res = await fetch(`${getApiBase()}/api/brand-groups`, { headers });
        if (!res.ok) return [];
        const data = await res.json().catch(() => ({}));
        return Array.isArray(data?.brandGroups)
          ? data.brandGroups
          : (Array.isArray(data?.groups) ? data.groups : []);
      };

      const [rulesRes, histRes, accRes, groups] = await Promise.all([
        invoke<{ success: boolean; rules: SheetRule[] }>('sheet-auto-list-rules').catch(() => ({ success: false, rules: [] })),
        invoke<{ success: boolean; history: RunHistoryItem[] }>('sheet-auto-get-history').catch(() => ({ success: false, history: [] })),
        invoke<LinkedAccount[]>('get-linked-accounts').catch(() => []),
        fetchBrandGroups().catch(() => []),
      ]);
      setRules(Array.isArray(rulesRes?.rules) ? rulesRes.rules : []);
      setHistory(Array.isArray(histRes?.history) ? histRes.history : []);
      setAccounts(Array.isArray(accRes) ? accRes : []);
      setBrandGroups(groups);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setFileBase64(result);
    };
    reader.readAsDataURL(file);
  }

  function toggleAccount(id: string) {
    setSelectedAccountIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handlePreviewLinks() {
    setErrorMsg(null);
    setPreviewLoading(true);
    try {
      const res = await invoke<PreviewResult>('sheet-auto-preview-links', {
        sourceType,
        sheetUrl,
        fileName,
        fileBase64,
        sheetTab,
        urlColumn,
      });
      setPreview(res);
      if (!res?.success) setErrorMsg(res?.error || 'Could not preview links');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      const targetAccounts = selectedAccountIds
        .map((id) => accounts.find((a) => String(a.id) === String(id)))
        .filter((a): a is LinkedAccount => Boolean(a))
        .map((a) => ({ accountId: a.id, platform: a.platform, label: a.name || a.username || a.platform }));

      const res = await invoke<{ success: boolean; error?: string; rule?: SheetRule }>('sheet-auto-save-rule', {
        id: editingId || undefined,
        name: name.trim() || 'Spreadsheet Link Automation',
        sourceType,
        sheetUrl: sourceType === 'google_sheet' ? sheetUrl.trim() : '',
        fileName: sourceType === 'excel_upload' ? fileName : '',
        fileBase64: sourceType === 'excel_upload' && fileBase64 ? fileBase64 : undefined,
        sheetTab: sheetTab.trim(),
        urlColumn: urlColumn.trim(),
        frequency,
        linksPerRun,
        outputMode,
        videoAspectRatio,
        brandTone,
        postTime,
        facebookPlacement,
        facebookTarget,
        staggerMinutes,
        publishImmediately,
        targetAccounts,
        brandGroupId: brandGroupId || null,
      });

      if (!res?.success) {
        setErrorMsg(res?.error || 'Failed to save rule');
      } else {
        setStatusMsg(editingId ? 'Rule updated.' : 'Spreadsheet automation rule created.');
        setEditingId(null);
        setName('');
        setSheetUrl('');
        setFileName('');
        setFileBase64('');
        setPreview(null);
        await loadAll();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save rule');
    } finally {
      setSaving(false);
    }
  }

  async function handleRunNow(ruleId: string) {
    setErrorMsg(null);
    setStatusMsg(null);
    setRunningRuleId(ruleId);
    try {
      const res = await invoke<{ success: boolean; error?: string; run?: RunHistoryItem }>('sheet-auto-run-now', { id: ruleId });
      if (!res?.success) {
        setErrorMsg(res?.error || 'Run failed');
      } else {
        setStatusMsg(
          `Run complete: pulled ${res.run?.linksPulled ?? 0} link(s), researched & scheduled ${res.run?.postsCreated ?? 0} post(s).`
        );
        await loadAll();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Run failed');
    } finally {
      setRunningRuleId(null);
    }
  }

  async function handleToggle(rule: SheetRule) {
    await invoke('sheet-auto-toggle-rule', { id: rule.id, enabled: !rule.enabled });
    await loadAll();
  }

  async function handleResetProcessed(ruleId: string) {
    await invoke('sheet-auto-reset-processed', { id: ruleId });
    setStatusMsg('Processed link memory cleared for this rule.');
    await loadAll();
  }

  function startEditRule(rule: SheetRule) {
    setEditingId(rule.id);
    setName(rule.name);
    setSourceType(rule.sourceType === 'google_sheet' ? 'google_sheet' : 'excel_upload');
    setSheetUrl(rule.sheetUrl || '');
    setFileName(rule.fileName || '');
    setSheetTab(rule.sheetTab || '');
    setUrlColumn(rule.urlColumn || '');
    setFrequency(rule.frequency);
    setLinksPerRun(rule.linksPerRun);
    setOutputMode(rule.outputMode);
    setVideoAspectRatio(rule.videoAspectRatio);
    setBrandTone(rule.brandTone || 'authoritative, clear, and engaging');
    setPostTime(rule.postTime || '09:00');
    setFacebookPlacement(rule.facebookPlacement || 'feed');
    setFacebookTarget(rule.facebookTarget || 'page');
    setStaggerMinutes(rule.staggerMinutes ?? 60);
    setPublishImmediately(Boolean(rule.publishImmediately));
    setSelectedAccountIds((rule.targetAccounts || []).map((a) => String(a.accountId || '')).filter(Boolean));
    setBrandGroupId(rule.brandGroupId || '');
    setStatusMsg('Editing ' + rule.name);
  }

  async function handleDelete(ruleId: string) {
    await invoke('sheet-auto-delete-rule', { id: ruleId });
    setStatusMsg('Rule deleted.');
    await loadAll();
  }

  return (
    <div>
      <PageShell
        title="Sheet-to-Social Automation"
        subtitle="Connect a Google Sheet or Excel file, pull links on your chosen schedule, run deep research, render branded content & videos, and post at your preferred time."
        actions={
          <>
            <Link href="/calendar" className="btn">Calendar</Link>
            <Link href="/podcast-studio" className="btn">AI Podcast Studio</Link>
            <Link href="/account-hub" className="btn">Accounts</Link>
          </>
        }
        focusStats={{
          'Active Rules': rules.filter((r) => r.enabled).length,
          'Total Runs': history.length,
          'Linked Accounts': accounts.length,
        }}
      />

      {statusMsg && (
        <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #22c55e', padding: 12 }}>
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid #ef4444', padding: 12 }}>
          {errorMsg}
        </div>
      )}

      <div role="tablist" aria-label="Sheet automation sections" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        <button
          type="button"
          role="tab"
          id="tab-trending-feed"
          aria-selected={activeTab === 'trending'}
          aria-controls="panel-trending-feed"
          className={activeTab === 'trending' ? 'btn btn-primary' : 'btn'}
          onClick={() => { setActiveTab('trending'); setStatusMsg(null); setErrorMsg(null); }}
        >
          Trending News &amp; Keyword -&gt; Sheet
        </button>
        <button
          type="button"
          role="tab"
          id="tab-sheet-social"
          aria-selected={activeTab === 'sheet'}
          aria-controls="panel-sheet-social"
          className={activeTab === 'sheet' ? 'btn btn-primary' : 'btn'}
          onClick={() => { setActiveTab('sheet'); setStatusMsg(null); setErrorMsg(null); }}
        >
          Sheet-to-Social Auto Content &amp; Video
        </button>
      </div>

      <KnowledgePackImportPanel />

      {activeTab === 'trending' && (
        <div role="tabpanel" id="panel-trending-feed" aria-labelledby="tab-trending-feed">
          <TrendingFeedPanel
            accounts={accounts}
            brandGroups={brandGroups}
            sheetRules={rules.map((r) => ({ id: r.id, name: r.name }))}
            onSheetRulesChanged={loadAll}
            onStatus={setStatusMsg}
            onError={setErrorMsg}
          />
        </div>
      )}

      {activeTab === 'sheet' && (
      <div role="tabpanel" id="panel-sheet-social" aria-labelledby="tab-sheet-social">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20, marginBottom: 24 }}>
        <form className="card" onSubmit={handleSaveRule} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{editingId ? 'Edit Spreadsheet Rule' : 'New Spreadsheet Link Automation'}</h2>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span>Rule Name</span>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Daily Industry News Sheet -> Reels & LinkedIn"
              required
            />
          </label>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className={sourceType === 'google_sheet' ? 'btn btn-primary' : 'btn'}
              onClick={() => setSourceType('google_sheet')}
            >
              Google Sheets URL
            </button>
            <button
              type="button"
              className={sourceType === 'excel_upload' ? 'btn btn-primary' : 'btn'}
              onClick={() => setSourceType('excel_upload')}
            >
              Upload Excel / CSV (.xlsx, .xls, .csv)
            </button>
          </div>

          {sourceType === 'google_sheet' ? (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Google Sheets URL (shared view link or published sheet)</span>
              <input
                className="input"
                type="url"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=0"
                required
              />
            </label>
          ) : (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Excel or CSV File</span>
              <input type="file" accept=".xlsx,.xls,.csv,.tsv" onChange={handleFileChange} />
              {fileName && <small style={{ opacity: 0.8 }}>Selected: {fileName}</small>}
            </label>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Sheet Tab Name or GID (optional)</span>
              <input className="input" value={sheetTab} onChange={(e) => setSheetTab(e.target.value)} placeholder="Auto (first tab)" />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>URL Column Name or Letter (optional)</span>
              <input className="input" value={urlColumn} onChange={(e) => setUrlColumn(e.target.value)} placeholder="Auto-detect" />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Check Schedule</span>
              <select className="input" value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)}>
                <option value="hourly">Hourly</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Links Pulled Per Run (1–50)</span>
              <input
                className="input"
                type="number"
                min={1}
                max={50}
                value={linksPerRun}
                onChange={(e) => setLinksPerRun(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
              />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Output Format</span>
              <select className="input" value={outputMode} onChange={(e) => setOutputMode(e.target.value as typeof outputMode)}>
                <option value="content_and_video">Social Content + Video</option>
                <option value="video_only">Video Only</option>
                <option value="post_only">Social Content Only</option>
              </select>
            </label>
            <FacebookPublishOptions
              placement={facebookPlacement}
              onPlacementChange={setFacebookPlacement}
              target={facebookTarget}
              onTargetChange={setFacebookTarget}
              compact
            />
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Video Size / Aspect Ratio</span>
              <select className="input" value={videoAspectRatio} onChange={(e) => setVideoAspectRatio(e.target.value as typeof videoAspectRatio)}>
                <option value="9:16">9:16 Vertical (Reels / Shorts / TikTok)</option>
                <option value="16:9">16:9 Landscape (YouTube / LinkedIn / X)</option>
                <option value="1:1">1:1 Square (Feed)</option>
                <option value="both">Both 9:16 + 16:9</option>
              </select>
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Preferred Posting Time</span>
              <input className="input" type="time" value={postTime} onChange={(e) => setPostTime(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Stagger Between Links (minutes)</span>
              <input
                className="input"
                type="number"
                min={0}
                max={1440}
                value={staggerMinutes}
                onChange={(e) => setStaggerMinutes(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={publishImmediately}
              onChange={(e) => setPublishImmediately(e.target.checked)}
            />
            <span>Publish immediately on run instead of queuing for preferred posting time</span>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span>Research & Brand Voice</span>
            <input className="input" value={brandTone} onChange={(e) => setBrandTone(e.target.value)} />
          </label>

          {brandGroups.length > 0 && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span>Target Brand Group (optional)</span>
              <select className="input" value={brandGroupId} onChange={(e) => setBrandGroupId(e.target.value)}>
                <option value="">— None (use selected accounts below) —</option>
                {brandGroups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </label>
          )}

          <div>
            <div style={{ marginBottom: 6, fontWeight: 600 }}>Target Social Accounts ({selectedAccountIds.length} selected)</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 150, overflowY: 'auto' }}>
              {accounts.length === 0 ? (
                <small style={{ opacity: 0.75 }}>No linked accounts yet — posts will save to Draft Queue until accounts are linked in Account Hub.</small>
              ) : (
                accounts.map((acc) => {
                  const checked = selectedAccountIds.includes(String(acc.id));
                  return (
                    <label
                      key={acc.id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: '1px solid rgba(148,163,184,0.35)',
                        cursor: 'pointer',
                      }}
                    >
                      <input type="checkbox" checked={checked} onChange={() => toggleAccount(String(acc.id))} />
                      <span>{acc.platform}: {acc.name || acc.username || acc.id}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={handlePreviewLinks} disabled={previewLoading}>
              {previewLoading ? 'Scanning Sheet...' : 'Preview Links'}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Update Rule' : 'Save Automation Rule'}
            </button>
          </div>
        </form>

        <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Active Spreadsheet Rules ({rules.length})</h2>
          {loading ? (
            <p>Loading rules...</p>
          ) : rules.length === 0 ? (
            <p style={{ opacity: 0.75 }}>No spreadsheet automation rules yet. Connect a Google Sheet or upload an Excel/CSV file to get started.</p>
          ) : (
            rules.map((r) => (
              <div
                key={r.id}
                style={{
                  border: '1px solid rgba(148,163,184,0.25)',
                  borderRadius: 10,
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong>{r.name}</strong>
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {r.linkedTrendingFeedId && (
                    <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 99, background: 'rgba(56,189,248,0.2)' }}>
                      Linked to Trending/Keyword Feed
                    </span>
                  )}
                  <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 99, background: r.enabled ? 'rgba(34,197,94,0.2)' : 'rgba(148,163,184,0.2)' }}>
                    {r.enabled ? 'Active' : 'Paused'}
                  </span>
                  </span>
                </div>
                <div style={{ fontSize: 13, opacity: 0.85 }}>
                  Source: {r.sourceType === 'google_sheet' ? r.sheetUrl : r.sourceType === 'excel_path' ? (r.filePath || 'Local Spreadsheet') : (r.fileName || 'Uploaded Spreadsheet')}
                </div>
                <div style={{ fontSize: 13, opacity: 0.85 }}>
                  Cadence: <b>{r.frequency}</b> · Pull <b>{r.linksPerRun}</b> links/run · Mode: <b>{r.outputMode}</b> ({r.videoAspectRatio}) · Post at <b>{r.postTime}</b>
                </div>
                <div style={{ fontSize: 12, opacity: 0.7 }}>
                  Processed: {r.processedCount || 0} link(s) · Next run: {r.nextRunAt ? new Date(r.nextRunAt).toLocaleString() : 'Ready'}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={runningRuleId === r.id}
                    onClick={() => handleRunNow(r.id)}
                  >
                    {runningRuleId === r.id ? 'Researching & Rendering...' : 'Run Now'}
                  </button>
                  <button type="button" className="btn" onClick={() => startEditRule(r)}>Edit</button>
                  <button type="button" className="btn" onClick={() => handleToggle(r)}>
                    {r.enabled ? 'Pause' : 'Resume'}
                  </button>
                  <button type="button" className="btn" onClick={() => handleResetProcessed(r.id)}>
                    Reset Links
                  </button>
                  <button type="button" className="btn" onClick={() => handleDelete(r.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}

          {preview && preview.success && (
            <div style={{ marginTop: 12, borderTop: '1px solid rgba(148,163,184,0.2)', paddingTop: 12 }}>
              <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>
                Link Preview ({preview.totalLinks} valid link(s) · URL column: {preview.detectedUrlColumn || 'Auto'})
              </h3>
              <ul style={{ margin: 0, paddingLeft: 18, maxHeight: 200, overflowY: 'auto', fontSize: 13 }}>
                {(preview.links || []).slice(0, 20).map((l) => (
                  <li key={l.rowIndex} style={{ marginBottom: 4 }}>
                    Row {l.rowIndex}: <a href={l.url} target="_blank" rel="noreferrer">{l.title || l.url}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: 20 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 18 }}>Recent Runs & Deep Research Briefs ({history.length})</h2>
        {history.length === 0 ? (
          <p style={{ opacity: 0.75 }}>No runs recorded yet. Click &ldquo;Run Now&rdquo; on any rule to research links and schedule posts.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {history.slice(0, 15).map((h) => (
              <div key={h.id} style={{ border: '1px solid rgba(148,163,184,0.2)', borderRadius: 10, padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <strong>{h.ruleName}</strong>
                  <span style={{ fontSize: 12, opacity: 0.75 }}>
                    {new Date(h.startedAt).toLocaleString()} · Pulled {h.linksPulled}/{h.totalLinksInSheet} · Scheduled {h.postsCreated} post(s)
                  </span>
                </div>
                {h.results.map((item, idx) => (
                  <div key={idx} style={{ marginTop: 10, paddingLeft: 10, borderLeft: '2px solid #38bdf8' }}>
                    <div style={{ fontWeight: 600 }}>{item.title}</div>
                    <div style={{ fontSize: 13, opacity: 0.85 }}>{item.summary}</div>
                    <div style={{ fontSize: 12, opacity: 0.7 }}>
                      Scheduled: {new Date(item.scheduledFor).toLocaleString()} · Videos: {(item.videos || []).filter((v) => v.success).length}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
      )}
    </div>
  );
}
