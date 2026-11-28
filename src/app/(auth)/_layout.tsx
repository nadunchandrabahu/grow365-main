import { Stack } from 'expo-router';

import { useHeaderOptions } from '@/components/useHeaderOptions';
import { useTheme } from '@/theme';

/**
 * Signed-out screens (SPEC §2 auth stack). The root layout keeps signed-in users out.
 * Every screen after Welcome gets a plain native header with a Back button; each screen shows
 * its own title in the content.
 */
export default function AuthLayout() {
  const { colors } = useTheme();
  const headerOptions = useHeaderOptions();
  return (
    <Stack
      screenOptions={{ ...headerOptions, contentStyle: { backgroundColor: colors.background } }}
    >
      <Stack.Screen name="welcome" options={{ headerShown: false }} />
    </Stack>
  );
}
