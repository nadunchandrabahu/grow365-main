import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useForm, useWatch } from 'react-hook-form';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { useUpdateGroup } from '@/features/groups/api/discussion';
import { GROUP_LIMITS, useGroup, type Group } from '@/features/groups/api/groups';
import { groupIdParam } from '@/features/groups/components/GroupScreen';
import { charCount, editGroupSchema, type EditGroupValues } from '@/features/groups/schemas';
import { useContentCheck } from '@/features/safety/api/contentCheck';
import { ContentWarning } from '@/features/safety/components/ContentWarning';
import { groupActionErrorMessage, isOfflineError } from '@/lib/errors';
import { useTheme } from '@/theme';

/** Owner tools (task 4.3, R5): change the group's name and description. */
export function EditGroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = groupIdParam(id);
  const group = useGroup(groupId ?? '');
  const { colors, spacing, typography } = useTheme();
  if (groupId === null || group.data === null || group.isError) {
    return (
      <SafeAreaView
        testID="edit-group-screen"
        edges={['bottom', 'left', 'right']}
        style={[styles.fill, { backgroundColor: colors.background, padding: spacing.xl }]}
      >
        <View style={{ gap: spacing.md }}>
          <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
            {group.isError
              ? isOfflineError(group.error)
                ? 'You’re offline. Connect to the internet to edit this group.'
                : 'We couldn’t load this group.'
              : 'This group no longer exists.'}
          </Text>
          {group.isError ? (
            <View style={styles.start}>
              <Button
                testID="edit-group-retry"
                label="Try again"
                onPress={() => void group.refetch()}
              />
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }
  if (!group.data) {
    return (
      <SafeAreaView
        testID="edit-group-screen"
        edges={['bottom', 'left', 'right']}
        style={[styles.fill, styles.centered, { backgroundColor: colors.background }]}
      >
        <ActivityIndicator accessibilityLabel="Loading the group" color={colors.primary} />
      </SafeAreaView>
    );
  }
  return <EditForm group={group.data} />;
}

function EditForm({ group }: { group: Group }) {
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  const update = useUpdateGroup();
  const { control, handleSubmit } = useForm<EditGroupValues>({
    resolver: zodResolver(editGroupSchema),
    mode: 'onTouched',
    defaultValues: { name: group.name, description: group.description },
  });
  const description = useWatch({ control, name: 'description' });
  const name = useWatch({ control, name: 'name' });
  // 6.1ac: words or links that aren't allowed are named under each box; Save stays off. Like the
  // server, only what changed is checked.
  const nameProblem = useContentCheck(name ?? '', name !== group.name);
  const descriptionProblem = useContentCheck(description ?? '', description !== group.description);
  const blocked = nameProblem !== null || descriptionProblem !== null;
  const submit = handleSubmit((values) => {
    if (blocked) return;
    const parsed = editGroupSchema.parse(values);
    update.mutate(
      { groupId: group.id, name: parsed.name, description: parsed.description },
      { onSuccess: () => router.back() },
    );
  });
  return (
    <AuthScreenLayout testID="edit-group-screen" title="Edit group">
      <FormTextField
        control={control}
        name="name"
        label="Group name"
        testID="edit-group-name"
        hint={`${GROUP_LIMITS.nameMin} to ${GROUP_LIMITS.nameMax} characters.`}
        autoCapitalize="words"
        editable={!update.isPending}
      />
      <ContentWarning testID="edit-group-name-warning" problem={nameProblem} />
      <View style={{ gap: spacing.xs }}>
        <FormTextField
          control={control}
          name="description"
          label="Description (optional)"
          testID="edit-group-description"
          multiline
          editable={!update.isPending}
        />
        <Text style={[typography.caption, styles.counter, { color: colors.textMuted }]}>
          {charCount(description ?? '')}/{GROUP_LIMITS.descriptionMax}
        </Text>
      </View>
      <ContentWarning testID="edit-group-description-warning" problem={descriptionProblem} />
      <FormMessage
        testID="edit-group-error"
        message={update.isError ? groupActionErrorMessage(update.error) : null}
      />
      <View style={[styles.actions, { gap: spacing.md }]}>
        <Button
          testID="edit-group-save"
          label="Save changes"
          busy={update.isPending}
          disabled={blocked}
          onPress={() => void submit()}
        />
        <Button
          testID="edit-group-cancel"
          variant="secondary"
          label="Cancel"
          onPress={() => router.back()}
        />
      </View>
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  counter: { alignSelf: 'flex-end' },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
  start: { alignSelf: 'flex-start' },
});
