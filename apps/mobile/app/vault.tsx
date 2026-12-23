import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Feedback, Field, Loader, Muted, Screen, SectionLabel, StatusPill } from '@/components/ui';
import { invoke } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { haptic } from '@/lib/haptics';
import { theme } from '@/lib/theme';
import { useBrand } from '@/context/BrandContext';

type Prompt = { id: string; title?: string; body?: string; feature?: string };

export default function VaultScreen() {
  return (
    <RequireAuth>
      <VaultBody />
    </RequireAuth>
  );
}

function VaultBody() {
  const router = useRouter();
  const { campaignEpoch, activeBrand } = useBrand();
  const [query, setQuery] = useState('');
  const [feature, setFeature] = useState('all');
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [loaded, setLoaded] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await invoke<{ prompts?: Prompt[] }>('search-prompt-vault', { query, keyword: query });
      setPrompts(Array.isArray(res?.prompts) ? res.prompts : []);
    } catch (e) {
      setError((e as Error).message || 'Could not load Prompt Vault');
    } finally {
      setLoading(false);
    }
  }, [query, campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const features = useMemo(() => ['all', ...Array.from(new Set(prompts.map((p) => p.feature || 'general')))], [prompts]);
  const visible = prompts.filter((p) => feature === 'all' || (p.feature || 'general') === feature);

  async function open(item: Prompt) {
    try {
      const res = await invoke<{ prompt?: string; item?: Prompt }>('load-prompt-vault-item', { id: item.id });
      setLoaded(res?.prompt || res?.item?.body || item.body || '');
      haptic('light');
    } catch (e) {
      setError((e as Error).message || 'Could not load prompt');
    }
  }

  async function copyLoaded() {
    const ok = await copyText(loaded);
    setMessage(ok ? 'Prompt copied.' : 'Nothing to copy.');
    haptic(ok ? 'success' : 'warning');
  }

  async function remove(id: string) {
    try {
      await invoke('delete-prompt-vault-item', { id });
      setMessage('Prompt deleted.');
      if (loaded) setLoaded('');
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Delete failed');
    }
  }

  return (
    <Screen title="Prompt Vault" subtitle="Search, copy, and reuse campaign prompts" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      <Field value={query} onChangeText={setQuery} placeholder="Search prompts…" />
      <Btn title="Search" variant="ghost" onPress={load} />
      <View style={styles.filters}>
        {features.map((f) => (
          <Pressable key={f} onPress={() => setFeature(f)} style={[styles.chip, feature === f && styles.chipOn]}>
            <Text style={[styles.chipText, feature === f && styles.chipTextOn]}>{f}</Text>
          </Pressable>
        ))}
      </View>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading vault…" /> : null}
      <SectionLabel>{visible.length} prompts</SectionLabel>
      {!loading && visible.length === 0 ? (
        <EmptyState title="No prompts matched" body="Try another search or feature filter." />
      ) : (
        visible.map((p) => (
          <Card key={p.id}>
            <Pressable onPress={() => open(p)}>
              <View style={styles.row}>
                <Text style={styles.title}>{p.title || 'Untitled'}</Text>
                <StatusPill label={p.feature || 'general'} tone="purple" />
              </View>
              <Muted>{p.body ? p.body.slice(0, 90) : 'Tap to load full prompt'}</Muted>
            </Pressable>
            <Btn title="Delete" variant="ghost" onPress={() => remove(p.id)} style={{ marginTop: 8 }} />
          </Card>
        ))
      )}
      {loaded ? (
        <Card accent="purple">
          <Text style={styles.body}>{loaded}</Text>
          <Btn title="Copy prompt" onPress={copyLoaded} style={{ marginTop: 10 }} />
          <Btn title="Reuse in composer" variant="purple" onPress={() => router.push('/(tabs)/content')} style={{ marginTop: 8 }} />
        </Card>
      ) : null}
      <Feedback message={message} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: theme.text, fontWeight: '800', flex: 1 },
  body: { color: theme.textSoft, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: theme.panelBorder, paddingHorizontal: 10, paddingVertical: 6 },
  chipOn: { borderColor: theme.accent, backgroundColor: theme.accentGlow },
  chipText: { color: theme.muted, fontWeight: '700', fontSize: 12 },
  chipTextOn: { color: theme.accent },
});
