import { useState } from 'react';
import { Alert, Linking, Platform } from 'react-native';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, Muted, Screen, SectionLabel } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { IOS_SUBSCRIPTION_NOTICE, webUrl } from '@/lib/api';

export default function SettingsScreen() {
  return (
    <RequireAuth>
      <SettingsBody />
    </RequireAuth>
  );
}

function SettingsBody() {
  const { me, signOut, deleteAccount } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const iosStore = Platform.OS === 'ios';

  function confirmDelete() {
    Alert.alert(
      'Delete Account',
      'This permanently deletes your Social Imperialism account, sessions, and workspace data. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Account',
          style: 'destructive',
          onPress: () => {
            void runDelete();
          },
        },
      ],
    );
  }

  async function runDelete() {
    setBusy(true);
    setError('');
    try {
      await deleteAccount();
    } catch (e) {
      setError((e as Error).message || 'Could not delete account. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Settings" subtitle="Account, billing, and campaign workspace">
      <CampaignBar />
      <Card>
        <SectionLabel>Signed in</SectionLabel>
        <Muted>{me?.user?.email || 'Unknown user'}</Muted>
        <Muted>Plan: {me?.billing?.planName || me?.billing?.plan || '—'} · {me?.billing?.status || 'unknown'}</Muted>
      </Card>
      {iosStore ? (
        <Muted style={{ marginBottom: 12 }}>{IOS_SUBSCRIPTION_NOTICE}</Muted>
      ) : (
        <Btn title="Manage billing" onPress={() => Linking.openURL(webUrl('/subscribe'))} />
      )}
      <Btn title="Open web settings" variant="ghost" onPress={() => Linking.openURL(webUrl('/settings'))} style={{ marginTop: 8 }} />
      <Btn title="Sign out" variant="danger" onPress={() => signOut()} style={{ marginTop: 16 }} />
      <Btn
        title={busy ? 'Deleting…' : 'Delete Account'}
        variant="danger"
        onPress={confirmDelete}
        disabled={busy}
        style={{ marginTop: 8 }}
      />
      {error ? <Muted style={{ marginTop: 8 }}>{error}</Muted> : null}
    </Screen>
  );
}
