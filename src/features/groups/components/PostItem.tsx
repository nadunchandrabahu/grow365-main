import type { ReactNode } from 'react';

import { Icon } from '@/components/Icon';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type {
  GroupMember,
  GroupPost,
  PracticeStudy,
  Prayed,
} from '@/features/groups/api/discussion';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import { LinkedText } from '@/features/links/components/LinkedText';
import { PostText } from '@/features/links/components/PostText';
import { PracticeMark } from '@/features/practice/components/PracticeMark';
import { postTimeLabel, practiceStudyLabel } from '@/lib/dates';
import { specialStudyName } from '@/lib/specials';
import { useTheme } from '@/theme';

/** Shown for posts by people who have since left the group (their posts stay). */
export const FORMER_MEMBER = 'Former member';
/** What's left of a post the group's owner, an admin or a moderator deleted (6.1b). */
export const REMOVED_POST = 'This message was deleted by an admin.';
/** 6.1ab (the human's wording): what the author of a post a moderator removed sees under it. */
export const HIDDEN_POST_NOTICE =
  'Removed by a moderator because it broke the community guidelines. Only you can see it.';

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
  /** A prayer request's "I prayed" (with onPray); null or absent for other posts. */
  prayed?: Prayed | null;
  onPray?: (prayed: boolean) => void;
  /** An "I did it" share's study (6.1f), when the server sent it. */
  practice?: PracticeStudy | null;
  canEdit: boolean;
  /**
   * Lou's updates (2026-12-15): a post's first link also shows as a YouTube video or a page
   * preview. Links are tappable in every group.
   */
  richLinks?: boolean;
  onAuthor: () => void;
  onStudy: () => void;
  onReply?: () => void;
  onEdit: () => void;
  onMore: () => void;
};

/**
 * One post in the conversation (R6): who wrote it and when, the words, the linked study, and the
 * actions. Prayer requests start the actions with "I prayed" and how many have (2026-12-02; the
 * tab says what kind a post is, so there's no label). Replies sit under their post on a thin
 * rule. Plain rows rather than cards, so a long conversation reads like a conversation.
 * A post deleted by an admin keeps its place, author and time, with a muted line instead of its
 * words and no actions (6.1b); its replies stay under it.
 * An "I did it" share (6.1f, R13) is the one post that sits in a card: the bolt (6.1h)
 * mark, "Amy put yesterday’s study into practice", the note and the study, so it stands out from
 * the conversation around it as something someone did, not something they said.
 */
