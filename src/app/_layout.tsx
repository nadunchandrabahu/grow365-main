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
import { getEnv } from '@/lib/env';
import { createQueryClient } from '@/lib/queryClient';
import { ThemeProvider, useTheme } from '@/theme';

// Keep the splash up until Lexend is ready, so text never flashes in the system font.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Lexend_400Regular,
    Lexend_500Medium,
    Lexend_600SemiBold,
  });
  const ready = fontsLoaded || fontError !== null;
  const [queryClient] = useState(createQueryClient);
  const env = getEnv();

  useEffect(() => {
    // If the fonts fail, carry on with the system font rather than a stuck splash.
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <ThemeProvider>
      {env.ok ? (
        <QueryClientProvider client={queryClient}>
          <ThemedStack />
        </QueryClientProvider>
      ) : (
        <>
          <ThemedStatusBar />
          <EnvErrorScreen problems={env.problems} />
        </>
      )}
    </ThemeProvider>
  );
}

function ThemedStatusBar() {
  const { statusBarStyle } = useTheme();
  return <StatusBar style={statusBarStyle} />;
}

function ThemedStack() {
  const { colors } = useTheme();
  return (
    <>
      <ThemedStatusBar />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
      />
    </>
  );
}
