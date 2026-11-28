import type { NativeStackNavigationOptions } from 'expo-router';

import { useTheme } from '@/theme';

/**
 * A plain native header with a Back button and no title (each screen shows its own heading in
 * the content). Shared by the auth stack and the signed-in screens pushed from Home.
 */
export function useHeaderOptions(): NativeStackNavigationOptions {
  const { colors } = useTheme();
  return {
    headerShown: true,
    headerTitle: '',
    headerBackTitle: 'Back',
    headerShadowVisible: false,
    headerTintColor: colors.link,
    headerStyle: { backgroundColor: colors.background },
  };
}
