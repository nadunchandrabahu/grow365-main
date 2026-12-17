import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { Checkbox } from '@/components/form/Checkbox';
import { FormMessage } from '@/components/form/FormMessage';
import { FormTextField } from '@/components/form/FormTextField';
import { useSuggestedName } from '@/features/auth/store/suggestedName';
import { useSignOut } from '@/features/auth/api/useSignOut';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { finishSignUpSchema, type FinishSignUpValues } from '@/features/auth/schemas';
import { useAcceptTerms, useMyProfile, type MyProfile } from '@/features/profile/api/profile';
import { useContentCheck } from '@/features/safety/api/contentCheck';
import { ContentWarning } from '@/features/safety/components/ContentWarning';
import { deviceTimeZone } from '@/lib/dates';
import { acceptTermsErrorMessage, isOfflineError } from '@/lib/errors';
import { legalPath } from '@/features/legal/lib/pages';
import { useTheme } from '@/theme';

/** The name the trigger gives a social account whose provider shared none (migration 6.1). */
const PLACEHOLDER_NAME = 'Friend';

/**
 * First sign-in with Google, Apple or Facebook (task 6.1). The account exists, but there was no
 * Terms box before it did, so this comes before anything else: confirm the name (from the
 * provider, or Apple's first-sign-in name) and accept the Terms. Sign out leaves without
 * accepting. The route guard in `(app)/_layout.tsx` opens the app once the profile says yes.
 */
export function FinishSignUpScreen() {
  const profile = useMyProfile();
  const { colors, spacing, typography } = useTheme();

  if (profile.data) return <FinishSignUpForm profile={profile.data} />;

  return (
    <AuthScreenLayout testID="finish-sign-up-screen" title="Welcome to Grow365" topInset hero>
      {profile.isError ? (
        <View testID="finish-sign-up-load-error" style={{ gap: spacing.md }}>
          <Text accessibilityRole="alert" style={[typography.body, { color: colors.text }]}>
            {isOfflineError(profile.error)
              ? 'You’re offline. Connect to the internet to finish setting up.'
              : 'Your account didn’t load.'}
          </Text>
          <Button
            testID="finish-sign-up-retry"
            label="Try again"
            variant="secondary"
            busy={profile.isFetching}
            onPress={() => void profile.refetch()}
          />
          <SignOutLink />
        </View>
      ) : (
        <ActivityIndicator
          testID="finish-sign-up-loading"
          accessibilityLabel="Loading your account"
          color={colors.primary}
        />
      )}
    </AuthScreenLayout>
  );
}

function FinishSignUpForm({ profile }: { profile: MyProfile }) {
  const router = useRouter();
  const { spacing } = useTheme();
  const acceptTerms = useAcceptTerms();
  const suggested = useSuggestedName((state) => state.name);
  const clearSuggested = useSuggestedName((state) => state.set);
  const initialName =
    profile.displayName === PLACEHOLDER_NAME ? (suggested ?? '') : profile.displayName;
  const { control, handleSubmit } = useForm<FinishSignUpValues>({
    resolver: zodResolver(finishSignUpSchema),
    defaultValues: { displayName: initialName, acceptTerms: false },
  });

  // 6.1ac: a name with words or links that aren't allowed is named here; Continue stays off.
  const typedName = useWatch({ control, name: 'displayName' });
  const nameProblem = useContentCheck(typedName ?? '');

  const submit = handleSubmit((values) => {
    if (nameProblem) return;
    const { displayName } = finishSignUpSchema.parse(values);
    acceptTerms.mutate(
      { displayName, timezone: deviceTimeZone() },
      { onSuccess: () => clearSuggested(null) },
    );
  });

  return (
    <AuthScreenLayout
      testID="finish-sign-up-screen"
      title="Welcome to Grow365"
      subtitle="One more step: check your name and accept the Terms."
      topInset
      hero
    >
      <FormTextField
        control={control}
        name="displayName"
        label="Your name"
        testID="finish-sign-up-name"
        hint="Shown to people in your groups."
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
        maxLength={60}
        returnKeyType="done"
        editable={!acceptTerms.isPending}
      />
      <ContentWarning testID="finish-sign-up-name-warning" problem={nameProblem} />
      <View style={{ gap: spacing.xs }}>
        <Controller
          control={control}
          name="acceptTerms"
          render={({ field, fieldState }) => (
            <Checkbox
              testID="finish-sign-up-terms"
              label="I agree to the Terms of Use and Privacy Policy"
              checked={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
            />
          )}
        />
        <View style={[styles.links, { gap: spacing.sm }]}>
          <Button
            testID="finish-sign-up-terms-link"
            variant="link"
            label="Terms of Use"
            onPress={() => router.push(legalPath('terms'))}
          />
          <Button
            testID="finish-sign-up-privacy-link"
            variant="link"
            label="Privacy Policy"
            onPress={() => router.push(legalPath('privacy'))}
          />
        </View>
      </View>
      <FormMessage
        testID="finish-sign-up-error"
        message={acceptTerms.isError ? acceptTermsErrorMessage(acceptTerms.error) : null}
      />
      <Button
        testID="finish-sign-up-submit"
        label="Continue"
        busy={acceptTerms.isPending}
        disabled={nameProblem !== null}
        onPress={() => void submit()}
      />
      <View style={{ gap: spacing.xs }}>
        <SignOutLink disabled={acceptTerms.isPending} />
        <DeleteLink disabled={acceptTerms.isPending} />
      </View>
    </AuthScreenLayout>
  );
}

/** Someone who doesn't want the account can remove it without accepting anything (R10). */
function DeleteLink({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  return (
    <Button
      testID="finish-sign-up-delete"
      variant="link"
      label="Delete this account"
      disabled={disabled}
      onPress={() => router.push('/profile/delete-account')}
    />
  );
}

/** Leaving without accepting: the account stays, unused, until they come back or delete it. */
function SignOutLink({ disabled = false }: { disabled?: boolean }) {
  const signOut = useSignOut();
  return (
    <Button
      testID="finish-sign-up-sign-out"
      variant="link"
      label="Not now, sign out"
      disabled={disabled}
      busy={signOut.isPending}
      onPress={() => signOut.mutate()}
    />
  );
}

const styles = StyleSheet.create({
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
