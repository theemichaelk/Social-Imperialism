import { Linking } from 'react-native';
import { RequireAuth } from '@/components/RequireAuth';
import { CampaignBar } from '@/components/CampaignBar';
import { Btn, Card, Muted, Screen, SectionLabel } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { webUrl } from '@/lib/api';

export default function SettingsScreen() {
  return (
    <RequireAuth>
      <SettingsBody />
    </RequireAuth>
  );
}

function SettingsBody() {
  const { me, signOut } = useAuth();
  return (
    <Screen title="Settings" subtitle="Account, billing, and campaign workspace">
      <CampaignBar />
      <Card>
        <SectionLabel>Signed in</SectionLabel>
        <Muted>{me?.user?.email || 'Unknown user'}</Muted>
        <Muted>Plan: {me?.billing?.planName || me?.billing?.plan || '—'} · {me?.billing?.status || 'unknown'}</Muted>
      </Card>
      <Btn title="Manage billing" onPress={() => Linking.openURL(webUrl('/subscribe'))} />
      <Btn title="Open web settings" variant="ghost" onPress={() => Linking.openURL(webUrl('/settings'))} style={{ marginTop: 8 }} />
      <Btn title="Sign out" variant="danger" onPress={() => signOut()} style={{ marginTop: 16 }} />
    </Screen>
  );
}
