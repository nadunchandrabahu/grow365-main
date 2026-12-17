import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useConfirm } from '@/components/ConfirmDialog';
import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { ICONS, InfoCard, InfoRow, type RowIcon } from '@/components/InfoList';
import { SheetActions, SheetFrame, SheetHeader } from '@/components/Sheet';
import {
  useDeletePost,
  useGroupMembers,
  useGroupPost,
  useSetBlocked,
} from '@/features/groups/api/discussion';
import { managesGroup, useMyGroups, useUserId } from '@/features/groups/api/groups';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import {
  FORMER_MEMBER,
  HIDDEN_POST_NOTICE,
  REMOVED_POST,
} from '@/features/groups/components/PostItem';
import { groupActionErrorMessage, isOfflineError } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * A post's More sheet (R6), opened as /groups/post/<post id>?groupId=: Report the post and Block
 * its author for everyone else's posts; Delete for the author and for the group's owner and
 * admins. When they delete someone else's post, a placeholder stays with its replies (6.1b).
 * The author deleting an "I did it" deletes the whole share (6.1f).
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
  const { confirm, dialog } = useConfirm();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/groups'));

  if (post.data === undefined && post.isPending && postId !== null) {
    return <SheetFrame testID="post-actions" loading loadingLabel="Loading the post" />;
  }
  if (!post.data || groupId === null || post.data.removedAt !== null) {
    return (
      <SheetFrame testID="post-actions">
        <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
          {post.isError
            ? isOfflineError(post.error)
              ? 'You’re offline. Connect to the internet to see this post.'
              : 'We couldn’t load this post.'
            : post.data?.removedAt
              ? REMOVED_POST
              : 'This post has been removed.'}
        </Text>
        <SheetActions>
          {post.isError ? (
            <Button
              testID="post-actions-retry"
              label="Try again"
              block
              onPress={() => void post.refetch()}
            />
          ) : null}
          <Button
            testID="post-actions-close"
            variant="secondary"
            label="Close"
            block
            onPress={close}
          />
        </SheetActions>
      </SheetFrame>
    );
  }

  const current = post.data;
  const own = current.authorId === me;
  const manager = managesGroup(mine.data?.find((g) => g.id === groupId)?.role);
  const author = members.data?.find((m) => m.id === current.authorId);
  const authorName = author?.name ?? FORMER_MEMBER;
  const failure = remove.error ?? block.error;

  // The author deleting an "I did it" takes the whole share back (6.1f, R13): every group it went
  // to, and their count. An admin deleting it removes it from this group only, like any post.
  const share = own && current.kind === 'practice';
  const confirmDelete = () =>
    confirm({
      title: share
        ? 'Delete your “Did it”?'
        : own
          ? 'Delete your post?'
          : `Delete ${authorName}’s post?`,
      message: share
        ? 'It will be removed from every group you shared it with, with its replies, and taken off your count. This can’t be undone.'
        : own
          ? 'It will be removed for everyone in the group, with its replies. This can’t be undone.'
          : `Everyone will see “${REMOVED_POST}” in its place. Its replies stay. This can’t be undone.`,
      confirmLabel: 'Delete',
      destructive: true,
      icon: ICONS.removePicture,
      onConfirm: () => remove.mutate({ postId: current.id, own }, { onSuccess: close }),
    });
  const confirmBlock = () =>
    confirm({
      title: `Block ${authorName}?`,
      message:
        'You won’t see anything they write, or the replies under their posts, in any group. They aren’t told. You can unblock them in Profile → Blocked people.',
      confirmLabel: 'Block',
      destructive: true,
      icon: POST_ICONS.block,
      onConfirm: () =>
        block.mutate({ personId: current.authorId, blocked: true }, { onSuccess: close }),
    });

  return (
    <SheetFrame testID="post-actions">
      <SheetHeader
        title={own ? 'Your post' : `${authorName}’s post`}
        accessory={<MemberAvatar name={authorName} url={author?.avatarUrl ?? null} size={44} />}
      />
      {/* The post itself, quoted, so it's clear which one these actions are for. */}
      {/* A "Did it" with no words (2026-12-15) has nothing to quote. */}
      {current.body.trim() ? (
        <View
          testID="post-actions-quote"
          style={[
            styles.quote,
            {
              borderLeftColor: colors.accent,
              paddingLeft: spacing.md,
              marginTop: -spacing.xs,
            },
          ]}
        >
          <Text numberOfLines={3} style={[typography.body, { color: colors.textMuted }]}>
            {current.body}
          </Text>
        </View>
      ) : null}
      {/* 6.1ab: a moderator removed it; only its author sees it, and can still delete it. */}
      {current.hiddenAt !== null ? (
        <Text
          testID="post-actions-hidden"
          style={[typography.caption, { color: colors.textMuted }]}
        >
          {HIDDEN_POST_NOTICE}
        </Text>
      ) : null}
      <View style={{ gap: spacing.md }}>
        {!own ? (
          <InfoCard>
            <InfoRow
              testID="post-report"
              icon={ICONS.report}
              label="Report post"
              onPress={() =>
                router.replace({
                  pathname: '/report',
                  params: { type: 'post', id: current.id, name: `${authorName}’s post` },
                })
              }
            />
            <InfoRow
              testID="post-block"
              icon={POST_ICONS.block}
              label={`Block ${authorName}`}
              chevron={false}
              busy={block.isPending}
              onPress={confirmBlock}
            />
          </InfoCard>
        ) : null}
        {own || manager ? (
          <InfoCard>
            <InfoRow
              testID="post-delete"
              icon={ICONS.removePicture}
              tone="danger"
              label="Delete post"
              chevron={false}
              busy={remove.isPending}
              onPress={confirmDelete}
            />
          </InfoCard>
        ) : null}
        <FormMessage
          testID="post-actions-error"
          message={failure ? groupActionErrorMessage(failure) : null}
        />
        <Button
          testID="post-actions-close"
          variant="secondary"
          label="Close"
          block
          onPress={close}
        />
      </View>
      {dialog}
    </SheetFrame>
  );
}

const POST_ICONS = {
  block: { ios: 'nosign', android: 'block' },
} as const satisfies Record<string, RowIcon>;

const styles = StyleSheet.create({
  quote: { borderLeftWidth: 3 },
});
