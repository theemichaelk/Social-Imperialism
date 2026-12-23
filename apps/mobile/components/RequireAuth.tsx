import { ReactNode } from 'react';
import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { useAuth } from '@/context/AuthContext';
import { Loader } from '@/components/ui';
import { theme } from '@/lib/theme';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { ready, token } = useAuth();
  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Loader />
      </View>
    );
  }
  if (!token) return <Redirect href="/login" />;
  return <>{children}</>;
}
