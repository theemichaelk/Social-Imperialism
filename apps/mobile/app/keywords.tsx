import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Field, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { invoke } from '@/lib/api';
import { theme } from '@/lib/theme';
import { useBrand } from '@/context/BrandContext';

type Keyword = { id?: string; term?: string; platforms?: string[]; intent?: string };

export default function KeywordsScreen() {
  return (
    <RequireAuth>
      <KeywordsBody />
    </RequireAuth>
  );
}

function KeywordsBody() {
  const { campaignEpoch, activeBrand } = useBrand();
  const [keywords, setKeywords] = useState<Keyword[]>([]);
  const [term, setTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await invoke<Keyword[]>('get-keywords');
      setKeywords(Array.isArray(list) ? list : []);
    } catch (e) {
      setError((e as Error).message || 'Could not load keywords');
    } finally {
      setLoading(false);
    }
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function add() {
    if (!term.trim()) return;
    setBusy(true);
    try {
      await invoke('save-keywords', { merge: true, keywords: [{ term: term.trim(), platforms: ['All'] }] });
      setTerm('');
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id?: string) {
    if (!id) return;
    setBusy(true);
    try {
      await invoke('delete-keyword', { id });
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Delete failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Keywords" subtitle="Campaign discovery terms" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading keywords…" /> : null}
      <SectionLabel>{keywords.length} keywords</SectionLabel>
      {!loading && keywords.length === 0 ? (
        <EmptyState title="No keywords yet" body="Add terms this campaign should scout across social platforms." />
      ) : (
        keywords.map((k, i) => (
          <Card key={k.id || String(i)}>
            <Text style={styles.term}>{k.term}</Text>
            <Muted>{(k.platforms || ['All']).join(', ')} · {k.intent || 'mentions'}</Muted>
            {k.id ? <Btn title="Delete" variant="ghost" onPress={() => remove(k.id)} disabled={busy} style={{ marginTop: 8 }} /> : null}
          </Card>
        ))
      )}
      <SectionLabel>Add keyword</SectionLabel>
      <Field value={term} onChangeText={setTerm} placeholder="Keyword or phrase" />
      <Btn title={busy ? 'Saving…' : 'Add keyword'} onPress={add} disabled={busy} />
      {message ? <Muted style={{ marginTop: 8 }}>{message}</Muted> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  term: { color: theme.text, fontWeight: '800', fontSize: 15, marginBottom: 4 },
});
