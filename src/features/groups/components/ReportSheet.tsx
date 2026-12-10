import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';

import { View } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { ICONS, type RowIcon } from '@/components/InfoList';
import { SheetActions, SheetFrame, SheetHeader } from '@/components/Sheet';
import { GROUP_LIMITS, useReport, type ReportTarget } from '@/features/groups/api/groups';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { reportSchema, type ReportValues } from '@/features/groups/schemas';
import { reportErrorMessage } from '@/lib/errors';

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
  const report = useReport();
  const { control, handleSubmit } = useForm<ReportValues>({
    resolver: zodResolver(reportSchema),
    defaultValues: { reason: '' },
  });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/groups'));
  const what = target ? `this ${TARGETS[target]}` : 'this';

  if (report.isSuccess) {
    return (
      <SheetFrame testID="report-sent">
        <View accessibilityLiveRegion="polite">
          <SheetHeader
            icon={SENT_ICON}
            title="Report sent"
            description="Thank you. A moderator from the ministry will look at it, usually within a day."
          />
        </View>
        <SheetActions>
          <Button testID="report-done" label="Done" block onPress={close} />
        </SheetActions>
      </SheetFrame>
    );
  }

  const submit = handleSubmit(({ reason }) => {
    if (!target || !targetId) return;
    report.mutate({ targetType: target, targetId, reason: reason.trim() });
  });

  return (
    <SheetFrame testID="report-sheet">
      <SheetHeader
        icon={ICONS.report}
        tone="danger"
        title={name ? `Report ${name}` : `Report ${what}`}
        description={`Tell the moderators what’s wrong with ${what}. Whoever you report isn’t told it was you.`}
      />
      <FormTextField
        control={control}
        name="reason"
        label="What’s wrong?"
        testID="report-reason"
        hint={`Up to ${GROUP_LIMITS.reasonMax} characters.`}
        multiline
        minHeight={96}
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
      <SheetActions>
        <Button
          testID="report-submit"
          label="Send report"
          block
          busy={report.isPending}
          disabled={!target || !targetId}
          onPress={() => void submit()}
        />
        <Button testID="report-cancel" variant="secondary" label="Cancel" block onPress={close} />
      </SheetActions>
    </SheetFrame>
  );
}

const SENT_ICON = { ios: 'checkmark.circle', android: 'check_circle' } as const satisfies RowIcon;
