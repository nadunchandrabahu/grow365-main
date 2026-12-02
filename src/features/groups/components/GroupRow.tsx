import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { memberCountLabel, type Group, type GroupRole } from '@/features/groups/api/groups';
import { useTheme } from '@/theme';

/** The lock shown on groups that ask for a password (R5). */
export function LockMark({ testID, size = 16 }: { testID?: string; size?: number }) {
  const { colors, typography } = useTheme();
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SymbolView
        name={{ ios: 'lock.fill', android: 'lock' }}
        size={size}
        tintColor={colors.textMuted}
        fallback={<Text style={[typography.caption, { color: colors.textMuted }]}>Locked</Text>}
      />
    </View>
  );
}

/**
 * One group in My groups or Discover: the name (with a lock if it asks for a password), the
 * opening of its description, then how many people are in it and, in Discover, whether the
 * person is one of them. A plain row, not a card: the list reads like a noticeboard of names.
 */
export function GroupRow({
  group,
  testID,
  role,
  markJoined = true,
  onPress,
}: {
  group: Group;
  testID: string;
  /** The person's place in the group, or null when they aren't in it. */
  role: GroupRole | null;
  /** Say "Joined" on groups the person is in (Discover); off in My groups. */
  markJoined?: boolean;
  onPress: () => void;
}) {
  const { colors, spacing, typography } = useTheme();
  // "Joined" helps in Discover; in My groups every row is joined, so only ownership is said.
  const standing =
    role === 'owner'
      ? 'You started this group'
      : role === 'admin'
        ? 'You’re an admin'
        : role && markJoined
          ? 'Joined'
          : null;
  const label = [
    group.name,
    group.hasPassword ? 'Asks for a password' : null,
    memberCountLabel(group.memberCount),
    standing,
  ]
    .filter(Boolean)
    .join('. ');
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens the group"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { paddingVertical: spacing.md, gap: spacing.md, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View
        style={[styles.initial, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        <Text style={[typography.heading, { color: colors.heading }]}>{initialOf(group.name)}</Text>
      </View>
      <View style={[styles.fill, { gap: spacing.xxs }]}>
        <View style={[styles.nameLine, { gap: spacing.xs }]}>
          <Text
            numberOfLines={2}
            style={[typography.label, styles.name, { color: colors.heading }]}
          >
            {group.name}
          </Text>
          {group.hasPassword ? <LockMark testID={`${testID}-locked`} /> : null}
        </View>
        {group.description.trim() !== '' ? (
          <Text numberOfLines={2} style={[typography.caption, { color: colors.text }]}>
            {group.description.trim().replace(/\s+/g, ' ')}
          </Text>
        ) : null}
        <View style={[styles.metaLine, { gap: spacing.md }]}>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {memberCountLabel(group.memberCount)}
          </Text>
          {standing ? (
            <Text testID={`${testID}-joined`} style={[typography.caption, { color: colors.link }]}>
              {standing}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

/** The first letter of the name, for the row's marker. */
export function initialOf(name: string): string {
  const first = [...name.trim()][0] ?? '';
  return first.toLocaleUpperCase();
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  // A quiet first-letter marker so a long list can be scanned by eye; sized for large text.
  initial: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  nameLine: { flexDirection: 'row', alignItems: 'center' },
  name: { flexShrink: 1 },
  metaLine: { flexDirection: 'row', flexWrap: 'wrap' },
});