export function PostItem({
  post,
  testID,
  author,
  current,
  timeZone,
  studyTitle,
  reply = false,
  prayed = null,
  onPray,
  practice = null,
  canEdit,
  richLinks = false,
  onAuthor,
  onStudy,
  onReply,
  onEdit,
  onMore,
}: Props) {
  const { colors, spacing, typography } = useTheme();
  const name = author?.name ?? FORMER_MEMBER;
  const when = postTimeLabel(new Date(post.createdAt), current, timeZone);
  const question = post.kind === 'question';
  const removed = post.removedAt !== null;
  // 6.1ab: only its author gets a post a moderator removed; it shows greyed, with the notice.
  const hidden = post.hiddenAt !== null && !removed;
  const share = post.kind === 'practice' && !removed;
  const linkTitle = studyTitle ?? practice?.title ?? null;
  return (
    <View
      testID={testID}
      style={[
        styles.row,
        { gap: spacing.md, paddingVertical: spacing.md },
        // A reply hangs off its post's rail (GroupHome, 2026-12-15), so it needs no line of its own.
        reply && { paddingLeft: spacing.md },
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
        <MemberAvatar
          name={name}
          url={author?.avatarUrl ?? null}
          size={reply ? REPLY_AVATAR : POST_AVATAR}
        />
      </Pressable>
      <View style={[styles.fill, { gap: spacing.xs }]}>
        <View
          accessible
          accessibilityLabel={`${name}, ${when}${question && !removed ? ', asked a question' : ''}${
            post.editedAt && !removed ? ', edited' : ''
          }`}
          style={[styles.meta, { gap: spacing.sm }]}
        >
          <Text numberOfLines={1} style={[typography.label, styles.shrink, { color: colors.text }]}>
            {name}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>{when}</Text>
          {post.editedAt && !removed ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>Edited</Text>
          ) : null}
        </View>
        {removed ? (
          <View
            testID={`${testID}-removed`}
            accessible
            accessibilityLabel={REMOVED_POST}
            style={[styles.removed, { gap: spacing.xs, paddingBottom: spacing.xs }]}
          >
            <Icon
              name={{ ios: 'nosign', android: 'block' }}
              size={14}
              tintColor={colors.textMuted}
              fallback={null}
            />
            <Text style={[typography.body, styles.shrink, { color: colors.textMuted }]}>
              {REMOVED_POST}
            </Text>
          </View>
        ) : share ? (
          <PracticeCard
            testID={testID}
            name={name}
            study={
              practice === null
                ? 'a study'
                : practice.specialLabel !== null
                  ? specialStudyName(practice.specialLabel)
                  : practiceStudyLabel(practice.date, current, timeZone)
            }
            body={post.body}
            studyLink={
              post.studyId ? (
                <StudyLink testID={`${testID}-study`} title={linkTitle} onPress={onStudy} />
              ) : null
            }
          />
        ) : (
          <PostText
            text={post.body}
            testID={testID}
            postId={post.id}
            rich={richLinks}
            style={[typography.body, { color: hidden ? colors.textMuted : colors.text }]}
          />
        )}
        {post.studyId && !removed && !share ? (
          <StudyLink testID={`${testID}-study`} title={linkTitle} onPress={onStudy} />
        ) : null}
        {hidden ? (
          <View
            testID={`${testID}-hidden`}
            accessible
            accessibilityLabel={HIDDEN_POST_NOTICE}
            style={[styles.removed, { gap: spacing.xs }]}
          >
            <Icon
              name={{ ios: 'eye.slash', android: 'visibility_off' }}
              size={14}
              tintColor={colors.textMuted}
              fallback={null}
            />
            <Text style={[typography.caption, styles.shrink, { color: colors.textMuted }]}>
              {HIDDEN_POST_NOTICE}
            </Text>
          </View>
        ) : null}
        {removed ? null : (
          <View style={[styles.actions, { gap: spacing.xs, marginLeft: -spacing.sm }]}>
            {onPray ? (
              <PrayedButton
                testID={`${testID}-prayed`}
                prayed={prayed ?? { count: 0, mine: false }}
                onPress={() => onPray(!(prayed?.mine ?? false))}
              />
            ) : null}
            {onReply ? (
              <Action
                testID={`${testID}-reply`}
                label="Reply"
                a11y={`Reply to ${name}`}
                onPress={onReply}
              />
            ) : null}
            {canEdit ? (
              <Action
                testID={`${testID}-edit`}
                label="Edit"
                a11y="Edit your post"
                onPress={onEdit}
              />
            ) : null}
            <MoreButton testID={`${testID}-more`} name={name} onPress={onMore} />
          </View>
        )}
      </View>
    </View>
  );
}

/** The study a post links to, opening it in the reader. */
function StudyLink({
  testID,
  title,
  onPress,
}: {
  testID: string;
  title: string | null;
  onPress: () => void;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={`Open the linked study${title ? `: ${title}` : ''}`}
      onPress={onPress}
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
      <Text numberOfLines={1} style={[typography.caption, styles.shrink, { color: colors.link }]}>
        {title ?? 'Linked study'}
      </Text>
    </Pressable>
  );
}

/** "Amy put yesterday’s study into practice": the line an "I did it" card leads with. */
export function practiceHeadline(name: string, study: string): string {
  return `${name} put ${study} into practice`;
}

/**
 * An "I did it" share: an outlined card with the orange mark badge, the headline, the note and
 * the study. The study link sits on the page colour inside the card, so it still reads as a link.
 */
function PracticeCard({
  testID,
  name,
  study,
  body,
  studyLink,
}: {
  testID: string;
  name: string;
  study: string;
  body: string;
  studyLink: ReactNode;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View
      testID={`${testID}-practice`}
      style={[
        styles.card,
        {
          gap: spacing.sm,
          padding: spacing.md,
          borderRadius: radii.lg,
          borderColor: colors.border,
          backgroundColor: colors.background,
        },
      ]}
    >
      <View style={[styles.headline, { gap: spacing.sm }]}>
        <View
          style={[
            styles.badge,
            {
              paddingHorizontal: spacing.sm,
              paddingVertical: spacing.xxs,
              borderRadius: radii.pill,
              backgroundColor: colors.accent,
            },
          ]}
        >
          <PracticeMark size={14} color={colors.onAccent} />
        </View>
        <Text style={[typography.label, styles.shrink, { color: colors.text }]}>
          {practiceHeadline(name, study)}
        </Text>
      </View>
      {/* The note is optional (2026-12-15): with no words, the headline and study say it all. */}
      {body.trim() ? (
        <LinkedText
          text={body}
          testID={`${testID}-note`}
          style={[typography.body, { color: colors.text }]}
        />
      ) : null}
      {studyLink}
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

/** "3 prayed": the people who prayed, the caller included. */
export function prayedCountLabel(count: number): string {
  return `${count} prayed`;
}

/**
 * "I prayed" on a prayer request: an outlined chip that fills in once the person has prayed
 * ("You prayed"), with the count beside it. Tapping again takes it back.
 */
function PrayedButton({
  testID,
  prayed,
  onPress,
}: {
  testID: string;
  prayed: Prayed;
  onPress: () => void;
}) {
  const { colors, spacing, radii, typography, minTouchTarget } = useTheme();
  const tint = prayed.mine ? colors.onPrimary : colors.link;
  const label = prayed.mine ? 'You prayed' : 'I prayed';
  const count = prayed.count > 0 ? prayedCountLabel(prayed.count) : null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="togglebutton"
      accessibilityState={{ checked: prayed.mine }}
      accessibilityLabel={`${prayed.mine ? 'You prayed for this' : 'I prayed for this'}${
        count ? `. ${count}` : ''
      }`}
      accessibilityHint={prayed.mine ? 'Takes your “I prayed” back' : undefined}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => [
        styles.action,
        { minHeight: minTouchTarget, paddingHorizontal: spacing.xs },
        pressed && styles.pressed,
      ]}
    >
      <View
        style={[
          styles.chip,
          {
            gap: spacing.xs,
            paddingVertical: spacing.xs,
            paddingHorizontal: spacing.md,
            borderRadius: radii.pill,
            borderColor: prayed.mine ? colors.primary : colors.outline,
            backgroundColor: prayed.mine ? colors.primary : 'transparent',
          },
        ]}
      >
        <Icon
          name={{ ios: 'hands.sparkles', android: 'volunteer_activism' }}
          size={16}
          tintColor={tint}
          fallback={null}
        />
        <Text style={[typography.caption, { color: tint }]}>{label}</Text>
        {count ? (
          <Text testID={`${testID}-count`} style={[typography.caption, { color: tint }]}>
            · {prayed.count}
          </Text>
        ) : null}
      </View>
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
      <Icon
        name={{ ios: 'ellipsis', android: 'more_horiz' }}
        size={20}
        tintColor={colors.icon}
        fallback={<Text style={[typography.caption, { color: colors.link }]}>More</Text>}
      />
    </Pressable>
  );
}

/** Avatar sizes; the feed's seams and reply rail line up with their centres (2026-12-15). */
export const POST_AVATAR = 36;
export const REPLY_AVATAR = 28;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  meta: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
  study: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%' },
  studyMark: { width: 3, height: 14, borderRadius: 2 },
  actions: { flexDirection: 'row', alignItems: 'center' },
  removed: { flexDirection: 'row', alignItems: 'center' },
  action: { justifyContent: 'center', alignItems: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  card: { borderWidth: 1, alignSelf: 'stretch' },
  headline: { flexDirection: 'row', alignItems: 'center' },
  badge: { flexDirection: 'row', alignItems: 'center' },
  // Press feedback for the chip: a slight press-in (no animation needed at this size).
  pressed: { transform: [{ scale: 0.97 }] },
});
