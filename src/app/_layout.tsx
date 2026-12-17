import {
  Lexend_400Regular,
  Lexend_500Medium,
  Lexend_600SemiBold,
  useFonts,
} from '@expo-google-fonts/lexend';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';

import { EnvErrorScreen } from '@/components/EnvErrorScreen';
import { ThemedStack } from '@/components/ThemedStack';
import { useHeaderOptions } from '@/components/useHeaderOptions';
import { AuthProvider, useAuth } from '@/features/auth/components/AuthProvider';
import { NotificationsRoot } from '@/features/notifications/components/NotificationsRoot';
import { ThemeSync } from '@/features/settings/api/theme';
import { startCrashReporting } from '@/lib/crashReporting';
import { getEnv } from '@/lib/env';
import { createQueryClient } from '@/lib/queryClient';
import { getSupabase } from '@/lib/supabase';
import { ThemeProvider, useTheme } from '@/theme';

// Keep the splash up until Lexend is ready and the stored session has been read, so text never
// flashes in the system font and the wrong screen never flashes before the right one.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Lexend_400Regular,
    Lexend_500Medium,
    Lexend_600SemiBold,
  });
  // If the fonts fail, carry on with the system font rather than a stuck splash.
  const fontsReady = fontsLoaded || fontError !== null;
  const env = getEnv();
  // Crash reports (task 6.3): off on the local stack and on builds without a Sentry DSN.
  startCrashReporting(env);

  if (!fontsReady) return null;

  return (
    <ThemeProvider>
      {env.ok ? (
        <SignedInOrOut />
      ) : (
        <>
          <HideSplash />
          <ThemedStatusBar />
          <EnvErrorScreen problems={env.problems} />
        </>
      )}
    </ThemeProvider>
  );
}

function SignedInOrOut() {
  const [queryClient] = useState(createQueryClient);
  const [client] = useState(getSupabase);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={client}>
        <GuardedStack />
      </AuthProvider>
    </QueryClientProvider>
  );
}

/**
 * Route guards (tasks 1.2, 1.3): signed-out users only reach the (auth) group and signed-in users
 * only the (app) group; the legal pages are open to both. A screen whose guard turns false is
 * left at once and its history is dropped, so Back can't return to it.
 */
function GuardedStack() {
  const { status, recovering } = useAuth();
  const headerOptions = useHeaderOptions();
  if (status === 'loading') return null;
  // A password-recovery session stays in the auth screens until the new password is saved.
  const signedIn = status === 'signedIn' && !recovering;

  return (
    <>
      <HideSplash />
      <ThemedStatusBar />
      {/* Matches the theme to the account's choice after sign-in (task 5.2). */}
      {signedIn ? <ThemeSync /> : null}
      {/* The daily reminder and notification taps (task 5.3); clears the reminder on sign-out. */}
      <NotificationsRoot signedIn={signedIn} />
      <ThemedStack>
        <Stack.Protected guard={signedIn} redirectTo="/welcome">
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn} redirectTo="/">
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        {/* The legal pages built into the app open signed in (Profile) or out (sign-up). */}
        <Stack.Screen name="legal/[page]" options={headerOptions} />
      </ThemedStack>
    </>
  );
}

function HideSplash() {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  return null;
}

function ThemedStatusBar() {
  const { statusBarStyle } = useTheme();
  return <StatusBar style={statusBarStyle} />;
}
