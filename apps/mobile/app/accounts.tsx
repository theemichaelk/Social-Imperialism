import { useCallback, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, EmptyState, ErrorBanner, Field, Loader, Muted, Screen, SectionLabel } from '@/components/ui';
import { invoke, webUrl } from '@/lib/api';
import { accountStableId } from '@/lib/session';
import { theme } from '@/lib/theme';
import type { LinkedAccount } from '@/lib/types';

export default function AccountsScreen() {
  return (
    <RequireAuth>
      <AccountsBody />
    </RequireAuth>
  );
}

function AccountsBody() {
  const [accounts, setAccounts] = useState<LinkedAccount[]>([]);
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [platform, setPlatform] = useState('LinkedIn');
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [list, hub] = await Promise.all([
        invoke<LinkedAccount[]>('get-linked-accounts'),
        invoke<Record<string, unknown>>('get-account-hub-status').catch(() => null),
      ]);
      setAccounts(Array.isArray(list) ? list : []);
      setStatus(hub && typeof hub === 'object' ? hub : null);
    } catch (e) {
      setError((e as Error).message || 'Could not load accounts');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function unlink(account: LinkedAccount) {
    const id = accountStableId(account);
    if (!id) return;
    setBusy(true);
    try {
      await invoke('unlink-account', id);
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Unlink failed');
    } finally {
      setBusy(false);
    }
  }

  async function linkCredentials() {
    if (!platform.trim() || !handle.trim()) {
      setMessage('Platform and handle are required.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const res = await invoke<{ success?: boolean; error?: string; pendingOAuthUrl?: string }>('link-account', {
        platform: platform.trim(),
        username: handle.trim(),
        handle: handle.trim(),
        method: 'credentials',
      });
      if (res?.success === false) setMessage(res.error || 'Link failed');
      else setMessage('Account saved for this campaign.');
      setHandle('');
      await load();
    } catch (e) {
      setMessage((e as Error).message || 'Link failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Account Hub" subtitle="Linked accounts for the active campaign" refreshing={loading} onRefresh={load}>
      <CampaignBar />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? <Loader label="Loading linked accounts…" /> : null}
      {status ? (
        <Card>
          <Text style={styles.title}>Hub status</Text>
          <Muted>{JSON.stringify(status).slice(0, 180)}</Muted>
        </Card>
      ) : null}
      <SectionLabel>{accounts.length} linked</SectionLabel>
      {!loading && accounts.length === 0 ? (
        <EmptyState title="No linked accounts" body="Add a handle below or finish OAuth on the web Account Hub." />
      ) : (
        accounts.map((acc, i) => (
          <Card key={accountStableId(acc) || String(i)}>
            <Text style={styles.platform}>{acc.platform || 'Social'}</Text>
            <Text style={styles.name}>{acc.name || acc.username || acc.handle || accountStableId(acc)}</Text>
            <Btn title="Disconnect" variant="danger" onPress={() => unlink(acc)} disabled={busy} style={{ marginTop: 10 }} />
          </Card>
        ))
      )}
      <SectionLabel>Add account</SectionLabel>
      <Field value={platform} onChangeText={setPlatform} placeholder="Platform (LinkedIn, Reddit, X…)" />
      <Field value={handle} onChangeText={setHandle} placeholder="Handle or username" />
      <Btn title={busy ? 'Saving…' : 'Save account'} onPress={linkCredentials} disabled={busy} />
      <Btn
        title="Open web OAuth Account Hub"
        variant="ghost"
        onPress={() => Linking.openURL(webUrl('/account-hub'))}
        style={{ marginTop: 8 }}
      />
      {message ? <Muted style={{ marginTop: 10 }}>{message}</Muted> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: theme.text, fontWeight: '800', marginBottom: 6 },
  platform: { color: theme.accent, fontWeight: '800', fontSize: 12 },
  name: { color: theme.text, fontWeight: '700', fontSize: 16, marginTop: 4 },
});
