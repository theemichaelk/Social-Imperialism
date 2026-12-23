import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Feedback, Field, Loader, Muted, Screen, SectionLabel, StatusPill } from '@/components/ui';
import { invoke } from '@/lib/api';
import { clip } from '@/lib/format';
import { copyText } from '@/lib/clipboard';
import { haptic } from '@/lib/haptics';
import { theme } from '@/lib/theme';
import { useBrand } from '@/context/BrandContext';

type Asset = { id?: string; title?: string; name?: string; type?: string; url?: string; body?: string; content?: string };

export default function LibraryScreen() {
  return (
    <RequireAuth>
      <LibraryBody />
    </RequireAuth>
  );
}

function LibraryBody() {
  const router = useRouter();
  const { campaignEpoch, activeBrand } = useBrand();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await invoke<{ assets?: Asset[] } | Asset[]>('get-content-library');
      const list = Array.isArray(res) ? res : (Array.isArray(res?.assets) ? res.assets : []);
      setAssets(list);
    } catch (e) {
      setError((e as Error).message || 'Could not load library');
    } finally {
      setLoading(false);
    }
  }, [campaignEpoch, activeBrand?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const types = useMemo(() => ['all', ...Array.from(new Set(assets.map((a) => a.type || 'item')))], [assets]);
  const filtered = assets.filter((a) => {
    const hay = `${a.title || ''} ${a.name || ''} ${a.body || ''} ${a.content || ''} ${a.type || ''}`.toLowerCase();
    const matchesQuery = !query.trim() || hay.includes(query.trim().toLowerCase());
    const matchesType = filter === 'all' || (a.type || 'item') === filter;
    return matchesQuery && matchesType;
  });

  async function save() {
    if (!title.trim() && !body.trim()) return;
    setBusy(true);
    try {
      await invoke('save-content-asset', { title: title.trim() || 'Untitled', body: body.trim(), type: 'text' });
      setTitle('');
      setBody('');
      setMessage('Saved to library.');
      haptic('success');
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
      await invoke('delete-content-asset', { id });
      setMessage('Asset removed.');
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Delete failed');
    } finally {
      setBusy(false);
    }
  }

  async function copy(asset: Asset) {
    const ok = await copyText(asset.body || asset.content || asset.title || '');
    setMessage(ok ? 'Copied to clipboard.' : 'Could not copy.');
    haptic(ok ? 'success' : 'warning');
  }

  return (
    <Screen title="Content Library" subtitle="Search, copy, and reuse campaign assets" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      <Field value={query} onChangeText={setQuery} placeholder="Search library…" />
      <View style={styles.filters}>
        {types.map((t) => (
          <Btn key={t} title={t} variant={filter === t ? 'primary' : 'ghost'} onPress={() => setFilter(t)} style={styles.filterBtn} />
        ))}
      </View>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading library…" /> : null}
      <SectionLabel>{filtered.length} assets</SectionLabel>
      {!loading && filtered.length === 0 ? (
        <EmptyState title="No matching assets" body="Save a caption or clear the search filter." />
      ) : (
        filtered.map((a, i) => (
          <Card key={a.id || String(i)}>
            <View style={styles.row}>
              <Text style={styles.title}>{a.title || a.name || 'Asset'}</Text>
              <StatusPill label={a.type || 'item'} />
            </View>
            <Muted>{a.url || 'No media URL'}</Muted>
            <Text style={styles.body}>{clip(a.body || a.content, 180)}</Text>
            <Btn title="Copy" variant="ghost" onPress={() => copy(a)} style={{ marginTop: 8 }} />
            <Btn title="Reuse in composer" variant="purple" onPress={() => router.push('/(tabs)/content')} style={{ marginTop: 8 }} />
            {a.id ? <Btn title="Delete" variant="danger" onPress={() => remove(a.id)} disabled={busy} style={{ marginTop: 8 }} /> : null}
          </Card>
        ))
      )}
      <SectionLabel>Save text asset</SectionLabel>
      <Field value={title} onChangeText={setTitle} placeholder="Title" />
      <Field value={body} onChangeText={setBody} placeholder="Caption or notes" multiline />
      <Btn title={busy ? 'Saving…' : 'Save to library'} onPress={save} disabled={busy} />
      <Feedback message={message} tone="green" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: theme.text, fontWeight: '800', fontSize: 15, flex: 1 },
  body: { color: theme.textSoft, marginTop: 6, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  filterBtn: { paddingVertical: 8, paddingHorizontal: 12 },
});
