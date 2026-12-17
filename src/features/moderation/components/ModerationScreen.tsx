import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState, type ReactNode } from 'react';

import { Icon } from '@/components/Icon';
import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { TextField } from '@/components/form/TextField';
import { useGroup } from '@/features/groups/api/groups';
import { GroupThumb } from '@/features/groups/components/GroupPicture';
import {
  openReportsLabel,
  useIsModerator,
  useOpenReports,
  useResolveReport,
  type OpenReport,
  type ResolveAction,
} from '@/features/moderation/api/moderation';
import { deviceTimeZone, now, postTimeLabel } from '@/lib/dates';
import { isOfflineError, moderationErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

const KIND_LABEL: Record<OpenReport['kind'], string> = {
  post: 'Post',
  user: 'Person',
  group: 'Group',
};

/** The message to the people who reported it: at most this long (the server's limit). */
export const NOTE_MAX = 500;

/**
 * Reasons a moderator can start from when keeping something up (6.1ab). Tapping one fills the box;
 * it can still be edited. Written for the person who reported it to read.
 */
export const QUICK_REASONS = [
  'It doesn’t break the community guidelines.',
  'It’s a difference of opinion, not abuse.',
  'There isn’t enough here to act on.',
  'It’s already been dealt with.',
] as const;

const LAYOUT = LinearTransition.duration(200).reduceMotion(ReduceMotion.System);
const APPEAR = FadeIn.duration(180).reduceMotion(ReduceMotion.System);

/**
 * The moderation queue (task 4.4, R6; 6.1ab): one card per reported thing, oldest first, with
 * what was reported (the post's words with its author and group, or the person's or group's name),
 * how many people reported it and every reason. Each decision opens a short panel in the card with
 * a message for the people who reported it: required to keep something up (with quick reasons to
 * start from), optional otherwise. One decision settles every report about the thing, and each
 * reporter sees it in Profile → Your reports. Only moderators reach this screen; the server
 * refuses anyone else.
 */
export function ModerationScreen() {
  const { colors, spacing, typography } = useTheme();
  const moderator = useIsModerator();
  const reports = useOpenReports(moderator.data === true);
  const [refreshing, setRefreshing] = useState(false);

  const frame = (child: ReactNode) => (
    <SafeAreaView
      testID="moderation-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      {child}
    </SafeAreaView>
  );

  if (moderator.data === false) {
    return frame(
      <View style={{ padding: spacing.xl }}>
        <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
          Only moderators can see reports.
        </Text>
      </View>,
    );
  }
  if (!reports.data) {
    const error = moderator.error ?? reports.error;
    const failed = moderator.isError || reports.isError;
    return frame(
      <View style={[styles.centered, { padding: spacing.xl, gap: spacing.lg }]}>
        {failed ? (
          <>
            <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
              {isOfflineError(error)
                ? 'You’re offline. Connect to the internet to see reports.'
                : 'We couldn’t load the reports.'}
            </Text>
            <Button
              testID="moderation-retry"
              variant="secondary"
              label="Try again"
              onPress={() => {
                void moderator.refetch();
                void reports.refetch();
              }}
            />
          </>
        ) : (
          <ActivityIndicator accessibilityLabel="Loading reports" color={colors.primary} />
        )}
      </View>,
    );
  }

  const onRefresh = async () => {
    setRefreshing(true);
    await reports.refetch();
    setRefreshing(false);
  };

  return frame(
    <Animated.FlatList
      testID="moderation-list"
      data={reports.data}
      keyExtractor={(report: OpenReport) => report.id}
      itemLayoutAnimation={LAYOUT}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg, flexGrow: 1 }}
      ListHeaderComponent={
        <View style={{ gap: spacing.xs }}>
          <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
            Moderation
          </Text>
          <Text testID="moderation-count" style={[typography.body, { color: colors.textMuted }]}>
            {reports.data.length === 0
              ? 'No open reports.'
              : `${openReportsLabel(reports.data.length)}, oldest first. Aim to answer each within 24 hours.`}
          </Text>
        </View>
      }
      ListEmptyComponent={
        <Text testID="moderation-empty" style={[typography.body, { color: colors.text }]}>
          You’re all caught up. New reports are emailed to you.
        </Text>
      }
      renderItem={({ item, index }: { item: OpenReport; index: number }) => (
        <ReportCard report={item} testID={`moderation-report-${index}`} />
      )}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.surface}
        />
      }
    />,
  );
}

