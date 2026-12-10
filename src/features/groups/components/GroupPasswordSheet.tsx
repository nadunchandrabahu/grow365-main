import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';
import { useConfirm } from '@/components/ConfirmDialog';
import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { ICONS } from '@/components/InfoList';
import { SheetActions, SheetFrame, SheetHeader } from '@/components/Sheet';
import { useSetGroupPassword } from '@/features/groups/api/discussion';
import { useGroup } from '@/features/groups/api/groups';
import { GROUP_PASSWORD_INPUT } from '@/features/groups/components/groupPasswordInput';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { setPasswordSchema, type SetPasswordValues } from '@/features/groups/schemas';
import { groupActionErrorMessage } from '@/lib/errors';

/**
 * Owner tools (task 4.3, R5): set, change or remove the group's password, in a native form sheet.
 * People already in the group stay either way.
 */
export function GroupPasswordSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = groupIdParam(id);
  const group = useGroup(groupId ?? '');
  const router = useRouter();
  const save = useSetGroupPassword();
  const { confirm, dialog } = useConfirm();
  const { control, handleSubmit } = useForm<SetPasswordValues>({
    resolver: zodResolver(setPasswordSchema),
    mode: 'onTouched',
    defaultValues: { password: '', confirmPassword: '' },
  });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/groups'));
  const hasPassword = group.data?.hasPassword ?? false;

  const submit = handleSubmit(({ password }) => {
    if (!groupId) return;
    save.mutate({ groupId, password }, { onSuccess: close });
  });
  const confirmRemove = () =>
    confirm({
      title: 'Remove the password?',
      message: 'Anyone will be able to join from Discover. People already in the group stay.',
      confirmLabel: 'Remove',
      destructive: true,
      icon: UNLOCK_ICON,
      onConfirm: () => groupId && save.mutate({ groupId, password: null }, { onSuccess: close }),
    });

  return (
    <SheetFrame testID="group-password-sheet">
      <SheetHeader
        icon={ICONS.lock}
        title={hasPassword ? 'Change the password' : 'Ask for a password'}
        description="New members will need it to join. People already in the group stay."
      />
      <FormTextField
        control={control}
        name="password"
        label={hasPassword ? 'New password' : 'Password'}
        testID="group-password-new"
        hint="At least 6 characters. Share it only with people you want in the group."
        {...GROUP_PASSWORD_INPUT}
        editable={!save.isPending}
      />
      <FormTextField
        control={control}
        name="confirmPassword"
        label="Type it again"
        testID="group-password-confirm"
        {...GROUP_PASSWORD_INPUT}
        editable={!save.isPending}
      />
      <FormMessage
        testID="group-password-error"
        message={save.isError ? groupActionErrorMessage(save.error) : null}
      />
      <SheetActions>
        <Button
          testID="group-password-save"
          label="Save password"
          block
          busy={save.isPending}
          disabled={groupId === null}
          onPress={() => void submit()}
        />
        <Button
          testID="group-password-cancel"
          variant="secondary"
          label="Cancel"
          block
          onPress={close}
        />
        {hasPassword ? (
          <Button
            testID="group-password-remove"
            variant="link"
            label="Remove the password"
            block
            onPress={confirmRemove}
          />
        ) : null}
      </SheetActions>
      {dialog}
    </SheetFrame>
  );
}

const UNLOCK_ICON = { ios: 'lock.open', android: 'lock_open' } as const;
