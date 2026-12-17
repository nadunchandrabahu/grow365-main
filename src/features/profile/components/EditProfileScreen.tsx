import { zodResolver } from '@hookform/resolvers/zod';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';

import { useConfirm } from '@/components/ConfirmDialog';
import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { displayNameSchema } from '@/features/auth/schemas';
import { MemberAvatar } from '@/features/groups/components/MemberAvatar';
import {
  type MyProfile,
  type NameChangeStatus,
  useMyProfile,
  useNameChangeStatus,
  useRemoveAvatar,
  useSetAvatar,
  useUpdateDisplayName,
} from '@/features/profile/api/profile';
import { prepareAvatar } from '@/features/profile/lib/avatarImage';
import { useContentCheck } from '@/features/safety/api/contentCheck';
import { ContentWarning } from '@/features/safety/components/ContentWarning';
import { formatLongDate } from '@/lib/dates';
import { avatarErrorMessage, displayNameErrorMessage, isOfflineError } from '@/lib/errors';
import { useTheme } from '@/theme';

export const EDIT_AVATAR_SIZE = 120;

const nameForm = z.object({ displayName: displayNameSchema });
type NameValues = z.infer<typeof nameForm>;

/**
 * Profile → Edit profile (SPEC §2, R8; task 5.1). The photo saves as soon as it's chosen (system
 * photo picker, square crop, then 512 px JPEG under 1 MB); the name saves with its own button.
 */
export function EditProfileScreen() {
  const profile = useMyProfile();
  const { colors, spacing, typography } = useTheme();

  if (profile.data) return <EditProfileForm profile={profile.data} />;

  return (
    <AuthScreenLayout testID="edit-profile-screen" title="Edit profile">
      {profile.isError ? (
        <View testID="edit-profile-error" style={{ gap: spacing.md }}>
          <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
            {isOfflineError(profile.error)
              ? 'You’re offline. Connect to the internet to edit your profile.'
              : 'Your profile didn’t load.'}
          </Text>
          <Button
            testID="edit-profile-retry"
            label="Try again"
            variant="secondary"
            busy={profile.isFetching}
            onPress={() => void profile.refetch()}
          />
        </View>
      ) : (
        <ActivityIndicator
          testID="edit-profile-loading"
          accessibilityLabel="Loading your profile"
          color={colors.primary}
        />
      )}
    </AuthScreenLayout>
  );
}

function EditProfileForm({ profile }: { profile: MyProfile }) {
  return (
    <AuthScreenLayout testID="edit-profile-screen" title="Edit profile">
      <PhotoSection profile={profile} />
      <NameSection profile={profile} />
    </AuthScreenLayout>
  );
}

type PhotoStatus =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'saved'; message: string }
  | { kind: 'failed'; message: string };

function PhotoSection({ profile }: { profile: MyProfile }) {
  const { colors, spacing, radii, typography } = useTheme();
  const setAvatar = useSetAvatar();
  const removeAvatar = useRemoveAvatar();
  const { confirm, dialog } = useConfirm();
  const [status, setStatus] = useState<PhotoStatus>({ kind: 'idle' });
  const working = status.kind === 'working';

  const choosePhoto = async () => {
    let picked: ImagePicker.ImagePickerResult;
    try {
      picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
      });
    } catch {
      setStatus({ kind: 'failed', message: 'Your photos didn’t open. Try again.' });
      return;
    }
    const asset = picked.canceled ? undefined : picked.assets[0];
    if (!asset) return;
    setStatus({ kind: 'working' });
    try {
      const prepared = await prepareAvatar(asset.uri);
      await setAvatar.mutateAsync(prepared.bytes);
      setStatus({ kind: 'saved', message: 'Photo saved.' });
    } catch (error) {
      setStatus({ kind: 'failed', message: avatarErrorMessage(error) });
    }
  };

  const confirmRemove = () => {
    confirm({
      title: 'Remove your photo?',
      message: 'People in your groups will see your initial instead.',
      confirmLabel: 'Remove',
      destructive: true,
      icon: { ios: 'person.crop.circle.badge.minus', android: 'no_photography' },
      onConfirm: () => {
        setStatus({ kind: 'working' });
        removeAvatar.mutate(undefined, {
          onSuccess: () => setStatus({ kind: 'saved', message: 'Photo removed.' }),
          onError: (error) => setStatus({ kind: 'failed', message: avatarErrorMessage(error) }),
        });
      },
    });
  };

  return (
    <View style={[styles.photo, { gap: spacing.md }]}>
      {dialog}
      <View
        testID="edit-profile-avatar"
        accessible
        accessibilityRole="image"
        accessibilityLabel={profile.avatarUrl ? 'Your profile photo' : 'No profile photo yet'}
        style={{ width: EDIT_AVATAR_SIZE, height: EDIT_AVATAR_SIZE }}
      >
        <MemberAvatar name={profile.displayName} url={profile.avatarUrl} size={EDIT_AVATAR_SIZE} />
        {working ? (
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.overlay,
              { borderRadius: radii.pill, backgroundColor: colors.background },
            ]}
          >
            <ActivityIndicator accessibilityLabel="Saving your photo" color={colors.primary} />
          </View>
        ) : null}
      </View>
      <View style={[styles.photoActions, { gap: spacing.sm }]}>
        <Button
          testID="edit-profile-choose-photo"
          label={profile.avatarUrl ? 'Change photo' : 'Choose photo'}
          variant="secondary"
          disabled={working}
          onPress={() => void choosePhoto()}
        />
        {profile.avatarUrl ? (
          <Button
            testID="edit-profile-remove-photo"
            label="Remove photo"
            variant="link"
            disabled={working}
            onPress={confirmRemove}
          />
        ) : null}
      </View>
      <Text style={[typography.caption, styles.centre, { color: colors.textMuted }]}>
        Shown to people in your groups.
      </Text>
      <FormMessage
        testID="edit-profile-photo-message"
        tone={status.kind === 'failed' ? 'error' : 'info'}
        message={status.kind === 'saved' || status.kind === 'failed' ? status.message : null}
      />
    </View>
  );
}

