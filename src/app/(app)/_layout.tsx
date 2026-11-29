import { Stack } from 'expo-router';

import { ThemedStack } from '@/components/ThemedStack';
import { useHeaderOptions } from '@/components/useHeaderOptions';

/**
 * Signed-in screens. The root layout only lets signed-in users in (task 1.2). The tabs (Home,
 * Journal, Profile; task 3.2) sit at the bottom of this stack with no header; the screens pushed
 * over them (the study reader, the journal editor, Profile's sub-screens) get a native Back header
 * and cover the tab bar.
 */
export default function AppLayout() {
  const headerOptions = useHeaderOptions();
  return (
    <ThemedStack>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="profile/change-password" options={headerOptions} />
      <Stack.Screen name="profile/delete-account" options={headerOptions} />
      <Stack.Screen name="study/[id]" options={headerOptions} />
      <Stack.Screen name="journal/[id]" options={headerOptions} />
    </ThemedStack>
  );
}
