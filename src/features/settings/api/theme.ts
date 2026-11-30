import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { useAuth } from '@/features/auth/components/AuthProvider';
import { useMyProfile, useSaveTheme } from '@/features/profile/api/profile';
import { useTheme, type ThemePreference } from '@/theme';
import { readUnsyncedTheme, writeUnsyncedTheme } from '@/theme/themeStore';

/**
 * Marks the theme as settled for this sign-in: once the person picks a theme here, or ThemeSync
 * has reconciled it, ThemeSync leaves it alone (otherwise a profile that loads after a quick pick
 * could undo the pick). Kept in the app's QueryClient, so it lasts exactly as long as the session's
 * cache does.
 */
const settledKey = (userId: string) => ['settings', 'theme-settled', userId] as const;

function claimThemeSync(queryClient: QueryClient, userId: string): boolean {
  if (queryClient.getQueryData(settledKey(userId)) === true) return false;
  queryClient.setQueryData(settledKey(userId), true);
  return true;
}

/**
 * Picking a theme (R12; task 5.2): it applies at once and is remembered on this phone (by
 * ThemeProvider), then saved to `profiles.theme`. Until the save succeeds the choice is marked
 * unsynced for this account, so an offline choice isn't lost at the next sign-in.
 */
export function useChooseTheme() {
  const { setPreference } = useTheme();
  const { session } = useAuth();
  const save = useSaveTheme();
  const queryClient = useQueryClient();
  const userId = session?.user.id ?? null;

  const choose = useCallback(
    (preference: ThemePreference) => {
      setPreference(preference);
      if (userId === null) return;
      claimThemeSync(queryClient, userId);
      void writeUnsyncedTheme(userId, preference);
      save.mutate(preference, {
        onSuccess: () => void writeUnsyncedTheme(userId, null),
      });
    },
    // `save.mutate` is stable for the life of the mutation observer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setPreference, userId, queryClient],
  );

  return { choose, saving: save.isPending, saveFailed: save.isError };
}

/**
 * Once per sign-in, when the profile first loads (unless the person already picked a theme): if
 * this phone holds an unsynced choice for the account, send it; otherwise take the account's
 * theme, so a second phone matches the first. Later profile refetches are ignored here.
 */
export function ThemeSync() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const profile = useMyProfile();
  const { setPreference } = useTheme();
  const save = useSaveTheme();
  const queryClient = useQueryClient();
  const serverTheme = profile.data?.theme;

  useEffect(() => {
    if (userId === null || serverTheme === undefined) return;
    if (!claimThemeSync(queryClient, userId)) return;
    void readUnsyncedTheme(userId).then((unsynced) => {
      if (unsynced === null) {
        setPreference(serverTheme);
      } else if (unsynced === serverTheme) {
        void writeUnsyncedTheme(userId, null);
      } else {
        save.mutate(unsynced, { onSuccess: () => void writeUnsyncedTheme(userId, null) });
      }
    });
    // Runs once per sign-in (claimThemeSync); `save.mutate` and `setPreference` are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, serverTheme, queryClient]);

  return null;
}
