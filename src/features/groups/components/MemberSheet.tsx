import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { ICONS, InfoCard, InfoRow, type RowIcon } from '@/components/InfoList';
import { FormMessage } from '@/components/form/FormMessage';
import {
  useGroupMembers,
  useMyBlocks,
  useRemoveMember,
  useSetBlocked,
  useSetGroupAdmin,
  useTransferOwnership,
} from '@/features/groups/api/discussion';
import { useMyGroups, useUserId } from '@/features/groups/api/groups';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import { RoleBadge } from '@/features/groups/components/RoleBadge';
import { entryDay, deviceTimeZone } from '@/lib/dates';
import { groupActionErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * A member's profile sheet (R5, R6, R8), opened as /groups/member/<user id>?groupId=: their name,
 * avatar, role and when they joined; Report and Block (or Unblock) for anyone but yourself. The
 * group's owner also gets Make admin (or Remove as admin), Make owner and Remove from group; an
 * admin gets Remove from group for regular members (6.1b).
 */
export function MemberSheet() {
  const params = useLocalSearchParams<{ id: string; groupId: string }>();
  const personId = groupIdParam(params.id);
  const groupId = groupIdParam(params.groupId);
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  const me = useUserId();
  const members = useGroupMembers(groupId ?? '', groupId !== null);
  const blocks = useMyBlocks();
  const mine = useMyGroups();
  const block = useSetBlocked();
  const removeMember = useRemoveMember();
  const transfer = useTransferOwnership();
  const setAdmin = useSetGroupAdmin();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/groups'));
  const frame = { backgroundColor: colors.background, padding: spacing.xl, gap: spacing.lg };

  if (members.isPending && groupId !== null) {
    return (
      <View testID="member-sheet" style={[frame, styles.centered]}>
        <ActivityIndicator accessibilityLabel="Loading" color={colors.primary} />
      </View>
    );
  }
  const person = members.data?.find((m) => m.id === personId);
  if (!person || groupId === null) {
    return (
      <View testID="member-sheet" style={frame}>
        <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
          {members.isError ? 'We couldn’t load this person.' : 'They’re no longer in this group.'}
        </Text>
        <View style={styles.start}>
          <Button testID="member-close" variant="secondary" label="Close" onPress={close} />
        </View>
      </View>
    );
  }

  const self = person.id === me;
  const myRole = mine.data?.find((g) => g.id === groupId)?.role;
  const iOwn = myRole === 'owner';
  // The owner removes anyone; an admin removes regular members only.
  const canRemove = !self && (iOwn || (myRole === 'admin' && person.role === 'member'));
  const blocked = blocks.data?.includes(person.id) ?? false;
  const joined = entryDay(new Date(person.joinedAt), deviceTimeZone());
  const failure = block.error ?? removeMember.error ?? transfer.error ?? setAdmin.error;

  const confirmBlock = () =>
    blocked
      ? block.mutate({ personId: person.id, blocked: false })
      : Alert.alert(
          `Block ${person.name}?`,
          'You won’t see anything they write, in any group. They aren’t told. You can unblock them here.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Block',
              style: 'destructive',
              onPress: () => block.mutate({ personId: person.id, blocked: true }),
            },
          ],
        );
  const confirmRemove = () =>
    Alert.alert(
      `Remove ${person.name}?`,
      'They’ll leave the group. Their posts stay. They can join again unless the group asks for a password they don’t know.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () =>
            removeMember.mutate({ groupId, personId: person.id }, { onSuccess: close }),
        },
      ],
    );
  const confirmTransfer = () =>
    Alert.alert(
      `Make ${person.name} the owner?`,
      'They’ll be able to change the group, manage admins and members, and delete it. You’ll stay as an admin.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Make owner',
          onPress: () => transfer.mutate({ groupId, personId: person.id }, { onSuccess: close }),
        },
      ],
    );
  const admin = person.role === 'admin';
  const confirmAdmin = () =>
    Alert.alert(
      admin ? `Remove ${person.name} as admin?` : `Make ${person.name} an admin?`,
      admin
        ? 'They’ll stay in the group as a member.'
        : 'Admins can edit the group’s name, description and password, remove members and delete posts.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: admin ? 'Remove as admin' : 'Make admin',
          onPress: () => setAdmin.mutate({ groupId, personId: person.id, admin: !admin }),
        },
      ],
    );

  return (
    <View testID="member-sheet" style={frame}>
      <View style={[styles.who, { gap: spacing.md }]}>
        <MemberAvatar name={person.name} url={person.avatarUrl} size={56} />
        <View style={[styles.fill, { gap: spacing.xxs }]}>
          <View style={[styles.who, { gap: spacing.sm }]}>
            <Text
              accessibilityRole="header"
              accessibilityLabel={`${self ? `${person.name} (you)` : person.name}${
                person.role === 'owner' ? ', owner' : admin ? ', admin' : ''
              }`}
              style={[typography.heading, styles.shrink, { color: colors.heading }]}
            >
              {self ? `${person.name} (you)` : person.name}
            </Text>
            <RoleBadge role={person.role} testID="member-role" />
          </View>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {`Joined ${joined.full}`}
          </Text>
          {blocked ? (
            <Text testID="member-blocked" style={[typography.caption, { color: colors.textMuted }]}>
              Blocked: you don’t see their posts
            </Text>
          ) : null}
        </View>
      </View>
      {/* Actions as rows with icons (redesign, 2026-12-03), the removal kept apart in red. */}
      <View style={{ gap: spacing.md }}>
        {!self ? (
          <InfoCard>
            <InfoRow
              testID="member-report"
              icon={ICONS.report}
              label="Report"
              accessibilityLabel={`Report ${person.name}`}
              onPress={() =>
                router.replace({
                  pathname: '/report',
                  params: { type: 'user', id: person.id, name: person.name },
                })
              }
            />
            <InfoRow
              testID="member-block"
              icon={MEMBER_ICONS.block}
              label={blocked ? 'Unblock' : 'Block'}
              accessibilityLabel={`${blocked ? 'Unblock' : 'Block'} ${person.name}`}
              chevron={false}
              busy={block.isPending}
              onPress={confirmBlock}
            />
          </InfoCard>
        ) : null}
        {iOwn && !self ? (
          <InfoCard>
            <InfoRow
              testID="member-admin"
              icon={MEMBER_ICONS.admin}
              label={admin ? 'Remove as admin' : 'Make admin'}
              accessibilityLabel={
                admin ? `Remove ${person.name} as admin` : `Make ${person.name} an admin`
              }
              chevron={false}
              busy={setAdmin.isPending}
              onPress={confirmAdmin}
            />
            <InfoRow
              testID="member-make-owner"
              icon={MEMBER_ICONS.owner}
              label="Make owner"
              accessibilityLabel={`Make ${person.name} the owner`}
              chevron={false}
              busy={transfer.isPending}
              onPress={confirmTransfer}
            />
          </InfoCard>
        ) : null}
        {canRemove ? (
          <InfoCard>
            <InfoRow
              testID="member-remove"
              icon={MEMBER_ICONS.remove}
              tone="danger"
              label="Remove from group"
              accessibilityLabel={`Remove ${person.name} from the group`}
              chevron={false}
              busy={removeMember.isPending}
              onPress={confirmRemove}
            />
          </InfoCard>
        ) : null}
        <FormMessage
          testID="member-error"
          message={failure ? groupActionErrorMessage(failure) : null}
        />
        <Button testID="member-close" variant="link" label="Close" onPress={close} />
      </View>
    </View>
  );
}

const MEMBER_ICONS = {
  block: { ios: 'nosign', android: 'block' },
  admin: { ios: 'person.badge.shield.checkmark', android: 'admin_panel_settings' },
  owner: { ios: 'crown', android: 'workspace_premium' },
  remove: { ios: 'person.crop.circle.badge.minus', android: 'person_remove' },
} as const satisfies Record<string, RowIcon>;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  start: { alignSelf: 'flex-start' },
  who: { flexDirection: 'row', alignItems: 'center' },
  shrink: { flexShrink: 1 },
});
