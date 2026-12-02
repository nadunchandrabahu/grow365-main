import { StyleSheet, Text, View } from 'react-native';

import type { GroupRole } from '@/features/groups/api/groups';
import { useTheme } from '@/theme';

/** "Owner" or "Admin" (6.1b); members get no badge. */
export function roleLabel(role: GroupRole): string | null {
  if (role === 'owner') return 'Owner';
  if (role === 'admin') return 'Admin';
  return null;
}

/**
 * A quiet outlined pill beside a name in the members list and the member sheet. It's read as part
 * of the row's label, so it's hidden from screen readers on its own.
 */
export function RoleBadge({ role, testID }: { role: GroupRole; testID?: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  const label = roleLabel(role);
  if (!label) return null;
  return (
    <View
      testID={testID}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        styles.pill,
        {
          paddingHorizontal: spacing.sm,
          borderRadius: radii.pill,
          borderColor: role === 'owner' ? colors.primary : colors.outline,
        },
      ]}
    >
      <Text style={[typography.caption, { color: colors.link }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderWidth: 1, alignSelf: 'center' },
});
