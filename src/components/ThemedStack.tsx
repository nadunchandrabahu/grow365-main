import { Stack } from 'expo-router';
import type { ReactNode } from 'react';

import { useTheme } from '@/theme';

/** A header-less Stack on the theme's background. Used by the root and group layouts. */
export function ThemedStack({ children }: { children?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
    >
      {children}
    </Stack>
  );
}
