import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useForm, useWatch } from 'react-hook-form';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { HeroMonogram } from '@/components/BrandHero';
import { Button } from '@/components/form/Button';
import { Checkbox } from '@/components/form/Checkbox';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { Icon } from '@/components/Icon';
import { ICONS, InfoCard } from '@/components/InfoList';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import {
  GROUP_LIMITS,
  useCreateGroup,
  useMyGroups,
  type MyGroup,
} from '@/features/groups/api/groups';
import { GroupThumb } from '@/features/groups/components/GroupPicture';
import { GROUP_PASSWORD_INPUT } from '@/features/groups/components/groupPasswordInput';
import {
  allowanceHeading,
  allowanceNote,
  fullBody,
  fullTitle,
  groupAllowance,
  ownedGroups,
  type GroupAllowance,
} from '@/features/groups/lib/groupAllowance';
import { initialOf } from '@/features/groups/lib/initial';
import { charCount, createGroupSchema, type CreateGroupValues } from '@/features/groups/schemas';
import { useContentCheck } from '@/features/safety/api/contentCheck';
import { ContentWarning } from '@/features/safety/components/ContentWarning';
import { createGroupErrorMessage } from '@/lib/errors';
import { useTheme, withAlpha } from '@/theme';

/**
 * New group (task 4.2, R5): a name (3–50 characters), an optional description (up to 500) and,
 * if the person wants one, a password typed twice. The person who starts a group owns it; the new
 * group opens straight away.
 * 6.1z: a person can own up to 5 groups. Above the Create button, a meter says how many they own
 * and how many they can start after this one. At 5 the form gives way to the limit: how to make
 * room and their groups to open. The server still decides (GROUP_LIMIT).
 */
export function CreateGroupScreen() {
  const mine = useMyGroups();
  const allowance = groupAllowance(mine.data, GROUP_LIMITS.ownedMax);
  if (allowance.kind === 'full') {
    return (
      <GroupLimit
        owned={allowance.owned}
        max={allowance.max}
        groups={ownedGroups(mine.data ?? [])}
      />
    );
  }
  return <CreateGroupForm allowance={allowance} />;
}

function CreateGroupForm({ allowance }: { allowance: Exclude<GroupAllowance, { kind: 'full' }> }) {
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
  // 6.1ac: words or links that aren't allowed are named under each box; Create stays off.
  const nameProblem = useContentCheck(name ?? '');
  const descriptionProblem = useContentCheck(description ?? '');
  const blocked = nameProblem !== null || descriptionProblem !== null;

  const submit = handleSubmit((values) => {
    if (blocked) return;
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
      subtitle="People can find it in Discover."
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
      <ContentWarning testID="create-group-name-warning" problem={nameProblem} />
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
      <ContentWarning testID="create-group-description-warning" problem={descriptionProblem} />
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
      <AllowanceMeter allowance={allowance} />
      <FormMessage
        testID="create-group-error"
        message={create.isError ? createGroupErrorMessage(create.error) : null}
      />
      <Button
        testID="create-group-submit"
        label="Create group"
        busy={create.isPending}
        disabled={blocked}
        onPress={() => void submit()}
      />
    </AuthScreenLayout>
  );
}

/**
 * Where the person stands before they create (6.1z): "Groups you own: 2 of 5", a pip per group
 * they can own (theirs filled, this one in orange, the rest outlined) and how many they can start
 * after this one. Before their groups load, just the limit. Read out as one sentence.
 */
function AllowanceMeter({ allowance }: { allowance: Exclude<GroupAllowance, { kind: 'full' }> }) {
  const { colors, spacing, radii, typography } = useTheme();
  const note = allowanceNote(allowance);
  const heading =
    allowance.kind === 'room' ? allowanceHeading(allowance.owned, allowance.max) : null;
  const last = allowance.kind === 'room' && allowance.afterThis === 0;
  return (
    <View
      testID="create-group-allowance"
      accessible
      accessibilityLabel={heading === null ? note : `${heading}. ${note}`}
      style={[
        styles.card,
        {
          gap: spacing.sm,
          padding: spacing.lg,
          borderRadius: radii.lg,
          backgroundColor: colors.background,
          borderColor: colors.border,
        },
      ]}
    >
      {allowance.kind === 'room' && heading !== null ? (
        <View style={[styles.meterTop, { columnGap: spacing.md, rowGap: spacing.sm }]}>
          <Text style={[typography.label, styles.meterHeading, { color: colors.text }]}>
            {heading}
          </Text>
          <View style={[styles.pips, { gap: spacing.xs }]}>
            {Array.from({ length: allowance.max }, (_, i) => (
              <View
                key={i}
                testID={`create-group-pip-${i}`}
                style={[
                  styles.pip,
                  i < allowance.owned
                    ? { backgroundColor: colors.primary, borderColor: colors.primary }
                    : i === allowance.owned
                      ? { backgroundColor: colors.accent, borderColor: colors.accent }
                      : { borderColor: colors.border },
                ]}
              />
            ))}
          </View>
        </View>
      ) : null}
      <Text style={[typography.caption, { color: last ? colors.text : colors.textMuted }]}>
        {note}
      </Text>
    </View>
  );
}

/**
 * New group at the limit (6.1z): no form. Says why and how to make room, and lists the groups
 * they own: each opens the group, where Group info has Delete group and, in Members, Make owner.
 */
function GroupLimit({ owned, max, groups }: { owned: number; max: number; groups: MyGroup[] }) {
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  return (
    <AuthScreenLayout testID="create-group-screen" title={fullTitle(owned)} hero>
      <View testID="create-group-full" style={{ gap: spacing.xl }}>
        <Text style={[typography.body, { color: colors.text }]}>{fullBody(owned, max)}</Text>
        <View style={{ gap: spacing.sm }}>
          <Text accessibilityRole="header" style={[typography.label, { color: colors.textMuted }]}>
            Groups you own
          </Text>
          <InfoCard testID="create-group-owned" dividerInset={spacing.lg + 40 + spacing.md}>
            {groups.map((group, index) => (
              <Pressable
                key={group.id}
                testID={`create-group-owned-${index}`}
                accessibilityRole="button"
                accessibilityLabel={`Open ${group.name}`}
                // Replace the limit, so Back from the group goes to the Groups tab.
                onPress={() =>
                  router.replace({ pathname: '/groups/[id]', params: { id: group.id } })
                }
                style={({ pressed }) => [
                  styles.ownedRow,
                  {
                    gap: spacing.md,
                    paddingVertical: spacing.md,
                    paddingHorizontal: spacing.lg,
                    backgroundColor: pressed ? colors.background : 'transparent',
                  },
                ]}
              >
                <GroupThumb name={group.name} url={group.imageUrl} size={40} />
                <Text
                  numberOfLines={2}
                  style={[typography.body, styles.ownedName, { color: colors.text }]}
                >
                  {group.name}
                </Text>
                <Icon name={ICONS.chevron} size={18} tintColor={colors.icon} />
              </Pressable>
            ))}
          </InfoCard>
        </View>
        <Button
          testID="create-group-back"
          variant="secondary"
          label="Back to Groups"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/groups'))}
        />
      </View>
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
  meterTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  meterHeading: { flexShrink: 1 },
  pips: { flexDirection: 'row' },
  pip: { width: 18, height: 8, borderRadius: 4, borderWidth: 1.5 },
  ownedRow: { flexDirection: 'row', alignItems: 'center', minHeight: 64 },
  ownedName: { flex: 1 },
});
