import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useHealth } from '@/features/home/api/health';
import type { AppEnv } from '@/lib/env';
import type { AppSupabaseClient } from '@/lib/supabase';
import { useTheme } from '@/theme';

const SERVER_NAMES: Record<AppEnv, string> = {
  local: 'the local server',
  dev: 'the dev server',
  prod: 'the server',
};

type Props = {
  client: AppSupabaseClient;
  appEnv: AppEnv;
};

/**
 * Placeholder diagnostic for task 0.6: proves the app reaches Supabase by calling health().
 * Goes away with the placeholder home in task 2.4.
 */
export function ServerStatus({ client, appEnv }: Props) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const health = useHealth(client);
  const serverName = SERVER_NAMES[appEnv];

  if (health.isPending) {
    return (
      <View
        testID="server-status"
        accessibilityLabel="Server status: checking"
        style={[styles.row, { gap: spacing.sm }]}
      >
        <ActivityIndicator color={colors.icon} />
        <Text style={[typography.caption, { color: colors.textMuted }]}>Checking the server…</Text>
      </View>
    );
  }

  if (health.isError) {
    return (
      <View
        testID="server-status"
        accessibilityLabel="Server status: can't reach the server"
        style={[styles.row, { gap: spacing.md }]}
      >
        <Text style={[typography.caption, { color: colors.textDanger }]}>
          Can’t reach the server
        </Text>
        <Pressable
          testID="server-status-retry"
          accessibilityRole="button"
          accessibilityLabel="Check the server again"
          onPress={() => void health.refetch()}
          style={({ pressed }) => [
            styles.retry,
            {
              minHeight: minTouchTarget,
              paddingHorizontal: spacing.lg,
              borderRadius: radii.pill,
              borderColor: colors.outline,
              backgroundColor: colors.surface,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Text style={[typography.label, { color: colors.text }]}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View
      testID="server-status"
      accessibilityLabel={`Server status: connected to ${serverName}`}
      style={[styles.row, { gap: spacing.sm }]}
    >
      <View style={[styles.dot, { backgroundColor: colors.primary }]} />
      <Text style={[typography.caption, { color: colors.textMuted }]}>
        Connected to {serverName}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  retry: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Status dot next to the text; the text carries the meaning.
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
