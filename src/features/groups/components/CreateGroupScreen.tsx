import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useForm, useWatch } from 'react-hook-form';
import { Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { Button } from '@/components/form/Button';
import { Checkbox } from '@/components/form/Checkbox';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { GROUP_LIMITS, useCreateGroup } from '@/features/groups/api/groups';
import { charCount, createGroupSchema, type CreateGroupValues } from '@/features/groups/schemas';
import { createGroupErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * New group (task 4.2, R5): a name (3–50 characters), an optional description (up to 500) and,
 * if the person wants one, a password typed twice. Anyone can start up to 10 groups. The person
 * who starts a group owns it; the new group opens straight away.
 */
export function CreateGroupScreen() {
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  const create = useCreateGroup();
  const { control, handleSubmit, setValue } = useForm<CreateGroupValues>({
    resolver: zodResolver(createGroupSchema),
    mode: 'onTouched',
    defaultValues: {
      name: '',
      description: '',
      usePassword: false,
      password: '',
      confirmPassword: '',
    },
  });
  const usePassword = useWatch({ control, name: 'usePassword' });
  const description = useWatch({ control, name: 'description' });

  const submit = handleSubmit((values) => {
    const parsed = createGroupSchema.parse(values);
    create.mutate(
      {
        name: parsed.name,
        description: parsed.description,
        password: parsed.usePassword ? parsed.password : null,
      },
      {
        // Replace the form, so Back from the new group goes to the Groups tab.
        onSuccess: (id) => router.replace({ pathname: '/groups/[id]', params: { id } }),
      },
    );
  });

  return (
    <AuthScreenLayout
      testID="create-group-screen"
      title="New group"
      subtitle={`People can find it in Discover. You can start up to ${GROUP_LIMITS.ownedMax} groups.`}
    >
      <FormTextField
        control={control}
        name="name"
        label="Group name"
        testID="create-group-name"
        hint={`${GROUP_LIMITS.nameMin} to ${GROUP_LIMITS.nameMax} characters.`}
        autoCapitalize="words"
        returnKeyType="next"
        editable={!create.isPending}
      />
      <View style={{ gap: spacing.xs }}>
        <FormTextField
          control={control}
          name="description"
          label="Description (optional)"
          testID="create-group-description"
          hint="Who it’s for, and how you’ll read together."
          multiline
          editable={!create.isPending}
        />
        <Text
          testID="create-group-description-count"
          accessibilityLabel={`${charCount(description ?? '')} of ${GROUP_LIMITS.descriptionMax} characters`}
          style={[
            typography.caption,
            {
              color:
                charCount(description ?? '') > GROUP_LIMITS.descriptionMax
                  ? colors.textDanger
                  : colors.textMuted,
              alignSelf: 'flex-end',
            },
          ]}
        >
          {charCount(description ?? '')} / {GROUP_LIMITS.descriptionMax}
        </Text>
      </View>
      <Checkbox
        testID="create-group-use-password"
        label="Ask for a password to join"
        checked={usePassword}
        onChange={(checked) => {
          setValue('usePassword', checked);
          if (!checked) {
            setValue('password', '');
            setValue('confirmPassword', '');
          }
        }}
      />
      {usePassword ? (
        // Opens below the checkbox the person just ticked; a short fade (none with Reduce Motion).
        <Animated.View
          entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(120).reduceMotion(ReduceMotion.System)}
          style={{ gap: spacing.lg }}
        >
          <FormTextField
            control={control}
            name="password"
            label="Group password"
            testID="create-group-password"
            hint={`At least ${GROUP_LIMITS.passwordMin} characters. Share it only with people you invite.`}
            password
            autoComplete="off"
            textContentType="newPassword"
            returnKeyType="next"
            editable={!create.isPending}
          />
          <FormTextField
            control={control}
            name="confirmPassword"
            label="Confirm group password"
            testID="create-group-confirm"
            password
            autoComplete="off"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
            editable={!create.isPending}
          />
        </Animated.View>
      ) : null}
      <FormMessage
        testID="create-group-error"
        message={create.isError ? createGroupErrorMessage(create.error) : null}
      />
      <Button
        testID="create-group-submit"
        label="Create group"
        busy={create.isPending}
        onPress={() => void submit()}
      />
    </AuthScreenLayout>
  );
}
