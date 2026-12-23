import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Card, EmptyState, ErrorBanner, Field, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { invoke } from '@/lib/api';
import { theme } from '@/lib/theme';

type Prompt = { id: string; title?: string; body?: string; feature?: string };

export default function VaultScreen() {
  return (
    <RequireAuth>
      <VaultBody />
    </RequireAuth>
  );
}

function VaultBody() {
  const [query, setQuery] = useState('');
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [loaded, setLoaded] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
  }, [query]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function open(item: Prompt) {
    try {
      const res = await invoke<{ prompt?: string; item?: Prompt }>('load-prompt-vault-item', { id: item.id });
      setLoaded(res?.prompt || res?.item?.body || item.body || '');
    } catch (e) {
      setError((e as Error).message || 'Could not load prompt');
    }
  }

  return (
    <Screen title="Prompt Vault" subtitle="Reusable campaign prompts" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      <Field value={query} onChangeText={setQuery} placeholder="Search prompts…" />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading vault…" /> : null}
      <SectionLabel>{prompts.length} prompts</SectionLabel>
      {!loading && prompts.length === 0 ? (
        <EmptyState title="No prompts matched" body="Try another search or seed prompts from the web vault." />
      ) : (
        prompts.map((p) => (
          <Pressable key={p.id} onPress={() => open(p)}>
            <Card>
              <Text style={styles.title}>{p.title || 'Untitled'}</Text>
              <Muted>{p.feature || 'general'}</Muted>
            </Card>
          </Pressable>
        ))
      )}
      {loaded ? (
        <Card accent="purple">
          <Text style={styles.body}>{loaded}</Text>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: theme.text, fontWeight: '800', marginBottom: 4 },
  body: { color: theme.textSoft, lineHeight: 20 },
});
