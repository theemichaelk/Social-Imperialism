import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Field, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { apiFetch, invoke } from '@/lib/api';
import { theme } from '@/lib/theme';
import { useBrand } from '@/context/BrandContext';

type SeoTool = { id?: string; name?: string; label?: string; description?: string };

export default function SeoScreen() {
  return (
    <RequireAuth>
      <SeoBody />
    </RequireAuth>
  );
}

function SeoBody() {
  const { campaignEpoch, activeBrand } = useBrand();
  const [tools, setTools] = useState<SeoTool[]>([]);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await invoke<{ tools?: SeoTool[] }>('get-seo-tools-list');
      setTools(Array.isArray(res?.tools) ? res.tools : []);
    } catch (e) {
      setError((e as Error).message || 'Could not load SEO tools');
    } finally {
      setLoading(false);
    }
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function runBrief() {
    if (!query.trim()) return;
    setBusy(true);
    setResult('');
    try {
      const brief = await apiFetch('/api/seo/intelligence/brief', {
        method: 'POST',
        body: JSON.stringify({ query: query.trim() }),
      });
      setResult(JSON.stringify(brief, null, 2));
    } catch (e) {
      try {
        const fallback = await invoke('run-seo-tool', { toolId: tools[0]?.id, payload: { query: query.trim() } });
        setResult(JSON.stringify(fallback, null, 2));
      } catch (inner) {
        setError((inner as Error).message || (e as Error).message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="SEO Tools" subtitle="Campaign search intelligence" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading SEO tools…" /> : null}
      <SectionLabel>{tools.length} tools</SectionLabel>
      {!loading && tools.length === 0 ? (
        <EmptyState title="No SEO tools listed" body="Run an intelligence brief below — it uses the campaign-scoped SEO API." />
      ) : (
        tools.map((t, i) => (
          <Card key={t.id || String(i)}>
            <Text style={styles.title}>{t.label || t.name || t.id}</Text>
            <Muted>{t.description || 'SEO workflow'}</Muted>
          </Card>
        ))
      )}
      <SectionLabel>Intelligence brief</SectionLabel>
      <Field value={query} onChangeText={setQuery} placeholder="Query, URL, or topic" />
      <Btn title={busy ? 'Running…' : 'Run brief'} onPress={runBrief} disabled={busy} />
      {result ? (
        <Card style={{ marginTop: 12 }}>
          <Text style={styles.result}>{result}</Text>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: theme.text, fontWeight: '800', marginBottom: 4 },
  result: { color: theme.textSoft, fontSize: 12, lineHeight: 18 },
});
