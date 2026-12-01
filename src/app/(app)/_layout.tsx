import { Stack } from 'expo-router';
import type { NativeStackNavigationOptions } from 'expo-router';

import { ThemedStack } from '@/components/ThemedStack';
import { useHeaderOptions } from '@/components/useHeaderOptions';

/**
 * Signed-in screens. The root layout only lets signed-in users in (task 1.2). The tabs (Home,
 * Journal, Profile; task 3.2) sit at the bottom of this stack with no header; the screens pushed
 * over them (the study reader, the journal editor, Profile's sub-screens) get a native Back header
 * and cover the tab bar. The group password and Report (task 4.2), and a post's actions, a
 * member's profile and the owner's password sheet (task 4.3), and a home study's full summary
 * (home redesign, 2026-12-01), are native form sheets sized to
 * their content; Android draws no header inside a sheet, so each shows its own heading.
 */
export default function AppLayout() {
  const headerOptions = useHeaderOptions();
  const sheetOptions: NativeStackNavigationOptions = {
    presentation: 'formSheet',
    sheetAllowedDetents: 'fitToContents',
    sheetGrabberVisible: true,
    headerShown: false,
  };
  return (
    <ThemedStack>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="profile/edit" options={headerOptions} />
      <Stack.Screen name="profile/appearance" options={headerOptions} />
      <Stack.Screen name="profile/notifications" options={headerOptions} />
      <Stack.Screen name="profile/change-password" options={headerOptions} />
      <Stack.Screen name="profile/delete-account" options={headerOptions} />
      <Stack.Screen name="study/[id]" options={headerOptions} />
      <Stack.Screen name="study/about/[id]" options={sheetOptions} />
      <Stack.Screen name="journal/[id]" options={headerOptions} />
      <Stack.Screen name="groups/new" options={headerOptions} />
      <Stack.Screen name="groups/[id]" options={headerOptions} />
      <Stack.Screen name="groups/join/[id]" options={sheetOptions} />
      <Stack.Screen name="groups/compose/[id]" options={headerOptions} />
      <Stack.Screen name="groups/info/[id]" options={headerOptions} />
      <Stack.Screen name="groups/edit/[id]" options={headerOptions} />
      <Stack.Screen name="groups/password/[id]" options={sheetOptions} />
      <Stack.Screen name="groups/post/[id]" options={sheetOptions} />
      <Stack.Screen name="groups/member/[id]" options={sheetOptions} />
      <Stack.Screen name="report" options={sheetOptions} />
      <Stack.Screen name="moderation" options={headerOptions} />
    </ThemedStack>
  );
}
