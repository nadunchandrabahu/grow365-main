import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Icon } from '@/components/Icon';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn,
  LinearTransition,
  ReduceMotion,
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useConfirm } from '@/components/ConfirmDialog';
import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { SwitchRow } from '@/components/form/SwitchRow';
import {
  useDeleteGroup,
  useGroupMembers,
  useLeaveGroup,
  useMyBlocks,
  useMyGroupMute,
  useMyGroupPracticeNotify,
  useSetGroupMute,
  useSetGroupPracticeNotify,
  type GroupMember,
} from '@/features/groups/api/discussion';
import {
  managesGroup,
  useCanEditGroupDetails,
  useGroup,
  useMyGroups,
  useUserId,
  type Group,
  type GroupRole,
} from '@/features/groups/api/groups';
import { useRemoveGroupImage, useSetGroupImage } from '@/features/groups/api/groupImage';
import { GroupFactChips, GroupLetterHero } from '@/features/groups/components/GroupFacts';
import { GroupCover } from '@/features/groups/components/GroupPicture';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { ICONS, InfoCard, InfoRow, SectionHeading } from '@/features/groups/components/InfoList';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import { RoleBadge, roleLabel } from '@/features/groups/components/RoleBadge';
import { prepareGroupImage } from '@/features/groups/lib/groupImage';
import {
  groupActionErrorMessage,
  groupImageErrorMessage,
  isOfflineError,
  notificationPrefsErrorMessage,
} from '@/lib/errors';
import { useTheme } from '@/theme';

/** A status line appears with a short fade (it explains what just happened); none with Reduce Motion. */
const STATUS_IN = FadeIn.duration(180).reduceMotion(ReduceMotion.System);

/**
 * Group info (task 4.3, R5), opened from the group home's header: what the group is, its members
 * (each opens their profile sheet with Report and Block), Leave group, and Report group. The
 * owner and admins get the group's settings (edit, password); only the owner can delete the group.
 * Members see the password setting turned off, with who can change it (6.1b). The group's
 * picture shows at the top; the owner and admins add, change or remove it in the settings (6.1c).
 *
 * Redesign (the human's request, 2026-12-02): the picture is a banner across the whole width,
 * drifting a little slower than the page as it scrolls. Below the name and description, every
 * setting is a row in a grouped card (Notifications, Group settings, Members), in place of a
 * stack of buttons. Leave, Report and Delete sit together at the very end, so a destructive
 * action never sits beside an everyday one.
 *
 * Task 6.1d: the owner and admins get "Invite people" under the name (QR code and link).
 */
export function GroupInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = groupIdParam(id);
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const group = useGroup(groupId ?? '');
  const mine = useMyGroups();
  const role = mine.data?.find((g) => g.id === groupId)?.role ?? null;
  const updates = group.data?.everyone ?? false;
  // Lou's updates (6.1l) holds every account: no member list there.
  const members = useGroupMembers(groupId ?? '', groupId !== null && role !== null && !updates);
  // 6.1an: there, only the two named editors change its name, description and picture.
  const editsDetails = useCanEditGroupDetails(groupId ?? '', groupId !== null && updates);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y);
    },
  });

  const back = () => router.dismissTo('/groups');
  if (groupId === null || group.data === null || (mine.data && role === null)) {
    return (
      <Message
        text="You’re not in this group any more, or it no longer exists."
        action={{ label: 'Back to Groups', onPress: back }}
      />
    );
  }
  if (!group.data || !mine.data) {
    const error = group.error ?? mine.error;
    if (group.isError || mine.isError) {
      return (
        <Message
          text={
            isOfflineError(error)
              ? 'You’re offline. Connect to the internet to see this group.'
              : 'We couldn’t load this group.'
          }
          action={{
            label: 'Try again',
            onPress: () => {
              void group.refetch();
              void mine.refetch();
            },
          }}
        />
      );
    }
    return (
      <SafeAreaView
        testID="group-info-screen"
        edges={['bottom', 'left', 'right']}
        style={[styles.fill, styles.centered, { backgroundColor: colors.background }]}
      >
        <ActivityIndicator accessibilityLabel="Loading the group" color={colors.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      testID="group-info-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: spacing.xxxl }}
      >
        {group.data.imageUrl ? (
          <GroupCover url={group.data.imageUrl} testID="group-info-cover" bleed scrollY={scrollY} />
        ) : (
          // Without a picture, the group's letter on the brand hero, as on its page before joining.
          <GroupLetterHero
            group={group.data}
            size={64}
            testID="group-info-letter"
            style={{ paddingVertical: spacing.xxl }}
          />
        )}
        <View
          style={{
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.xl,
            gap: spacing.xxl,
          }}
        >
          <About group={group.data} />
          {managesGroup(role) && !updates ? <InviteSection groupId={groupId} /> : null}
          <MuteSection groupId={groupId} updates={updates} />
          {updates ? (
            // Read only, with no owner (6.1l): nobody listed, no leaving. Its named editors change
            // its details (6.1an).
            <>
              {editsDetails.data === true ? <GroupSettings group={group.data} detailsOnly /> : null}
              <UpdatesSection group={group.data} />
            </>
          ) : (
            <>
              {role ? <GroupSettings group={group.data} role={role} /> : null}
              <Members groupId={groupId} members={members} />
              <LeaveSection
                group={group.data}
                role={role}
                memberCount={members.data?.length ?? group.data.memberCount}
                onGone={back}
              />
            </>
          )}
        </View>
      </Animated.ScrollView>
    </SafeAreaView>
  );
}

function About({ group }: { group: Group }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={{ gap: spacing.sm, paddingHorizontal: spacing.xs }}>
      <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
        {group.name}
      </Text>
      <View style={{ marginTop: spacing.xs }}>
        <GroupFactChips group={group} accessTestID="group-info-access" />
      </View>
      {group.description.trim() !== '' ? (
        <Text style={[typography.body, { color: colors.text }]}>{group.description.trim()}</Text>
      ) : null}
    </View>
  );
}

