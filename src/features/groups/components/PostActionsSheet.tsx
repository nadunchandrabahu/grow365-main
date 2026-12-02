import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import {
  useDeletePost,
  useGroupMembers,
  useGroupPost,
  useSetBlocked,
} from '@/features/groups/api/discussion';
import { managesGroup, useMyGroups, useUserId } from '@/features/groups/api/groups';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { FORMER_MEMBER, REMOVED_POST } from '@/features/groups/components/PostItem';
import { groupActionErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * A post's More sheet (R6), opened as /groups/post/<post id>?groupId=: Report the post and Block
 * its author for everyone else's posts; Delete for the author and for the group's owner and
 * admins. When they delete someone else's post, a placeholder stays with its replies (6.1b).
 */
export function PostActionsSheet() {
  const params = useLocalSearchParams<{ id: string; groupId: string }>();
  const postId = groupIdParam(params.id);
  const groupId = groupIdParam(params.groupId);
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  const me = useUserId();
  const post = useGroupPost(postId);
  const members = useGroupMembers(groupId ?? '', groupId !== null);
  const mine = useMyGroups();
  const remove = useDeletePost();
  const block = useSetBlocked();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/groups'));

  const frame = { backgroundColor: colors.background, padding: spacing.xl, gap: spacing.lg };
  if (post.data === undefined && post.isPending && postId !== null) {
    return (
      <View testID="post-actions" style={[frame, styles.centered]}>
        <ActivityIndicator accessibilityLabel="Loading the post" color={colors.primary} />
      </View>
    );
  }
  if (!post.data || groupId === null || post.data.removedAt !== null) {
    return (
      <View testID="post-actions" style={frame}>
        <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
          {post.isError
            ? 'We couldn’t load this post.'
            : post.data?.removedAt
              ? REMOVED_POST
              : 'This post has been removed.'}
        </Text>
        <View style={styles.start}>
          <Button testID="post-actions-close" variant="secondary" label="Close" onPress={close} />
        </View>
      </View>
    );
  }

  const current = post.data;
  const own = current.authorId === me;
  const manager = managesGroup(mine.data?.find((g) => g.id === groupId)?.role);
  const authorName = members.data?.find((m) => m.id === current.authorId)?.name ?? FORMER_MEMBER;
  const failure = remove.error ?? block.error;

  const confirmDelete = () =>
    Alert.alert(
      own ? 'Delete your post?' : `Delete ${authorName}’s post?`,
      own
        ? 'It will be removed for everyone in the group, with its replies. This can’t be undone.'
        : `Everyone will see “${REMOVED_POST}” in its place. Its replies stay. This can’t be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => remove.mutate({ postId: current.id, own }, { onSuccess: close }),
        },
      ],
    );
  const confirmBlock = () =>
    Alert.alert(
      `Block ${authorName}?`,
      'You won’t see anything they write, in any group. They aren’t told. You can unblock them from their profile.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: () =>
            block.mutate({ personId: current.authorId, blocked: true }, { onSuccess: close }),
        },
      ],
    );

  return (
    <View testID="post-actions" style={frame}>
      <View style={{ gap: spacing.xs }}>
        <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
          {own ? 'Your post' : `${authorName}’s post`}
        </Text>
        <Text numberOfLines={2} style={[typography.body, { color: colors.textMuted }]}>
          {current.body}
        </Text>
      </View>
      <View style={{ gap: spacing.sm }}>
        {!own ? (
          <Button
            testID="post-report"
            variant="secondary"
            label="Report post"
            onPress={() =>
              router.replace({
                pathname: '/report',
                params: { type: 'post', id: current.id, name: `${authorName}’s post` },
              })
            }
          />
        ) : null}
        {!own ? (
          <Button
            testID="post-block"
            variant="secondary"
            label={`Block ${authorName}`}
            busy={block.isPending}
            onPress={confirmBlock}
          />
        ) : null}
        {own || manager ? (
          <Button
            testID="post-delete"
            variant="danger"
            label="Delete post"
            busy={remove.isPending}
            onPress={confirmDelete}
          />
        ) : null}
        <FormMessage
          testID="post-actions-error"
          message={failure ? groupActionErrorMessage(failure) : null}
        />
        <Button testID="post-actions-close" variant="link" label="Close" onPress={close} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { alignItems: 'center', justifyContent: 'center' },
  start: { alignSelf: 'flex-start' },
});
