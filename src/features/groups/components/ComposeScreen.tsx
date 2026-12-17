import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { TextField } from '@/components/form/TextField';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import {
  useCreatePost,
  useEditPost,
  useGroupMembers,
  useGroupPost,
  type GroupPost,
} from '@/features/groups/api/discussion';
import { GROUP_LIMITS, useGroup } from '@/features/groups/api/groups';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { FORMER_MEMBER } from '@/features/groups/components/PostItem';
import { postKindParam, type PostKind } from '@/features/groups/lib/postKind';
import { charCount, postBodyProblem } from '@/features/groups/schemas';
import { StudyLinkPicker } from '@/features/journal/components/StudyLinkPicker';
import { ComposeLinkPreview } from '@/features/links/components/ComposeLinkPreview';
import { useContentCheck } from '@/features/safety/api/contentCheck';
import { ContentWarning } from '@/features/safety/components/ContentWarning';
import { isOfflineError, postErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

const numberFormat = new Intl.NumberFormat('en');
/** About five lines of body text. */
const COMPOSE_MIN_HEIGHT = 120;

/**
 * Writing to a group (task 4.3, R6), opened as /groups/compose/<group id>:
 * - a new post, of the kind the tab it was opened from says (`?kind=`: message, question or
 *   prayer; a message when missing). Messages and questions may link a study the person can open
 *   now; prayer requests don't;
 * - `?parentId=`: a reply to a post (replies go one level deep);
 * - `?postId=`: editing the person's own post, the words only, within 15 minutes.
 */
export function ComposeScreen() {
  const params = useLocalSearchParams<{
    id: string;
    parentId?: string;
    postId?: string;
    kind?: string;
  }>();
  const groupId = groupIdParam(params.id);
  const parentId = groupIdParam(params.parentId);
  const postId = groupIdParam(params.postId);
  const editing = useGroupPost(postId);
  const parent = useGroupPost(postId ? null : parentId);

  if (groupId === null) return <Gone text="This group can’t be found." />;
  const loading = postId ? editing : parentId ? parent : null;
  if (loading) {
    if (loading.data === null)
      return (
        <Gone
          text={
            postId ? 'This post has been removed.' : 'The post you’re replying to has been removed.'
          }
        />
      );
    if (loading.data === undefined) {
      return loading.isError ? (
        <Gone
          text={
            isOfflineError(loading.error)
              ? 'You’re offline. Connect to the internet and try again.'
              : 'We couldn’t load the post.'
          }
          retry={() => void loading.refetch()}
        />
      ) : (
        <Loading />
      );
    }
  }
  return (
    <Composer
      groupId={groupId}
      kind={postKindParam(params.kind) ?? 'message'}
      editing={postId ? (editing.data ?? null) : null}
      parent={parentId && !postId ? (parent.data ?? null) : null}
    />
  );
}

/** What the new-post composer says for each kind. */
const NEW_POST: Record<PostKind, { title: string; field: string; submit: string }> = {
  message: { title: 'Write to the group', field: 'Your message', submit: 'Post' },
  question: { title: 'Ask the group', field: 'Your question', submit: 'Ask the group' },
  prayer: {
    title: 'Share a prayer request',
    field: 'Your prayer request',
    submit: 'Share request',
  },
};

function Composer({
  groupId,
  kind,
  editing,
  parent,
}: {
  groupId: string;
  kind: PostKind;
  editing: GroupPost | null;
  parent: GroupPost | null;
}) {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  const create = useCreatePost();
  const edit = useEditPost();
  const members = useGroupMembers(groupId);
  // Lou's updates (2026-12-15): its posters see how a link in their update will look.
  const updates = useGroup(groupId).data?.everyone === true;
  const [body, setBody] = useState(editing?.body ?? '');
  const [studyId, setStudyId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // 6.1ac: words or links that aren't allowed are named under the box, and Post stays off.
  const content = useContentCheck(body);
  const busy = create.isPending || edit.isPending;
  const failure = create.error ?? edit.error;
  const parentName = parent
    ? (members.data?.find((m) => m.id === parent.authorId)?.name ?? FORMER_MEMBER)
    : null;
  const left = GROUP_LIMITS.postMax - charCount(body);
  // Back to the conversation (opened from a link, there's nothing to go back to).
  const leave = () =>
    router.canGoBack()
      ? router.back()
      : router.replace({ pathname: '/groups/[id]', params: { id: groupId } });

  const submit = () => {
    const check = postBodyProblem(body);
    setProblem(check);
    if (check || busy || content) return;
    const done = { onSuccess: leave };
    if (editing) {
      edit.mutate({ postId: editing.id, body }, done);
    } else {
      create.mutate(
        { groupId, kind: parent ? 'message' : kind, body, studyId, parentId: parent?.id ?? null },
        done,
      );
    }
  };

  const title = editing
    ? 'Edit your post'
    : parent
      ? `Reply to ${parentName}`
      : NEW_POST[kind].title;
  return (
    <AuthScreenLayout testID="compose-screen" title={title}>
      {/* A "Did it" with no words (2026-12-15) has nothing to quote. */}
      {parent?.body.trim() ? (
        <View
          testID="compose-parent"
          style={[styles.quote, { paddingLeft: spacing.md, borderLeftColor: colors.border }]}
        >
          <Text numberOfLines={3} style={[typography.body, { color: colors.textMuted }]}>
            {parent.body}
          </Text>
        </View>
      ) : null}
      <TextField
        testID="compose-body"
        label={editing ? 'Your post' : parent ? 'Your reply' : NEW_POST[kind].field}
        value={body}
        onChangeText={(text) => {
          setBody(text);
          if (problem) setProblem(null);
        }}
        multiline
        autoFocus
        editable={!busy}
        error={problem ?? undefined}
        hint={
          left < 200
            ? `${numberFormat.format(Math.max(left, 0))} characters left`
            : `Up to ${numberFormat.format(GROUP_LIMITS.postMax)} characters.`
        }
        minHeight={COMPOSE_MIN_HEIGHT}
      />
      <ContentWarning testID="compose-warning" problem={content} />
      {updates ? <ComposeLinkPreview body={body} /> : null}
      {editing ? (
        <Text style={[typography.caption, { color: colors.textMuted }]}>
          You can change the words for 15 minutes after posting.
        </Text>
      ) : parent || kind !== 'prayer' ? (
        <StudyLinkPicker
          value={studyId}
          current={null}
          onChange={setStudyId}
          testIDPrefix="compose-link"
          noneDetail="Post without a study"
        />
      ) : null}
      <FormMessage testID="compose-error" message={failure ? postErrorMessage(failure) : null} />
      <View style={[styles.actions, { gap: spacing.md }]}>
        <Button
          testID="compose-submit"
          label={editing ? 'Save changes' : parent ? 'Send reply' : NEW_POST[kind].submit}
          busy={busy}
          disabled={content !== null}
          onPress={submit}
        />
        <Button testID="compose-cancel" variant="secondary" label="Cancel" onPress={leave} />
      </View>
    </AuthScreenLayout>
  );
}

function Loading() {
  const { colors } = useTheme();
  return (
    <SafeAreaView
      testID="compose-loading"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, styles.centered, { backgroundColor: colors.background }]}
    >
      <ActivityIndicator accessibilityLabel="Loading the post" color={colors.primary} />
    </SafeAreaView>
  );
}

function Gone({ text, retry }: { text: string; retry?: () => void }) {
  const { colors, spacing, typography } = useTheme();
  const router = useRouter();
  return (
    <SafeAreaView
      testID="compose-gone"
      edges={['bottom', 'left', 'right']}
      style={[
        styles.fill,
        { backgroundColor: colors.background, padding: spacing.xl, gap: spacing.lg },
      ]}
    >
      <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
        {text}
      </Text>
      <View style={[styles.actions, { gap: spacing.md }]}>
        {retry ? <Button testID="compose-retry" label="Try again" onPress={retry} /> : null}
        <Button
          testID="compose-back"
          variant="secondary"
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/groups'))}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
  quote: { borderLeftWidth: 2 },
});
