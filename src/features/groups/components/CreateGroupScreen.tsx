import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useForm, useWatch } from 'react-hook-form';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { HeroMonogram } from '@/components/BrandHero';
import { Button } from '@/components/form/Button';
import { Checkbox } from '@/components/form/Checkbox';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { GROUP_LIMITS, useCreateGroup } from '@/features/groups/api/groups';
import { GROUP_PASSWORD_INPUT } from '@/features/groups/components/groupPasswordInput';
import { initialOf } from '@/features/groups/lib/initial';
import { charCount, createGroupSchema, type CreateGroupValues } from '@/features/groups/schemas';
import { createGroupErrorMessage } from '@/lib/errors';
import { useTheme, withAlpha } from '@/theme';

/**
 * New group (task 4.2, R5): a name (3–50 characters), an optional description (up to 500) and,
 * if the person wants one, a password typed twice. Anyone can start up to 10 groups. The person
 * who starts a group owns it; the new group opens straight away.
 */
export function CreateGroupScreen() {
  const router = useRouter();
  const { colors, spacing, radii, typography } = useTheme();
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
  const name = useWatch({ control, name: 'name' });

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
      hero
      heroFooter={<NewGroupPreview name={name ?? ''} locked={usePassword} />}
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
      {/* The password option and its fields as one card, so they read as one choice. */}
      <View
        style={[
          styles.card,
          {
            gap: spacing.lg,
            padding: spacing.lg,
            borderRadius: radii.lg,
            // The page colour with an edge, so the fields (surface-filled) stand out inside it.
            backgroundColor: colors.background,
            borderColor: colors.border,
          },
        ]}
      >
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
              {...GROUP_PASSWORD_INPUT}
              returnKeyType="next"
              editable={!create.isPending}
            />
            <FormTextField
              control={control}
              name="confirmPassword"
              label="Confirm group password"
              testID="create-group-confirm"
              {...GROUP_PASSWORD_INPUT}
              returnKeyType="done"
              onSubmitEditing={() => void submit()}
              editable={!create.isPending}
            />
          </Animated.View>
        ) : null}
      </View>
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

/**
 * How the group will look as people find it, on the hero: its letter, its name as it's typed and
 * whether it asks for a password. Decorative; the fields below say the same to screen readers.
 */
function NewGroupPreview({ name, locked }: { name: string; locked: boolean }) {
  const { colors, spacing, radii, typography } = useTheme();
  const trimmed = name.trim();
  return (
    <View
      testID="create-group-preview"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.preview,
        {
          gap: spacing.md,
          padding: spacing.md,
          borderRadius: radii.lg,
          backgroundColor: withAlpha(colors.onScrim, 0.1),
          borderColor: withAlpha(colors.onScrim, 0.22),
        },
      ]}
    >
      <HeroMonogram letter={trimmed === '' ? 'G' : initialOf(trimmed)} size={40} />
      <View style={styles.previewText}>
        <Text
          numberOfLines={1}
          style={[
            typography.heading,
            { color: trimmed === '' ? withAlpha(colors.onScrim, 0.6) : colors.onScrim },
          ]}
        >
          {trimmed === '' ? 'Your group’s name' : trimmed}
        </Text>
        <Text style={[typography.caption, { color: withAlpha(colors.onScrim, 0.8) }]}>
          {locked ? 'Asks for a password to join' : 'Open to everyone'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  previewText: { flex: 1 },
});