/**
 * Invite people (task 6.1d): the owner and admins open the group's QR code and invite link. Near
 * the top, since it's how a group grows; the invite screen says joining still needs the password.
 */
function InviteSection({ groupId }: { groupId: string }) {
  const { spacing } = useTheme();
  const router = useRouter();
  return (
    <View style={{ gap: spacing.sm }}>
      <SectionHeading title="Invite people" />
      <InfoCard>
        <InfoRow
          testID="group-invite"
          icon={ICONS.invite}
          label="QR code and invite link"
          accessibilityLabel="Invite people with a QR code or link"
          onPress={() => router.push({ pathname: '/groups/invite/[id]', params: { id: groupId } })}
        />
      </InfoCard>
    </View>
  );
}

/**
 * Per-group mute (R9; task 5.3): no notifications for new posts in this group, for this person
 * only. The group itself is unchanged; its posts still show when they open it.
 * Under it, this group's "I did it" notifications (6.1f, R13), on by default; while the group is
 * muted it has no say, so it's shown greyed out.
 */
function MuteSection({ groupId, updates }: { groupId: string; updates: boolean }) {
  const { colors, spacing, typography } = useTheme();
  const muted = useMyGroupMute(groupId);
  const setMuted = useSetGroupMute(groupId);
  const practice = useMyGroupPracticeNotify(groupId);
  const setPractice = useSetGroupPracticeNotify(groupId);
  if (muted.data === null || muted.data === undefined) return null;
  const failure = setMuted.error ?? setPractice.error;
  return (
    <View style={{ gap: spacing.sm }}>
      <SectionHeading title="Notifications" />
      <InfoCard>
        <View style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.xs }}>
          <SwitchRow
            testID="group-mute"
            label="Mute notifications"
            description="No notifications for new posts here. You’ll still see them in the group."
            value={muted.data}
            onValueChange={(next) => setMuted.mutate(next)}
          />
          {/* No "I did it" is shared in Lou's updates (6.1l). */}
          {typeof practice.data === 'boolean' && !updates ? (
            <SwitchRow
              testID="group-practice-notify"
              label="“Did it” notifications"
              description={
                muted.data
                  ? 'Muted with the rest of this group.'
                  : 'When someone here shares how they put a study into practice.'
              }
              value={practice.data && !muted.data}
              disabled={muted.data}
              onValueChange={(next) => setPractice.mutate(next)}
            />
          ) : null}
        </View>
      </InfoCard>
      {failure ? (
        <Text
          testID="group-mute-error"
          accessibilityRole="alert"
          style={[typography.caption, { color: colors.textDanger }]}
        >
          {notificationPrefsErrorMessage(failure)}
        </Text>
      ) : null}
    </View>
  );
}

type PictureStatus =
  { kind: 'idle' } | { kind: 'saved'; message: string } | { kind: 'failed'; message: string };

