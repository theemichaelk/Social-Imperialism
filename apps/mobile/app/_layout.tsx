import { DarkTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '@/context/AuthContext';
import { BrandProvider } from '@/context/BrandContext';
import { PushProvider } from '@/context/PushContext';
import { VoiceCommandHost } from '@/components/VoiceCommandHost';
import { theme } from '@/lib/theme';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: theme.bg,
    card: theme.panel,
    text: theme.text,
    border: theme.panelBorder,
    primary: theme.accent,
  },
};

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  return (
    <AuthProvider>
      <BrandProvider>
        <PushProvider>
          <ThemeProvider value={navTheme}>
            <StatusBar style="light" />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: theme.bg },
                animation: 'fade',
              }}
            >
              <Stack.Screen name="index" />
              <Stack.Screen name="login" />
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="campaigns" options={{ headerShown: true, title: 'Campaigns' }} />
              <Stack.Screen name="accounts" options={{ headerShown: true, title: 'Account Hub' }} />
              <Stack.Screen name="calendar" options={{ headerShown: true, title: 'Calendar' }} />
              <Stack.Screen name="library" options={{ headerShown: true, title: 'Library' }} />
              <Stack.Screen name="vault" options={{ headerShown: true, title: 'Prompt Vault' }} />
              <Stack.Screen name="brand" options={{ headerShown: true, title: 'Brand Brain' }} />
              <Stack.Screen name="keywords" options={{ headerShown: true, title: 'Keywords' }} />
              <Stack.Screen name="seo" options={{ headerShown: true, title: 'SEO Tools' }} />
              <Stack.Screen name="design" options={{ headerShown: true, title: 'Design Studio' }} />
              <Stack.Screen name="video" options={{ headerShown: true, title: 'Video Studio' }} />
              <Stack.Screen name="settings" options={{ headerShown: true, title: 'Settings' }} />
              <Stack.Screen name="scheduler" options={{ headerShown: true, title: 'Scheduler' }} />
              <Stack.Screen name="analytics" options={{ headerShown: true, title: 'Analytics' }} />
              <Stack.Screen name="engage" options={{ headerShown: true, title: 'Engagement' }} />
            </Stack>
            <VoiceCommandHost />
          </ThemeProvider>
        </PushProvider>
      </BrandProvider>
    </AuthProvider>
  );
}
