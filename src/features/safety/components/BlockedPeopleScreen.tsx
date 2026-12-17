import { useState, type ReactNode } from 'react';
import { ActivityIndicator, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useConfirm } from '@/components/ConfirmDialog';
import { EmptyMark } from '@/components/EmptyMark';
import type { RowIcon } from '@/components/InfoList';
import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import { useBlockedPeople, useUnblock, type BlockedPerson } from '@/features/safety/api/safety';
import { deviceTimeZone, formatLongDate } from '@/lib/dates';
import { safetyErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

const BLOCK_ICON = { ios: 'nosign', android: 'block' } as const satisfies RowIcon;
const LAYOUT = LinearTransition.duration(200).reduceMotion(ReduceMotion.System);
const LEAVE = FadeOut.duration(160).reduceMotion(ReduceMotion.System);

/**
 * Profile → Blocked people (6.1ab, SPEC R6): everyone the person blocked, newest first, with their
 * photo and when. Unblock asks first, then the person leaves the list at once (and comes back if
 * it fails). Blocking hides everything the blocked person writes, and the replies under their
 * posts, in every group; they aren't told either way.
 */
export function BlockedPeopleScreen() {
  const { colors, spacing, typography } = useTheme();
  const people = useBlockedPeople();
  const unblock = useUnblock();
  const { confirm, dialog } = useConfirm();
  const [refreshing, setRefreshing] = useState(false);
  const [failedName, setFailedName] = useState<string | null>(null);

  const frame = (child: ReactNode) => (
    <SafeAreaView
      testID="blocked-people-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      {dialog}
      {child}
    </SafeAreaView>
  );

  if (!people.data) {
    return frame(
      <View style={[styles.centered, { padding: spacing.xl, gap: spacing.lg }]}>
        {people.isError ? (
          <>
            <Text
              testID="blocked-people-error"
              accessibilityRole="alert"
              style={[typography.body, styles.center, { color: colors.text }]}
            >
              {safetyErrorMessage(people.error, 'blocks')}
            </Text>
            <Button
              testID="blocked-people-retry"
              variant="secondary"
              label="Try again"
              onPress={() => void people.refetch()}
            />
          </>
        ) : (
          <ActivityIndicator
            accessibilityLabel="Loading the people you blocked"
            color={colors.primary}
          />
        )}
      </View>,
    );
  }

  const askUnblock = (person: BlockedPerson) =>
    confirm({
      title: `Unblock ${person.name}?`,
      message:
        'You’ll see their posts and replies again in groups you share, and hear about new ones. They aren’t told.',
      confirmLabel: 'Unblock',
      icon: BLOCK_ICON,
      onConfirm: () => {
        setFailedName(null);
        unblock.mutate(person.id, { onError: () => setFailedName(person.name) });
      },
    });

  const onRefresh = async () => {
    setRefreshing(true);
    await people.refetch();
    setRefreshing(false);
  };

  return frame(
    <Animated.FlatList
      testID="blocked-people-list"
      data={people.data}
      keyExtractor={(person: BlockedPerson) => person.id}
      itemLayoutAnimation={LAYOUT}
      contentContainerStyle={{
        padding: spacing.xl,
        paddingTop: spacing.md,
        gap: spacing.md,
        flexGrow: 1,
      }}
      ListHeaderComponent={
        <View style={{ gap: spacing.xs, marginBottom: spacing.sm }}>
          <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
            Blocked people
          </Text>
          <Text style={[typography.body, { color: colors.textMuted }]}>
            You don’t see their posts, their replies, or the replies under their posts, in any
            group, and you don’t hear about them. They aren’t told.
          </Text>
          <FormMessage
            testID="blocked-people-unblock-error"
            message={
              failedName !== null && unblock.isError
                ? `${failedName}: ${safetyErrorMessage(unblock.error, 'unblock')}`
                : null
            }
          />
        </View>
      }
      ListEmptyComponent={
        <View testID="blocked-people-empty" style={[styles.empty, { gap: spacing.md }]}>
          <EmptyMark icon={BLOCK_ICON} />
          <Text style={[typography.heading, styles.center, { color: colors.heading }]}>
            You haven’t blocked anyone
          </Text>
          <Text style={[typography.body, styles.center, { color: colors.textMuted }]}>
            If someone bothers you, tap their name in a group, or a post’s More button, and choose
            Block.
          </Text>
        </View>
      }
      renderItem={({ item }: { item: BlockedPerson }) => (
        <BlockedRow person={item} onUnblock={() => askUnblock(item)} />
      )}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.surface}
        />
      }
    />,
  );
}

function BlockedRow({ person, onUnblock }: { person: BlockedPerson; onUnblock: () => void }) {
  const { colors, spacing, radii, typography } = useTheme();
  const since = formatLongDate(person.blockedAt, undefined, deviceTimeZone());
  const detail = person.closed ? `Blocked ${since}. Their account is closed.` : `Blocked ${since}`;
  return (
    <Animated.View
      testID={`blocked-person-${person.id}`}
      exiting={LEAVE}
      style={[
        styles.row,
        {
          gap: spacing.md,
          padding: spacing.md,
          borderRadius: radii.lg,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <MemberAvatar name={person.name} url={person.avatarUrl} size={44} />
      <View style={[styles.grow, { gap: spacing.xxs }]}>
        <Text numberOfLines={2} style={[typography.label, { color: colors.text }]}>
          {person.name}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>{detail}</Text>
      </View>
      <Button
        testID={`blocked-person-${person.id}-unblock`}
        variant="secondary"
        label="Unblock"
        accessibilityLabel={`Unblock ${person.name}`}
        onPress={onUnblock}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth },
  grow: { flex: 1 },
});
