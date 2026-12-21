'use client';

import { useState } from 'react';
import { invoke } from '@/lib/api';
import { openBrowserTab, pollOAuthUntilComplete, startBrowserConnect } from '@/lib/oauthConnect';

type FinishResult = { success?: boolean; error?: string; linked?: number };

/**
 * One-click "Connect Tumblr": starts Tumblr OAuth 2.0 in a full browser tab,
 * polls the flow, then finishes discovery so every Tumblr blog is linked
 * to the active campaign automatically.
 */
export function TumblrConnectButton({ beforeConnect }: { beforeConnect?: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function connect() {
    setBusy(true);
    setStatus('Starting Tumblr authorization…');
    try {
      if (beforeConnect) await beforeConnect();
      const begin = await startBrowserConnect({ platform: 'Tumblr' });
      if (begin.success === false) throw new Error(begin.error || 'Could not start Tumblr connect');
      if (begin.mode === 'token') {
        const res = await invoke<FinishResult>('connect-platform', { platform: 'Tumblr', method: 'oauth' });
        if (res?.success === false) throw new Error(res.error || 'Tumblr connect failed');
        setStatus('Tumblr connected.');
        return;
      }
      const url = begin.oauthUrl || begin.openUrl;
      if (!url || !begin.state) throw new Error(begin.message || 'Tumblr OAuth app is not configured — save the Tumblr Client ID + Secret first.');
      if (begin.mode && begin.mode !== 'oauth') {
        throw new Error('Tumblr OAuth app is not configured — save the Tumblr Client ID + Secret first.');
      }
      if (!(begin as { opened?: boolean }).opened) openBrowserTab(url);
      setStatus('Finish signing in to Tumblr in the new browser tab…');
      const poll = await pollOAuthUntilComplete(begin.state);
      if (!poll.ok) throw new Error(poll.error);
      const fin = await invoke<FinishResult>('finish-platform-oauth-connect', { state: begin.state, platform: 'Tumblr' });
      if (fin?.success === false) throw new Error(fin.error || 'Tumblr linking failed');
      setStatus('Tumblr connected — ' + (fin?.linked || 1) + ' blog(s) linked.');
    } catch (e) {
      setStatus('Tumblr connect failed: ' + ((e as Error).message || 'unknown error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tumblr-connect" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0 12px' }}>
      <button type="button" className="btn" onClick={connect} disabled={busy}>
        {busy ? 'Connecting Tumblr…' : 'Connect Tumblr'}
      </button>
      <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
        {status || 'Authorize Tumblr once; your blogs are discovered and linked to this campaign automatically.'}
      </span>
    </div>
  );
}
