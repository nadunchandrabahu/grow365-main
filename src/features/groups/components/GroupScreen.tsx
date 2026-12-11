import { useLocalSearchParams, useRouter } from 'expo-router';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { SymbolView } from 'expo-symbols';
import { useContext } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { HERO_PANEL_OVERLAP, HeroHeader, HeroPanel, useHeroScroll } from '@/components/BrandHero';
import { Button } from '@/components/form/Button';
import { ICONS, type RowIcon } from '@/components/InfoList';
import { FormMessage } from '@/components/form/FormMessage';
import {
  GROUP_LIMITS,
  useGroup,
  useJoinGroup,
  useMyGroups,
  type Group,
} from '@/features/groups/api/groups';
import { GroupHome } from '@/features/groups/components/GroupHome';
import { GroupCover } from '@/features/groups/components/GroupPicture';
import { GroupFactChips, GroupLetterHero } from '@/features/groups/components/GroupFacts';
import { postKindParam, type PostKind } from '@/features/groups/lib/postKind';
import { isOfflineError, joinGroupErrorMessage } from '@/lib/errors';
import { useTheme, withAlpha } from '@/theme';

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

  return <GroupPreview group={group.data} mine={mine} />;
}

/**
 * The page of a group someone isn't in (UI refresh, 2026-12-11): the group's picture, or its
 * letter on the brand hero, as on its Discover tile; then a panel rising over it with the
 * name, member count, whether it asks for a password, the description, Join and Report.
 */
function GroupPreview({ group, mine }: { group: Group; mine: ReturnType<typeof useMyGroups> }) {
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const { solid, onScroll } = useHeroScroll();
  return (
    <View testID="group-screen" style={[styles.fill, { backgroundColor: colors.background }]}>
      <HeroHeader solid={solid} />
      <ScrollView
        bounces={false}
        overScrollMode="never"
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={styles.grow}
        style={{ backgroundColor: colors.background }}
      >
        <GroupHero group={group} />
        <HeroPanel
          style={{
            paddingHorizontal: spacing.xl,
            paddingTop: spacing.xl + spacing.xs,
            paddingBottom: spacing.xl + insets.bottom,
            gap: spacing.xl,
          }}
        >
          <GroupFacts group={group} />
          {/* Membership comes from My groups; until it has loaded, show neither Join nor "in". */}
          {mine.data ? (
            <JoinSection group={group} />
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
          <GroupPromises />
          <ReportGroupLink group={group} />
        </HeroPanel>
      </ScrollView>
    </View>
  );
}

/**
 * The top of the page: the group's picture across the full width (the 16:9 the owner cropped,
 * with a soft shade under the Back button), or, without one, its first letter in a frosted
 * ring on the brand hero, lit from the same angle as its Discover tile.
 */
function GroupHero({ group }: { group: Group }) {
  const { colors, spacing } = useTheme();
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  if (group.imageUrl) {
    return (
      <View style={{ paddingBottom: HERO_PANEL_OVERLAP / 2 }}>
        <GroupCover url={group.imageUrl} testID="group-cover" bleed />
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              experimental_backgroundImage:
                `linear-gradient(180deg, ${withAlpha(colors.scrim, 0.55)} 0%, ` +
                `${withAlpha(colors.scrim, 0)} 40%)`,
            },
          ]}
        />
      </View>
    );
  }
  return (
    <GroupLetterHero
      group={group}
      testID="group-hero"
      style={{
        paddingTop: headerHeight + spacing.lg,
        paddingBottom: spacing.xxl + HERO_PANEL_OVERLAP,
      }}
    />
  );
}

/** The group's name, then its facts as two quiet chips, then its description. */
function GroupFacts({ group }: { group: Group }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
        {group.name}
      </Text>
      <GroupFactChips group={group} lockTestID="group-locked" />
      {group.description.trim() !== '' ? (
        <Text style={[typography.body, { color: colors.text, marginTop: spacing.xs }]}>
          {group.description.trim()}
        </Text>
      ) : null}
    </View>
  );
}

/** What being in a group means, so someone deciding to join knows what they'll find. */
const GROUP_PROMISES: { icon: RowIcon; text: string }[] = [
  { icon: ICONS.study, text: 'Read each day’s study together and see how many have read it.' },
  {
    icon: { ios: 'bubble.left.and.bubble.right', android: 'forum' },
    text: 'Talk it through: messages, questions and prayer requests.',
  },
  { icon: ICONS.leave, text: 'Leave any time from Group info.' },
];

function GroupPromises() {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View
      testID="group-promises"
      style={[
        styles.promises,
        {
          gap: spacing.lg,
          padding: spacing.lg,
          borderRadius: radii.lg,
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
        In a group you can
      </Text>
      {GROUP_PROMISES.map(({ icon, text }) => (
        <View key={text} style={[styles.promise, { gap: spacing.md }]}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.promiseIcon, { backgroundColor: colors.background }]}
          >
            <SymbolView name={icon} size={18} tintColor={colors.icon} />
          </View>
          <Text style={[typography.body, styles.promiseText, { color: colors.text }]}>{text}</Text>
        </View>
      ))}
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
          <Button
            testID="group-join-password"
            label="Join with password"
            block
            onPress={() => router.push({ pathname: '/groups/join/[id]', params: { id: group.id } })}
          />
          <Text style={[typography.caption, styles.centeredText, { color: colors.textMuted }]}>
            Ask the person who started the group for its password.
          </Text>
        </>
      ) : (
        <Button
          testID="group-join"
          label="Join group"
          block
          busy={join.isPending}
          onPress={() => join.mutate({ groupId: group.id, password: null })}
        />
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
    <View style={styles.middle}>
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
  middle: { alignSelf: 'center' },
  grow: { flexGrow: 1 },
  factLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  promises: { borderWidth: StyleSheet.hairlineWidth },
  promise: { flexDirection: 'row', alignItems: 'center' },
  promiseIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promiseText: { flex: 1 },
});
