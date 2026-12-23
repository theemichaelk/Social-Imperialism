import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, ErrorBanner, Field, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { invoke } from '@/lib/api';
import { useBrand } from '@/context/BrandContext';

type BrandGuidelines = {
  brandName?: string;
  domain?: string;
  description?: string;
  tone?: string;
  audience?: string;
  disallowedTopics?: string;
  sampleMessages?: string;
  affiliateLinks?: string;
};

export default function BrandScreen() {
  return (
    <RequireAuth>
      <BrandBody />
    </RequireAuth>
  );
}

function BrandBody() {
  const { campaignEpoch, activeBrand } = useBrand();
  const [form, setForm] = useState<BrandGuidelines>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await invoke<BrandGuidelines>('get-brand-guidelines');
      setForm(res && typeof res === 'object' ? res : {});
    } catch (e) {
      setError((e as Error).message || 'Could not load brand brain');
    } finally {
      setLoading(false);
    }
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  function set<K extends keyof BrandGuidelines>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function save() {
    setBusy(true);
    setMessage('');
    try {
      await invoke('save-brand-guidelines', form);
      setMessage('Brand brain saved for this campaign.');
    } catch (e) {
      setMessage((e as Error).message || 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Brand Brain" subtitle="Voice, audience, and guidelines" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading brand brain…" /> : null}
      <SectionLabel>Identity</SectionLabel>
      <Field value={form.brandName || ''} onChangeText={(v) => set('brandName', v)} placeholder="Brand name" />
      <Field value={form.domain || ''} onChangeText={(v) => set('domain', v)} placeholder="Domain" />
      <Field value={form.description || ''} onChangeText={(v) => set('description', v)} placeholder="Description" multiline />
      <Field value={form.tone || ''} onChangeText={(v) => set('tone', v)} placeholder="Tone" />
      <Field value={form.audience || ''} onChangeText={(v) => set('audience', v)} placeholder="Audience" />
      <Field value={form.disallowedTopics || ''} onChangeText={(v) => set('disallowedTopics', v)} placeholder="Disallowed topics" multiline />
      <Field value={form.sampleMessages || ''} onChangeText={(v) => set('sampleMessages', v)} placeholder="Sample messages" multiline />
      <Field value={form.affiliateLinks || ''} onChangeText={(v) => set('affiliateLinks', v)} placeholder="Affiliate links" />
      <Btn title={busy ? 'Saving…' : 'Save brand brain'} onPress={save} disabled={busy} />
      {message ? <Muted style={{ marginTop: 10 }}>{message}</Muted> : null}
    </Screen>
  );
}
