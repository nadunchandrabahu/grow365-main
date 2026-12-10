import { ActivityIndicator, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState, type ReactNode } from 'react';

import { useConfirm } from '@/components/ConfirmDialog';
import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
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

/**
 * The moderation queue (task 4.4, R6): open reports, oldest first, each with what was reported
 * (the post's words, or the person's or group's name), the reporter's reason and when. A post
 * report can hide the post (it leaves every feed); a group report on a group with a picture shows
 * the picture and can remove it (6.1c); any report can be dismissed or marked handled
 * (dealt with another way, for example in the dashboard). Moderators are emailed about each new
 * report; the target is to answer within 24 hours. Only moderators reach this screen, and the
 * server refuses anyone else.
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
      itemLayoutAnimation={LinearTransition.duration(200).reduceMotion(ReduceMotion.System)}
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

function ReportCard({ report, testID }: { report: OpenReport; testID: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  const resolve = useResolveReport();
  const { confirm, dialog } = useConfirm();
  const label = postTimeLabel(new Date(report.createdAt), now(), deviceTimeZone());
  // Mid-sentence: "Reported just now", "Reported today, 9:00 am" (weekday labels stay as they are).
  const when = /^(Just|Today|Yesterday)\b/.test(label)
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;
  // A group report shows the group's picture, which a moderator can remove (6.1c).
  const group = useGroup(report.targetId, report.kind === 'group');
  const picture = report.kind === 'group' ? (group.data ?? null) : null;
  const act = (action: ResolveAction) => resolve.mutate({ reportId: report.id, action });
  const confirmRemovePicture = () =>
    confirm({
      title: 'Remove this group’s picture?',
      message:
        'Everyone will see the group’s first letter instead. The group and its owner can add a new one.',
      confirmLabel: 'Remove',
      destructive: true,
      icon: { ios: 'photo', android: 'hide_image' },
      onConfirm: () =>
        resolve.mutate({
          reportId: report.id,
          action: 'remove_group_image',
          imagePath: picture?.imagePath ?? null,
        }),
    });
  const confirmHide = () =>
    confirm({
      title: 'Hide this post?',
      message: 'It will disappear for everyone in the group, and other reports about it close too.',
      confirmLabel: 'Hide',
      destructive: true,
      icon: { ios: 'eye.slash', android: 'visibility_off' },
      onConfirm: () => act('hide_post'),
    });

  return (
    <View
      testID={testID}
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
      {dialog}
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
        <Text
          testID={`${testID}-target`}
          style={[typography.body, styles.shrink, { color: colors.text }]}
        >
          {report.targetText ?? 'This has already been removed.'}
        </Text>
      </View>
      <View style={{ gap: spacing.xxs }}>
        <Text style={[typography.caption, { color: colors.textMuted }]}>Reason</Text>
        <Text testID={`${testID}-reason`} style={[typography.body, { color: colors.text }]}>
          {report.reason}
        </Text>
      </View>
      <View style={[styles.line, { gap: spacing.sm }]}>
        {report.kind === 'post' ? (
          <Button
            testID={`${testID}-hide`}
            variant="danger"
            label="Hide post"
            busy={resolve.isPending && resolve.variables?.action === 'hide_post'}
            onPress={confirmHide}
          />
        ) : null}
        {picture?.imagePath ? (
          <Button
            testID={`${testID}-remove-picture`}
            variant="danger"
            label="Remove picture"
            accessibilityLabel={`Remove the picture of ${picture.name}`}
            busy={resolve.isPending && resolve.variables?.action === 'remove_group_image'}
            onPress={confirmRemovePicture}
          />
        ) : null}
        <Button
          testID={`${testID}-handled`}
          variant="secondary"
          label="Mark handled"
          accessibilityLabel="Mark handled: you dealt with it another way"
          busy={resolve.isPending && resolve.variables?.action === 'actioned'}
          onPress={() => act('actioned')}
        />
        <Button
          testID={`${testID}-dismiss`}
          variant="secondary"
          label="Dismiss"
          accessibilityLabel="Dismiss: nothing needs doing"
          busy={resolve.isPending && resolve.variables?.action === 'dismiss'}
          onPress={() => act('dismiss')}
        />
      </View>
      <FormMessage
        testID={`${testID}-error`}
        message={resolve.isError ? moderationErrorMessage(resolve.error) : null}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: StyleSheet.hairlineWidth },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  quote: { borderLeftWidth: 3 },
  shrink: { flexShrink: 1 },
});