/**
 * The group's settings, as rows. The owner and admins change the picture (6.1c: the system photo
 * picker with a 16:9 crop, or Remove), the name and description, and the password. Members see
 * the password row turned off, with who can change it (6.1b). Deleting the group is with the
 * other one-way actions at the end of the screen.
 */
function GroupSettings({
  group,
  role = null,
  detailsOnly = false,
}: {
  group: Group;
  role?: GroupRole | null;
  /** 6.1an: the everyone group's editors get the picture, name and description, nothing else. */
  detailsOnly?: boolean;
}) {
  const { colors, spacing, typography } = useTheme();
  const manager = detailsOnly || managesGroup(role);
  const router = useRouter();
  const setImage = useSetGroupImage();
  const removeImage = useRemoveGroupImage();
  const { confirm, dialog } = useConfirm();
  const [preparing, setPreparing] = useState(false);
  const [status, setStatus] = useState<PictureStatus>({ kind: 'idle' });
  const working = preparing || setImage.isPending || removeImage.isPending;
  const hasPicture = group.imagePath !== null;

  const choosePicture = async () => {
    let picked: ImagePicker.ImagePickerResult;
    try {
      picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 1,
      });
    } catch {
      setStatus({ kind: 'failed', message: 'Your photos didn’t open. Try again.' });
      return;
    }
    const asset = picked.canceled ? undefined : picked.assets[0];
    if (!asset) return;
    setStatus({ kind: 'idle' });
    setPreparing(true);
    try {
      const prepared = await prepareGroupImage(asset.uri);
      setPreparing(false);
      await setImage.mutateAsync({ groupId: group.id, bytes: prepared.bytes });
      setStatus({ kind: 'saved', message: 'Picture saved.' });
    } catch (error) {
      setPreparing(false);
      setStatus({ kind: 'failed', message: groupImageErrorMessage(error, 'save') });
    }
  };

  const confirmRemovePicture = () =>
    confirm({
      title: 'Remove the group’s picture?',
      message: 'Everyone will see the group’s first letter instead.',
      confirmLabel: 'Remove',
      destructive: true,
      icon: ICONS.removePicture,
      onConfirm: () => {
        setStatus({ kind: 'idle' });
        void removeImage.mutateAsync(group.id).then(
          () => setStatus({ kind: 'saved', message: 'Picture removed.' }),
          (error: unknown) =>
            setStatus({ kind: 'failed', message: groupImageErrorMessage(error, 'remove') }),
        );
      },
    });

  const passwordValue = group.hasPassword ? 'On' : 'Off';
  return (
    <View style={{ gap: spacing.sm }}>
      {dialog}
      <SectionHeading title={detailsOnly ? 'Group details' : 'Group settings'} />
      <InfoCard>
        {manager ? (
          <InfoRow
            testID="group-image-choose"
            icon={ICONS.picture}
            label={hasPicture ? 'Change picture' : 'Add a picture'}
            accessibilityLabel={
              hasPicture ? 'Change the group’s picture' : 'Add a picture for the group'
            }
            busy={preparing || setImage.isPending}
            disabled={working}
            onPress={() => void choosePicture()}
          />
        ) : null}
        {manager && hasPicture ? (
          <InfoRow
            testID="group-image-remove"
            icon={ICONS.removePicture}
            label="Remove picture"
            accessibilityLabel="Remove the group’s picture"
            chevron={false}
            busy={removeImage.isPending}
            disabled={working}
            onPress={confirmRemovePicture}
          />
        ) : null}
        {manager ? (
          <InfoRow
            testID="group-edit"
            icon={ICONS.edit}
            label="Name and description"
            accessibilityLabel="Edit name and description"
            onPress={() => router.push({ pathname: '/groups/edit/[id]', params: { id: group.id } })}
          />
        ) : null}
        {detailsOnly ? null : (
          <InfoRow
            testID="group-password"
            icon={ICONS.lock}
            label="Password"
            value={passwordValue}
            disabled={!manager}
            chevron={manager}
            accessibilityLabel={
              !manager
                ? 'Change password. Only the owner and admins can change the password.'
                : group.hasPassword
                  ? 'Change or remove password'
                  : 'Ask for a password'
            }
            onPress={() =>
              router.push({ pathname: '/groups/password/[id]', params: { id: group.id } })
            }
          />
        )}
      </InfoCard>
      {!manager ? (
        <Text
          testID="group-password-note"
          // The row reads this out already.
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[typography.caption, styles.note, { color: colors.textMuted }]}
        >
          Only the owner and admins can change the password.
        </Text>
      ) : null}
      {status.kind === 'saved' ? (
        <Animated.Text
          entering={STATUS_IN}
          testID="group-image-status"
          accessibilityLiveRegion="polite"
          style={[typography.caption, styles.note, { color: colors.textMuted }]}
        >
          {status.message}
        </Animated.Text>
      ) : (
        <FormMessage
          testID="group-image-error"
          message={status.kind === 'failed' ? status.message : null}
        />
      )}
    </View>
  );
}

