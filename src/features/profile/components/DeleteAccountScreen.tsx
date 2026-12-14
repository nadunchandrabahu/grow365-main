import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/form/Button';
import { FormMessage } from '@/components/form/FormMessage';
import { TextField } from '@/components/form/TextField';
import { AuthScreenLayout } from '@/features/auth/components/AuthScreenLayout';
import { useDeleteAccount } from '@/features/profile/api/useDeleteAccount';
import { PROFILE_HREF } from '@/features/profile/routes';
import { deleteAccountErrorMessage } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * Profile → Delete account (task 1.5, SPEC R10; Apple 5.1.1(v), Google Play account deletion).
 * Says plainly what goes and that it's immediate and permanent, then asks for DELETE. The list
 * covers everything R10 removes, including data from features built later.
 */
const DELETED_ITEMS = [
  'Your profile and photo',
  'Your journal entries',
  'Your saved studies and reading history, including your streak',
  'Your group memberships, messages and questions',
];

const CONFIRMATION_WORD = 'DELETE';

export function DeleteAccountScreen() {
  const router = useRouter();
  const { colors, spacing, typography } = useTheme();
  const deleteAccount = useDeleteAccount();
  const [confirmation, setConfirmation] = useState('');
  const confirmed = confirmation.trim().toUpperCase() === CONFIRMATION_WORD;

  const keepAccount = () => (router.canGoBack() ? router.back() : router.replace(PROFILE_HREF));

  return (
    <AuthScreenLayout
      testID="delete-account-screen"
      title="Delete your account"
      subtitle="This permanently deletes your Grow365 account straight away. It can’t be undone."
    >
      <View style={{ gap: spacing.sm }}>
        <Text style={[typography.heading, { color: colors.text }]}>What’s deleted</Text>
        {DELETED_ITEMS.map((item) => (
          <View key={item} style={[styles.item, { gap: spacing.md }]}>
            <View
              importantForAccessibility="no"
              accessibilityElementsHidden
              style={[styles.dot, { backgroundColor: colors.textMuted }]}
            />
            <Text style={[typography.body, styles.itemText, { color: colors.text }]}>{item}</Text>
          </View>
        ))}
        <Text style={[typography.body, { color: colors.textMuted, marginTop: spacing.xs }]}>
          If you own a group, it passes to its longest-standing member, or is removed if no one else
          is in it. You can create a new account at any time.
        </Text>
      </View>

      <TextField
        label="Type DELETE to confirm"
        testID="delete-account-confirm"
        value={confirmation}
        onChangeText={setConfirmation}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        returnKeyType="done"
        editable={!deleteAccount.isPending}
      />
      <FormMessage
        testID="delete-account-error"
        message={deleteAccount.isError ? deleteAccountErrorMessage(deleteAccount.error) : null}
      />
      <View style={{ gap: spacing.md }}>
        <Button
          testID="delete-account-submit"
          variant="danger"
          label="Delete my account"
          disabled={!confirmed}
          busy={deleteAccount.isPending}
          onPress={() => deleteAccount.mutate()}
        />
        <Button
          testID="delete-account-keep"
          variant="secondary"
          label="Keep my account"
          disabled={deleteAccount.isPending}
          onPress={keepAccount}
        />
      </View>
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  // Decorative list marker, vertically centred on the first line of body text (24 px line).
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 9,
  },
  itemText: {
    flex: 1,
  },
});
