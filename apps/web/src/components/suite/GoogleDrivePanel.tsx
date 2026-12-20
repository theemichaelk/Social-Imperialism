'use client';

import React, { useEffect, useState } from 'react';
import { suiteFetch } from '@/lib/suiteApi';

type Provider = { id: string; label: string; kind: string; hint?: string };
type Connection = {
  id: string;
  provider: string;
  label: string;
  healthy: boolean;
  email?: string | null;
  detail?: string | null;
  note?: string | null;
  isDefault?: boolean;
};
type Hub = {
  providers: Provider[];
  oauth: Record<string, boolean>;
  connections: Connection[];
  redirectUri?: string;
};

const ADMIN_EMAILS = ['theesaintmichael@gmail.com', 'michaelk@tsbrenterprises.com'];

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
  const [loginHint, setLoginHint] = useState(ADMIN_EMAILS[0]);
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

  useEffect(() => { void load().catch((err: Error) => setMsg(err.message)); }, []);

  const chosen = hub?.providers?.find((item) => item.id === provider);
  const canSignIn = !!hub?.oauth?.[provider];

  async function connectSignIn() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await suiteFetch<{ url: string }>('/storage/oauth/start', {
        method: 'POST',
        body: JSON.stringify({ provider, loginHint }),
      });
      window.location.assign(res.url);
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
      {(hub?.connections || []).length === 0 && (
        <p className="text-xs text-slate-300">No storage is connected for this workspace yet.</p>
      )}
      <ul className="space-y-2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {(hub?.connections || []).map((item) => (
          <li key={item.id} className="rounded-xl border border-slate-700 px-3 py-3">
            <p className="text-sm text-white" style={{ margin: 0 }}>
              {item.label}
              {item.isDefault ? ' · workspace default' : ''}
              {item.healthy ? ' · healthy' : ' · not healthy'}
              {item.email ? ` · ${item.email}` : ''}
            </p>
            {item.detail && <p className="text-xs text-slate-400" style={{ margin: '4px 0 0' }}>{item.detail}</p>}
            {item.note && <p className="text-xs text-amber-200" style={{ margin: '4px 0 0' }}>{item.note}</p>}
            <div className="flex flex-wrap gap-2" style={{ marginTop: 8 }}>
              <button type="button" className="btn" style={{ minHeight: 44 }} disabled={busy} onClick={() => act('/storage/connections/test', item.id, 'Test finished.')}>Test again</button>
              <button type="button" className="btn" style={{ minHeight: 44 }} disabled={busy || !item.healthy} onClick={() => act('/storage/connections/default', item.id, 'Workspace default updated.')}>Use for this workspace</button>
              <button type="button" className="btn" style={{ minHeight: 44 }} disabled={busy} onClick={() => act('/storage/connections/disconnect', item.id, 'Disconnected. The saved secret is gone.')}>Disconnect</button>
            </div>
          </li>
        ))}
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
          <select id="storage-email" value={loginHint} onChange={(e) => setLoginHint(e.target.value)} style={fieldStyle}>
            {ADMIN_EMAILS.map((email) => <option key={email} value={email}>{email}</option>)}
          </select>
          <button type="button" className="btn primary" style={{ minHeight: 44 }} disabled={busy || !canSignIn} onClick={connectSignIn}>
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
