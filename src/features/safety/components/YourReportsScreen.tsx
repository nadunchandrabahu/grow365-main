import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyMark } from '@/components/EmptyMark';
import { Icon } from '@/components/Icon';
import { SectionHeading, type RowIcon } from '@/components/InfoList';
import { Button } from '@/components/form/Button';
import {
  useMarkReportsSeen,
  useMyReports,
  type MyReport,
  type ReportOutcome,
} from '@/features/safety/api/safety';
import { deviceTimeZone, formatLongDate } from '@/lib/dates';
import { safetyErrorMessage } from '@/lib/errors';
import { useTheme, withAlpha } from '@/theme';

const APPEAR = FadeIn.duration(180).reduceMotion(ReduceMotion.System);

const ICONS = {
  flag: { ios: 'flag', android: 'flag' },
  review: { ios: 'clock', android: 'schedule' },
  done: { ios: 'checkmark.shield', android: 'verified_user' },
  kept: { ios: 'checkmark.circle', android: 'check_circle' },
} as const satisfies Record<string, RowIcon>;

/** What the status pill says. */
export function outcomeLabel(report: Pick<MyReport, 'kind' | 'outcome'>): string {
  switch (report.outcome) {
    case null:
      return 'Under review';
    case 'removed':
      return 'Removed';
    case 'picture_removed':
      return 'Picture removed';
    case 'action_taken':
      return 'Action taken';
    case 'kept':
      return report.kind === 'post' ? 'Kept up' : 'No action';
  }
}

/** The sentence under a decided report (never who decided). */
export function outcomeSentence(report: Pick<MyReport, 'kind' | 'outcome'>): string {
  const thing =
    report.kind === 'post' ? 'this post' : report.kind === 'user' ? 'this' : 'this group';
  switch (report.outcome) {
    case null:
      return 'A moderator will look at it, usually within a day.';
    case 'removed':
      return 'A moderator removed this post. Thank you for reporting it.';
    case 'picture_removed':
      return 'A moderator removed the group’s picture. Thank you for reporting it.';
    case 'action_taken':
      return 'A moderator dealt with this. Thank you for reporting it.';
    case 'kept':
      return report.kind === 'post'
        ? 'A moderator reviewed this post and kept it up.'
        : `A moderator reviewed ${thing} and took no action.`;
  }
}

/** What was reported, in a few words: "Post in Psalms Group", "Person", "Group". */
export function reportHeading(report: Pick<MyReport, 'kind' | 'groupName'>): string {
  if (report.kind === 'post') return report.groupName ? `Post in ${report.groupName}` : 'Post';
  return report.kind === 'user' ? 'Person' : 'Group';
}

/** The words shown for the reported thing, or why there are none. */
export function targetLine(report: Pick<MyReport, 'kind' | 'targetState' | 'targetText'>): {
  text: string;
  placeholder: boolean;
} {
  if (report.targetText !== null && report.targetState !== 'gone') {
    return { text: report.targetText, placeholder: false };
  }
  const text =
    report.targetState === 'deleted'
      ? 'Its author deleted this post.'
      : report.targetState === 'removed'
        ? 'A group admin deleted this post.'
        : report.kind === 'user'
          ? 'This account no longer exists.'
          : report.kind === 'group'
            ? 'This group no longer exists.'
            : 'This post no longer exists.';
  return { text, placeholder: true };
}

const DECIDED: ReadonlySet<ReportOutcome> = new Set(['removed', 'picture_removed', 'action_taken']);

/**
 * Profile → Your reports (6.1ab, SPEC R6): everything the person reported, Under review first,
 * then Decided, each with what was reported, their reason, when, and the outcome, with the
 * moderator's message (a reason whenever something was kept up). Opening it marks the decisions
 * seen (Profile's count and the tab badge go), while the ones that were new keep a "New" tag here
 * until the screen closes. Moderators are never named, and nobody reported is told who reported
 * them.
 */
