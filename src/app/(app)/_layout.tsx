import { Stack } from 'expo-router';

import { ThemedStack } from '@/components/ThemedStack';
import { useHeaderOptions } from '@/components/useHeaderOptions';

/**
 * Signed-in screens. The root layout only lets signed-in users in (task 1.2). Home has no header;
 * screens pushed from it (Profile and its screens, tasks 1.4–1.6; the study reader, 2.4/2.5) get a native Back header.
 * Tabs (SPEC §2) replace the Home → Profile link later.
 */
export default function AppLayout() {
  const headerOptions = useHeaderOptions();
  return (
    <ThemedStack>
      <Stack.Screen name="profile/index" options={headerOptions} />
      <Stack.Screen name="profile/change-password" options={headerOptions} />
      <Stack.Screen name="profile/delete-account" options={headerOptions} />
      <Stack.Screen name="study/[id]" options={headerOptions} />
    </ThemedStack>
  );
}
