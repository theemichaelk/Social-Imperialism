'use client';

import { useEffect, useState } from 'react';
import { commandoApi, COMMANDO_PLATFORMS, type OnboardingSession } from '@/lib/commandoApi';
import { SecureSecretInputModal } from '@/components/SecureSecretInputModal';

const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

/** §7 onboarding pipeline panel for LIVE SUPPORT and Imperialism Brain. */
export function OnboardingPipelinePanel({ source = 'live_support' }: { source?: string }) {
  const [session, setSession] = useState<OnboardingSession | null>(null);
  const [form, setForm] = useState({ businessName: '', website: '', email: '', brandVoice: '', niches: '', keywords: '', brands: '', accounts: '', platforms: [] as string[] });
  const [msg, setMsg] = useState('');
  const [secretPlatform, setSecretPlatform] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('commandoOnboardingSessionId');
      if (saved) commandoApi.onboardingStatus(saved).then((r) => setSession(r.session)).catch(() => undefined);
    } catch (_) { /* storage unavailable */ }
  }, []);

  function remember(s: OnboardingSession) {
    setSession(s);
    try { window.localStorage.setItem('commandoOnboardingSessionId', s.sessionId); } catch (_) { /* ignore */ }
  }

  async function start() {
    try { remember((await commandoApi.onboardingStart({ source })).session); } catch (e) { setMsg((e as Error).message); }
  }

  async function submitIntake() {
    if (!session) return;
    try {
      const r = await commandoApi.onboardingIntake(session.sessionId, {
        businessName: form.businessName, website: form.website || undefined, email: form.email || undefined, brandVoice: form.brandVoice,
        niches: splitList(form.niches), keywords: splitList(form.keywords), brands: splitList(form.brands), accounts: splitList(form.accounts),
        platforms: form.platforms,
      });
      if (r.secureInputRequired) {
        setMsg('That looks like a secret. Keys are never accepted in chat or forms; use the secure key input.');
        setSecretPlatform(form.platforms[0] || 'twitter');
        return;
      }
      if (r.session) setSession(r.session);
      setMsg('Intake saved.');
    } catch (e) { setMsg((e as Error).message); }
  }

  async function refresh() {
    if (!session) return;
    try { setSession((await commandoApi.onboardingStatus(session.sessionId)).session); } catch (_) { /* ignore */ }
  }

  async function provision() {
    if (!session) return;
    try { setSession((await commandoApi.onboardingProvision(session.sessionId)).session); } catch (e) { setMsg((e as Error).message); }
  }

  async function complete(checkpointId: string) {
    if (!session) return;
    try { setSession((await commandoApi.onboardingCompleteCheckpoint(session.sessionId, checkpointId)).session); } catch (e) { setMsg((e as Error).message); }
  }

  async function launch() {
    if (!session) return;
    try {
      const r = await commandoApi.onboardingLaunch(session.sessionId, { mode: 'draft_first' });
      setSession(r.session);
      setMsg('Blueprint launched in draft-first mode.');
    } catch (e) { setMsg((e as Error).message); }
  }

  const platforms = session ? Object.values(session.platforms || {}) : [];
  const openCheckpoints = session ? (session.checkpoints || []).filter((c) => c.status === 'open') : [];

  return (
    <section data-testid="onboarding-pipeline-panel" style={{ padding: 14, borderRadius: 12, border: '1px solid rgba(148,163,184,0.25)', margin: '12px 0' }}>
      <h3 style={{ marginTop: 0 }}>Set up my business — onboarding pipeline</h3>
      {msg && <div role="status">{msg}</div>}
      {!session && <button type="button" className="btn" onClick={start}>Start onboarding</button>}
      {session && (
        <>
          <div style={{ fontSize: 13, opacity: 0.8 }}>Session status: {session.status}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8, margin: '8px 0' }}>
            <input placeholder="Business name" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
            <input placeholder="Website (https://...)" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            <input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <input placeholder="Brand voice" value={form.brandVoice} onChange={(e) => setForm({ ...form, brandVoice: e.target.value })} />
            <input placeholder="Niches" value={form.niches} onChange={(e) => setForm({ ...form, niches: e.target.value })} />
            <input placeholder="Keywords" value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
            <input placeholder="Brands to watch" value={form.brands} onChange={(e) => setForm({ ...form, brands: e.target.value })} />
            <input placeholder="Accounts to watch" value={form.accounts} onChange={(e) => setForm({ ...form, accounts: e.target.value })} />
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {COMMANDO_PLATFORMS.map((p) => {
              const on = form.platforms.includes(p);
              return (
                <button key={p} type="button" onClick={() => setForm({ ...form, platforms: on ? form.platforms.filter((x) => x !== p) : [...form.platforms, p] })}
                  style={{ padding: '2px 8px', borderRadius: 999, border: '1px solid rgba(148,163,184,0.4)', background: on ? 'rgba(56,189,248,0.25)' : 'transparent', color: 'inherit' }}>{p}</button>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' }}>
            <button type="button" className="btn" onClick={submitIntake}>Save intake</button>
            <button type="button" className="btn" onClick={provision} disabled={!session.intakeComplete}>Provision platforms</button>
            <button type="button" className="btn" onClick={() => setSecretPlatform(form.platforms[0] || 'twitter')}>Add keys securely</button>
            <button type="button" className="btn" onClick={launch}>Launch (draft-first)</button>
            <button type="button" className="btn" onClick={refresh}>Refresh</button>
          </div>
          {platforms.length > 0 && (
            <div>
              <strong>Platform lanes</strong>
              {platforms.map((p) => (
                <div key={p.platform} style={{ fontSize: 13 }}>{p.platform}: {p.state}{p.tier ? ' · ' + p.tier : ''}{p.remediation ? ' · ' + p.remediation : ''}</div>
              ))}
            </div>
          )}
          {openCheckpoints.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <strong>Waiting for you</strong>
              {openCheckpoints.map((c) => (
                <div key={c.checkpointId} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '4px 0' }}>
                  <span>{c.handoff?.title || c.platform}</span>
                  <a className="btn" href={c.handoff?.href || '/account-hub/browser-connect'}>Open step</a>
                  <button type="button" className="btn" onClick={() => complete(c.checkpointId)}>I completed this step</button>
                </div>
              ))}
            </div>
          )}
          {session.launch && <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{JSON.stringify(session.launch, null, 2)}</pre>}
          {secretPlatform && (
            <SecureSecretInputModal sessionId={session.sessionId} platform={secretPlatform} open onClose={() => setSecretPlatform(null)} onStored={refresh} />
          )}
        </>
      )}
    </section>
  );
}

export default OnboardingPipelinePanel;