/** What each decision says in its panel, for this kind of report. */
function decisionCopy(
  action: ResolveAction,
  report: OpenReport,
): { title: string; detail: string; confirm: string; destructive: boolean } {
  const people = report.reportCount === 1 ? 'The person' : `The ${report.reportCount} people`;
  switch (action) {
    case 'hide_post':
      return {
        title: 'Remove this post',
        detail: `It disappears for everyone in the group, with its replies. Its author sees it was removed by a moderator, never who reported it. ${people} who reported it will see it was removed.`,
        confirm: 'Remove post',
        destructive: true,
      };
    case 'remove_group_image':
      return {
        title: 'Remove the group’s picture',
        detail: `Everyone sees the group’s first letter instead; its owner can add a new one. ${people} who reported it will see the picture was removed.`,
        confirm: 'Remove picture',
        destructive: true,
      };
    case 'actioned':
      return {
        title: 'Mark as dealt with',
        detail: `For when you handled it another way, such as talking to them. ${people} who reported it will see action was taken.`,
        confirm: 'Mark dealt with',
        destructive: false,
      };
    case 'dismiss':
      return {
        title: report.kind === 'post' ? 'Keep this post' : 'Take no action',
        detail: `Nothing changes. ${people} who reported it will see your reason.`,
        confirm: report.kind === 'post' ? 'Keep post' : 'Take no action',
        destructive: false,
      };
  }
}

