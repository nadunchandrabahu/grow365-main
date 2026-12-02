import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import {
  GROUP_LIMITS,
  memberCountLabel,
  useGroup,
  useJoinGroup,
  useMyGroups,
  type Group,
} from '@/features/groups/api/groups';
import { GroupHome } from '@/features/groups/components/GroupHome';
import { GroupCover, GroupThumb } from '@/features/groups/components/GroupPicture';
import { LockMark } from '@/features/groups/components/GroupRow';
import { postKindParam, type PostKind } from '@/features/groups/lib/postKind';
import { isOfflineError, joinGroupErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A route's `id` param as a group id, or null when it can't be one. */
export function groupIdParam(id: unknown): string | null {
  return typeof id === 'string' && UUID.test(id) ? id : null;
}

/**
 * One group (task 4.2). Someone who isn't in it sees what Discover shows (name, description,
 * members, lock) with Join, or Join with password for a locked group (the password sheet), and
 * can report the group. A member sees the group home instead (task 4.3): today's study and the
 * conversation. `?tab=question` or `?tab=prayer` (from a push) opens that tab of the conversation.
 */
export function GroupScreen() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const groupId = groupIdParam(id);
  if (groupId === null) return <GroupMissing />;
  return <GroupLoaded groupId={groupId} tab={postKindParam(tab) ?? 'message'} />;
}

function GroupLoaded({ groupId, tab }: { groupId: string; tab: PostKind }) {
  const { colors, spacing, typography } = useTheme();
  const group = useGroup(groupId);
  const mine = useMyGroups();
  const role = mine.data?.find((g) => g.id === groupId)?.role ?? null;

  if (group.data === null) return <GroupMissing />;
  if (!group.data) {
    const offline = group.isError && isOfflineError(group.error);
    return (
      <SafeAreaView
        testID="group-screen"
        edges={['bottom', 'left', 'right']}
        style={[styles.fill, styles.centered, { backgroundColor: colors.background }]}
      >
        {group.isPending ? (
          <View accessible accessibilityLabel="Loading the group">
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <View style={[styles.centered, { padding: spacing.xl, gap: spacing.lg }]}>
            <Text
              accessibilityRole="alert"
              style={[typography.body, styles.centeredText, { color: colors.text }]}
            >
              {offline
                ? 'You’re offline. Connect to the internet to see this group.'
                : 'We couldn’t load this group.'}
            </Text>
            <Button
              testID="group-retry"
              variant="secondary"
              label="Try again"
              onPress={() => void group.refetch()}
            />
          </View>
        )}
      </SafeAreaView>
    );
  }

  if (role) return <GroupHome group={group.data} role={role} initialTab={tab} />;

  return (
    <SafeAreaView
      testID="group-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <GroupHeader group={group.data} />
        {/* Membership comes from My groups; until it has loaded, show neither Join nor "in". */}
        {mine.data ? (
          <JoinSection group={group.data} />
        ) : mine.isPending ? (
          <ActivityIndicator accessibilityLabel="Checking your groups" color={colors.primary} />
        ) : (
          <View style={{ gap: spacing.md }}>
            <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
              {isOfflineError(mine.error)
                ? 'You’re offline. Connect to the internet to join.'
                : 'We couldn’t check whether you’re in this group.'}
            </Text>
            <Button
              testID="group-membership-retry"
              variant="secondary"
              label="Try again"
              onPress={() => void mine.refetch()}
            />
          </View>
        )}
        <ReportGroupLink group={group.data} />
      </ScrollView>
    </SafeAreaView>
  );
}

function GroupHeader({ group }: { group: Group }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      {group.imageUrl ? (
        // A banner across the whole width, like the group home (redesign, 2026-12-02).
        <View style={{ marginHorizontal: -spacing.xl, marginTop: -spacing.xl }}>
          <GroupCover url={group.imageUrl} testID="group-cover" bleed />
        </View>
      ) : (
        <GroupThumb name={group.name} url={null} size={64} />
      )}
      <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
        {group.name}
      </Text>
      <View style={[styles.factLine, { gap: spacing.lg }]}>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {memberCountLabel(group.memberCount)}
        </Text>
        <View style={[styles.factLine, { gap: spacing.xs }]}>
          {group.hasPassword ? <LockMark testID="group-locked" size={14} /> : null}
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {group.hasPassword ? 'Asks for a password to join' : 'Open to everyone'}
          </Text>
        </View>
      </View>
      {group.description.trim() !== '' ? (
        <Text style={[typography.body, { color: colors.text }]}>{group.description.trim()}</Text>
      ) : null}
    </View>
  );
}

function JoinSection({ group }: { group: Group }) {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  const join = useJoinGroup();
  const full = group.memberCount >= GROUP_LIMITS.membersMax;

  if (full) {
    return (
      <Text testID="group-full" style={[typography.body, { color: colors.text }]}>
        This group is full. Groups hold up to {GROUP_LIMITS.membersMax} members.
      </Text>
    );
  }
  return (
    <View style={{ gap: spacing.md }}>
      {group.hasPassword ? (
        <>
          <Text style={[typography.body, { color: colors.text }]}>
            Ask the person who started the group for its password.
          </Text>
          <View style={styles.start}>
            <Button
              testID="group-join-password"
              label="Join with password"
              onPress={() =>
                router.push({ pathname: '/groups/join/[id]', params: { id: group.id } })
              }
            />
          </View>
        </>
      ) : (
        <View style={styles.start}>
          <Button
            testID="group-join"
            label="Join group"
            busy={join.isPending}
            onPress={() => join.mutate({ groupId: group.id, password: null })}
          />
        </View>
      )}
      <FormMessage
        testID="group-join-error"
        message={join.isError ? joinGroupErrorMessage(join.error) : null}
      />
    </View>
  );
}

function ReportGroupLink({ group }: { group: Group }) {
  const router = useRouter();
  return (
    <View style={styles.start}>
      <Button
        testID="group-report"
        variant="link"
        label="Report group"
        accessibilityLabel={`Report ${group.name}`}
        onPress={() =>
          router.push({
            pathname: '/report',
            params: { type: 'group', id: group.id, name: group.name },
          })
        }
      />
    </View>
  );
}

function GroupMissing() {
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  return (
    <SafeAreaView
      testID="group-missing"
      edges={['bottom', 'left', 'right']}
      style={[
        styles.fill,
        { backgroundColor: colors.background, padding: spacing.xl, gap: spacing.lg },
      ]}
    >
      <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
        Group not found
      </Text>
      <Text style={[typography.body, { color: colors.text }]}>
        This group no longer exists. It may have been deleted by the person who started it.
      </Text>
      <View style={styles.start}>
        <Button
          testID="group-missing-back"
          variant="secondary"
          label="Back to Groups"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/groups'))}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  centeredText: { textAlign: 'center' },
  start: { alignSelf: 'flex-start' },
  factLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
});