export function YourReportsScreen() {
  const { colors, spacing, typography } = useTheme();
  const reports = useMyReports();
  const markSeen = useMarkReportsSeen();
  const [refreshing, setRefreshing] = useState(false);
  // Which decisions were new when the screen opened (or refreshed), kept while it's open.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const marking = useRef(false);
  const mark = markSeen.mutate;

  const newIds = reports.data?.filter((report) => report.isNew).map((report) => report.id) ?? [];
  const newKey = newIds.join(',');
  useEffect(() => {
    if (newKey === '' || marking.current) return;
    marking.current = true;
    setFresh((before) => new Set([...before, ...newKey.split(',')]));
    mark(undefined, {
      onSettled: () => {
        marking.current = false;
      },
    });
  }, [newKey, mark]);

  const frame = (child: ReactNode) => (
    <SafeAreaView
      testID="your-reports-screen"
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      {child}
    </SafeAreaView>
  );

  if (!reports.data) {
    return frame(
      <View style={[styles.centered, { padding: spacing.xl, gap: spacing.lg }]}>
        {reports.isError ? (
          <>
            <Text
              testID="your-reports-error"
              accessibilityRole="alert"
              style={[typography.body, styles.center, { color: colors.text }]}
            >
              {safetyErrorMessage(reports.error, 'reports')}
            </Text>
            <Button
              testID="your-reports-retry"
              variant="secondary"
              label="Try again"
              onPress={() => void reports.refetch()}
            />
          </>
        ) : (
          <ActivityIndicator accessibilityLabel="Loading your reports" color={colors.primary} />
        )}
      </View>,
    );
  }

  const open = reports.data.filter((report) => report.outcome === null);
  const decided = reports.data.filter((report) => report.outcome !== null);
  const sections = [
    ...(open.length > 0 ? [{ title: 'Under review', data: open }] : []),
    ...(decided.length > 0 ? [{ title: 'Decided', data: decided }] : []),
  ];

  const onRefresh = async () => {
    setRefreshing(true);
    await reports.refetch();
    setRefreshing(false);
  };

  return frame(
    <SectionList
      testID="your-reports-list"
      sections={sections}
      keyExtractor={(report) => report.id}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ padding: spacing.xl, paddingTop: spacing.md, flexGrow: 1 }}
      ListHeaderComponent={
        <View style={{ gap: spacing.xs, marginBottom: spacing.lg }}>
          <Text accessibilityRole="header" style={[typography.title, { color: colors.heading }]}>
            Your reports
          </Text>
          <Text style={[typography.body, { color: colors.textMuted }]}>
            What you’ve reported and what the moderators decided. Nobody you report is told it was
            you.
          </Text>
        </View>
      }
      ListEmptyComponent={
        <View testID="your-reports-empty" style={[styles.empty, { gap: spacing.md }]}>
          <EmptyMark icon={ICONS.flag} />
          <Text style={[typography.heading, styles.center, { color: colors.heading }]}>
            Nothing reported
          </Text>
          <Text style={[typography.body, styles.center, { color: colors.textMuted }]}>
            If a post, a person or a group doesn’t belong in Grow365, open its menu and choose
            Report. What the moderators decide shows here.
          </Text>
        </View>
      }
      renderSectionHeader={({ section }) => (
        <View style={{ marginBottom: spacing.sm }}>
          <SectionHeading title={section.title} count={section.data.length} />
        </View>
      )}
      SectionSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
      ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
      renderItem={({ item }) => (
        <ReportCard report={item} isNew={fresh.has(item.id)} testID={`your-report-${item.id}`} />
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

function ReportCard({
  report,
  isNew,
  testID,
}: {
  report: MyReport;
  isNew: boolean;
  testID: string;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  const target = targetLine(report);
  const status = outcomeLabel(report);
  const reported = formatLongDate(report.createdAt, undefined, deviceTimeZone());
  const acted = report.outcome !== null && DECIDED.has(report.outcome);
  const note = report.outcomeNote;
  const summary = [reportHeading(report), status, isNew ? 'New' : null, `Reported ${reported}`]
    .filter(Boolean)
    .join(', ');

  return (
    <Animated.View
      testID={testID}
      entering={APPEAR}
      style={[
        styles.card,
        {
          padding: spacing.lg,
          gap: spacing.md,
          borderRadius: radii.lg,
          borderColor: isNew ? colors.primary : colors.border,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <View accessible accessibilityLabel={summary} style={[styles.line, { gap: spacing.sm }]}>
        <View style={[styles.grow, { gap: spacing.xxs }]}>
          <Text style={[typography.label, { color: colors.heading }]}>{reportHeading(report)}</Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>Reported {reported}</Text>
        </View>
        {isNew ? (
          <View
            testID={`${testID}-new`}
            style={[
              styles.pill,
              {
                borderRadius: radii.pill,
                paddingHorizontal: spacing.sm,
                backgroundColor: colors.badge,
              },
            ]}
          >
            <Text style={[typography.caption, styles.pillText, { color: colors.onBadge }]}>
              New
            </Text>
          </View>
        ) : null}
        <View
          testID={`${testID}-status`}
          style={[
            styles.pill,
            {
              gap: spacing.xxs,
              borderRadius: radii.pill,
              paddingHorizontal: spacing.sm,
              borderColor: acted ? withAlpha(colors.primary, 0.3) : colors.outline,
              backgroundColor: acted ? withAlpha(colors.primary, 0.1) : 'transparent',
            },
          ]}
        >
          <Icon
            name={report.outcome === null ? ICONS.review : acted ? ICONS.done : ICONS.kept}
            size={13}
            tintColor={acted ? colors.link : colors.textMuted}
            fallback={null}
          />
          <Text
            style={[
              typography.caption,
              styles.pillText,
              { color: acted ? colors.link : colors.textMuted },
            ]}
          >
            {status}
          </Text>
        </View>
      </View>

      <View style={[styles.quote, { paddingLeft: spacing.md, borderLeftColor: colors.border }]}>
        <Text
          testID={`${testID}-target`}
          numberOfLines={4}
          style={[
            typography.body,
            {
              color:
                target.placeholder || report.targetState === 'hidden'
                  ? colors.textMuted
                  : colors.text,
            },
          ]}
        >
          {target.text}
        </Text>
      </View>

      <Text style={[typography.caption, { color: colors.textMuted }]}>
        Your reason:{' '}
        <Text testID={`${testID}-reason`} style={{ color: colors.text }}>
          {report.reason}
        </Text>
      </Text>

      <View
        testID={`${testID}-outcome`}
        style={[
          styles.outcome,
          {
            gap: spacing.xs,
            padding: spacing.md,
            borderRadius: radii.md,
            backgroundColor: colors.background,
          },
        ]}
      >
        <Text style={[typography.body, { color: colors.text }]}>{outcomeSentence(report)}</Text>
        {note ? (
          <View style={{ gap: spacing.xxs }}>
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {report.outcome === 'kept' ? 'Why' : 'Message from the moderator'}
            </Text>
            <Text testID={`${testID}-note`} style={[typography.body, { color: colors.text }]}>
              {note}
            </Text>
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  card: { borderWidth: StyleSheet.hairlineWidth },
  line: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 24,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillText: { includeFontPadding: false },
  quote: { borderLeftWidth: 3 },
  outcome: {},
});
