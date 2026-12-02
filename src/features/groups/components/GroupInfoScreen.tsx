import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { SwitchRow } from '@/components/form/SwitchRow';
import {
  useDeleteGroup,
  useGroupMembers,
  useLeaveGroup,
  useMyBlocks,
  useMyGroupMute,
  useSetGroupMute,
  type GroupMember,
} from '@/features/groups/api/discussion';
import {
  managesGroup,
  memberCountLabel,
  useGroup,
  useMyGroups,
  useUserId,
  type Group,
  type GroupRole,
} from '@/features/groups/api/groups';
import { useRemoveGroupImage, useSetGroupImage } from '@/features/groups/api/groupImage';
import { GroupCover } from '@/features/groups/components/GroupPicture';
import { LockMark } from '@/features/groups/components/GroupRow';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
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

/**
 * Group info (task 4.3, R5), opened from the group home's header: what the group is, its members
 * (each opens their profile sheet with Report and Block), Leave group, and Report group. The
 * owner and admins get the group's settings (edit, password); only the owner can delete the group.
 * Members see the password setting turned off, with who can change it (6.1b). The group's
 * picture shows at the top; the owner and admins add, change or remove it in the settings (6.1c).
 */
export function GroupInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = groupIdParam(id);
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const group = useGroup(groupId ?? '');
  const mine = useMyGroups();
  const role = mine.data?.find((g) => g.id === groupId)?.role ?? null;
  const members = useGroupMembers(groupId ?? '', groupId !== null && role !== null);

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
      <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.xxl }}>
        <About group={group.data} />
        <MuteSection groupId={groupId} />
        {role ? <GroupSettings group={group.data} role={role} onDeleted={back} /> : null}
        <Members groupId={groupId} members={members} />
        <LeaveSection
          group={group.data}
          owner={role === 'owner'}
          memberCount={members.data?.length ?? group.data.memberCount}
          onLeft={back}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function About({ group }: { group: Group }) {
  const { colors, spacing, typography } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      {group.imageUrl ? (
        <View style={{ marginBottom: spacing.sm }}>
          <GroupCover url={group.imageUrl} testID="group-info-cover" />
        </View>
      ) : null}
      <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
        {group.name}
      </Text>
      <View style={[styles.line, { gap: spacing.md }]}>
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          {memberCountLabel(group.memberCount)}
        </Text>
        <View style={[styles.line, { gap: spacing.xs }]}>
          {group.hasPassword ? <LockMark size={14} /> : null}
          <Text
            testID="group-info-access"
            style={[typography.caption, { color: colors.textMuted }]}
          >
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

/**
 * Per-group mute (R9; task 5.3): no notifications for new posts in this group, for this person
 * only. The group itself is unchanged; its posts still show when they open it.
 */
function MuteSection({ groupId }: { groupId: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  const muted = useMyGroupMute(groupId);
  const setMuted = useSetGroupMute(groupId);
  if (muted.data === null || muted.data === undefined) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      <SectionTitle>Notifications</SectionTitle>
      <View
        style={[
          styles.card,
          {
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.xs,
            borderRadius: radii.md,
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <SwitchRow
          testID="group-mute"
          label="Mute notifications"
          description="No notifications for new posts here. You’ll still see them in the group."
          value={muted.data}
          onValueChange={(next) => setMuted.mutate(next)}
        />
      </View>
      {setMuted.isError ? (
        <Text
          testID="group-mute-error"
          accessibilityRole="alert"
          style={[typography.caption, { color: colors.textDanger }]}
        >
          {notificationPrefsErrorMessage(setMuted.error)}
        </Text>
      ) : null}
    </View>
  );
}

function SectionTitle({ children }: { children: string }) {
  const { colors, typography } = useTheme();
  return (
    <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
      {children}
    </Text>
  );
}

function GroupSettings({
  group,
  role,
  onDeleted,
}: {
  group: Group;
  role: GroupRole;
  onDeleted: () => void;
}) {
  const { colors, spacing, typography } = useTheme();
  const manager = managesGroup(role);
  const router = useRouter();
  const remove = useDeleteGroup();
  const confirmDelete = () =>
    Alert.alert(
      `Delete ${group.name}?`,
      'The group and its whole conversation will be removed for everyone. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          // Navigate from the promise, not mutate's onSuccess: the refetch after deleting can
          // unmount this section first, and mutate's callbacks don't run once it has (seen on
          // the emulator, 2026-11-30, for Leave). A failure shows from remove.error.
          onPress: () =>
            void remove
              .mutateAsync({ groupId: group.id, hasImage: group.imagePath !== null })
              .then(onDeleted, () => undefined),
        },
      ],
    );
  return (
    <View style={{ gap: spacing.md }}>
      <SectionTitle>Group settings</SectionTitle>
      {manager ? <PictureSetting group={group} /> : null}
      {/* One per line, so Delete never sits beside an everyday setting. */}
      <View style={[styles.column, { gap: spacing.sm }]}>
        {manager ? (
          <Button
            testID="group-edit"
            variant="secondary"
            label="Edit name and description"
            onPress={() => router.push({ pathname: '/groups/edit/[id]', params: { id: group.id } })}
          />
        ) : null}
        <Button
          testID="group-password"
          variant="secondary"
          label={
            !manager
              ? 'Change password'
              : group.hasPassword
                ? 'Change or remove password'
                : 'Ask for a password'
          }
          disabled={!manager}
          accessibilityLabel={
            manager
              ? undefined
              : 'Change password. Only the owner and admins can change the password.'
          }
          onPress={() =>
            router.push({ pathname: '/groups/password/[id]', params: { id: group.id } })
          }
        />
        {!manager ? (
          <Text
            testID="group-password-note"
            // The button reads this out already.
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[typography.caption, { color: colors.textMuted }]}
          >
            Only the owner and admins can change the password.
          </Text>
        ) : null}
        {role === 'owner' ? (
          <Button
            testID="group-delete"
            variant="danger"
            label="Delete group"
            busy={remove.isPending}
            onPress={confirmDelete}
          />
        ) : null}
      </View>
      <FormMessage
        testID="group-delete-error"
        message={remove.isError ? groupActionErrorMessage(remove.error) : null}
      />
    </View>
  );
}

type PictureStatus =
  { kind: 'idle' } | { kind: 'saved'; message: string } | { kind: 'failed'; message: string };

/**
 * The group's picture (6.1c), for the owner and admins: choose one with the system photo picker
 * (a 16:9 crop), or remove it. It shows as the cover here and on the group's home, and as the
 * thumbnail in Groups and Discover, for everyone.
 */
function PictureSetting({ group }: { group: Group }) {
  const { colors, spacing, typography } = useTheme();
  const setImage = useSetGroupImage();
  const removeImage = useRemoveGroupImage();
  const [preparing, setPreparing] = useState(false);
  const [status, setStatus] = useState<PictureStatus>({ kind: 'idle' });
  const working = preparing || setImage.isPending || removeImage.isPending;
  const has = group.imagePath !== null;

  const choose = async () => {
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

  const confirmRemove = () =>
    Alert.alert(
      'Remove the group’s picture?',
      'Everyone will see the group’s first letter instead.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            setStatus({ kind: 'idle' });
            void removeImage.mutateAsync(group.id).then(
              () => setStatus({ kind: 'saved', message: 'Picture removed.' }),
              (error: unknown) =>
                setStatus({ kind: 'failed', message: groupImageErrorMessage(error, 'remove') }),
            );
          },
        },
      ],
    );

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={[styles.wrap, { gap: spacing.sm }]}>
        <Button
          testID="group-image-choose"
          variant="secondary"
          label={has ? 'Change picture' : 'Add a picture'}
          accessibilityLabel={has ? 'Change the group’s picture' : 'Add a picture for the group'}
          busy={preparing || setImage.isPending}
          disabled={working}
          onPress={() => void choose()}
        />
        {has ? (
          <Button
            testID="group-image-remove"
            variant="link"
            label="Remove picture"
            accessibilityLabel="Remove the group’s picture"
            busy={removeImage.isPending}
            disabled={working}
            onPress={confirmRemove}
          />
        ) : null}
      </View>
      {status.kind === 'saved' ? (
        <Text
          testID="group-image-status"
          accessibilityLiveRegion="polite"
          style={[typography.caption, { color: colors.textMuted }]}
        >
          {status.message}
        </Text>
      ) : (
        <FormMessage
          testID="group-image-error"
          message={status.kind === 'failed' ? status.message : null}
        />
      )}
    </View>
  );
}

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
      <SectionTitle>Members</SectionTitle>
      {members.data ? (
        <View testID="group-members">
          {members.data.map((member: GroupMember, index) => {
            const blocked = blocks.data?.includes(member.id) ?? false;
            const detail = blocked ? 'Blocked' : null;
            const badge = roleLabel(member.role);
            const name = member.id === me ? `${member.name} (you)` : member.name;
            return (
              <Pressable
                key={member.id}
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
                    minHeight: minTouchTarget + spacing.sm,
                    gap: spacing.md,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <MemberAvatar name={member.name} url={member.avatarUrl} size={36} />
                <View style={styles.fill}>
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
                    <Text style={[typography.caption, { color: colors.textMuted }]}>{detail}</Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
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

function LeaveSection({
  group,
  owner,
  memberCount,
  onLeft,
}: {
  group: Group;
  owner: boolean;
  memberCount: number;
  onLeft: () => void;
}) {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  const leave = useLeaveGroup();
  const last = memberCount <= 1;
  // R5: the owner hands the group on first, unless they're the last one in it.
  const mustTransfer = owner && !last;

  const confirmLeave = () =>
    Alert.alert(
      `Leave ${group.name}?`,
      last
        ? 'You’re the only member, so leaving deletes the group and its conversation.'
        : 'You’ll stop seeing its conversation. Your posts stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: last ? 'Leave and delete' : 'Leave',
          style: 'destructive',
          // From the promise: see GroupSettings (the refetch after leaving unmounts this section).
          onPress: () =>
            void leave
              .mutateAsync({
                groupId: group.id,
                // Leaving last deletes the group: its picture goes first (6.1c).
                clearImage: owner && last && group.imagePath !== null,
              })
              .then(onLeft, () => undefined),
        },
      ],
    );

  return (
    <View style={{ gap: spacing.md }}>
      {mustTransfer ? (
        <Text testID="group-leave-note" style={[typography.body, { color: colors.textMuted }]}>
          To leave, first make another member the owner: tap their name above.
        </Text>
      ) : null}
      <View style={[styles.wrap, { gap: spacing.sm }]}>
        <Button
          testID="group-leave"
          variant="secondary"
          label="Leave group"
          busy={leave.isPending}
          disabled={mustTransfer}
          onPress={confirmLeave}
        />
        {!owner ? (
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
        ) : null}
      </View>
      <FormMessage
        testID="group-leave-error"
        message={leave.isError ? groupActionErrorMessage(leave.error) : null}
      />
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
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  column: { alignItems: 'flex-start' },
  member: { flexDirection: 'row', alignItems: 'center' },
  shrink: { flexShrink: 1 },
  card: { borderWidth: StyleSheet.hairlineWidth },
});
