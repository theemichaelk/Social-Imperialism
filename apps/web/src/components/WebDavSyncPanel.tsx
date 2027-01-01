'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { invoke } from '@/lib/api';

type WebDavStatus = {
  configured?: boolean;
  url?: string;
  username?: string;
  hasPassword?: boolean;
  hasPassphrase?: boolean;
  remoteFile?: string;
  autoSyncEnabled?: boolean;
  cipher?: string;
  lastSyncAt?: string | null;
  lastSyncStatus?: string | null;
};

export function WebDavSyncPanel() {
  const [st, setSt] = useState<WebDavStatus>({});
  const [url, setUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [remoteFile, setRemoteFile] = useState('social-imperialism-vault.aes256.json');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [isErr, setIsErr] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await invoke<WebDavStatus>('webdav-encrypted-sync', { action: 'status' });
      if (res) {
        setSt(res);
        if (res.url) setUrl(res.url);
        if (res.username) setUsername(res.username);
        if (res.remoteFile) setRemoteFile(res.remoteFile);
        setAutoSyncEnabled(Boolean(res.autoSyncEnabled));
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAction(action: 'save' | 'test' | 'push' | 'pull') {
    setBusy(true);
    setIsErr(false);
    try {
      const res = await invoke<{ success?: boolean; message?: string; error?: string; profileCount?: number; restoredCount?: number }>(
        'webdav-encrypted-sync',
        {
          action,
          url: url.trim(),
          username: username.trim(),
          password: password || undefined,
          passphrase: passphrase || undefined,
          remoteFile: remoteFile.trim() || 'social-imperialism-vault.aes256.json',
          autoSyncEnabled,
        },
      );
      if (res?.success === false) throw new Error(res.error || res.message || `WebDAV ${action} failed`);
      if (action === 'save') {
        setPassword('');
        setPassphrase('');
        setMsg('Encrypted WebDAV sync configuration saved.');
      } else if (action === 'test') {
        setMsg(res.message || 'WebDAV endpoint reachable.');
      } else if (action === 'push') {
        setMsg(`Pushed ${res.profileCount ?? 0} isolated profile(s) encrypted with AES-256-GCM.`);
      } else if (action === 'pull') {
        setMsg(`Decrypted and restored ${res.restoredCount ?? 0} isolated profile(s) from WebDAV.`);
      }
      await load();
    } catch (err) {
      setIsErr(true);
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Encrypted WebDAV Auto-Sync"
      className="rounded-2xl border border-emerald-500/25 bg-[#071124]/95 p-5 shadow-xl space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/15 pb-3">
        <div>
          <span className="text-[11px] uppercase tracking-widest text-emerald-400 font-semibold">
            AES-256-GCM Encrypted Cloud Portability
          </span>
          <h2 className="text-lg font-bold text-white">WebDAV Auto-Sync (User-Controlled Vault)</h2>
        </div>
        <span className="badge" style={{ color: st.configured ? '#34d399' : '#94a3b8' }}>
          {st.configured ? `Ready · ${st.cipher || 'AES-256-GCM'}` : 'Not Configured'}
        </span>
      </div>

      <p className="text-xs text-slate-300 m-0">
        Sync isolated multi-account profiles, proxy nodes, and standing approval rules to your own Nextcloud, ownCloud, Synology NAS, or Hetzner Storage Box using end-to-end <strong>AES-256-GCM</strong> encryption (<code>PBKDF2-SHA256</code>).
      </p>

      <form onSubmit={(e) => { e.preventDefault(); void runAction('save'); }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
        <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
          WebDAV Server URL
          <input type="url" className="input" style={{ marginTop: 4 }} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://cloud.yourdomain.com/remote.php/dav/files/user" />
        </label>
        <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
          Username
          <input type="text" className="input" style={{ marginTop: 4 }} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="webdav-user" autoComplete="username" />
        </label>
        <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
          WebDAV Password {st.hasPassword ? '(saved)' : ''}
          <input type="password" className="input" style={{ marginTop: 4 }} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave blank to keep saved" autoComplete="current-password" />
        </label>
        <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
          AES-256 Encryption Passphrase {st.hasPassphrase ? '(saved)' : ''}
          <input type="password" className="input" style={{ marginTop: 4 }} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} placeholder="8+ character vault passphrase" autoComplete="new-password" />
        </label>
        <label style={{ fontSize: 11.5, color: '#cbd5e1' }}>
          Remote Vault Filename
          <input type="text" className="input" style={{ marginTop: 4 }} value={remoteFile} onChange={(e) => setRemoteFile(e.target.value)} />
        </label>
      </form>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#cbd5e1' }}>
          <input type="checkbox" checked={autoSyncEnabled} onChange={(e) => setAutoSyncEnabled(e.target.checked)} />
          Enable encrypted WebDAV auto-sync on profile changes
        </label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn primary btn-sm" onClick={() => runAction('save')} disabled={busy}>Save Vault</button>
          <button type="button" className="btn btn-sm" onClick={() => runAction('test')} disabled={busy || !url.trim()}>Test Connection</button>
          <button type="button" className="btn btn-sm" onClick={() => runAction('push')} disabled={busy || !url.trim()}>Push Encrypted Backup</button>
          <button type="button" className="btn btn-sm" onClick={() => runAction('pull')} disabled={busy || !url.trim()}>Pull &amp; Restore</button>
        </div>
      </div>

      {st.lastSyncStatus && (
        <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
          Last sync: {st.lastSyncStatus} ({st.lastSyncAt ? new Date(st.lastSyncAt).toLocaleString() : '—'})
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
    </section>
  );
}
