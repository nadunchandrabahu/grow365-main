import { Stack } from 'expo-router';
import type { NativeStackNavigationOptions } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { SHEET_CORNER_RADIUS } from '@/components/Sheet';
import { ThemedStack } from '@/components/ThemedStack';
import { useHeaderOptions } from '@/components/useHeaderOptions';
import { useAuth } from '@/features/auth/components/AuthProvider';
import { signedUpWithEmail } from '@/features/auth/lib/accountMethods';
import { useMyProfile } from '@/features/profile/api/profile';
import { useTheme } from '@/theme';

/**
 * Signed-in screens. The root layout only lets signed-in users in (task 1.2). The tabs (Home,
 * Journal, Profile; task 3.2) sit at the bottom of this stack with no header; the screens pushed
 * over them (the study reader, the journal editor, Profile's sub-screens) get a native Back header
 * and cover the tab bar. The group password and Report (task 4.2), and a post's actions, a
 * member's profile and the owner's password sheet (task 4.3), and a home study's full summary
 * (home redesign, 2026-12-01), are native form sheets sized to
 * their content; Android draws no header inside a sheet, so each shows its own heading.
 *
 * Task 6.1: a new Google, Apple or Facebook account sees only Finish sign-up (name and Terms) and,
 * from there, Delete account, until the profile says the Terms are accepted. Email accounts
 * accepted them at sign-up, so they never wait for this check.
 *
 * Task 6.1d: a group's invite (QR code and link) and the QR scanner, a full-screen camera.
 * Task 6.1f: "I did it", a form sheet over the reader.
 * Task 6.1o: an "I did it" opened from the journal.
 *
 * Task 6.1aa: a closed account (waiting 30 days to be deleted) sees only the account-closed screen
 * (Restore, Keep it closed) and, from there, Delete account, as soon as its profile says so. An
 * email account still doesn't wait for its profile (its screens show their own loading states),
 * so right after a closed email account signs in, Home can show for a moment first.
 */
export default function AppLayout() {
  const headerOptions = useHeaderOptions();
  const { colors } = useTheme();
  const { session } = useAuth();
  const profile = useMyProfile();
  const emailAccount = signedUpWithEmail(session);
  const closed = (profile.data?.closedUntil ?? null) !== null;
  const needsTerms = profile.data?.termsAccepted === false;
  // A social account waits for its profile before anything shows, so the app never flashes up
  // before the Terms. If the profile can't load, Finish sign-up shows the error and a retry.
  const checking = !emailAccount && profile.data === undefined && !profile.isError;
  const finishing = !closed && (needsTerms || (!emailAccount && profile.isError));
  const open = !closed && !finishing;

  if (checking) {
    return (
      <View
        testID="app-checking-account"
        style={[styles.centered, { backgroundColor: colors.background }]}
      >
        <ActivityIndicator accessibilityLabel="Loading your account" color={colors.primary} />
      </View>
    );
  }

  const sheetOptions: NativeStackNavigationOptions = {
    presentation: 'formSheet',
    sheetAllowedDetents: 'fitToContents',
    sheetGrabberVisible: true,
    sheetCornerRadius: SHEET_CORNER_RADIUS,
    headerShown: false,
  };
  return (
    <ThemedStack>
      <Stack.Protected guard={closed}>
        <Stack.Screen name="account-closed" />
      </Stack.Protected>
      <Stack.Protected guard={finishing}>
        <Stack.Screen name="finish-sign-up" />
      </Stack.Protected>
      <Stack.Protected guard={open}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="profile/edit" options={headerOptions} />
        <Stack.Screen name="profile/appearance" options={headerOptions} />
        <Stack.Screen name="profile/notifications" options={headerOptions} />
        <Stack.Screen name="profile/change-password" options={headerOptions} />
        <Stack.Screen name="profile/reports" options={headerOptions} />
        <Stack.Screen name="profile/blocked" options={headerOptions} />
      </Stack.Protected>
      <Stack.Screen name="profile/delete-account" options={headerOptions} />
      <Stack.Protected guard={open}>
        {/* The reader draws its own header, which slides away for full-screen reading. */}
        <Stack.Screen name="study/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="study/about/[id]" options={sheetOptions} />
        <Stack.Screen name="study/did-it/[id]" options={sheetOptions} />
        <Stack.Screen name="journal/[id]" options={headerOptions} />
        <Stack.Screen name="journal/practice/[id]" options={headerOptions} />
        <Stack.Screen name="groups/new" options={headerOptions} />
        <Stack.Screen name="groups/[id]" options={headerOptions} />
        <Stack.Screen name="groups/join/[id]" options={sheetOptions} />
        <Stack.Screen name="groups/compose/[id]" options={headerOptions} />
        <Stack.Screen name="groups/info/[id]" options={headerOptions} />
        <Stack.Screen name="groups/edit/[id]" options={headerOptions} />
        <Stack.Screen name="groups/password/[id]" options={sheetOptions} />
        <Stack.Screen name="groups/post/[id]" options={sheetOptions} />
        <Stack.Screen name="groups/member/[id]" options={sheetOptions} />
        <Stack.Screen name="groups/invite/[id]" options={headerOptions} />
        <Stack.Screen
          name="groups/scan"
          options={{ headerShown: false, presentation: 'fullScreenModal' }}
        />
        <Stack.Screen
          name="video/[id]"
          options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }}
        />
        <Stack.Screen name="report" options={sheetOptions} />
        <Stack.Screen name="moderation" options={headerOptions} />
        <Stack.Screen name="streak/index" options={headerOptions} />
        <Stack.Screen name="streak/longest" options={headerOptions} />
      </Stack.Protected>
    </ThemedStack>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
