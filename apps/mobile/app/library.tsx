import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Field, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { invoke } from '@/lib/api';
import { clip } from '@/lib/format';
import { theme } from '@/lib/theme';

type Asset = { id?: string; title?: string; name?: string; type?: string; url?: string; body?: string; content?: string };

export default function LibraryScreen() {
  return (
    <RequireAuth>
      <LibraryBody />
    </RequireAuth>
  );
}

function LibraryBody() {
  const [assets, setAssets] = useState<Asset[]>([]);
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
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function save() {
    if (!title.trim() && !body.trim()) return;
    setBusy(true);
    try {
      await invoke('save-content-asset', { title: title.trim() || 'Untitled', body: body.trim(), type: 'text' });
      setTitle('');
      setBody('');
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
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Delete failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Content Library" subtitle="Campaign assets and saved creatives" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading library…" /> : null}
      <SectionLabel>{assets.length} assets</SectionLabel>
      {!loading && assets.length === 0 ? (
        <EmptyState title="Library is empty" body="Save a caption or creative note to reuse it later." />
      ) : (
        assets.map((a, i) => (
          <Card key={a.id || String(i)}>
            <Text style={styles.title}>{a.title || a.name || 'Asset'}</Text>
            <Muted>{a.type || 'item'}{a.url ? ` · ${a.url}` : ''}</Muted>
            <Text style={styles.body}>{clip(a.body || a.content, 180)}</Text>
            {a.id ? <Btn title="Delete" variant="ghost" onPress={() => remove(a.id)} disabled={busy} style={{ marginTop: 8 }} /> : null}
          </Card>
        ))
      )}
      <SectionLabel>Save text asset</SectionLabel>
      <Field value={title} onChangeText={setTitle} placeholder="Title" />
      <Field value={body} onChangeText={setBody} placeholder="Caption or notes" multiline />
      <Btn title={busy ? 'Saving…' : 'Save to library'} onPress={save} disabled={busy} />
      {message ? <Muted style={{ marginTop: 8 }}>{message}</Muted> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: theme.text, fontWeight: '800', fontSize: 15, marginBottom: 4 },
  body: { color: theme.textSoft, marginTop: 6, lineHeight: 18 },
});