/**
 * How often the name can change, in words (6.1ao): twice in the first 28 days, then once every 40
 * days. Without the status (still loading, or offline) only the length is mentioned; the server
 * checks every save anyway.
 */
export function nameHint(status: NameChangeStatus | undefined, timeZone: string): string {
  const length = 'Up to 40 characters.';
  if (!status) return length;
  if (!status.allowed) {
    const day = status.nextChangeAt ? formatLongDate(status.nextChangeAt, undefined, timeZone) : '';
    return day
      ? `You can change your name again on ${day}.`
      : 'You can’t change your name again yet.';
  }
  if (status.firstMonth) {
    const times = status.changesLeft >= 2 ? 'twice' : 'once more';
    return `${length} You can change your name ${times} in your first 28 days, then once every 40 days.`;
  }
  return `${length} You can change your name once every 40 days.`;
}

function NameSection({ profile }: { profile: MyProfile }) {
  const { spacing } = useTheme();
  const updateName = useUpdateDisplayName();
  const limit = useNameChangeStatus();
  const locked = limit.data?.allowed === false;
  const { control, handleSubmit, reset } = useForm<NameValues>({
    resolver: zodResolver(nameForm),
    defaultValues: { displayName: profile.displayName },
  });
  const typed = useWatch({ control, name: 'displayName' });
  const unchanged = typed.trim() === profile.displayName;
  // 6.1ac: a name with words or links that aren't allowed is named here; Save stays off.
  const nameProblem = useContentCheck(typed, !unchanged);

  const submit = handleSubmit(({ displayName }) => {
    if (nameProblem || locked) return;
    updateName.mutate(displayName, {
      onSuccess: (saved) => reset({ displayName: saved.displayName }),
    });
  });

  return (
    <View style={{ gap: spacing.lg }}>
      <FormTextField
        control={control}
        name="displayName"
        label="Name"
        testID="edit-profile-name"
        hint={nameHint(limit.data, profile.timezone)}
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        returnKeyType="done"
        maxLength={60}
        onSubmitEditing={() => void submit()}
        editable={!updateName.isPending && !locked}
      />
      <ContentWarning testID="edit-profile-name-warning" problem={nameProblem} />
      <FormMessage
        testID="edit-profile-name-message"
        tone={updateName.isError ? 'error' : 'info'}
        message={
          updateName.isError
            ? displayNameErrorMessage(updateName.error)
            : updateName.isSuccess && unchanged
              ? 'Name saved.'
              : null
        }
      />
      <Button
        testID="edit-profile-save-name"
        label="Save name"
        busy={updateName.isPending}
        disabled={unchanged || nameProblem !== null || locked}
        onPress={() => void submit()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { alignItems: 'center' },
  photoActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  overlay: { alignItems: 'center', justifyContent: 'center', opacity: 0.85 },
  centre: { textAlign: 'center' },
});