/**
 * Everyone in the group, the owner first, then admins (6.1b). Each row opens the person's profile
 * sheet (Report, Block and, for the owner and admins, their tools). Rows that leave slide the
 * others up smoothly (none with Reduce Motion).
 */
function Members({
  groupId,
  members,
}: {
  groupId: string;
  members: ReturnType<typeof useGroupMembers>;
}) {
  const { colors, spacing, typography, minTouchTarget } = useTheme();
  const router = useRouter();
  const me = useUserId();
  const blocks = useMyBlocks();
  return (
    <View style={{ gap: spacing.sm }}>
      <SectionHeading title="Members" count={members.data?.length} />
      {members.data ? (
        <InfoCard testID="group-members" dividerInset={spacing.lg + 40 + spacing.md}>
          {members.data.map((member: GroupMember, index) => {
            const blocked = blocks.data?.includes(member.id) ?? false;
            const detail = blocked ? 'Blocked' : null;
            const badge = roleLabel(member.role);
            const name = member.id === me ? `${member.name} (you)` : member.name;
            return (
              <Animated.View
                key={member.id}
                layout={LinearTransition.duration(200).reduceMotion(ReduceMotion.System)}
              >
                <Pressable
                  testID={`group-members-${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={[name, badge, detail].filter(Boolean).join('. ')}
                  onPress={() =>
                    router.push({
                      pathname: '/groups/member/[id]',
                      params: { id: member.id, groupId },
                    })
                  }
                  style={({ pressed }) => [
                    styles.member,
                    {
                      minHeight: minTouchTarget + spacing.md,
                      paddingHorizontal: spacing.lg,
                      paddingVertical: spacing.sm,
                      gap: spacing.md,
                      backgroundColor: pressed ? colors.background : 'transparent',
                    },
                  ]}
                >
                  <MemberAvatar name={member.name} url={member.avatarUrl} size={40} />
                  <View style={[styles.fill, { gap: spacing.xxs }]}>
                    <View style={[styles.member, { gap: spacing.sm }]}>
                      <Text
                        numberOfLines={1}
                        style={[typography.body, styles.shrink, { color: colors.text }]}
                      >
                        {name}
                      </Text>
                      <RoleBadge role={member.role} testID={`group-members-${index}-role`} />
                    </View>
                    {detail ? (
                      <Text style={[typography.caption, { color: colors.textMuted }]}>
                        {detail}
                      </Text>
                    ) : null}
                  </View>
                  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <Icon name={ICONS.chevron} size={16} tintColor={colors.textMuted} />
                  </View>
                </Pressable>
              </Animated.View>
            );
          })}
        </InfoCard>
      ) : members.isError ? (
        <View style={{ gap: spacing.sm }}>
          <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
            {isOfflineError(members.error)
              ? 'You’re offline. Connect to see the members.'
              : 'We couldn’t load the members.'}
          </Text>
          <View style={styles.start}>
            <Button
              testID="group-members-retry"
              variant="secondary"
              label="Try again"
              onPress={() => void members.refetch()}
            />
          </View>
        </View>
      ) : (
        <ActivityIndicator accessibilityLabel="Loading the members" color={colors.primary} />
      )}
    </View>
  );
}

/**
 * The one-way actions, together at the end: Leave group (R5: the owner hands the group on first,
 * unless they're the last one in it), Report group (everyone but the owner), and Delete group
 * (owner only). Each asks first.
 */
/**
 * Lou's updates (6.1l): why it can't be left, and Report group, as in every group. Muting is
 * above, under Notifications.
 */
function UpdatesSection({ group }: { group: Group }) {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  return (
    <View style={{ gap: spacing.sm }}>
      <InfoCard>
        <InfoRow
          testID="group-report"
          icon={ICONS.report}
          label="Report group"
          accessibilityLabel={`Report ${group.name}`}
          accessibilityRole="link"
          onPress={() =>
            router.push({
              pathname: '/report',
              params: { type: 'group', id: group.id, name: group.name },
            })
          }
        />
      </InfoCard>
      <Text
        testID="group-updates-note"
        style={[typography.caption, styles.note, { color: colors.textMuted }]}
      >
        Everyone who uses Grow365 is in this group, so it can’t be left. You can mute it above.
      </Text>
    </View>
  );
}

function LeaveSection({
  group,
  role,
  memberCount,
  onGone,
}: {
  group: Group;
  role: GroupRole | null;
  memberCount: number;
  onGone: () => void;
}) {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  const leave = useLeaveGroup();
  const remove = useDeleteGroup();
  const { confirm, dialog } = useConfirm();
  const owner = role === 'owner';
  const last = memberCount <= 1;
  const mustTransfer = owner && !last;

  const confirmLeave = () =>
    confirm({
      title: `Leave ${group.name}?`,
      message: last
        ? 'You’re the only member, so leaving deletes the group and its conversation.'
        : 'You’ll stop seeing its conversation. Your posts stay.',
      confirmLabel: last ? 'Leave and delete' : 'Leave',
      destructive: true,
      icon: ICONS.leave,
      // Navigate from the promise, not mutate's onSuccess: the refetch after leaving can
      // unmount this section first, and mutate's callbacks don't run once it has (seen on
      // the emulator, 2026-11-30). A failure shows from leave.error.
      onConfirm: () =>
        void leave
          .mutateAsync({
            groupId: group.id,
            // Leaving last deletes the group: its picture goes first (6.1c).
            clearImage: owner && last && group.imagePath !== null,
          })
          .then(onGone, () => undefined),
    });

  const confirmDelete = () =>
    confirm({
      title: `Delete ${group.name}?`,
      message:
        'The group and its whole conversation will be removed for everyone. This can’t be undone.',
      confirmLabel: 'Delete',
      destructive: true,
      icon: ICONS.deleteGroup,
      onConfirm: () =>
        void remove
          .mutateAsync({ groupId: group.id, hasImage: group.imagePath !== null })
          .then(onGone, () => undefined),
    });

  const error = leave.isError
    ? groupActionErrorMessage(leave.error)
    : remove.isError
      ? groupActionErrorMessage(remove.error)
      : null;
  return (
    <View style={{ gap: spacing.sm }}>
      {dialog}
      <InfoCard>
        <InfoRow
          testID="group-leave"
          icon={ICONS.leave}
          label="Leave group"
          tone="danger"
          chevron={false}
          busy={leave.isPending}
          disabled={mustTransfer}
          onPress={confirmLeave}
        />
        {!owner ? (
          <InfoRow
            testID="group-report"
            icon={ICONS.report}
            label="Report group"
            accessibilityLabel={`Report ${group.name}`}
            accessibilityRole="link"
            onPress={() =>
              router.push({
                pathname: '/report',
                params: { type: 'group', id: group.id, name: group.name },
              })
            }
          />
        ) : null}
        {owner ? (
          <InfoRow
            testID="group-delete"
            icon={ICONS.deleteGroup}
            label="Delete group"
            tone="danger"
            chevron={false}
            busy={remove.isPending}
            onPress={confirmDelete}
          />
        ) : null}
      </InfoCard>
      {mustTransfer ? (
        <Text
          testID="group-leave-note"
          style={[typography.caption, styles.note, { color: colors.textMuted }]}
        >
          To leave, first make another member the owner: tap their name in Members.
        </Text>
      ) : null}
      <FormMessage testID="group-leave-error" message={error} />
    </View>
  );
}

function Message({
  text,
  action,
}: {
  text: string;
  action: { label: string; onPress: () => void };
}) {
  const { colors, spacing, typography } = useTheme();
  return (
    <SafeAreaView
      testID="group-info-screen"
      edges={['bottom', 'left', 'right']}
      style={[
        styles.fill,
        { backgroundColor: colors.background, padding: spacing.xl, gap: spacing.lg },
      ]}
    >
      <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
        {text}
      </Text>
      <View style={styles.start}>
        <Button
          testID="group-info-action"
          variant="secondary"
          label={action.label}
          onPress={action.onPress}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  start: { alignSelf: 'flex-start' },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  member: { flexDirection: 'row', alignItems: 'center' },
  shrink: { flexShrink: 1 },
  note: { paddingHorizontal: 4 },
});