function ReportCard({ report, testID }: { report: OpenReport; testID: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  const resolve = useResolveReport();
  const [deciding, setDeciding] = useState<ResolveAction | null>(null);
  const label = postTimeLabel(new Date(report.createdAt), now(), deviceTimeZone());
  // Mid-sentence: "Reported just now", "Reported today, 9:00 am" (weekday labels stay as they are).
  const when = /^(Just|Today|Yesterday)\b/.test(label)
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;
  // A group report shows the group's picture, which a moderator can remove (6.1c).
  const group = useGroup(report.targetId, report.kind === 'group');
  const picture = report.kind === 'group' ? (group.data ?? null) : null;
  const context =
    report.kind === 'post'
      ? [
          report.authorName ? `By ${report.authorName}` : null,
          report.groupName ? `in ${report.groupName}` : null,
        ]
          .filter(Boolean)
          .join(' ')
      : null;
  const reporters =
    report.reportCount === 1 ? 'Reported by 1 person' : `Reported by ${report.reportCount} people`;

  const choose = (action: ResolveAction) => {
    resolve.reset();
    setDeciding(action);
  };

  return (
    <Animated.View
      testID={testID}
      layout={LAYOUT}
      style={[
        styles.card,
        {
          padding: spacing.lg,
          gap: spacing.md,
          borderRadius: radii.lg,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <View style={[styles.line, { gap: spacing.sm }]}>
        <Text style={[typography.label, { color: colors.heading }]}>{KIND_LABEL[report.kind]}</Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>Reported {when}</Text>
      </View>
      <View
        style={[
          styles.quote,
          styles.line,
          { paddingLeft: spacing.md, gap: spacing.md, borderLeftColor: colors.accent },
        ]}
      >
        {picture?.imageUrl ? (
          <GroupThumb
            name={picture.name}
            url={picture.imageUrl}
            size={64}
            testID={`${testID}-picture`}
          />
        ) : null}
        <View style={[styles.shrink, { gap: spacing.xxs }]}>
          <Text testID={`${testID}-target`} style={[typography.body, { color: colors.text }]}>
            {report.targetText ?? 'This has already been removed.'}
          </Text>
          {context ? (
            <Text
              testID={`${testID}-context`}
              style={[typography.caption, { color: colors.textMuted }]}
            >
              {context}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={{ gap: spacing.xs }}>
        <Text testID={`${testID}-count`} style={[typography.caption, { color: colors.textMuted }]}>
          {report.reportCount === 1 ? 'Reason' : `${reporters}. Their reasons:`}
        </Text>
        {report.reasons.map((reason, i) => (
          <Text
            key={`${i}-${reason}`}
            testID={i === 0 ? `${testID}-reason` : `${testID}-reason-${i}`}
            style={[typography.body, { color: colors.text }]}
          >
            {report.reasons.length > 1 ? `“${reason}”` : reason}
          </Text>
        ))}
      </View>

      {deciding === null ? (
        <View style={[styles.line, { gap: spacing.sm }]}>
          {report.kind === 'post' ? (
            <Button
              testID={`${testID}-hide`}
              variant="danger"
              label="Remove post"
              onPress={() => choose('hide_post')}
            />
          ) : null}
          {picture?.imagePath ? (
            <Button
              testID={`${testID}-remove-picture`}
              variant="danger"
              label="Remove picture"
              accessibilityLabel={`Remove the picture of ${picture.name}`}
              onPress={() => choose('remove_group_image')}
            />
          ) : null}
          <Button
            testID={`${testID}-dismiss`}
            variant="secondary"
            label={report.kind === 'post' ? 'Keep post' : 'No action'}
            accessibilityLabel={
              report.kind === 'post'
                ? 'Keep post: it stays up, and you give a reason'
                : 'No action: nothing changes, and you give a reason'
            }
            onPress={() => choose('dismiss')}
          />
          <Button
            testID={`${testID}-handled`}
            variant="secondary"
            label="Dealt with"
            accessibilityLabel="Dealt with: you handled it another way"
            onPress={() => choose('actioned')}
          />
        </View>
      ) : (
        <DecisionPanel
          key={deciding}
          action={deciding}
          report={report}
          testID={`${testID}-decision`}
          busy={resolve.isPending}
          error={resolve.isError ? moderationErrorMessage(resolve.error) : null}
          onCancel={() => setDeciding(null)}
          onConfirm={(note) =>
            resolve.mutate({
              reportId: report.id,
              action: deciding,
              note,
              imagePath: deciding === 'remove_group_image' ? (picture?.imagePath ?? null) : null,
            })
          }
        />
      )}
    </Animated.View>
  );
}

/**
 * The decision, in the card (6.1ab): what will happen, the message to the people who reported it
 * (a reason is required to keep something up, with quick reasons to start from), and Confirm or
 * Cancel. The reported words stay in view above it.
 */
function DecisionPanel({
  action,
  report,
  testID,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  action: ResolveAction;
  report: OpenReport;
  testID: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (note: string | null) => void;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  const copy = decisionCopy(action, report);
  const required = action === 'dismiss';
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const trimmed = note.trim();
  const missing = required && trimmed === '';

  const confirm = () => {
    setTried(true);
    if (missing) return;
    onConfirm(trimmed === '' ? null : trimmed);
  };

  return (
    <Animated.View
      testID={testID}
      entering={APPEAR}
      style={[
        styles.panel,
        {
          gap: spacing.md,
          padding: spacing.md,
          borderRadius: radii.md,
          borderColor: copy.destructive ? colors.textDanger : colors.outline,
          backgroundColor: colors.background,
        },
      ]}
    >
      <View style={{ gap: spacing.xxs }}>
        <Text accessibilityRole="header" style={[typography.label, { color: colors.heading }]}>
          {copy.title}
        </Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>{copy.detail}</Text>
      </View>
      {required ? (
        <View style={[styles.line, { gap: spacing.xs }]}>
          {QUICK_REASONS.map((reason, i) => (
            <QuickReason
              key={reason}
              testID={`${testID}-quick-${i}`}
              label={reason}
              chosen={trimmed === reason}
              onPress={() => setNote(reason)}
            />
          ))}
        </View>
      ) : null}
      <TextField
        testID={`${testID}-note`}
        label={
          required
            ? 'Reason for the people who reported it'
            : 'Message for the people who reported it'
        }
        optional={!required}
        hint={`They see this, never your name. Up to ${NOTE_MAX} characters.`}
        error={tried && missing ? 'Write a reason, or tap one above.' : undefined}
        value={note}
        onChangeText={setNote}
        multiline
        minHeight={72}
        maxLength={NOTE_MAX}
        editable={!busy}
      />
      <FormMessage testID={`${testID}-error`} message={error} />
      <View style={[styles.line, { gap: spacing.sm }]}>
        <Button
          testID={`${testID}-confirm`}
          variant={copy.destructive ? 'danger' : 'primary'}
          label={copy.confirm}
          busy={busy}
          onPress={confirm}
        />
        <Button
          testID={`${testID}-cancel`}
          variant="secondary"
          label="Cancel"
          disabled={busy}
          onPress={onCancel}
        />
      </View>
    </Animated.View>
  );
}

/** A quick reason: tapping it fills the reason box (it can still be edited). */
function QuickReason({
  testID,
  label,
  chosen,
  onPress,
}: {
  testID: string;
  label: string;
  chosen: boolean;
  onPress: () => void;
}) {
  const { colors, radii, spacing, typography, minTouchTarget } = useTheme();
  const ink = chosen ? colors.onPrimary : colors.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`Use the reason: ${label}`}
      accessibilityState={{ selected: chosen }}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        {
          minHeight: minTouchTarget - spacing.sm,
          gap: spacing.xs,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.xs,
          borderRadius: radii.lg,
          borderColor: chosen ? colors.primary : colors.outline,
          backgroundColor: chosen ? colors.primary : colors.surface,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      {chosen ? (
        <Icon
          name={{ ios: 'checkmark', android: 'check' }}
          size={14}
          weight="bold"
          tintColor={ink}
          fallback={null}
        />
      ) : null}
      <Text style={[typography.caption, styles.shrink, { color: ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: StyleSheet.hairlineWidth },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  quote: { borderLeftWidth: 3 },
  shrink: { flexShrink: 1 },
  panel: { borderWidth: 1 },
  chip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, maxWidth: '100%' },
});
