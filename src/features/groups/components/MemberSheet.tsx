import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import {
  useGroupMembers,
  useMyBlocks,
  useRemoveMember,
  useSetBlocked,
  useTransferOwnership,
} from '@/features/groups/api/discussion';
import { useMyGroups, useUserId } from '@/features/groups/api/groups';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import { entryDay, deviceTimeZone } from '@/lib/dates';
import { groupActionErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * A member's profile sheet (R5, R6, R8), opened as /groups/member/<user id>?groupId=: their name,
 * avatar and when they joined; Report and Block (or Unblock) for anyone but yourself; and for the
 * group's owner, Make owner and Remove from group.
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
  const iOwn = mine.data?.find((g) => g.id === groupId)?.role === 'owner';
  const blocked = blocks.data?.includes(person.id) ?? false;
  const joined = entryDay(new Date(person.joinedAt), deviceTimeZone());
  const failure = block.error ?? removeMember.error ?? transfer.error;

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
      'They’ll be able to change the group, remove members and delete it. You’ll stay as a member.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Make owner',
          onPress: () => transfer.mutate({ groupId, personId: person.id }, { onSuccess: close }),
        },
      ],
    );

  return (
    <View testID="member-sheet" style={frame}>
      <View style={[styles.who, { gap: spacing.md }]}>
        <MemberAvatar name={person.name} url={person.avatarUrl} size={56} />
        <View style={[styles.fill, { gap: spacing.xxs }]}>
          <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
            {self ? `${person.name} (you)` : person.name}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>
            {person.role === 'owner' ? 'Started this group' : `Joined ${joined.full}`}
          </Text>
          {blocked ? (
            <Text testID="member-blocked" style={[typography.caption, { color: colors.textMuted }]}>
              Blocked: you don’t see their posts
            </Text>
          ) : null}
        </View>
      </View>
      <View style={{ gap: spacing.sm }}>
        {!self ? (
          <>
            <Button
              testID="member-report"
              variant="secondary"
              label="Report"
              accessibilityLabel={`Report ${person.name}`}
              onPress={() =>
                router.replace({
                  pathname: '/report',
                  params: { type: 'user', id: person.id, name: person.name },
                })
              }
            />
            <Button
              testID="member-block"
              variant="secondary"
              label={blocked ? 'Unblock' : 'Block'}
              accessibilityLabel={`${blocked ? 'Unblock' : 'Block'} ${person.name}`}
              busy={block.isPending}
              onPress={confirmBlock}
            />
          </>
        ) : null}
        {iOwn && !self ? (
          <>
            <Button
              testID="member-make-owner"
              variant="secondary"
              label="Make owner"
              accessibilityLabel={`Make ${person.name} the owner`}
              busy={transfer.isPending}
              onPress={confirmTransfer}
            />
            <Button
              testID="member-remove"
              variant="danger"
              label="Remove from group"
              accessibilityLabel={`Remove ${person.name} from the group`}
              busy={removeMember.isPending}
              onPress={confirmRemove}
            />
          </>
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

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  start: { alignSelf: 'flex-start' },
  who: { flexDirection: 'row', alignItems: 'center' },
});
