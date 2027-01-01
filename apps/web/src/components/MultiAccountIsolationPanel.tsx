'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { invoke } from '@/lib/api';

type IsolatedProfile = {
  id: string;
  handle: string;
  displayName: string;
  platform: string;
  partitionId: string;
  mediaDir: string;
  role: string;
  sleepState: 'active' | 'idle' | 'deep_sleep';
  ramEstMb: number;
  proxy?: {
    configured: boolean;
    scheme: string;
    host: string;
    port: number;
    requiresSidecar?: boolean;
    countryCode: string;
    countryLabel: string;
    maskedUri: string;
  };
  leakGuard?: {
    enabled: boolean;
    status: 'clean' | 'leak_blocked' | 'direct';
    lastMessage?: string;
  };
  health?: {
    status: 'ok' | 'warn' | 'fail';
    score: number;
    notes?: string[];
  };
};

type AuditSummary = {
  auditedCount: number;
  maxSupportedBatch: number;
  ok: number;
  warn: number;
  fail: number;
  sleepingCount: number;
  ramSavedMb: number;
};

export function MultiAccountIsolationPanel() {
  const [profiles, setProfiles] = useState<IsolatedProfile[]>([]);
  const [ramSavedMb, setRamSavedMb] = useState(0);
  const [desktopPartitions, setDesktopPartitions] = useState(false);
  const [auditSummary, setAuditSummary] = useState<AuditSummary | null>(null);

  // 1-Click Quick Create fields
  const [newHandle, setNewHandle] = useState('');
  const [newPlatform, setNewPlatform] = useState('Instagram');
  const [newCountry, setNewCountry] = useState('US');
  const [newProxyUri, setNewProxyUri] = useState('');

  // Per-profile proxy / export inline editors
  const [editingProxyId, setEditingProxyId] = useState<string | null>(null);
  const [proxyDraft, setProxyDraft] = useState('');
  const [proxyCountryDraft, setProxyCountryDraft] = useState('US');
  const [exportPass, setExportPass] = useState('');
  const [importJson, setImportJson] = useState('');
  const [showImport, setShowImport] = useState(false);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [isErr, setIsErr] = useState(false);

  const loadProfiles = useCallback(async () => {
    try {
      const res = await invoke<{
        success?: boolean;
        profiles?: IsolatedProfile[];
        ramSavedMb?: number;
        desktopPartitionsActive?: boolean;
      }>('list-isolated-profiles');
      if (res?.success) {
        setProfiles(Array.isArray(res.profiles) ? res.profiles : []);
        setRamSavedMb(Number(res.ramSavedMb || 0));
        setDesktopPartitions(Boolean(res.desktopPartitionsActive));
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  async function handleQuickCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setIsErr(false);
    try {
      const res = await invoke<{ success?: boolean; profile?: IsolatedProfile; error?: string }>('quick-create-isolated-profile', {
        handle: newHandle.trim() || undefined,
        platform: newPlatform,
        countryCode: newCountry,
        proxyUri: newProxyUri.trim() || undefined,
      });
      if (!res?.success) throw new Error(res?.error || 'Could not provision isolated profile');
      setNewHandle('');
      setNewProxyUri('');
      setMsg(`Provisioned isolated profile @${res.profile?.handle} (${res.profile?.partitionId}).`);
      await loadProfiles();
    } catch (err) {
      setIsErr(true);
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAuditAll() {
    setBusy(true);
    setIsErr(false);
    try {
      const res = await invoke<{ success?: boolean; summary?: AuditSummary; error?: string }>('audit-all-isolated-profiles', { maxProfiles: 36 });
      if (!res?.success || !res.summary) throw new Error(res?.error || 'Bulk audit failed');
      setAuditSummary(res.summary);
      setMsg(`Audited ${res.summary.auditedCount} isolated profile(s): ${res.summary.ok} OK, ${res.summary.warn} Warn, ${res.summary.fail} Fail.`);
      await loadProfiles();
    } catch (err) {
      setIsErr(true);
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeepSleepSweep() {
    setBusy(true);
    setIsErr(false);
    try {
      const res = await invoke<{ success?: boolean; suspendedNow?: number; ramReclaimedMb?: number }>('run-deepsleep-sweep', {
        idleMinutes: 10,
        forceAllIdle: true,
      });
      if (res?.success) {
        setMsg(`DeepSleep suspended ${res.suspendedNow ?? 0} idle profile(s) — ~${res.ramReclaimedMb ?? 0} MB RAM reclaimed.`);
        await loadProfiles();
      }
    } catch (err) {
      setIsErr(true);
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleWake(profileId: string) {
    setIsErr(false);
    try {
      const res = await invoke<{ success?: boolean; profile?: IsolatedProfile }>('wake-isolated-profile', { profileId, reason: 'manual_hub_click' });
      if (res?.success) {
        setMsg(`Woke isolated profile @${res.profile?.handle} on demand.`);
        await loadProfiles();
      }
    } catch (err) {
      setIsErr(true);
      setMsg((err as Error).message);
    }
  }

  async function handleSaveProxy(profileId: string) {
    setBusy(true);
    setIsErr(false);
    try {
      const res = await invoke<{ success?: boolean; profile?: IsolatedProfile; error?: string }>('set-profile-proxy-node', {
        profileId,
        proxyUri: proxyDraft.trim(),
        countryCode: proxyCountryDraft,
        leakGuardEnabled: true,
      });
      if (!res?.success) throw new Error(res?.error || 'Failed to bind proxy node');
      setEditingProxyId(null);
      setProxyDraft('');
      setMsg(`Bound ${res.profile?.proxy?.scheme?.toUpperCase() || 'DIRECT'} node (${res.profile?.proxy?.countryCode}) to @${res.profile?.handle}.`);
      await loadProfiles();
    } catch (err) {
      setIsErr(true);
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckLeak(profileId: string) {
    setIsErr(false);
    try {
      const res = await invoke<{ success?: boolean; leakGuard?: { lastMessage?: string; blocked?: boolean } }>('check-profile-leak-guard', { profileId });
      if (res?.success) {
        setIsErr(Boolean(res.leakGuard?.blocked));
        setMsg(res.leakGuard?.lastMessage || 'Leak Guard check completed.');
        await loadProfiles();
      }
    } catch (err) {
      setIsErr(true);
      setMsg((err as Error).message);
    }
  }

  async function handleExportEncrypted(profileId: string) {
    const pass = exportPass.trim() || window.prompt('Enter an AES-256 encryption passphrase (8+ characters):') || '';
    if (pass.length < 8) {
      setIsErr(true);
      setMsg('Passphrase must be at least 8 characters to export AES-256-GCM bundle.');
      return;
    }
    setExportPass(pass);
    try {
      const res = await invoke<{ success?: boolean; filename?: string; bundle?: unknown; error?: string }>('export-encrypted-profile', {
        profileId,
        passphrase: pass,
      });
      if (!res?.success || !res.bundle) throw new Error(res?.error || 'Export failed');
      const blob = new Blob([JSON.stringify(res.bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || 'si-profile.aes256.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      setIsErr(false);
      setMsg(`Exported AES-256-GCM encrypted profile (${res.filename}).`);
    } catch (err) {
      setIsErr(true);
      setMsg((err as Error).message);
    }
  }

  async function handleImportEncrypted() {
    if (!importJson.trim() || exportPass.trim().length < 8) {
      setIsErr(true);
      setMsg('Paste the encrypted JSON bundle and enter its 8+ character passphrase.');
      return;
    }
    setBusy(true);
    setIsErr(false);
    try {
      const res = await invoke<{ success?: boolean; profile?: IsolatedProfile; error?: string }>('import-encrypted-profile', {
        bundle: importJson.trim(),
        passphrase: exportPass.trim(),
      });
      if (!res?.success) throw new Error(res?.error || 'Import failed');
      setImportJson('');
      setShowImport(false);
      setMsg(`Imported AES-256-GCM profile @${res.profile?.handle} into isolated partition.`);
      await loadProfiles();
    } catch (err) {
      setIsErr(true);
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Isolated Multi-Account Engine, DeepSleep, and Proxy Leak Guard"
      className="card"
      style={{ marginTop: 18, borderColor: 'rgba(56, 189, 248, 0.35)', display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="badge" style={{ color: '#38bdf8', marginBottom: 6 }}>
            ISOLATED MULTI-ACCOUNT · DEEPSLEEP RAM · PER-ACCOUNT PROXY LEAK GUARD
          </span>
          <h3 style={{ margin: '4px 0' }}>Isolated Account Partitions, 36-Account Bulk Audit &amp; Proxy Nodes</h3>
          <p className="settings-panel-desc" style={{ margin: 0 }}>
            Zero mixed sessions: every profile gets its own session partition, separated media directory (<code>accounts/&lt;id&gt;/media</code>), standing approval rules, Country Indicator Capsule, and multi-protocol proxy node (<code>HTTP/SOCKS5/VLESS/VMess/Trojan/SS/Hy2/TUIC</code>).
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className="badge" style={{ color: '#34d399', fontVariantNumeric: 'tabular-nums' }}>
            {profiles.length} Profiles · ~{ramSavedMb} MB Saved
          </span>
          {desktopPartitions && <span className="badge" style={{ color: '#c084fc' }}>Electron Native Partitions</span>}
        </div>
      </div>

      {/* Action Bar: Bulk Audit (36), DeepSleep Sweep, Import Encrypted */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn primary btn-sm" onClick={handleAuditAll} disabled={busy}>
          Audit All (Up to 36 Profiles)
        </button>
        <button type="button" className="btn btn-sm" onClick={handleDeepSleepSweep} disabled={busy}>
          Run DeepSleep RAM Sweep
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setShowImport((v) => !v)}>
          {showImport ? 'Close Import' : 'Import Encrypted Profile (AES-256)'}
        </button>
      </div>

      {/* 1-Click Quick Create Isolated Profile */}
      <form
        onSubmit={handleQuickCreate}
        className="post-card"
        style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, alignItems: 'end' }}
      >
        <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
          Handle / Profile Name
          <input
            type="text"
            className="input"
            style={{ marginTop: 4 }}
            value={newHandle}
            onChange={(e) => setNewHandle(e.target.value)}
            placeholder="e.g. growth_lead_us"
          />
        </label>
        <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
          Platform
          <select className="input" style={{ marginTop: 4 }} value={newPlatform} onChange={(e) => setNewPlatform(e.target.value)}>
            {['Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'Twitter', 'Facebook', 'Reddit', 'Threads'].map((pl) => (
              <option key={pl} value={pl}>{pl}</option>
            ))}
          </select>
        </label>
        <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
          Geo Region
          <select className="input" style={{ marginTop: 4 }} value={newCountry} onChange={(e) => setNewCountry(e.target.value)}>
            {['US', 'GB', 'CA', 'DE', 'FR', 'NL', 'SG', 'JP', 'AU', 'DIRECT'].map((cc) => (
              <option key={cc} value={cc}>{cc}</option>
            ))}
          </select>
        </label>
        <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
          Optional Proxy / Node URI
          <input
            type="text"
            className="input"
            style={{ marginTop: 4 }}
            value={newProxyUri}
            onChange={(e) => setNewProxyUri(e.target.value)}
            placeholder="socks5://… or vless://…"
          />
        </label>
        <button type="submit" className="btn primary btn-sm" disabled={busy}>
          + 1-Click Quick Create
        </button>
      </form>

      {showImport && (
        <div className="post-card" style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ fontSize: 12.5 }}>Import Single-Account AES-256-GCM Bundle</strong>
          <input
            type="password"
            className="input"
            value={exportPass}
            onChange={(e) => setExportPass(e.target.value)}
            placeholder="Passphrase used when exporting (8+ chars)"
          />
          <textarea
            rows={3}
            className="input"
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
            placeholder="Paste exported .aes256.json contents here…"
          />
          <button type="button" className="btn primary btn-sm" onClick={handleImportEncrypted} disabled={busy}>
            Decrypt &amp; Import Profile
          </button>
        </div>
      )}

      {msg && (
        <div
          role="status"
          aria-live="polite"
          className="post-card"
          style={{
            margin: 0,
            borderColor: isErr ? 'rgba(248,113,113,0.45)' : 'rgba(16,185,129,0.45)',
            color: isErr ? '#fca5a5' : '#a7f3d0',
            fontSize: 12.5,
          }}
        >
          {msg}
        </div>
      )}

      {auditSummary && (
        <div className="post-card" style={{ margin: 0, display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
          <span><strong>Audited:</strong> {auditSummary.auditedCount}/{auditSummary.maxSupportedBatch}</span>
          <span style={{ color: '#34d399' }}><strong>OK:</strong> {auditSummary.ok}</span>
          <span style={{ color: '#fbbf24' }}><strong>Warn:</strong> {auditSummary.warn}</span>
          <span style={{ color: '#f87171' }}><strong>Fail:</strong> {auditSummary.fail}</span>
          <span style={{ color: '#7dd3fc' }}><strong>DeepSleep:</strong> {auditSummary.sleepingCount} (~{auditSummary.ramSavedMb} MB saved)</span>
        </div>
      )}

      {/* Isolated Profile Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
        {profiles.map((p) => {
          const isSleeping = p.sleepState === 'deep_sleep';
          const leakStatus = p.leakGuard?.status || 'direct';
          return (
            <div key={p.id} className="post-card" style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: 13.5, color: '#f8fafc' }}>@{p.handle}</strong>
                  <span style={{ marginLeft: 6, fontSize: 11, color: '#94a3b8' }}>{p.platform}</span>
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {/* Real-Time Country Indicator Capsule */}
                  <span
                    className="badge"
                    style={{
                      fontSize: 10.5,
                      color: leakStatus === 'leak_blocked' ? '#fca5a5' : leakStatus === 'clean' ? '#34d399' : '#7dd3fc',
                    }}
                  >
                    {p.proxy?.countryCode || 'DIRECT'} · {leakStatus === 'leak_blocked' ? 'LEAK BLOCKED' : leakStatus === 'clean' ? 'Clean' : 'Direct'}
                  </span>
                  <span
                    className="badge"
                    style={{
                      fontSize: 10.5,
                      color: isSleeping ? '#c084fc' : '#34d399',
                    }}
                  >
                    {isSleeping ? `DeepSleep (${p.ramEstMb}MB)` : `Active (${p.ramEstMb}MB)`}
                  </span>
                </div>
              </div>

              <div style={{ fontSize: 11, color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span>Partition: <code>{p.partitionId}</code></span>
                <span>Media Dir: <code>{p.mediaDir}</code></span>
                <span>Node: <code>{p.proxy?.maskedUri || 'Direct Connection'}</code></span>
              </div>

              {editingProxyId === p.id ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <input
                    type="text"
                    className="input"
                    value={proxyDraft}
                    onChange={(e) => setProxyDraft(e.target.value)}
                    placeholder="vless://... | trojan://... | hy2://... | socks5://..."
                  />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select className="input" value={proxyCountryDraft} onChange={(e) => setProxyCountryDraft(e.target.value)}>
                      {['US', 'GB', 'CA', 'DE', 'FR', 'NL', 'SG', 'JP', 'AU'].map((cc) => <option key={cc} value={cc}>{cc}</option>)}
                    </select>
                    <button type="button" className="btn primary btn-sm" onClick={() => handleSaveProxy(p.id)}>Save</button>
                    <button type="button" className="btn btn-sm" onClick={() => setEditingProxyId(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {isSleeping && (
                    <button type="button" className="btn primary btn-sm" onClick={() => handleWake(p.id)}>
                      Wake Profile
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setEditingProxyId(p.id);
                      setProxyCountryDraft(p.proxy?.countryCode && p.proxy.countryCode !== 'DIRECT' ? p.proxy.countryCode : 'US');
                    }}
                  >
                    Proxy Node
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => handleCheckLeak(p.id)}>
                    Leak Guard
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => handleExportEncrypted(p.id)}>
                    Export AES-256
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
