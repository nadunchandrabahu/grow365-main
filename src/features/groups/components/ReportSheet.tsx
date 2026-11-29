import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { GROUP_LIMITS, useReport, type ReportTarget } from '@/features/groups/api/groups';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { reportSchema, type ReportValues } from '@/features/groups/schemas';
import { reportErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

const TARGETS: Record<ReportTarget, string> = {
  group: 'group',
  post: 'post',
  user: 'person',
};

function targetParam(type: unknown): ReportTarget | null {
  return type === 'group' || type === 'post' || type === 'user' ? type : null;
}

/**
 * Report (R6, task 4.2 for groups; posts and people use it from 4.3): a native form sheet asking
 * what's wrong, sent to the moderators with `report_content`. Reporting the same thing twice
 * while it's open is fine; the server keeps one report.
 */
export function ReportSheet() {
  const params = useLocalSearchParams<{ type: string; id: string; name?: string }>();
  const target = targetParam(params.type);
  const targetId = groupIdParam(params.id);
  const name = typeof params.name === 'string' && params.name !== '' ? params.name : null;
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  const report = useReport();
  const { control, handleSubmit } = useForm<ReportValues>({
    resolver: zodResolver(reportSchema),
    defaultValues: { reason: '' },
  });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/groups'));
  const what = target ? `this ${TARGETS[target]}` : 'this';

  if (report.isSuccess) {
    return (
      <View
        testID="report-sent"
        style={{ backgroundColor: colors.background, padding: spacing.xl, gap: spacing.lg }}
      >
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={[typography.heading, { color: colors.heading }]}
        >
          Report sent
        </Text>
        <Text style={[typography.body, { color: colors.text }]}>
          Thank you. A moderator from the ministry will look at it, usually within a day.
        </Text>
        <View style={styles.start}>
          <Button testID="report-done" label="Done" onPress={close} />
        </View>
      </View>
    );
  }

  const submit = handleSubmit(({ reason }) => {
    if (!target || !targetId) return;
    report.mutate({ targetType: target, targetId, reason: reason.trim() });
  });

  return (
    <View
      testID="report-sheet"
      style={{ backgroundColor: colors.background, padding: spacing.xl, gap: spacing.lg }}
    >
      <View style={{ gap: spacing.xs }}>
        <Text accessibilityRole="header" style={[typography.heading, { color: colors.heading }]}>
          {name ? `Report ${name}` : `Report ${what}`}
        </Text>
        <Text style={[typography.body, { color: colors.textMuted }]}>
          Tell the moderators what’s wrong with {what}. Whoever you report isn’t told it was you.
        </Text>
      </View>
      <FormTextField
        control={control}
        name="reason"
        label="What’s wrong?"
        testID="report-reason"
        hint={`Up to ${GROUP_LIMITS.reasonMax} characters.`}
        multiline
        maxLength={GROUP_LIMITS.reasonMax}
        editable={!report.isPending}
      />
      <FormMessage
        testID="report-error"
        message={
          !target || !targetId
            ? 'This can’t be reported from here.'
            : report.isError
              ? reportErrorMessage(report.error)
              : null
        }
      />
      <View style={[styles.actions, { gap: spacing.md }]}>
        <Button
          testID="report-submit"
          label="Send report"
          busy={report.isPending}
          disabled={!target || !targetId}
          onPress={() => void submit()}
        />
        <Button testID="report-cancel" variant="secondary" label="Cancel" onPress={close} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
});
