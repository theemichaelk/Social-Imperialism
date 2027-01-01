'use client';

import React, { useEffect, useState } from 'react';
import { auth } from '@/lib/api';
import { suiteFetch } from '@/lib/suiteApi';

type Provider = { id: string; label: string; kind: string; hint?: string };
type Connection = {
  id: string;
  provider: string;
  label: string;
  healthy: boolean;
  status?: string;
  email?: string | null;
  detail?: string | null;
  note?: string | null;
  lastOkAt?: string | null;
  lastError?: string | null;
  scope?: string | null;
  needsReconnect?: boolean;
  isDefault?: boolean;
  usedForMedia?: boolean;
};
type GoogleWindow = Window & {
  gapi?: {
    load: (name: string, opts: { callback: () => void; onerror?: (err?: unknown) => void }) => void;
    picker?: unknown;
  };
  google?: {
    picker?: {
      PickerBuilder: new () => any;
      DocsView: new () => any;
      Action: { PICKED: string; CANCEL: string };
    };
  };
};

const GOOGLE_API_SCRIPT = 'https://apis.google.com/js/api.js';
let pickerLoadPromise: Promise<void> | null = null;

function loadGooglePickerApi(): Promise<void> {
  const win = window as GoogleWindow;
  if (win.google?.picker?.PickerBuilder) return Promise.resolve();
  if (pickerLoadPromise) return pickerLoadPromise;

  pickerLoadPromise = new Promise<void>((resolve, reject) => {
    const loadPickerModule = () => {
      if (!win.gapi?.load) {
        pickerLoadPromise = null;
        reject(new Error('Google API script loaded without gapi.load.'));
        return;
      }
      win.gapi.load('picker', {
        callback: () => resolve(),
        onerror: () => {
          pickerLoadPromise = null;
          reject(new Error('Google Picker library failed to load.'));
        },
      });
    };

    if (win.gapi?.load) {
      loadPickerModule();
      return;
    }

    const existing = document.querySelector(`script[src="${GOOGLE_API_SCRIPT}"]`) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', loadPickerModule, { once: true });
      existing.addEventListener('error', () => {
        pickerLoadPromise = null;
        reject(new Error('Could not load Google Picker script.'));
      }, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GOOGLE_API_SCRIPT;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', loadPickerModule, { once: true });
    script.addEventListener('error', () => {
      pickerLoadPromise = null;
      reject(new Error('Could not load Google Picker script.'));
    }, { once: true });
    document.head.appendChild(script);
  });

  return pickerLoadPromise;
}
type Hub = {
  providers: Provider[];
  oauth: Record<string, boolean>;
  connections: Connection[];
  redirectUri?: string;
};

const ADMIN_EMAILS = ['theesaintmichael@gmail.com', 'michaelk@tsbrenterprises.com'];

function formatTimestamp(value?: string | null): string {
  if (!value) return 'None yet';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

function statusBadgeStyle(status: string): React.CSSProperties {
  if (status === 'connected') {
    return {
      borderColor: 'rgba(16, 185, 129, 0.5)',
      background: 'rgba(6, 78, 59, 0.6)',
      color: '#a7f3d0',
    };
  }
  if (status === 'revoked' || status === 'error') {
    return {
      borderColor: 'rgba(239, 68, 68, 0.55)',
      background: 'rgba(127, 29, 29, 0.6)',
      color: '#fecaca',
    };
  }
  return {
    borderColor: 'rgba(148, 163, 184, 0.45)',
    background: 'rgba(30, 41, 59, 0.7)',
    color: '#e2e8f0',
  };
}

const fieldStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  borderRadius: 12,
  background: '#020617',
  border: '1px solid #334155',
  padding: '10px 12px',
  color: '#f8fafc',
  fontSize: 14,
};

export default function GoogleDrivePanel() {
  const [hub, setHub] = useState<Hub | null>(null);
  const [provider, setProvider] = useState('google_drive');
  const [userEmail, setUserEmail] = useState('');
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [loginHint, setLoginHint] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [accessKeyId, setAccessKeyId] = useState('');
  const [secretAccessKey, setSecretAccessKey] = useState('');
  const [bucket, setBucket] = useState('');
  const [region, setRegion] = useState('us-east-1');
  const [endpoint, setEndpoint] = useState('');
  const [url, setUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await suiteFetch<Hub>('/storage/connections');
    setHub(res);
  };

  useEffect(() => {
    void load().catch((err: Error) => setMsg(err.message));
  }, []);

  useEffect(() => {
    let active = true;
    void auth.me()
      .then((me) => {
        if (!active) return;
        const email = me?.user?.email?.trim() || '';
        const admin = !!me?.user?.isAdmin;
        setUserEmail(email);
        setIsPlatformAdmin(admin);
        setLoginHint((prev) => prev || email || (admin ? ADMIN_EMAILS[0] : ''));
      })
      .catch(() => {
        /* keep loginHint editable if session lookup fails */
      });
    return () => { active = false; };
  }, []);

  const chosen = hub?.providers?.find((item) => item.id === provider);
  const canSignIn = !!hub?.oauth?.[provider];
  const emailOptions = isPlatformAdmin
    ? Array.from(new Set([...(userEmail ? [userEmail] : []), ...ADMIN_EMAILS]))
    : [];
  const defaultConnection = (hub?.connections || []).find((item) => item.usedForMedia ?? item.isDefault);
  const defaultDisconnected = Boolean(
    defaultConnection
    && (
      defaultConnection.status === 'error'
      || defaultConnection.status === 'revoked'
      || !defaultConnection.healthy
    ),
  );

  async function connectSignIn(targetProvider = provider, hintOverride?: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await suiteFetch<{ url: string }>('/storage/oauth/start', {
        method: 'POST',
        body: JSON.stringify({ provider: targetProvider, loginHint: hintOverride ?? loginHint }),
      });
      window.location.assign(res.url);
    } catch (err) {
      setMsg((err as Error).message);
      setBusy(false);
    }
  }

  async function openGooglePicker() {
    setBusy(true);
    setMsg(null);
    try {
      const cfg = await suiteFetch<{ apiKey: string; appId: string; accessToken: string }>('/storage/drive/picker-config');
      if (!cfg.apiKey || !cfg.appId || !cfg.accessToken) {
        throw new Error('Google Picker is not configured on this server (missing GOOGLE_PICKER_API_KEY or GOOGLE_PICKER_APP_ID).');
      }
      await loadGooglePickerApi();
      const pickerApi = (window as GoogleWindow).google?.picker;
      if (!pickerApi?.PickerBuilder) {
        throw new Error('Google Picker failed to initialize.');
      }
      const view = new pickerApi.DocsView()
        .setIncludeFolders(false)
        .setSelectFolderEnabled(false);
      const picker = new pickerApi.PickerBuilder()
        .addView(view)
        .setOAuthToken(cfg.accessToken)
        .setDeveloperKey(cfg.apiKey)
        .setAppId(cfg.appId)
        .setCallback(async (data: { action?: string; docs?: Array<{ id?: string }> }) => {
          if (data?.action === pickerApi.Action.CANCEL) {
            setBusy(false);
            return;
          }
          if (data?.action !== pickerApi.Action.PICKED) return;
          const fileId = data?.docs?.[0]?.id;
          if (!fileId) {
            setMsg('No file was selected from Google Drive.');
            setBusy(false);
            return;
          }
          try {
            const res = await suiteFetch<{ asset?: { name?: string } }>('/storage/drive/import', {
              method: 'POST',
              body: JSON.stringify({ fileId }),
            });
            setMsg(`Imported ${res.asset?.name || 'file'} from Google Drive.`);
          } catch (err) {
            setMsg((err as Error).message);
          } finally {
            setBusy(false);
          }
        })
        .build();
      picker.setVisible(true);
    } catch (err) {
      setMsg((err as Error).message);
      setBusy(false);
    }
  }

  async function saveKeys() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await suiteFetch<{ note?: string; connection?: Connection }>('/storage/connections', {
        method: 'POST',
        body: JSON.stringify({
          provider,
          accessToken,
          accessKeyId,
          secretAccessKey,
          bucket,
          region,
          endpoint,
          url,
          username,
          password,
        }),
      });
      setAccessToken('');
      setSecretAccessKey('');
      setPassword('');
      setMsg(res.note || (res.connection?.healthy ? `${res.connection.label} passed its test.` : 'Saved, and the test did not pass.'));
      await load();
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function act(path: string, id: string, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await suiteFetch<{ note?: string }>(path, {
        method: 'POST',
        body: JSON.stringify({ id }),
      });
      setMsg(res.note || done);
      await load();
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-sky-500/25 bg-[#071124]/95 p-5 space-y-3">
      <h2 className="text-base font-bold text-white">Storage connections</h2>
      <p className="text-xs text-slate-300">
        Connect the storage this workspace should use. Google Drive, OneDrive, Dropbox, Amazon S3, any S3-compatible bucket, WebDAV, and Box are available. A connection is healthy only after its own test passes. Secrets stay encrypted on this server.
      </p>
      {defaultDisconnected && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/60 bg-red-950/70 px-3 py-2.5 text-xs font-medium text-red-200"
        >
          Storage disconnected — reconnect to keep uploading
        </div>
      )}
      {(hub?.connections || []).length === 0 && (
        <p className="text-xs text-slate-300">No storage is connected for this workspace yet.</p>
      )}
      <ul className="space-y-2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {(hub?.connections || []).map((item) => {
          const status = item.status || (item.healthy ? 'connected' : 'error');
          const usedForMedia = Boolean(item.usedForMedia ?? item.isDefault);
          return (
            <li key={item.id} className="rounded-xl border border-slate-700 px-3 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm text-white" style={{ margin: 0 }}>
                  {item.label}
                  {item.email ? ` · ${item.email}` : ''}
                </p>
                <span
                  className="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                  style={statusBadgeStyle(status)}
                >
                  {status}
                </span>
                {usedForMedia && (
                  <span className="rounded-full border border-sky-400/50 bg-sky-950/70 px-2 py-0.5 text-[11px] font-semibold text-sky-200">
                    Used for media
                  </span>
                )}
                {item.needsReconnect && (
                  <span className="rounded-full border border-amber-400/50 bg-amber-950/70 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                    Needs reconnect
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400" style={{ margin: '4px 0 0' }}>
                Last successful write: {formatTimestamp(item.lastOkAt)}
              </p>
              {item.detail && <p className="text-xs text-slate-400" style={{ margin: '4px 0 0' }}>{item.detail}</p>}
              {item.needsReconnect && (
                <p className="text-xs text-amber-200" style={{ margin: '4px 0 0' }}>
                  Reconnect Google Drive to switch to per-file (drive.file) access.
                </p>
              )}
              {item.lastError && item.lastError !== item.note && (
                <p className="text-xs text-red-200" style={{ margin: '4px 0 0' }}>{item.lastError}</p>
              )}
              {item.note && <p className="text-xs text-amber-200" style={{ margin: '4px 0 0' }}>{item.note}</p>}
              <div className="flex flex-wrap gap-2" style={{ marginTop: 8 }}>
                {item.provider === 'google_drive' && item.healthy && item.isDefault && (
                  <button type="button" className="btn primary" style={{ minHeight: 44 }} disabled={busy} onClick={openGooglePicker}>
                    Pick from Google Drive
                  </button>
                )}
                {item.provider === 'google_drive' && item.needsReconnect && hub?.oauth?.google_drive && (
                  <button type="button" className="btn" style={{ minHeight: 44 }} disabled={busy} onClick={() => connectSignIn('google_drive', item.email ?? '')}>
                    Reconnect Google Drive
                  </button>
                )}
                <button type="button" className="btn" style={{ minHeight: 44 }} disabled={busy} onClick={() => act('/storage/connections/test', item.id, 'Test finished.')}>Test again</button>
                <button type="button" className="btn" style={{ minHeight: 44 }} disabled={busy || !item.healthy} onClick={() => act('/storage/connections/default', item.id, 'Workspace default updated.')}>Use for this workspace</button>
                <button type="button" className="btn" style={{ minHeight: 44 }} disabled={busy} onClick={() => act('/storage/connections/disconnect', item.id, 'Disconnected. The saved secret is gone.')}>Disconnect</button>
              </div>
            </li>
          );
        })}
      </ul>
      <label className="text-xs text-slate-300" htmlFor="storage-provider">Storage type</label>
      <select id="storage-provider" value={provider} onChange={(e) => setProvider(e.target.value)} style={fieldStyle}>
        {(hub?.providers || [{ id: 'google_drive', label: 'Google Drive', kind: 'oauth' }]).map((item) => (
          <option key={item.id} value={item.id}>{item.label}</option>
        ))}
      </select>
      {chosen?.hint && <p className="text-xs text-slate-400">{chosen.hint}</p>}
      {chosen?.kind === 'oauth' && (
        <>
          <label className="text-xs text-slate-300" htmlFor="storage-email">Account to suggest at sign-in</label>
          {isPlatformAdmin ? (
            <select id="storage-email" value={loginHint} onChange={(e) => setLoginHint(e.target.value)} style={fieldStyle}>
              {emailOptions.map((email) => <option key={email} value={email}>{email}</option>)}
            </select>
          ) : (
            <input
              id="storage-email"
              type="email"
              value={loginHint}
              onChange={(e) => setLoginHint(e.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
              style={fieldStyle}
            />
          )}
          <button type="button" className="btn primary" style={{ minHeight: 44 }} disabled={busy || !canSignIn} onClick={() => connectSignIn()}>
            {canSignIn ? `Sign in to ${chosen.label}` : `${chosen.label} sign-in is not configured`}
          </button>
          <input value={accessToken} onChange={(e) => setAccessToken(e.target.value)} placeholder="Or paste an access token" autoComplete="off" style={fieldStyle} />
        </>
      )}
      {chosen?.kind === 'token' && (
        <input value={accessToken} onChange={(e) => setAccessToken(e.target.value)} placeholder="Access token" autoComplete="off" style={fieldStyle} />
      )}
      {chosen?.kind === 's3' && (
        <>
          <input value={bucket} onChange={(e) => setBucket(e.target.value)} placeholder="Bucket name" style={fieldStyle} />
          <input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Region" style={fieldStyle} />
          <input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="Endpoint, only for S3-compatible storage" style={fieldStyle} />
          <input value={accessKeyId} onChange={(e) => setAccessKeyId(e.target.value)} placeholder="Access key" autoComplete="off" style={fieldStyle} />
          <input value={secretAccessKey} onChange={(e) => setSecretAccessKey(e.target.value)} placeholder="Secret key" type="password" autoComplete="off" style={fieldStyle} />
        </>
      )}
      {chosen?.kind === 'webdav' && (
        <>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://cloud.example.com/remote.php/dav/files/name/" style={fieldStyle} />
          <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" autoComplete="off" style={fieldStyle} />
          <input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" type="password" autoComplete="off" style={fieldStyle} />
        </>
      )}
      <button type="button" className="btn" style={{ minHeight: 44 }} disabled={busy} onClick={saveKeys}>Test and save</button>
      {msg && <p className="text-xs text-slate-100">{msg}</p>}
    </section>
  );
}
