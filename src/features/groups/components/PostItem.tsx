import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { GroupMember, GroupPost } from '@/features/groups/api/discussion';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import { postTimeLabel } from '@/lib/dates';
import { useTheme } from '@/theme';

/** Shown for posts by people who have since left the group (their posts stay). */
export const FORMER_MEMBER = 'Former member';

type Props = {
  post: GroupPost;
  testID: string;
  author: GroupMember | undefined;
  /** "Now" and the phone's zone, for the time label. */
  current: Date;
  timeZone: string | undefined;
  /** The linked study's title when the caller knows it (their week or My Studies). */
  studyTitle: string | null;
  reply?: boolean;
  canEdit: boolean;
  onAuthor: () => void;
  onStudy: () => void;
  onReply?: () => void;
  onEdit: () => void;
  onMore: () => void;
};

/**
 * One post in the discussion (R6): who wrote it and when, a "Question" label for questions, the
 * words, the linked study, and the actions. Replies sit under their post on a thin rule. Plain
 * rows rather than cards, so a long conversation reads like a conversation.
 */
export function PostItem({
  post,
  testID,
  author,
  current,
  timeZone,
  studyTitle,
  reply = false,
  canEdit,
  onAuthor,
  onStudy,
  onReply,
  onEdit,
  onMore,
}: Props) {
  const { colors, spacing, radii, typography } = useTheme();
  const name = author?.name ?? FORMER_MEMBER;
  const when = postTimeLabel(new Date(post.createdAt), current, timeZone);
  const question = post.kind === 'question';
  return (
    <View
      testID={testID}
      style={[
        styles.row,
        { gap: spacing.md, paddingVertical: spacing.md },
        reply && { paddingLeft: spacing.md, borderLeftWidth: 2, borderLeftColor: colors.border },
      ]}
    >
      <Pressable
        testID={`${testID}-author`}
        accessibilityRole="button"
        accessibilityLabel={`${name}. More about them`}
        disabled={!author}
        hitSlop={6}
        onPress={onAuthor}
      >
        <MemberAvatar name={name} url={author?.avatarUrl ?? null} size={reply ? 28 : 36} />
      </Pressable>
      <View style={[styles.fill, { gap: spacing.xs }]}>
        <View
          accessible
          accessibilityLabel={`${name}, ${when}${question ? ', asked a question' : ''}${
            post.editedAt ? ', edited' : ''
          }`}
          style={[styles.meta, { gap: spacing.sm }]}
        >
          <Text numberOfLines={1} style={[typography.label, styles.shrink, { color: colors.text }]}>
            {name}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>{when}</Text>
          {post.editedAt ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>Edited</Text>
          ) : null}
        </View>
        {question ? (
          <Text
            testID={`${testID}-question`}
            style={[typography.caption, styles.questionLabel, { color: colors.textAccent }]}
          >
            Question
          </Text>
        ) : null}
        <Text selectable style={[typography.body, { color: colors.text }]}>
          {post.body}
        </Text>
        {post.studyId ? (
          <Pressable
            testID={`${testID}-study`}
            accessibilityRole="link"
            accessibilityLabel={`Open the linked study${studyTitle ? `: ${studyTitle}` : ''}`}
            onPress={onStudy}
            style={({ pressed }) => [
              styles.study,
              {
                gap: spacing.sm,
                paddingVertical: spacing.sm,
                paddingHorizontal: spacing.md,
                borderRadius: radii.md,
                backgroundColor: colors.surface,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <View style={[styles.studyMark, { backgroundColor: colors.accent }]} />
            <Text
              numberOfLines={1}
              style={[typography.caption, styles.shrink, { color: colors.link }]}
            >
              {studyTitle ?? 'Linked study'}
            </Text>
          </Pressable>
        ) : null}
        <View style={[styles.actions, { gap: spacing.xs, marginLeft: -spacing.sm }]}>
          {onReply ? (
            <Action
              testID={`${testID}-reply`}
              label="Reply"
              a11y={`Reply to ${name}`}
              onPress={onReply}
            />
          ) : null}
          {canEdit ? (
            <Action testID={`${testID}-edit`} label="Edit" a11y="Edit your post" onPress={onEdit} />
          ) : null}
          <MoreButton testID={`${testID}-more`} name={name} onPress={onMore} />
        </View>
      </View>
    </View>
  );
}

function Action({
  testID,
  label,
  a11y,
  onPress,
}: {
  testID: string;
  label: string;
  a11y: string;
  onPress: () => void;
}) {
  const { colors, spacing, typography, minTouchTarget } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        { minHeight: minTouchTarget, paddingHorizontal: spacing.sm, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Text style={[typography.caption, { color: colors.link }]}>{label}</Text>
    </Pressable>
  );
}

function MoreButton({
  testID,
  name,
  onPress,
}: {
  testID: string;
  name: string;
  onPress: () => void;
}) {
  const { colors, typography, minTouchTarget } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`More for ${name}’s post: report, block or delete`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        { minHeight: minTouchTarget, minWidth: minTouchTarget, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <SymbolView
        name={{ ios: 'ellipsis', android: 'more_horiz' }}
        size={20}
        tintColor={colors.icon}
        fallback={<Text style={[typography.caption, { color: colors.link }]}>More</Text>}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  meta: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
  questionLabel: { alignSelf: 'flex-start' },
  study: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%' },
  studyMark: { width: 3, height: 14, borderRadius: 2 },
  actions: { flexDirection: 'row', alignItems: 'center' },
  action: { justifyContent: 'center', alignItems: 'center' },
});
